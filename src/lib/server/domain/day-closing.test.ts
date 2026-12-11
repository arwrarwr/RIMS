import { eq } from 'drizzle-orm';
import { beforeEach, expect, it } from 'vite-plus/test';
import { auditLog, payment, qualityIssue } from '../db/schema.ts';
import { closeDay, dayTotals, listClosings, unclosedDays } from './day-closing.ts';
import { processReturn } from './returns.ts';
import { completeSale, getBill, recordFailedPayment, voidSale } from './sales.ts';
import { at, createTestStore, type TestStore, TODAY } from './testing.ts';
import { setOwnerPin } from './users.ts';

let store: TestStore;
let productId: number;
beforeEach(async () => {
	store = await createTestStore();
	productId = await store.addProduct();
	await store.addStock(productId, 50);
	await setOwnerPin(store.owner, '4321');
});

let keys = 0;
/** Sells pieces at 10500 paise each. */
async function sell(quantity: number, method: 'cash' | 'upi' | 'card', ctx = store.cashier) {
	const key = `key-${++keys}`;
	const { saleId } = await completeSale(ctx, {
		checkoutKey: key,
		lines: [{ productId, quantity }],
		shownTotal: quantity * 10_500,
		payment: method === 'cash' ? { method, tendered: 1_000_000 } : { method, gatewayReference: key }
	});
	return saleId;
}
const takeBack = async (saleId: number, refundMethod: 'cash' | 'upi', ctx = store.cashier) =>
	processReturn(ctx, {
		requestKey: `return-${++keys}`,
		saleId,
		lines: (await getBill(ctx, saleId)).lines.map((l) => ({
			saleLineId: l.id,
			quantity: 1,
			condition: 'damaged',
			reason: 'Broken'
		})),
		refundMethod,
		pin: '4321'
	});
const close = (changes: Partial<Parameters<typeof closeDay>[1]> = {}, ctx = store.owner) =>
	closeDay(ctx, {
		businessDate: TODAY,
		openingCash: 100_000,
		countedCash: 100_000,
		notes: '',
		confirmToday: true,
		...changes
	});

it('compares counted cash with opening cash, sales and refunds', async () => {
	await sell(4, 'cash');
	await voidSale(store.cashier, { saleId: await sell(1, 'cash'), pin: '4321', reason: 'Mistake' });
	const byUpi = await sell(3, 'upi');
	await takeBack(byUpi, 'cash');
	await takeBack(byUpi, 'upi');
	await sell(2, 'card');
	await recordFailedPayment(store.cashier, {
		checkoutKey: 'lost',
		method: 'card',
		status: 'failed',
		amount: 99_900,
		gatewayReference: 'lost'
	});
	expect(await dayTotals(store.owner, TODAY)).toMatchObject({
		cash: { in: 52_500, out: 21_000, net: 31_500 },
		upi: { in: 31_500, out: 10_500, net: 21_000 },
		card: { in: 21_000, out: 0, net: 21_000 },
		bills: 4,
		voided: 1
	});
	// ₹1000 + ₹315 expected, ₹15 missing.
	const closing = await close({ countedCash: 130_000, notes: 'Counted twice' });
	expect(closing).toMatchObject({
		cashIn: 52_500,
		cashOut: 21_000,
		expectedCash: 131_500,
		variance: -1_500,
		upiTotal: 21_000,
		cardTotal: 21_000
	});
	expect(
		await store.db.select().from(qualityIssue).where(eq(qualityIssue.category, 'cash_variance'))
	).toMatchObject([{ sourceId: closing.id, occurredOn: TODAY }]);
	expect(
		await store.db.select().from(auditLog).where(eq(auditLog.action, 'day.close'))
	).toMatchObject([{ entityId: String(closing.id), userId: 'owner' }]);
	expect(await listClosings(store.owner)).toMatchObject([
		{ businessDate: TODAY, variance: -1_500, closedBy: 'Asha' }
	]);
});

it('closes today only with a confirmation, which an earlier day does not need', async () => {
	await expect(close({ confirmToday: false })).rejects.toThrow(
		'stops all sales, voids and returns for the rest of the day'
	);
	expect(await listClosings(store.owner)).toEqual([]);
	await close({ confirmToday: false }, at(store.owner, '2026-12-11T06:00:00Z'));
});

it('logs no quality issue when the cash matches', async () => {
	await close();
	expect(await store.db.$count(qualityIssue)).toBe(0);
});

it('refuses sales, voids and returns once the day is closed', async () => {
	const saleId = await sell(2, 'cash');
	await close();
	await expect(sell(1, 'cash')).rejects.toThrow('already closed');
	await expect(sell(1, 'upi')).rejects.toThrow('was reversed');
	await expect(voidSale(store.cashier, { saleId, pin: '4321', reason: 'Mistake' })).rejects.toThrow(
		'already closed'
	);
	await expect(takeBack(saleId, 'cash')).rejects.toThrow('already closed');
	expect(await store.db.$count(payment, eq(payment.status, 'succeeded'))).toBe(1);
	const tomorrow = at(store.cashier, '2026-12-11T06:00:00Z');
	await takeBack(saleId, 'cash', tomorrow);
	await sell(1, 'cash', tomorrow);
});

it('closes each day once, including an earlier one, and never a future one', async () => {
	await sell(1, 'cash');
	const tomorrow = at(store.owner, '2026-12-11T06:00:00Z');
	expect(await unclosedDays(store.owner)).toEqual([]);
	expect(await unclosedDays(tomorrow)).toEqual([TODAY]);
	await expect(close({ businessDate: '2026-12-12' }, tomorrow)).rejects.toThrow('future');
	await close({}, tomorrow);
	await expect(close({}, tomorrow)).rejects.toThrow('already closed');
	expect(await unclosedDays(tomorrow)).toEqual([]);
});

it('is for the Owner only', async () => {
	await expect(close({}, store.cashier)).rejects.toThrow('Only the Owner');
	await expect(dayTotals(store.cashier, TODAY)).rejects.toThrow('Only the Owner');
	await expect(listClosings(store.cashier)).rejects.toThrow('Only the Owner');
	await expect(unclosedDays(store.cashier)).rejects.toThrow('Only the Owner');
});
