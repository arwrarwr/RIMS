import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { auditLog, qualityIssue, sale } from '../db/schema.ts';
import {
	addOpeningStock,
	cancelStockCount,
	createStockCount,
	getProductStock,
	getStockCount,
	listBatchesToCount,
	listExpired,
	listLowStock,
	listNearExpiry,
	listStock,
	listStockCounts,
	postStockCount,
	stockLedger,
	writeOff
} from './inventory.ts';
import { moveStock } from './stock.ts';
import { at, createTestStore, NOW, type TestStore, TODAY } from './testing.ts';

let store: TestStore;
let productId: number;
/** Takes stock out the way a sale does. */
const sell = (batchId: number, quantity: number, sourceId?: number) =>
	store.db.transaction((tx) =>
		moveStock(tx, store.cashier, [{ batchId, quantity: -quantity }], { type: 'sale', sourceId })
	);
beforeEach(async () => {
	store = await createTestStore();
	productId = await store.addProduct({ name: 'Bread', sku: 'BRD-1' });
});

describe('opening stock', () => {
	const opening = (values: Partial<Parameters<typeof addOpeningStock>[1]> = {}) => ({
		productId,
		quantity: 12,
		cost: 3_000,
		batchNumber: 'B1',
		expiryDate: '2026-12-31',
		...values
	});

	it('adds a batch', async () => {
		const batchId = await addOpeningStock(store.owner, opening({ batchNumber: ' B1 ' }));
		const stock = await getProductStock(store.owner, productId);
		expect(stock).toMatchObject({ name: 'Bread', saleable: 12, expired: 0 });
		expect(stock.batches).toMatchObject([
			{ id: batchId, batchNumber: 'B1', expiryDate: '2026-12-31', cost: 3_000, quantity: 12 }
		]);
	});

	it('needs an expiry date or the choice of none', async () => {
		await expect(addOpeningStock(store.owner, opening({ expiryDate: null }))).rejects.toThrow(
			'expiry date of Bread, or tick "No expiry"'
		);
		await addOpeningStock(store.owner, opening({ expiryDate: null, noExpiry: true }));
		expect((await getProductStock(store.owner, productId)).batches).toMatchObject([
			{ expiryDate: null }
		]);
	});

	it('refuses a date that has already passed, but accepts today', async () => {
		await expect(
			addOpeningStock(store.owner, opening({ expiryDate: '2026-12-09' }))
		).rejects.toThrow('already expired');
		await addOpeningStock(store.owner, opening({ expiryDate: TODAY }));
	});

	it('refuses an invalid date, an unknown product and an inactive product', async () => {
		await expect(
			addOpeningStock(store.owner, opening({ expiryDate: '2027-02-30' }))
		).rejects.toThrow('valid expiry date');
		await expect(addOpeningStock(store.owner, opening({ productId: 999 }))).rejects.toThrow(
			'Product not found'
		);
		const inactive = await store.addProduct({ active: false });
		await expect(addOpeningStock(store.owner, opening({ productId: inactive }))).rejects.toThrow(
			'inactive'
		);
	});
});

describe('stock list', () => {
	it('keeps saleable and expired quantity apart and includes products without stock', async () => {
		await store.addStock(productId, 5, { expiryDate: '2026-12-09' });
		await store.addStock(productId, 3, { expiryDate: TODAY });
		await store.addStock(productId, 2);
		await store.addProduct({ name: 'Milk' });
		expect(await listStock(store.owner)).toMatchObject([
			{ name: 'Bread', saleable: 5, expired: 5 },
			{ name: 'Milk', saleable: 0, expired: 0 }
		]);
	});

	it('shows an inactive product only while it still has stock', async () => {
		await store.addProduct({ name: 'Gone', active: false });
		const leftover = await store.addProduct({ name: 'Leftover', active: false });
		await store.addStock(leftover, 1);
		expect((await listStock(store.owner)).map((p) => p.name)).toEqual(['Bread', 'Leftover']);
	});

	it('finds products by part of the name or SKU', async () => {
		await store.addProduct({ name: 'Milk 100%' });
		expect((await listStock(store.owner, 'brd')).map((p) => p.name)).toEqual(['Bread']);
		expect((await listStock(store.owner, '0%')).map((p) => p.name)).toEqual(['Milk 100%']);
	});
});

