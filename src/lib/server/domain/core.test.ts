import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { dateInIndia, financialYear, isCalendarDate } from '#lib/dates.ts';
import { lineAmount, parseQuantity, parseRupees, splitGst } from '#lib/money.ts';
import { auditLog, batch, stockMovement } from '../db/schema.ts';
import { availableStock, moveStock, readShelf } from './stock.ts';
import { at, createTestStore, type TestStore, TODAY } from './testing.ts';
import {
	approveWithPin,
	createCashier,
	listUsers,
	saveStoreSettings,
	setCashierActive,
	setOwnerPin
} from './users.ts';

let store: TestStore;
beforeEach(async () => {
	store = await createTestStore();
});

describe('money', () => {
	it('splits GST out of an inclusive price', () => {
		expect(splitGst(10_500, 500)).toEqual({ taxable: 10_000, cgst: 250, sgst: 250 });
		expect(splitGst(9_900, 0)).toEqual({ taxable: 9_900, cgst: 0, sgst: 0 });
	});

	it('keeps CGST and SGST equal and loses no paise', () => {
		const broken = Array.from({ length: 3_000 }, (_, amount) => amount).filter((amount) => {
			const { taxable, cgst, sgst } = splitGst(amount, 1800);
			return cgst !== sgst || taxable + cgst + sgst !== amount;
		});
		expect(broken).toEqual([]);
	});

	it('prices loose goods by weight', () => {
		expect(lineAmount('weight', 1_250, 6_000)).toBe(7_500);
		expect(lineAmount('piece', 3, 6_000)).toBe(18_000);
	});

	it('parses typed amounts exactly', () => {
		expect(parseRupees('19.9')).toBe(1_990);
		expect(parseRupees('1.005')).toBeNull();
		expect(parseRupees('-5')).toBeNull();
		expect(parseQuantity('1.25', 'weight')).toBe(1_250);
		expect(parseQuantity('3', 'piece')).toBe(3);
		expect(parseQuantity('1.5', 'piece')).toBeNull();
	});
});

describe('dates', () => {
	it('uses the Indian calendar day and financial year', () => {
		expect(dateInIndia(new Date('2026-12-09T19:00:00Z'))).toBe('2026-12-10');
		expect(financialYear('2027-03-31')).toBe('26-27');
		expect(financialYear('2027-04-01')).toBe('27-28');
		expect(isCalendarDate('2027-02-30')).toBe(false);
	});
});

describe('stock', () => {
	let productId: number;
	beforeEach(async () => {
		productId = await store.addProduct();
	});

	it('chooses the earliest expiry first and undated batches last', async () => {
		const undated = await store.addStock(productId, 5);
		const later = await store.addStock(productId, 5, { expiryDate: '2027-01-31' });
		const sooner = await store.addStock(productId, 5, { expiryDate: '2026-12-20' });
		const shelf = await readShelf(store.db, store.owner, [productId]);
		const chosen = shelf.take(productId, 12);
		expect(chosen?.map((c) => [c.batchId, c.quantity])).toEqual([
			[sooner, 5],
			[later, 5],
			[undated, 2]
		]);
		expect(shelf.take(productId, 3)?.map((c) => [c.batchId, c.quantity])).toEqual([[undated, 3]]);
	});

	it('does not offer expired stock, but sells on the expiry day itself', async () => {
		await store.addStock(productId, 5, { expiryDate: '2026-12-09' });
		await store.addStock(productId, 2, { expiryDate: TODAY });
		expect((await availableStock(store.db, store.owner)).get(productId)).toBe(2);
		expect((await readShelf(store.db, store.owner, [productId])).take(productId, 3)).toBeNull();
	});

	it('refuses to go below zero and leaves the ledger untouched', async () => {
		const batchId = await store.addStock(productId, 5);
		await expect(
			store.db.transaction((tx) =>
				moveStock(tx, store.owner, [{ batchId, quantity: -6 }], { type: 'write_off' })
			)
		).rejects.toThrow('Not enough stock');
		const [row] = await store.db.select().from(batch).where(eq(batch.id, batchId));
		expect(row.remainingQuantity).toBe(5);
		expect(await store.db.$count(stockMovement)).toBe(1);
	});
});

