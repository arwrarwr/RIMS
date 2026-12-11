import { asc, eq } from 'drizzle-orm';
import { beforeEach, expect, it } from 'vite-plus/test';
import { auditLog, batch, qualityIssue, saleReturnLine, stockMovement } from '../db/schema.ts';
import { processReturn, returnProblem } from './returns.ts';
import { completeSale, getBill, voidSale } from './sales.ts';
import { at, createTestStore, type TestStore, TODAY } from './testing.ts';
import { setOwnerPin } from './users.ts';

let store: TestStore;
let productId: number;
beforeEach(async () => {
	store = await createTestStore();
	productId = await store.addProduct();
	await setOwnerPin(store.owner, '4321');
});

let keys = 0;
/** Sells by UPI for 10500 paise each, less the discount. */
async function sell(quantity: number, discount = 0) {
	const key = `key-${++keys}`;
	const { saleId } = await completeSale(store.cashier, {
		checkoutKey: key,
		lines: [{ productId, quantity, discount, discountReason: 'Offer' }],
		shownTotal: quantity * 10_500 - discount,
		ownerPin: '4321',
		payment: { method: 'upi', gatewayReference: key }
	});
	const [line] = (await getBill(store.cashier, saleId)).lines;
	return { saleId, saleLineId: line.id };
}

type Part = Partial<Parameters<typeof processReturn>[1]['lines'][number]>;
const bringBack = (
	sold: { saleId: number; saleLineId: number },
	line: Part = {},
	changes: Partial<Parameters<typeof processReturn>[1]> = {},
	ctx = store.cashier
) =>
	processReturn(ctx, {
		requestKey: `return-${++keys}`,
		saleId: sold.saleId,
		lines: [
			{
				saleLineId: sold.saleLineId,
				quantity: 1,
				condition: 'resellable',
				reason: 'Not needed',
				...line
			}
		],
		refundMethod: 'cash',
		pin: '4321',
		...changes
	});
const remaining = async (batchId: number) =>
	(await store.db.select().from(batch).where(eq(batch.id, batchId)))[0].remainingQuantity;

it('puts resellable goods back, refunds, audits and logs one quality issue', async () => {
	const batchId = await store.addStock(productId, 5);
	const sold = await sell(3);
	const { returnId, refund } = await bringBack(sold, { quantity: 2 });
	expect(refund).toBe(21_000);
	expect(await remaining(batchId)).toBe(4);
	const bill = await getBill(store.cashier, sold.saleId);
	expect(bill.lines[0].returnedQuantity).toBe(2);
	expect(bill.refunds).toMatchObject([{ method: 'cash', amount: 21_000, saleReturnId: returnId }]);
	expect(bill.returnedLines).toMatchObject([
		{ returnNumber: 'R26-27/000001', condition: 'resellable', reason: 'Not needed' }
	]);
	expect(await store.db.select().from(qualityIssue)).toMatchObject([
		{ category: 'customer_return', sourceId: returnId, occurredOn: TODAY }
	]);
	expect(
		await store.db.select().from(auditLog).where(eq(auditLog.action, 'sale.return'))
	).toMatchObject([{ entityId: String(returnId), userId: 'cashier', approvedBy: 'owner' }]);
});

it('refunds once when the same request is repeated, also at the same moment', async () => {
	const batchId = await store.addStock(productId, 5);
	const sold = await sell(3);
	const again = () => bringBack(sold, {}, { requestKey: 'clicked-twice' });
	const [first, second] = await Promise.all([again(), again()]);
	expect(second).toEqual(first);
	expect(await again()).toEqual(first);
	expect(await remaining(batchId)).toBe(3);
	expect((await getBill(store.cashier, sold.saleId)).refunds).toHaveLength(1);
	await expect(bringBack(sold, {}, { requestKey: ' ' })).rejects.toThrow('request key');
});

it('sends as many statements for a large return or void as for a small one', async () => {
	await store.addStock(productId, 50);
	const lines = Array.from({ length: 10 }, () => ({ productId, quantity: 1 }));
	const bill = async (count: number) => {
		const key = `long-${++keys}`;
		const { saleId } = await completeSale(store.cashier, {
			checkoutKey: key,
			lines: lines.slice(0, count),
			shownTotal: count * 10_500,
			payment: { method: 'cash', tendered: 200_000 }
		});
		return saleId;
	};
	const returning = async (count: number) => {
		const saleId = await bill(count);
		const items = (await getBill(store.cashier, saleId)).lines.map((l) => ({
			saleLineId: l.id,
			quantity: 1,
			condition: 'resellable' as const,
			reason: 'Extra'
		}));
		return store.countStatements(() => bringBack({ saleId, saleLineId: 0 }, {}, { lines: items }));
	};
	const voiding = async (count: number) => {
		const saleId = await bill(count);
		return store.countStatements(() =>
			voidSale(store.cashier, { saleId, pin: '4321', reason: 'Mistake' })
		);
	};
	expect(await returning(10)).toBe(await returning(1));
	expect(await voiding(10)).toBe(await voiding(1));
});

