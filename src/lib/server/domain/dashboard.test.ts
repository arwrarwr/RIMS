import { beforeEach, describe, expect, it } from 'vite-plus/test';
import type { Context } from './context.ts';
import { dashboardGraphs } from './dashboard.ts';
import { completeSale, voidSale } from './sales.ts';
import { at, createTestStore, type TestStore } from './testing.ts';
import { setOwnerPin } from './users.ts';

const RANGE = { from: '2026-12-01', to: '2026-12-10' };

let store: TestStore;
let productId: number;
beforeEach(async () => {
	store = await createTestStore();
	productId = await store.addProduct();
	await store.addStock(productId, 50);
});

/** Sells pieces at ₹105 each. */
async function sell(ctx: Context, quantity: number, method: 'cash' | 'upi' = 'cash') {
	const shownTotal = quantity * 10_500;
	const { saleId } = await completeSale(ctx, {
		checkoutKey: crypto.randomUUID(),
		lines: [{ productId, quantity }],
		shownTotal,
		payment:
			method === 'cash'
				? { method, tendered: shownTotal }
				: { method, gatewayReference: crypto.randomUUID() }
	});
	return saleId;
}

describe('dashboard graphs', () => {
	it('is for the Owner only', async () => {
		await expect(dashboardGraphs(store.cashier, RANGE)).rejects.toThrow('Only the Owner');
	});

	it('draws every finished day from the first sale, and counts today only in the totals', async () => {
		await sell(at(store.cashier, '2026-12-07T06:00:00Z'), 2);
		await sell(at(store.cashier, '2026-12-09T06:00:00Z'), 1);
		await sell(store.cashier, 3);
		const graphs = await dashboardGraphs(store.owner, RANGE);
		expect(graphs.days).toEqual([
			{ date: '2026-12-07', sales: 21_000, bills: 1 },
			{ date: '2026-12-08', sales: 0, bills: 0 },
			{ date: '2026-12-09', sales: 10_500, bills: 1 }
		]);
		expect(graphs).toMatchObject({ sales: 63_000, bills: 3, averageBill: 21_000 });
	});

	it('counts bills per payment method without voided ones', async () => {
		await setOwnerPin(store.owner, '4321');
		await sell(store.cashier, 1);
		await sell(store.cashier, 1, 'upi');
		await sell(store.cashier, 1, 'upi');
		const saleId = await sell(store.cashier, 1);
		await voidSale(store.cashier, { saleId, pin: '4321', reason: 'Wrong item' });
		expect((await dashboardGraphs(store.owner, RANGE)).methods).toEqual([
			{ method: 'cash', bills: 1 },
			{ method: 'upi', bills: 2 },
			{ method: 'card', bills: 0 }
		]);
	});

	it('is empty without sales', async () => {
		expect(await dashboardGraphs(store.owner, RANGE)).toMatchObject({
			sales: 0,
			averageBill: null,
			marginRate: null,
			days: [],
			categories: [],
			issues: [],
			suppliers: []
		});
	});
});
