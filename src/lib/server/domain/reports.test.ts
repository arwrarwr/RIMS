import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { lineAmount, splitGst } from '#lib/money.ts';
import {
	category,
	product,
	sale,
	saleLine,
	saleLineBatch,
	saleReturn,
	saleReturnLine
} from '../db/schema.ts';
import { eq } from 'drizzle-orm';
import { salesReport, stockValue } from './reports.ts';
import { moveStock } from './stock.ts';
import { createTestStore, NOW, type TestStore } from './testing.ts';

const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };

let store: TestStore;
let documentCount: number;
beforeEach(async () => {
	store = await createTestStore();
	documentCount = 0;
});

/** Sells one product from one batch, at its price and the given batch cost. */
async function sell(
	businessDate: string,
	batchId: number,
	productId: number,
	quantity: number,
	cost: number,
	status: 'completed' | 'voided' = 'completed'
) {
	const [item] = await store.db.select().from(product).where(eq(product.id, productId));
	const total = lineAmount(item.unit, quantity, item.price);
	const amounts = { ...splitGst(total, item.gstRate), total };
	const key = `S${++documentCount}`;
	const [bill] = await store.db
		.insert(sale)
		.values({
			invoiceNumber: key,
			checkoutKey: key,
			status,
			businessDate,
			discount: 0,
			...amounts,
			cashierId: 'cashier',
			createdAt: NOW
		})
		.returning();
	const [line] = await store.db
		.insert(saleLine)
		.values({
			saleId: bill.id,
			productId,
			productName: item.name,
			hsn: item.hsn,
			unit: item.unit,
			quantity,
			price: item.price,
			gstRate: item.gstRate,
			...amounts
		})
		.returning();
	await store.db.insert(saleLineBatch).values({ saleLineId: line.id, batchId, quantity, cost });
	return { saleId: bill.id, saleLineId: line.id, batchId };
}

/** Resellable goods go back into their batch, as the return operation does. */
async function giveBack(
	businessDate: string,
	sold: Awaited<ReturnType<typeof sell>>,
	quantity: number,
	refund: number,
	condition: 'resellable' | 'damaged'
) {
	const [created] = await store.db
		.insert(saleReturn)
		.values({
			returnNumber: `R${++documentCount}`,
			requestKey: `R${documentCount}`,
			saleId: sold.saleId,
			businessDate,
			refundMethod: 'cash',
			refund,
			processedBy: 'cashier',
			approvedBy: 'owner',
			createdAt: NOW
		})
		.returning();
	await store.db.insert(saleReturnLine).values({
		saleReturnId: created.id,
		saleLineId: sold.saleLineId,
		quantity,
		condition,
		reason: 'Unwanted',
		refund
	});
	if (condition === 'resellable') {
		await store.db.transaction((tx) =>
			moveStock(tx, store.owner, [{ batchId: sold.batchId, quantity }], {
				type: 'return',
				sourceId: created.id
			})
		);
	}
}

