import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { auditLog, batch, qualityIssue, stockMovement } from '../db/schema.ts';
import {
	cancelPurchaseOrder,
	closeShortOrder,
	createPurchaseOrder,
	createSupplier,
	getPurchaseOrder,
	getSupplier,
	listPurchaseOrders,
	listSuppliers,
	markPurchaseOrderSent,
	type PurchaseOrderInput,
	receiveGoods,
	updatePurchaseOrder,
	updateSupplier
} from './purchasing.ts';
import { availableStock } from './stock.ts';
import { at, createTestStore, type TestStore, TODAY } from './testing.ts';

let store: TestStore;
let milk: number;
let rice: number;
beforeEach(async () => {
	store = await createTestStore();
	milk = await store.addProduct({ name: 'Milk' });
	rice = await store.addProduct({ name: 'Loose Rice', unit: 'weight' });
});

/** 10 pieces of milk at ₹50 and 2.5 kg of rice at ₹40/kg. */
const order = () => ({
	supplierId: 1,
	expectedDate: '2026-12-12',
	notes: '',
	lines: [
		{ productId: milk, quantity: 10, cost: 5_000 },
		{ productId: rice, quantity: 2_500, cost: 4_000 }
	]
});

const supplier = {
	name: 'Amrit Dairy',
	contactName: 'Vijay',
	phone: '98200 00000',
	email: '',
	address: 'Pune',
	gstin: '27abcde1234f1z5',
	active: true
};

describe('suppliers', () => {
	it('keeps contact details and a checked GSTIN', async () => {
		const id = await createSupplier(store.owner, supplier);
		expect(await getSupplier(store.owner, id)).toMatchObject({
			...supplier,
			gstin: '27ABCDE1234F1Z5'
		});
		await expect(
			createSupplier(store.owner, { ...supplier, name: 'B', gstin: 'x' })
		).rejects.toThrow('GSTIN');
		await expect(createSupplier(store.owner, { ...supplier, email: 'x' })).rejects.toThrow('email');
		await expect(createSupplier(store.cashier, supplier)).rejects.toThrow('Only the Owner');
	});

	it('refuses two suppliers with one name', async () => {
		const id = await createSupplier(store.owner, supplier);
		await expect(createSupplier(store.owner, { ...supplier, name: 'amrit dairy' })).rejects.toThrow(
			'already exists'
		);
		await updateSupplier(store.owner, id, { ...supplier, phone: '1' });
		expect((await listSuppliers(store.owner)).map((s) => s.phone)).toEqual(['1', '']);
	});

	it('takes no new orders once deactivated', async () => {
		const id = await createSupplier(store.owner, { ...supplier, active: false });
		await expect(createPurchaseOrder(store.owner, { ...order(), supplierId: id })).rejects.toThrow(
			'supplier'
		);
	});
});