describe('alerts', () => {
	it('lists active products whose saleable stock is at or below the reorder level', async () => {
		const low = await store.addProduct({ name: 'At level', reorderLevel: 5 });
		await store.addStock(low, 5);
		await store.addStock(low, 50, { expiryDate: '2026-12-09' });
		const enough = await store.addProduct({ name: 'Enough', reorderLevel: 5 });
		await store.addStock(enough, 6);
		await store.addProduct({ name: 'Never stocked', reorderLevel: 5 });
		const inactive = await store.addProduct({ name: 'Off', reorderLevel: 5, active: false });
		await store.addStock(inactive, 1);
		await store.addStock(productId, 1);
		expect((await listLowStock(store.owner)).map((p) => p.name)).toEqual([
			'At level',
			'Never stocked'
		]);
	});

	it('separates near-expiry batches from expired ones', async () => {
		await store.addStock(productId, 1, { batchNumber: 'expired', expiryDate: '2026-12-09' });
		await store.addStock(productId, 1, { batchNumber: 'day 31', expiryDate: '2027-01-10' });
		await store.addStock(productId, 1, { batchNumber: 'day 30', expiryDate: '2027-01-09' });
		await store.addStock(productId, 1, { batchNumber: 'today', expiryDate: TODAY });
		await store.addStock(productId, 1, { batchNumber: 'undated' });
		const numbers = (rows: { batchNumber: string }[]) => rows.map((r) => r.batchNumber);
		expect(numbers(await listNearExpiry(store.owner))).toEqual(['today', 'day 30']);
		expect(numbers(await listNearExpiry(store.owner, 31))).toEqual(['today', 'day 30', 'day 31']);
		expect(numbers(await listExpired(store.owner))).toEqual(['expired']);
	});
});

describe('write-off', () => {
	it('removes stock, explains it in the ledger and audits it', async () => {
		const batchId = await store.addStock(productId, 10, { batchNumber: 'B7' });
		const later = at(store.owner, '2026-12-11T06:00:00Z');
		await writeOff(later, { batchId, quantity: 4, reason: ' Torn packs ' });
		expect(await getProductStock(store.owner, productId)).toMatchObject({ saleable: 6 });
		const { movements } = await stockLedger(store.owner, productId);
		expect(movements).toMatchObject([
			{
				type: 'write_off',
				quantity: -4,
				reason: 'Torn packs',
				batchNumber: 'B7',
				userName: 'Asha',
				createdAt: later.now
			},
			{ type: 'opening', quantity: 10 }
		]);
		expect(await store.db.select().from(auditLog)).toMatchObject([
			{
				action: 'stock.write_off',
				entityId: String(batchId),
				summary: 'Wrote off 4 pc of Bread (batch B7)',
				reason: 'Torn packs'
			}
		]);
	});

	it('needs a reason, a positive quantity and enough stock', async () => {
		const batchId = await store.addStock(productId, 10);
		const attempt = (quantity: number, reason: string) =>
			writeOff(store.owner, { batchId, quantity, reason });
		await expect(attempt(1, ' ')).rejects.toThrow('reason');
		await expect(attempt(-1, 'Torn')).rejects.toThrow('more than zero');
		await expect(attempt(11, 'Torn')).rejects.toThrow('Not enough stock');
		expect(await getProductStock(store.owner, productId)).toMatchObject({ saleable: 10 });
		expect(await store.db.$count(auditLog)).toBe(0);
	});
});