it('keeps damaged goods out of stock', async () => {
	const batchId = await store.addStock(productId, 5);
	const sold = await sell(3);
	await bringBack(
		sold,
		{},
		{
			lines: [
				{ saleLineId: sold.saleLineId, quantity: 1, condition: 'resellable', reason: 'Extra' },
				{ saleLineId: sold.saleLineId, quantity: 2, condition: 'damaged', reason: 'Broken' }
			]
		}
	);
	expect(await remaining(batchId)).toBe(3);
	expect(await store.db.$count(qualityIssue)).toBe(1);
});

it('never takes back more than was bought, across returns and within one', async () => {
	await store.addStock(productId, 5);
	const sold = await sell(3);
	await bringBack(sold, { quantity: 2, condition: 'damaged' });
	await expect(bringBack(sold, { quantity: 2 })).rejects.toThrow('Only 1 pc');
	const one = {
		saleLineId: sold.saleLineId,
		quantity: 1,
		condition: 'resellable',
		reason: 'Extra'
	} as const;
	await expect(bringBack(sold, {}, { lines: [one, one] })).rejects.toThrow('already been returned');
	await bringBack(sold);
	await expect(bringBack(sold)).rejects.toThrow('already been returned');
});

it('accepts returns until day 7', async () => {
	await store.addStock(productId, 5);
	const sold = await sell(2);
	const day7 = at(store.cashier, '2026-12-17T18:29:00Z');
	const day8 = at(store.cashier, '2026-12-17T18:31:00Z');
	expect(await returnProblem(day7, sold.saleId)).toBeNull();
	await bringBack(sold, {}, {}, day7);
	expect(await returnProblem(day8, sold.saleId)).toContain('7 days');
	await expect(bringBack(sold, {}, {}, day8)).rejects.toThrow('7 days');
});

it('refunds what was paid after discount without drift across partial returns', async () => {
	await store.addStock(productId, 5);
	// 31500 - 1501 = 29999 paise for 3 pieces does not divide evenly.
	const sold = await sell(3, 1_501);
	const refunds = [];
	for (let i = 0; i < 3; i++) refunds.push((await bringBack(sold)).refund);
	expect(refunds).toEqual([10_000, 9_999, 10_000]);
});

it('treats the part from an expired batch as damaged', async () => {
	const soon = await store.addStock(productId, 1, { expiryDate: '2026-12-12' });
	const later = await store.addStock(productId, 5, { expiryDate: '2027-01-31' });
	const sold = await sell(3);
	await bringBack(sold, { quantity: 3 }, {}, at(store.cashier, '2026-12-13T06:00:00Z'));
	expect([await remaining(soon), await remaining(later)]).toEqual([0, 5]);
	const parts = await store.db.select().from(saleReturnLine).orderBy(asc(saleReturnLine.id));
	expect(parts.map((p) => [p.quantity, p.condition, p.refund])).toEqual([
		[1, 'damaged', 10_500],
		[2, 'resellable', 21_000]
	]);
	expect(parts[0].reason).toContain('batch expired');
});

it('refunds only in cash or by the original method', async () => {
	await store.addStock(productId, 5);
	const sold = await sell(2);
	await expect(bringBack(sold, {}, { refundMethod: 'card' })).rejects.toThrow('cash or by UPI');
	await bringBack(sold, {}, { refundMethod: 'upi' });
});

it('refuses a wrong PIN, missing reasons, empty returns and foreign lines', async () => {
	await store.addStock(productId, 5);
	const sold = await sell(2);
	const other = await sell(1);
	const movements = await store.db.$count(stockMovement);
	await expect(bringBack(sold, {}, { pin: '0000' })).rejects.toThrow('Wrong Owner PIN');
	await expect(bringBack(sold, { reason: ' ' })).rejects.toThrow('reason');
	await expect(bringBack(sold, { quantity: 0 })).rejects.toThrow('quantity');
	await expect(bringBack(sold, {}, { lines: [] })).rejects.toThrow('Choose at least one item');
	await expect(bringBack(sold, { saleLineId: other.saleLineId })).rejects.toThrow('not on this');
	expect(await store.db.$count(stockMovement)).toBe(movements);
});

it('does not mix returns and voids', async () => {
	await store.addStock(productId, 5);
	const approval = { pin: '4321', reason: 'Mistake' };
	const returned = await sell(2);
	await bringBack(returned);
	await expect(voidSale(store.cashier, { saleId: returned.saleId, ...approval })).rejects.toThrow(
		'returned items cannot be voided'
	);
	const voided = await sell(1);
	await voidSale(store.cashier, { saleId: voided.saleId, ...approval });
	await expect(bringBack(voided)).rejects.toThrow('voided');
});