describe('purchase orders', () => {
	it('records a draft with numbered series and total', async () => {
		const id = await createPurchaseOrder(store.owner, order());
		expect(await getPurchaseOrder(store.owner, id)).toMatchObject({
			poNumber: 'PO/26-27/0001',
			status: 'draft',
			orderDate: TODAY,
			expectedDate: '2026-12-12',
			supplier: { name: 'Test Supplier' },
			total: 60_000,
			lines: [
				{ name: 'Milk', quantity: 10, amount: 50_000, accepted: 0, rejected: 0, outstanding: 10 },
				{ name: 'Loose Rice', quantity: 2_500, amount: 10_000, outstanding: 2_500 }
			]
		});
	});

	it('refuses an order that makes no sense', async () => {
		const line = order().lines[0];
		const refused: [Partial<PurchaseOrderInput>, string][] = [
			[{ lines: [] }, 'at least one product'],
			[{ lines: [line, line] }, 'more than once'],
			[{ lines: [{ ...line, quantity: 0 }] }, 'quantity'],
			[{ lines: [{ ...line, cost: -1 }] }, 'cost'],
			[{ lines: [{ ...line, productId: 99 }] }, 'active product'],
			[{ expectedDate: '2026-12-09' }, 'expected delivery date'],
			[{ expectedDate: '2026-02-30' }, 'expected delivery date']
		];
		for (const [change, message] of refused) {
			const input = { ...order(), ...change };
			await expect(createPurchaseOrder(store.owner, input)).rejects.toThrow(message);
		}
		await expect(createPurchaseOrder(store.cashier, order())).rejects.toThrow('Only the Owner');
	});

	it('warns when an open order covers the same supplier and product, unless confirmed', async () => {
		const first = await createPurchaseOrder(store.owner, order());
		const again = { ...order(), lines: [order().lines[0]] };
		await expect(createPurchaseOrder(store.owner, again)).rejects.toThrow('PO/26-27/0001 (Milk)');

		const otherSupplier = await createSupplier(store.owner, supplier);
		await createPurchaseOrder(store.owner, { ...again, supplierId: otherSupplier });

		await createPurchaseOrder(store.owner, again, { allowDuplicate: true });
		expect(await store.db.select().from(auditLog)).toMatchObject([
			{ action: 'purchase_order.duplicate' }
		]);

		await cancelPurchaseOrder(store.owner, first, 'Ordered twice');
		const riceOnly = { ...order(), lines: [order().lines[1]] };
		expect(await createPurchaseOrder(store.owner, riceOnly)).toBeGreaterThan(0);
	});

	it('can be changed only while it is a draft', async () => {
		const id = await createPurchaseOrder(store.owner, order());
		const changed = { ...order(), lines: [{ productId: milk, quantity: 4, cost: 5_000 }] };
		await updatePurchaseOrder(store.owner, id, changed);
		expect(await getPurchaseOrder(store.owner, id)).toMatchObject({
			poNumber: 'PO/26-27/0001',
			total: 20_000
		});
		await markPurchaseOrderSent(store.owner, id);
		expect((await getPurchaseOrder(store.owner, id)).status).toBe('sent');
		await expect(updatePurchaseOrder(store.owner, id, changed)).rejects.toThrow('draft');
		await expect(markPurchaseOrderSent(store.owner, id)).rejects.toThrow('draft');
	});

	it('is not sent with a delivery date that has passed', async () => {
		const id = await createPurchaseOrder(store.owner, order());
		await expect(
			markPurchaseOrderSent(at(store.owner, '2026-12-13T06:00:00Z'), id)
		).rejects.toThrow('expected delivery date');
	});

	it('needs a reason to cancel', async () => {
		const id = await createPurchaseOrder(store.owner, order());
		await expect(cancelPurchaseOrder(store.owner, id, ' ')).rejects.toThrow('reason');
		await cancelPurchaseOrder(store.owner, id, 'Wrong supplier');
		expect((await getPurchaseOrder(store.owner, id)).status).toBe('cancelled');
		expect(await store.db.select().from(auditLog)).toMatchObject([
			{ action: 'purchase_order.cancel', reason: 'Wrong supplier' }
		]);
		await expect(cancelPurchaseOrder(store.owner, id, 'Again')).rejects.toThrow('cancelled');
	});

	it('lists orders by status and flags late ones', async () => {
		const id = await createPurchaseOrder(store.owner, order());
		const list = async (day: string) =>
			(await listPurchaseOrders(at(store.owner, `${day}T06:00:00Z`))).map((o) => o.late);
		expect(await list('2026-12-13')).toEqual([false]);
		await markPurchaseOrderSent(store.owner, id);
		expect(await list('2026-12-12')).toEqual([false]);
		expect(await list('2026-12-13')).toEqual([true]);
		expect(await listPurchaseOrders(store.owner, { status: 'draft' })).toEqual([]);
		expect(await listPurchaseOrders(store.owner, { status: 'sent' })).toMatchObject([
			{ id, supplier: 'Test Supplier', total: 60_000 }
		]);
	});
});