describe('ledger', () => {
	it('is split into pages, newest first', async () => {
		const batchId = await store.addStock(productId, 100);
		for (let i = 1; i <= 25; i++) {
			await writeOff(store.owner, { batchId, quantity: 1, reason: `No. ${i}` });
		}
		const first = await stockLedger(store.owner, productId);
		expect(first).toMatchObject({ page: 1, pages: 2 });
		expect(first.movements).toHaveLength(25);
		expect(first.movements[0].reason).toBe('No. 25');
		const last = await stockLedger(store.owner, productId, 99);
		expect(last.page).toBe(2);
		expect(last.movements.map((m) => m.type)).toEqual(['opening']);
	});

	it('names the bill behind a sale', async () => {
		const batchId = await store.addStock(productId, 5);
		await store.db.insert(sale).values({
			id: 7,
			invoiceNumber: '26-27/00042',
			checkoutKey: 'k',
			status: 'completed',
			businessDate: TODAY,
			discount: 0,
			taxable: 0,
			cgst: 0,
			sgst: 0,
			total: 0,
			cashierId: 'cashier',
			createdAt: NOW
		});
		await sell(batchId, 1, 7);
		const { movements } = await stockLedger(store.owner, productId);
		expect(movements.map((m) => [m.type, m.document])).toEqual([
			['sale', '26-27/00042'],
			['opening', null]
		]);
	});
});

