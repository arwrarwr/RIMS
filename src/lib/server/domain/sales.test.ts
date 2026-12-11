import { asc, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import {
	auditLog,
	batch,
	payment,
	product,
	qualityIssue,
	sale,
	saleLineBatch,
	stockMovement
} from '../db/schema.ts';
import type { Context } from './context.ts';
import {
	checkCheckout,
	type CheckoutInput,
	completeSale,
	findForTill,
	getBill,
	recordFailedPayment,
	searchBills,
	voidSale
} from './sales.ts';
import { availableStock } from './stock.ts';
import { at, createTestStore, type TestStore, TODAY } from './testing.ts';
import { setOwnerPin } from './users.ts';

let store: TestStore;
let productId: number;
beforeEach(async () => {
	store = await createTestStore();
	productId = await store.addProduct();
});

let keys = 0;
/** One piece at ₹105 for exact cash unless changed. */
const cart = (changes: Partial<CheckoutInput> = {}): CheckoutInput => ({
	checkoutKey: `checkout-${++keys}`,
	lines: [{ productId, quantity: 1 }],
	shownTotal: 10_500,
	payment: { method: 'cash', tendered: 10_500 },
	...changes
});
/** A connection that saves the first transaction but loses the answer. */
function losingAnswer(ctx: Context): Context {
	let lost = false;
	const db = new Proxy(ctx.db, {
		get(target, name) {
			if (name !== 'transaction' || lost) return Reflect.get(target, name) as unknown;
			return async (run: Parameters<typeof target.transaction>[0]) => {
				lost = true;
				await target.transaction(run);
				throw new Error('Connection lost');
			};
		}
	});
	return { ...ctx, db };
}
const stock = async (id = productId) => (await availableStock(store.db, store.owner)).get(id) ?? 0;
const remaining = async (batchId: number) =>
	(await store.db.select().from(batch).where(eq(batch.id, batchId)))[0].remainingQuantity;

describe('complete sale', () => {
	it('bills mixed goods with GST, tendered cash and an invoice number', async () => {
		await store.addStock(productId, 5);
		const rice = await store.addProduct({ name: 'Rice', unit: 'weight', price: 6_000, gstRate: 0 });
		await store.addStock(rice, 10_000);
		const { saleId } = await completeSale(
			store.cashier,
			cart({
				lines: [
					{ productId, quantity: 2 },
					{ productId: rice, quantity: 1_250 }
				],
				shownTotal: 28_500,
				payment: { method: 'cash', tendered: 30_000 },
				customerPhone: '98765 43210'
			})
		);
		const bill = await getBill(store.cashier, saleId);
		expect(bill).toMatchObject({
			invoiceNumber: '26-27/000001',
			status: 'completed',
			businessDate: '2026-12-10',
			customerPhone: '9876543210',
			cashier: 'Ravi',
			total: 28_500,
			taxable: 27_500,
			cgst: 500,
			sgst: 500,
			payment: { method: 'cash', amount: 28_500, tendered: 30_000 }
		});
		expect(bill.lines.map((l) => l.total)).toEqual([21_000, 7_500]);
		expect(await stock()).toBe(3);
		expect(await stock(rice)).toBe(8_750);
	});

	it('takes from the batch expiring first and spans batches', async () => {
		const later = await store.addStock(productId, 5, { expiryDate: '2027-01-31' });
		const sooner = await store.addStock(productId, 2, { expiryDate: '2026-12-20' });
		await completeSale(
			store.cashier,
			cart({
				lines: [{ productId, quantity: 3 }],
				shownTotal: 31_500,
				payment: { method: 'cash', tendered: 31_500 }
			})
		);
		expect([await remaining(sooner), await remaining(later)]).toEqual([0, 4]);
	});

	it('refuses inactive, expired-only, out-of-stock and short items with different messages', async () => {
		const sell = (quantity = 1) =>
			completeSale(store.cashier, cart({ lines: [{ productId, quantity }] }));
		await expect(sell()).rejects.toThrow('Test Product is out of stock.');
		await store.addStock(productId, 5, { expiryDate: '2026-12-09' });
		await expect(sell()).rejects.toThrow('All stock of Test Product has expired.');
		await store.addStock(productId, 2);
		await expect(sell(3)).rejects.toThrow('Only 2 pc of Test Product in stock.');
		await store.db.update(product).set({ active: false });
		await expect(sell()).rejects.toThrow('Test Product is inactive and cannot be sold.');
	});

	it('counts the same product on several lines together', async () => {
		await store.addStock(productId, 2);
		const line = { productId, quantity: 1 };
		const three = cart({ lines: [line, line, line], shownTotal: 31_500 });
		await expect(completeSale(store.cashier, three)).rejects.toThrow('Only 2 pc');
	});

	it('leaves nothing behind when the sale fails at the last step', async () => {
		await store.addStock(productId, 5);
		// The payment is the last write of a sale.
		await store.db.run(
			sql`create trigger broken before insert on payment begin select raise(abort, 'broken'); end`
		);
		await expect(completeSale(store.cashier, cart())).rejects.toThrow();
		await store.db.run(sql`drop trigger broken`);
		expect(await stock()).toBe(5);
		expect(await store.db.$count(sale)).toBe(0);
		const { saleId } = await completeSale(store.cashier, cart());
		expect((await getBill(store.cashier, saleId)).invoiceNumber).toBe('26-27/000001');
	});

	it('refuses a total other than the one shown, short cash and bad input', async () => {
		await store.addStock(productId, 5);
		const sell = (changes: Partial<CheckoutInput>) => completeSale(store.cashier, cart(changes));
		await expect(sell({ shownTotal: 10_000 })).rejects.toThrow('The total is now ₹105.00');
		await expect(sell({ payment: { method: 'cash', tendered: 10_499 } })).rejects.toThrow(
			'less than the total'
		);
		await expect(sell({ lines: [] })).rejects.toThrow('The cart is empty.');
		await expect(sell({ lines: [{ productId, quantity: 0 }] })).rejects.toThrow('quantity');
		await expect(sell({ lines: [{ productId, quantity: 0.5 }] })).rejects.toThrow('quantity');
		await expect(sell({ checkoutKey: ' ' })).rejects.toThrow('checkout key');
		await expect(sell({ customerPhone: '12345' })).rejects.toThrow('10-digit');
		expect(await store.db.$count(sale)).toBe(0);
	});

	it('returns the existing sale for a repeated checkout key', async () => {
		await store.addStock(productId, 1);
		const input = cart();
		const first = await completeSale(store.cashier, input);
		expect(first.alreadyCompleted).toBe(false);
		expect(await completeSale(store.cashier, input)).toEqual({
			saleId: first.saleId,
			alreadyCompleted: true
		});
		expect(await store.db.$count(payment)).toBe(1);
	});

	it('makes one sale when the same checkout arrives twice at once', async () => {
		await store.addStock(productId, 5);
		const input = cart();
		const results = await Promise.all([
			completeSale(store.cashier, input),
			completeSale(store.cashier, input)
		]);
		expect(results[0].saleId).toBe(results[1].saleId);
		expect(await stock()).toBe(4);
		expect(await store.db.$count(payment)).toBe(1);
	});

	it('refuses a billed checkout key when the cart has changed, naming the bill', async () => {
		await store.addStock(productId, 5);
		await setOwnerPin(store.owner, '4321');
		const input = cart();
		const { saleId } = await completeSale(store.cashier, input);
		const refusal = { saleId, message: expect.stringContaining('26-27/000001') as string };
		for (const [lines, shownTotal] of [
			[[{ productId, quantity: 2 }], 21_000],
			[[{ productId: await store.addProduct(), quantity: 1 }], 10_500],
			[[{ productId, quantity: 1, discount: 500, discountReason: 'Dented' }], 10_000]
		] as const) {
			const changed = { ...input, lines: [...lines], shownTotal, ownerPin: '4321' };
			await expect(completeSale(store.cashier, changed)).rejects.toMatchObject(refusal);
			await expect(checkCheckout(store.cashier, changed)).rejects.toMatchObject(refusal);
		}
		expect(await store.db.$count(sale)).toBe(1);
		expect(await stock()).toBe(4);
	});

	it('returns the sale when it was saved but the answer got lost', async () => {
		await store.addStock(productId, 5);
		for (const paid of [
			{ method: 'cash', tendered: 10_500 },
			{ method: 'upi', gatewayReference: 'ref-1' }
		] as const) {
			const { saleId } = await completeSale(losingAnswer(store.cashier), cart({ payment: paid }));
			expect((await getBill(store.cashier, saleId)).payment).toMatchObject({ status: 'succeeded' });
		}
		expect(await store.db.$count(payment)).toBe(2);
		expect(await stock()).toBe(3);
	});

	it('sends as many statements for 20 lines as for one, and few of them', async () => {
		const ids: number[] = [];
		for (let i = 0; i < 20; i++) {
			const id = await store.addProduct();
			await store.addStock(id, 1, { expiryDate: '2026-12-20' });
			await store.addStock(id, 2);
			ids.push(id);
		}
		const bill = (products: number[]) =>
			store.countStatements(() =>
				completeSale(
					store.cashier,
					cart({
						lines: products.map((id) => ({ productId: id, quantity: 2 })),
						shownTotal: products.length * 21_000,
						payment: { method: 'cash', tendered: 1_000_000 }
					})
				)
			);
		const large = await bill(ids);
		expect(large).toBeLessThanOrEqual(13);
		for (const id of ids) await store.addStock(id, 2);
		expect(await bill(ids.slice(0, 1))).toBe(large);
	});

	it('bills a very long cart, each piece from its own batch', async () => {
		for (let i = 0; i < 3; i++) await store.addStock(productId, 900);
		const lines = Array.from({ length: 2_500 }, () => ({ productId, quantity: 1 }));
		await completeSale(
			store.cashier,
			cart({
				lines,
				shownTotal: 2_500 * 10_500,
				payment: { method: 'cash', tendered: 100_000_000 }
			})
		);
		expect(await stock()).toBe(200);
		expect(await store.db.$count(saleLineBatch)).toBe(2_500);
		const moved = sql`(select sum(quantity) from stock_movement where batch_id = ${batch.id})`;
		expect(await store.db.$count(batch, sql`${batch.remainingQuantity} <> ${moved}`)).toBe(0);
		expect(await store.db.$count(stockMovement)).toBeGreaterThan(3);
	});

	it('restarts invoice numbers each April', async () => {
		await store.addStock(productId, 5);
		const invoiceAt = async (instant: string) => {
			const ctx = at(store.cashier, instant);
			return (await getBill(ctx, (await completeSale(ctx, cart())).saleId)).invoiceNumber;
		};
		expect(await invoiceAt('2027-03-31T18:00:00Z')).toBe('26-27/000001');
		expect(await invoiceAt('2027-03-31T18:20:00Z')).toBe('26-27/000002');
		expect(await invoiceAt('2027-03-31T18:40:00Z')).toBe('27-28/000001');
	});
});

describe('demo gateway', () => {
	const upi = (gatewayReference: string) => ({ method: 'upi', gatewayReference }) as const;
	const payments = () =>
		store.db
			.select({ status: payment.status, saleId: payment.saleId, amount: payment.amount })
			.from(payment)
			.orderBy(asc(payment.id));

	it('keeps failed and timed-out attempts without a sale and allows a retry', async () => {
		await store.addStock(productId, 1);
		const input = cart({ payment: upi('ref-3') });
		const attempt = { checkoutKey: input.checkoutKey, method: 'upi', amount: 10_500 } as const;
		const failed = { ...attempt, status: 'failed', gatewayReference: 'ref-1' } as const;
		await recordFailedPayment(store.cashier, failed);
		await recordFailedPayment(store.cashier, failed);
		await recordFailedPayment(store.cashier, {
			...attempt,
			status: 'timed_out',
			gatewayReference: 'ref-2'
		});
		expect(await store.db.$count(sale)).toBe(0);
		const { saleId } = await completeSale(store.cashier, input);
		expect(await payments()).toEqual([
			{ status: 'failed', saleId: null, amount: 10_500 },
			{ status: 'timed_out', saleId: null, amount: 10_500 },
			{ status: 'succeeded', saleId, amount: 10_500 }
		]);
	});

	it('reverses the payment when the sale can no longer be completed', async () => {
		const input = cart({ payment: upi('ref-1') });
		await expect(completeSale(store.cashier, input)).rejects.toThrow(
			'Test Product is out of stock. The UPI payment of ₹105.00 was reversed.'
		);
		expect(await payments()).toEqual([{ status: 'reversed', saleId: null, amount: 10_500 }]);

		// The reversed payment cannot pay for a later sale.
		await store.addStock(productId, 1);
		await expect(completeSale(store.cashier, input)).rejects.toThrow('Take a new payment');
		expect(await payments()).toHaveLength(1);
		await completeSale(store.cashier, { ...input, payment: upi('ref-2') });
		expect(await payments()).toHaveLength(2);
	});

	it('reverses the payment when the sale fails for a technical reason', async () => {
		await store.addStock(productId, 1);
		await store.db.run(
			sql`create trigger broken before insert on sale_line begin select raise(abort, 'broken'); end`
		);
		const input = cart({ payment: upi('ref-1') });
		await expect(completeSale(store.cashier, input)).rejects.toThrow(
			'The bill could not be saved. The UPI payment of ₹105.00 was reversed.'
		);
		expect(await payments()).toEqual([{ status: 'reversed', saleId: null, amount: 10_500 }]);
	});

	it('reverses a new payment for a changed cart, but not the one behind the bill', async () => {
		await store.addStock(productId, 5);
		const input = cart({ payment: upi('ref-1') });
		const { saleId } = await completeSale(store.cashier, input);
		const changed = { ...input, lines: [{ productId, quantity: 2 }], shownTotal: 21_000 };
		await expect(completeSale(store.cashier, changed)).rejects.not.toThrow('reversed');
		await expect(
			completeSale(store.cashier, { ...changed, payment: upi('ref-2') })
		).rejects.toThrow('The UPI payment of ₹210.00 was reversed.');
		expect(await payments()).toEqual([
			{ status: 'succeeded', saleId, amount: 10_500 },
			{ status: 'reversed', saleId: null, amount: 21_000 }
		]);
	});

	it('never keeps two payments for one cart', async () => {
		await store.addStock(productId, 5);
		const input = cart({ payment: upi('ref-1') });
		const [{ saleId }] = await Promise.all([
			completeSale(store.cashier, input),
			completeSale(store.cashier, input)
		]);
		const paidAgain = { ...input, payment: upi('ref-2') };
		expect(await completeSale(store.cashier, paidAgain)).toEqual({
			saleId,
			alreadyCompleted: true
		});
		expect(await payments()).toEqual([
			{ status: 'succeeded', saleId, amount: 10_500 },
			{ status: 'reversed', saleId: null, amount: 10_500 }
		]);
		expect(await checkCheckout(store.cashier, input)).toEqual({ saleId });
	});

	it('checks a checkout before any money is taken', async () => {
		const input = cart({ payment: upi('ref-1') });
		await expect(checkCheckout(store.cashier, input)).rejects.toThrow(/out of stock\.$/);
		expect(await payments()).toEqual([]);
		await store.addStock(productId, 1);
		await checkCheckout(store.cashier, input);
		expect(await stock()).toBe(1);
	});
});

describe('line discount', () => {
	const discounted = (discount: number, discountReason = 'Torn packet') =>
		cart({
			lines: [{ productId, quantity: 2, discount, discountReason }],
			shownTotal: Math.max(0, 21_000 - discount),
			payment: { method: 'cash', tendered: 21_000 }
		});
	beforeEach(async () => {
		await store.addStock(productId, 5);
		await setOwnerPin(store.owner, '4321');
	});

	it('needs the Owner PIN and a reason, and is audited', async () => {
		await expect(completeSale(store.cashier, discounted(1_050))).rejects.toThrow('Owner PIN');
		await expect(
			completeSale(store.cashier, { ...discounted(1_050), ownerPin: '1111' })
		).rejects.toThrow('Wrong Owner PIN');
		await expect(
			completeSale(store.cashier, { ...discounted(1_050, ' '), ownerPin: '4321' })
		).rejects.toThrow('reason');
		const { saleId } = await completeSale(store.cashier, {
			...discounted(1_050),
			ownerPin: '4321'
		});
		const bill = await getBill(store.cashier, saleId);
		expect(bill).toMatchObject({ discount: 1_050, total: 19_950, taxable: 19_000, cgst: 475 });
		expect(bill.lines[0]).toMatchObject({ discount: 1_050, discountReason: 'Torn packet' });
		const entries = await store.db
			.select()
			.from(auditLog)
			.where(eq(auditLog.action, 'sale.discount'));
		expect(entries).toMatchObject([
			{ entityId: String(saleId), reason: 'Torn packet', userId: 'cashier', approvedBy: 'owner' }
		]);
	});

	it('cannot exceed the line amount or be negative', async () => {
		const sell = (discount: number) =>
			completeSale(store.cashier, { ...discounted(discount), ownerPin: '4321' });
		await expect(sell(21_001)).rejects.toThrow('more than the line amount');
		await expect(sell(-1)).rejects.toThrow('discount');
		await sell(21_000);
	});
});

describe('void', () => {
	beforeEach(() => setOwnerPin(store.owner, '4321'));
	const approval = { pin: '4321', reason: 'Wrong item' };

	it('restores the original batches, refunds, audits and logs a quality issue', async () => {
		const sooner = await store.addStock(productId, 1, { expiryDate: '2026-12-20' });
		const later = await store.addStock(productId, 5, { expiryDate: '2027-01-31' });
		const { saleId } = await completeSale(
			store.cashier,
			cart({
				lines: [{ productId, quantity: 3 }],
				shownTotal: 31_500,
				payment: { method: 'upi', gatewayReference: 'ref-1' }
			})
		);
		await voidSale(store.cashier, { saleId, ...approval });
		expect([await remaining(sooner), await remaining(later)]).toEqual([1, 5]);
		expect(await getBill(store.cashier, saleId)).toMatchObject({
			status: 'voided',
			voidReason: 'Wrong item',
			payment: { kind: 'payment' },
			refunds: [{ method: 'upi', amount: 31_500, status: 'succeeded' }]
		});
		expect(await store.db.select().from(qualityIssue)).toMatchObject([
			{ category: 'billing_void', sourceId: saleId, occurredOn: TODAY }
		]);
		expect(
			await store.db.select().from(auditLog).where(eq(auditLog.action, 'sale.void'))
		).toMatchObject([
			{ entityId: String(saleId), reason: 'Wrong item', userId: 'cashier', approvedBy: 'owner' }
		]);
		await expect(voidSale(store.cashier, { saleId, ...approval })).rejects.toThrow(
			'already voided'
		);
		expect(await stock()).toBe(6);
	});

	it('needs the PIN and a reason, on the day of the sale', async () => {
		await store.addStock(productId, 1);
		const { saleId } = await completeSale(store.cashier, cart());
		await expect(voidSale(store.cashier, { saleId, ...approval, pin: '1' })).rejects.toThrow(
			'Wrong Owner PIN'
		);
		await expect(voidSale(store.cashier, { saleId, ...approval, reason: '' })).rejects.toThrow(
			'reason'
		);
		await expect(
			voidSale(at(store.cashier, '2026-12-10T18:31:00Z'), { saleId, ...approval })
		).rejects.toThrow('only be voided on the day of the sale');
		await voidSale(at(store.cashier, '2026-12-10T18:29:00Z'), { saleId, ...approval });
	});
});

describe('till lookup', () => {
	it('finds an exact barcode or SKU first and says why an item cannot be sold', async () => {
		const milk = await store.addProduct({ name: 'Milk', sku: 'MLK-1', barcode: '8901' });
		await store.addProduct({ name: 'Milk powder', sku: 'MLK-10', active: false });
		await store.addStock(milk, 4);
		expect((await findForTill(store.cashier, '8901')).exact).toMatchObject({
			id: milk,
			available: 4,
			problem: null
		});
		expect((await findForTill(store.cashier, 'mlk-1')).exact?.id).toBe(milk);
		const search = await findForTill(store.cashier, 'milk');
		expect(search.exact).toBeNull();
		expect(search.results.map((p) => [p.name, p.problem])).toEqual([
			['Milk', null],
			['Milk powder', 'Milk powder is inactive and cannot be sold.']
		]);
		// A misread barcode must not match by accident.
		expect((await findForTill(store.cashier, '890')).results).toEqual([]);
		expect((await findForTill(store.cashier, '%')).results).toEqual([]);
	});
});

describe('bill search', () => {
	it('finds bills by invoice number, phone or date, newest first', async () => {
		await store.addStock(productId, 5);
		const first = await completeSale(store.cashier, cart({ customerPhone: '9876543210' }));
		const second = await completeSale(at(store.cashier, '2026-12-11T06:00:00Z'), cart());
		const find = async (query: { text?: string; date?: string }) =>
			(await searchBills(store.cashier, query)).map((b) => b.id);
		expect(await find({})).toEqual([second.saleId, first.saleId]);
		expect(await find({ text: '000002' })).toEqual([second.saleId]);
		expect(await find({ text: '98765 43210' })).toEqual([first.saleId]);
		expect(await find({ date: TODAY })).toEqual([first.saleId]);
		expect(await find({ text: '000002', date: TODAY })).toEqual([]);
	});
});