describe('goods receipts', () => {
	let orderId: number;
	let milkLine: number;
	let riceLine: number;
	beforeEach(async () => {
		orderId = await createPurchaseOrder(store.owner, order());
		await markPurchaseOrderSent(store.owner, orderId);
		[milkLine, riceLine] = (await getPurchaseOrder(store.owner, orderId)).lines.map((l) => l.id);
	});

	const line = (orderLineId: number, accepted: number, rejected = 0, rejectReason = '') => ({
		orderLineId,
		accepted,
		rejected,
		rejectReason,
		batchNumber: '',
		expiryDate: null as string | null,
		noExpiry: true
	});
	let keys = 0;
	const receive = (
		lines: ReturnType<typeof line>[],
		ctx = store.owner,
		requestKey = `receipt-${++keys}`
	) => receiveGoods(ctx, { requestKey, purchaseOrderId: orderId, notes: '', lines });
	const status = async () => (await getPurchaseOrder(store.owner, orderId)).status;
	const stock = async (productId: number) =>
		(await availableStock(store.db, store.owner)).get(productId) ?? 0;

	it('adds only accepted goods to stock, with their batch, expiry and cost', async () => {
		const id = await receive([
			{ ...line(milkLine, 8, 2, 'Leaking'), batchNumber: 'M1', expiryDate: '2026-12-15' }
		]);
		expect(await stock(milk)).toBe(8);
		expect(await store.db.select().from(batch)).toMatchObject([
			{ productId: milk, batchNumber: 'M1', expiryDate: '2026-12-15', cost: 5_000 }
		]);
		expect(await store.db.select().from(stockMovement)).toMatchObject([
			{ type: 'receipt', sourceId: id, quantity: 8 }
		]);
		expect(await getPurchaseOrder(store.owner, orderId)).toMatchObject({
			status: 'partially_received',
			lines: [{ accepted: 8, rejected: 2, outstanding: 2 }, { accepted: 0 }],
			receipts: [
				{
					grnNumber: 'GRN/26-27/0001',
					receivedDate: TODAY,
					lines: [{ name: 'Milk', accepted: 8, rejected: 2, rejectReason: 'Leaking' }]
				}
			]
		});
	});

	it('saves a repeated request once, even at the same moment or after the order is complete', async () => {
		const again = () =>
			receive([line(milkLine, 10), line(riceLine, 2_500)], store.owner, 'clicked-twice');
		const [first, second] = await Promise.all([again(), again()]);
		expect(second).toBe(first);
		expect(await again()).toBe(first);
		expect(await stock(milk)).toBe(10);
		await expect(receive([line(milkLine, 1)], store.owner, '')).rejects.toThrow('request key');
	});

	it('is fully received once every line is accepted in full, over several deliveries', async () => {
		await receive([line(milkLine, 8, 2, 'Leaking'), line(riceLine, 2_500)]);
		expect(await status()).toBe('partially_received');
		await receive([line(milkLine, 2), line(riceLine, 0)]);
		expect(await status()).toBe('received');
		await expect(receive([line(milkLine, 1)])).rejects.toThrow('received');
	});

	it('accepts an excess delivery and one product in two batches', async () => {
		await receive([
			{ ...line(milkLine, 6), batchNumber: 'A', expiryDate: '2026-12-15' },
			{ ...line(milkLine, 6), batchNumber: 'B', expiryDate: '2026-12-18' },
			line(riceLine, 2_500)
		]);
		expect(await stock(milk)).toBe(12);
		expect(await status()).toBe('received');
	});

	it('records one quality issue per receipt with rejected goods', async () => {
		await receive([line(milkLine, 1)]);
		const id = await receive([line(milkLine, 0, 3, 'Leaking'), line(riceLine, 0, 500, 'Wet')]);
		expect(await store.db.select().from(qualityIssue)).toMatchObject([
			{
				category: 'goods_rejected',
				sourceId: id,
				occurredOn: TODAY,
				description:
					'GRN/26-27/0002 from Test Supplier: rejected 3 pc Milk (Leaking), 0.500 kg Loose Rice (Wet)'
			}
		]);
		expect(await stock(milk)).toBe(1);
	});

	it('refuses a bad receipt completely', async () => {
		const good = line(riceLine, 2_500);
		const refused = [
			[[good, line(milkLine, 8, 2, ' ')], 'reason'],
			[[good, { ...line(milkLine, 8), expiryDate: '2026-12-09' }], 'Milk has already expired'],
			[[good, { ...line(milkLine, 8), expiryDate: '2026-13-01' }], 'expiry date'],
			[[good, { ...line(milkLine, 8), noExpiry: false }], 'expiry date of Milk, or tick'],
			[[good, line(milkLine, -1)], 'zero or more'],
			[[good, line(999, 1)], 'not on this order'],
			[[line(milkLine, 0)], 'at least one']
		] as const;
		for (const [lines, message] of refused) {
			await expect(receive([...lines])).rejects.toThrow(message);
		}
		await expect(receive([good], store.cashier)).rejects.toThrow('Only the Owner');
		expect([await stock(rice), await store.db.$count(qualityIssue), await status()]).toEqual([
			0,
			0,
			'sent'
		]);
	});

	it('accepts goods on their last day, but can only reject expired ones', async () => {
		await receive([{ ...line(milkLine, 1), expiryDate: TODAY }]);
		await receive([{ ...line(milkLine, 0, 9, 'Expired'), expiryDate: '2026-12-01' }]);
		expect(await stock(milk)).toBe(1);
	});

	it('needs the order to be sent first', async () => {
		const draft = await createPurchaseOrder(store.owner, order(), { allowDuplicate: true });
		await expect(
			receiveGoods(store.owner, {
				requestKey: 'draft',
				purchaseOrderId: draft,
				notes: '',
				lines: [line(milkLine, 1)]
			})
		).rejects.toThrow('sent');
	});

	it('can be closed short with a reason, but not cancelled', async () => {
		await expect(closeShortOrder(store.owner, orderId, 'Late')).rejects.toThrow('partially');
		await receive([line(milkLine, 8)]);
		await expect(cancelPurchaseOrder(store.owner, orderId, 'Late')).rejects.toThrow(
			'draft or sent'
		);
		await expect(closeShortOrder(store.owner, orderId, '')).rejects.toThrow('reason');
		await closeShortOrder(store.owner, orderId, 'Supplier is out of rice');
		expect(await status()).toBe('received');
		expect(await store.db.select().from(auditLog)).toMatchObject([
			{ action: 'purchase_order.close_short', reason: 'Supplier is out of rice' }
		]);
	});

	it('stops warning about products that have arrived', async () => {
		await receive([line(milkLine, 10)]);
		const milkOnly = { ...order(), lines: [order().lines[0]] };
		expect(await createPurchaseOrder(store.owner, milkOnly)).toBeGreaterThan(0);
	});

	it('records past deliveries on their own date', async () => {
		await receive([line(milkLine, 8, 1, 'Torn')], at(store.owner, '2026-12-11T20:00:00Z'));
		const { receipts } = await getPurchaseOrder(store.owner, orderId);
		expect(receipts[0].receivedDate).toBe('2026-12-12');
	});
});