describe('access', () => {
	it('lets only the Owner manage accounts and settings', async () => {
		const input = { name: 'Meena', email: 'meena@test.local', password: 'long-enough' };
		await expect(createCashier(store.cashier, input)).rejects.toThrow('Only the Owner');
		await expect(
			saveStoreSettings(store.cashier, { name: 'X', address: 'Y', phone: '', gstin: '' })
		).rejects.toThrow('Only the Owner');
		await createCashier(store.owner, input);
		await expect(createCashier(store.owner, input)).rejects.toThrow('already exists');
	});

	it('refuses to deactivate an Owner', async () => {
		await expect(setCashierActive(store.owner, 'owner', false)).rejects.toThrow('not found');
	});

	it('approves with the right PIN and locks after five wrong ones', async () => {
		await setOwnerPin(store.owner, '4321');
		expect(await approveWithPin(store.cashier, '4321')).toBe('owner');
		for (let i = 0; i < 5; i++) {
			await expect(approveWithPin(store.cashier, '0000')).rejects.toThrow('Wrong Owner PIN');
		}
		await expect(approveWithPin(store.cashier, '4321')).rejects.toThrow('Too many wrong PINs');
		expect(await approveWithPin(at(store.cashier, '2026-12-10T06:06:00Z'), '4321')).toBe('owner');
	});

	/** Tries PINs at the same moment and returns each answer. */
	const guess = async (...pins: string[]) =>
		(await Promise.allSettled(pins.map((pin) => approveWithPin(store.cashier, pin)))).map((r) =>
			r.status === 'fulfilled' ? r.value : (r.reason as Error).message
		);
	const pinAudit = async () =>
		(await store.db.select().from(auditLog))
			.map((entry) => entry.action)
			.filter((action) => action.startsWith('user.pin_'));

	it('checks at most five PINs when many arrive at once, and audits them', async () => {
		await setOwnerPin(store.owner, '4321');
		const answers = await guess(...Array<string>(12).fill('0000'), '4321');
		expect(answers.filter((a) => a.startsWith('Wrong Owner PIN'))).toHaveLength(5);
		expect(answers.filter((a) => a.startsWith('Too many wrong PINs'))).toHaveLength(8);
		expect(await guess('4321')).toEqual([expect.stringContaining('Too many')]);
		expect((await pinAudit()).sort()).toEqual([
			...Array<string>(5).fill('user.pin_failed'),
			'user.pin_locked'
		]);
	});

	it('keeps a lock when a right PIN from before it is checked later', async () => {
		await setOwnerPin(store.owner, '4321');
		expect((await guess('4321', '1', '2', '3', '4'))[0]).toBe('owner');
		expect(await guess('4321')).toEqual([expect.stringContaining('Too many')]);
	});

	it('starts counting again after a right PIN, even a fifth one, and after a lock', async () => {
		await setOwnerPin(store.owner, '4321');
		for (const pin of ['1', '2', '3', '4', '4321', '1', '2', '3', '4']) await guess(pin);
		expect(await guess('4321')).toEqual(['owner']);
		for (const pin of ['1', '2', '3', '4', '5']) await guess(pin);
		expect(await guess('4321')).toEqual([expect.stringContaining('Too many')]);
		const later = at(store.cashier, '2026-12-10T06:05:00Z');
		await expect(approveWithPin(later, '1')).rejects.toThrow('Wrong Owner PIN');
		expect(await approveWithPin(later, '4321')).toBe('owner');
	});

	it('creates no account without its audit entry', async () => {
		await store.db.run(
			sql`create trigger broken before insert on audit_log begin select raise(abort, 'broken'); end`
		);
		const input = { name: 'Meena', email: 'meena@test.local', password: 'long-enough' };
		await expect(createCashier(store.owner, input)).rejects.toThrow();
		expect(await listUsers(store.owner)).toHaveLength(2);
	});
});