describe('sales report', () => {
	let soap: number;
	let soapBatch: number;
	beforeEach(async () => {
		soap = await store.addProduct({ name: 'Soap' });
		soapBatch = await store.addStock(soap, 100);
	});

	it('takes margin as taxable value minus batch cost and ignores voided bills', async () => {
		await sell('2026-12-01', soapBatch, soap, 3, 8_000);
		await sell('2026-12-01', soapBatch, soap, 5, 8_000, 'voided');
		const { periods, total } = await salesReport(store.owner, DECEMBER, 'day');
		// 3 × ₹105 with ₹5 GST each, bought at ₹80.
		expect(periods).toEqual([
			{
				period: '2026-12-01',
				bills: 1,
				sales: 31_500,
				returns: 0,
				taxable: 30_000,
				cost: 24_000,
				margin: 6_000
			}
		]);
		expect(total).toMatchObject({ bills: 1, margin: 6_000 });
	});

	it('costs loose goods per kilogram', async () => {
		const rice = await store.addProduct({ unit: 'weight', price: 6_000, gstRate: 0 });
		const riceBatch = await store.addStock(rice, 5_000, { cost: 4_000 });
		await sell('2026-12-01', riceBatch, rice, 1_250, 4_000);
		const { total } = await salesReport(store.owner, DECEMBER, 'day');
		expect(total).toMatchObject({ taxable: 7_500, cost: 5_000, margin: 2_500 });
	});

	it('subtracts a return when it happens and gives cost back only for resellable goods', async () => {
		const sold = await sell('2026-11-30', soapBatch, soap, 2, 8_000);
		await giveBack('2026-12-01', sold, 1, 10_500, 'resellable');
		await giveBack('2026-12-02', sold, 1, 10_500, 'damaged');
		const { periods, total } = await salesReport(store.owner, DECEMBER, 'day');
		expect(periods).toMatchObject([
			{ period: '2026-12-02', bills: 0, returns: 10_500, taxable: -10_000, cost: 0 },
			{ period: '2026-12-01', bills: 0, returns: 10_500, taxable: -10_000, cost: -8_000 }
		]);
		expect(total.margin).toBe(-12_000);
	});

	it('groups by whole months, newest first', async () => {
		await sell('2026-11-01', soapBatch, soap, 1, 8_000);
		await sell('2026-11-20', soapBatch, soap, 1, 8_000);
		await sell('2026-12-31', soapBatch, soap, 1, 8_000);
		const report = await salesReport(
			store.owner,
			{ from: '2026-11-15', to: '2026-12-10' },
			'month'
		);
		expect(report.range).toEqual({ from: '2026-11-01', to: '2026-12-31' });
		expect(report.periods.map((p) => [p.period, p.bills])).toEqual([
			['2026-12', 1],
			['2026-11', 2]
		]);
	});

	it('splits sales by category and finds fast and slow movers', async () => {
		await store.db.insert(category).values({ id: 2, name: 'Dairy' });
		const milk = await store.addProduct({ name: 'Milk', categoryId: 2 });
		const milkBatch = await store.addStock(milk, 10);
		const dusty = await store.addProduct({ name: 'Dusty' });
		await store.addStock(dusty, 4);
		await store.addProduct({ name: 'Never stocked' });
		await sell('2026-12-01', soapBatch, soap, 1, 8_000);
		await sell('2026-12-01', milkBatch, milk, 3, 8_000);
		const report = await salesReport(store.owner, DECEMBER, 'day');
		expect(report.categories).toMatchObject([
			{ name: 'Dairy', sales: 31_500, margin: 6_000, share: 75 },
			{ name: 'Grocery', sales: 10_500, margin: 2_000, share: 25 }
		]);
		expect(report.fastMovers.map((p) => [p.name, p.quantity])).toEqual([
			['Milk', 3],
			['Soap', 1]
		]);
		expect(report.slowMovers).toMatchObject([
			{ name: 'Dusty', quantity: 0, stock: 4, stockValue: 32_000 }
		]);
	});

	it('is for the Owner only', async () => {
		await expect(salesReport(store.cashier, DECEMBER, 'day')).rejects.toThrow('Only the Owner');
		await expect(stockValue(store.cashier)).rejects.toThrow('Only the Owner');
	});
});

describe('stock value', () => {
	it('values remaining stock at batch cost and shows the expired part', async () => {
		const soap = await store.addProduct();
		await store.addStock(soap, 2, { cost: 8_000 });
		await store.addStock(soap, 1, { cost: 9_000, expiryDate: '2026-12-09' });
		const rice = await store.addProduct({ unit: 'weight' });
		await store.addStock(rice, 1_500, { cost: 4_000 });
		expect(await stockValue(store.owner)).toEqual({
			total: 31_000,
			expired: 9_000,
			categories: [{ name: 'Grocery', value: 31_000, expired: 9_000 }]
		});
	});
});