describe('stock count', () => {
	let batchId: number;
	beforeEach(async () => {
		batchId = await store.addStock(productId, 10);
	});
	const count = (countedQuantity: number) =>
		createStockCount(store.owner, { lines: [{ batchId, countedQuantity }] });
	const issues = () => store.db.select().from(qualityIssue);

	it('saves a draft with the system quantity and leaves stock alone', async () => {
		const id = await count(8);
		expect(await getStockCount(store.owner, id)).toMatchObject({
			status: 'draft',
			countDate: TODAY,
			lines: [
				{ batchId, productName: 'Bread', systemQuantity: 10, countedQuantity: 8, difference: -2 }
			]
		});
		expect(await getProductStock(store.owner, productId)).toMatchObject({ saleable: 10 });
		expect(await listStockCounts(store.owner)).toMatchObject([
			{ id, status: 'draft', lineCount: 1, differenceCount: 1, createdByName: 'Asha' }
		]);
	});

	it('posts the difference, so a sale made after counting stays correct', async () => {
		const id = await count(8);
		await sell(batchId, 3);
		const later = at(store.owner, '2026-12-11T06:00:00Z');
		await postStockCount(later, id, new Map([[batchId, 'Theft suspected']]));
		expect(await getProductStock(store.owner, productId)).toMatchObject({ saleable: 5 });
		const { movements } = await stockLedger(store.owner, productId);
		expect(movements[0]).toMatchObject({
			type: 'count_adjustment',
			quantity: -2,
			reason: 'Theft suspected',
			sourceId: id
		});
		expect(await getStockCount(store.owner, id)).toMatchObject({
			status: 'posted',
			postedAt: later.now,
			lines: [{ reason: 'Theft suspected' }]
		});
		expect(await store.db.select().from(auditLog)).toMatchObject([
			{ action: 'stock.count_post', entityId: String(id), userId: 'owner' }
		]);
	});

	it('records one quality issue per count, dated on the day of the count', async () => {
		const other = await store.addStock(productId, 4);
		const id = await createStockCount(store.owner, {
			lines: [
				{ batchId, countedQuantity: 9 },
				{ batchId: other, countedQuantity: 6 }
			]
		});
		expect(await issues()).toEqual([]);
		await postStockCount(
			at(store.owner, '2026-12-11T06:00:00Z'),
			id,
			new Map([
				[batchId, 'Missing'],
				[other, 'Found']
			])
		);
		expect(await issues()).toMatchObject([
			{ category: 'stock_variance', sourceId: id, occurredOn: TODAY }
		]);
		expect(await getProductStock(store.owner, productId)).toMatchObject({ saleable: 15 });
	});

	it('posts a matching count without a reason, movement or quality issue', async () => {
		const id = await count(10);
		await postStockCount(store.owner, id);
		expect(await getStockCount(store.owner, id)).toMatchObject({ status: 'posted' });
		expect(await issues()).toEqual([]);
		expect((await stockLedger(store.owner, productId)).movements).toHaveLength(1);
	});

	it('needs a reason for every difference and changes nothing without one', async () => {
		const other = await store.addStock(productId, 4);
		const id = await createStockCount(store.owner, {
			lines: [
				{ batchId, countedQuantity: 9 },
				{ batchId: other, countedQuantity: 3 }
			]
		});
		await expect(
			postStockCount(
				store.owner,
				id,
				new Map([
					[batchId, 'Missing'],
					[other, ' ']
				])
			)
		).rejects.toThrow('reason');
		expect(await getStockCount(store.owner, id)).toMatchObject({ status: 'draft' });
		expect(await getProductStock(store.owner, productId)).toMatchObject({ saleable: 14 });
	});

	it('cannot be posted twice or after it was cancelled', async () => {
		const posted = await count(9);
		const reasons = new Map([[batchId, 'Missing']]);
		await postStockCount(store.owner, posted, reasons);
		await expect(postStockCount(store.owner, posted, reasons)).rejects.toThrow('already posted');
		await expect(cancelStockCount(store.owner, posted)).rejects.toThrow('already posted');
		const cancelled = await count(1);
		await cancelStockCount(store.owner, cancelled);
		await expect(postStockCount(store.owner, cancelled, reasons)).rejects.toThrow(
			'already cancelled'
		);
		expect(await getProductStock(store.owner, productId)).toMatchObject({ saleable: 9 });
	});

	it('refuses to push stock below zero when the missing goods were sold meanwhile', async () => {
		const id = await count(1);
		await sell(batchId, 3);
		await expect(postStockCount(store.owner, id, new Map([[batchId, 'Missing']]))).rejects.toThrow(
			'Bread'
		);
		expect(await getStockCount(store.owner, id)).toMatchObject({ status: 'draft' });
	});

	it('refuses empty counts, repeated or unknown batches and negative quantities', async () => {
		const create = (...lines: [number, number][]) =>
			createStockCount(store.owner, {
				lines: lines.map(([batchId, countedQuantity]) => ({ batchId, countedQuantity }))
			});
		await expect(create()).rejects.toThrow('at least one');
		await expect(create([batchId, 1], [batchId, 2])).rejects.toThrow('twice');
		await expect(create([999, 1])).rejects.toThrow('Batch not found');
		await expect(create([batchId, -1])).rejects.toThrow('zero or more');
		expect(await listStockCounts(store.owner)).toEqual([]);
	});

	it('offers batches with stock, expired ones included, and sold-out ones on request', async () => {
		const expired = await store.addStock(productId, 1, { expiryDate: '2026-12-01' });
		const soldOut = await store.addStock(productId, 1);
		await sell(soldOut, 1);
		const ids = (rows: { id: number }[]) => rows.map((r) => r.id).sort((a, b) => a - b);
		expect(ids(await listBatchesToCount(store.owner))).toEqual([batchId, expired]);
		expect(ids(await listBatchesToCount(store.owner, { includeSoldOut: true }))).toEqual([
			batchId,
			expired,
			soldOut
		]);
	});
});

it('keeps Cashiers out of inventory', async () => {
	const batchId = await store.addStock(productId, 5);
	const id = await createStockCount(store.owner, { lines: [{ batchId, countedQuantity: 5 }] });
	const c = store.cashier;
	for (const run of [
		() => listStock(c),
		() => getProductStock(c, productId),
		() => stockLedger(c, productId),
		() => addOpeningStock(c, { productId, quantity: 1, cost: 1 }),
		() => writeOff(c, { batchId, quantity: 1, reason: 'x' }),
		() => listLowStock(c),
		() => listNearExpiry(c),
		() => listExpired(c),
		() => listBatchesToCount(c),
		() => listStockCounts(c),
		() => getStockCount(c, id),
		() => createStockCount(c, { lines: [{ batchId, countedQuantity: 5 }] }),
		() => postStockCount(c, id),
		() => cancelStockCount(c, id)
	]) {
		await expect(run()).rejects.toThrow('Only the Owner');
	}
});
