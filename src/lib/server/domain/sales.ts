import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { formatQuantity, formatRupees, lineAmount, splitGst } from '#lib/money.ts';
import { paymentLabels } from '#lib/payments.ts';
import type { Executor, Transaction } from '../db/client.ts';
import {
	payment,
	product,
	sale,
	saleLine,
	saleLineBatch,
	saleReturn,
	saleReturnLine,
	user
} from '../db/schema.ts';
import {
	audit,
	type Context,
	DomainError,
	inInsertOrder,
	inParts,
	nextDocumentNumber,
	problemOf,
	recordQualityIssue,
	requireInteger,
	requireText,
	today
} from './context.ts';
import { requireDayOpen } from './day-closing.ts';
import { moveStock, readShelf } from './stock.ts';
import { approveWithPin } from './users.ts';

// ---------- Till lookup ----------

export interface TillProduct {
	id: number;
	name: string;
	sku: string;
	unit: 'piece' | 'weight';
	price: number;
	gstRate: number;
	/** Saleable quantity. */
	available: number;
	/** Why the product cannot be sold now. */
	problem: string | null;
}

/** Adds saleable stock and, when a product cannot be sold at all, the reason. */
function toTillProduct(
	{ id, name, sku, unit, price, gstRate, active }: typeof product.$inferSelect,
	shelf: Awaited<ReturnType<typeof readShelf>>
): TillProduct {
	const available = shelf.available(id);
	let problem = null;
	if (!active) problem = `${name} is inactive and cannot be sold.`;
	else if (shelf.onlyExpired(id)) problem = `All stock of ${name} has expired. Do not sell it.`;
	else if (available === 0) problem = `${name} is out of stock.`;
	return { id, name, sku, unit, price, gstRate, available, problem };
}

/**
 * Looks up what was scanned or typed at the till. `exact` is the product with
 * that barcode or SKU. Barcodes match only as a whole, so a misread scan finds
 * nothing instead of a wrong product.
 */
export async function findForTill(
	ctx: Context,
	query: string
): Promise<{ exact: TillProduct | null; results: TillProduct[] }> {
	const text = query.trim();
	if (!text) return { exact: null, results: [] };
	const [exact] = await ctx.db
		.select()
		.from(product)
		.where(or(eq(product.barcode, text), sql`lower(${product.sku}) = lower(${text})`))
		.orderBy(sql`${product.barcode} is not ${text}`)
		.limit(1);
	const words = text.split(/\s+/).map((word) => {
		const inName = sql`instr(lower(${product.name}), lower(${word})) > 0`;
		// Digits alone are probably a barcode, so they do not match part of an SKU.
		if (/^\d+$/.test(word)) return inName;
		return sql`(${inName} or instr(lower(${product.sku}), lower(${word})) > 0)`;
	});
	const matches = await ctx.db
		.select()
		.from(product)
		.where(and(...words))
		.orderBy(desc(product.active), asc(product.name))
		.limit(10);
	const found = new Map([...(exact ? [exact] : []), ...matches].map((p) => [p.id, p]));
	const shelf = await readShelf(ctx.db, ctx, [...found.keys()]);
	const results = [...found.values()].map((p) => toTillProduct(p, shelf));
	return { exact: exact ? results[0] : null, results };
}

// ---------- Checkout ----------

export interface CartLine {
	productId: number;
	quantity: number;
	/** Paise off the whole line. Needs the Owner PIN and a reason. */
	discount?: number;
	discountReason?: string;
}

export interface CheckoutInput {
	/** Made by the till once per cart, so a repeated request finds the existing sale. */
	checkoutKey: string;
	lines: CartLine[];
	/** What the Cashier saw. The sale is refused when the server computes another total. */
	shownTotal: number;
	customerPhone?: string;
	/** Needed when a line has a discount. */
	ownerPin?: string;
	payment:
		| { method: 'cash'; tendered: number }
		/** The gateway reports this reference as paid. */
		| { method: 'upi' | 'card'; gatewayReference: string };
}

const sum = <T>(items: T[], value: (item: T) => number) =>
	items.reduce((total, item) => total + value(item), 0);

/** Prices a cart from the catalogue, chooses its batches and refuses anything that cannot be sold. */
async function priceLines(executor: Executor, ctx: Context, lines: CartLine[]) {
	if (lines.length === 0) throw new DomainError('The cart is empty.');
	const ids = [...new Set(lines.map((l) => l.productId))];
	const rows = await executor.select().from(product).where(inArray(product.id, ids));
	const products = new Map(rows.map((p) => [p.id, p]));
	const shelf = await readShelf(executor, ctx, ids);

	return lines.map(({ productId, quantity, discount = 0, discountReason = '' }) => {
		const item = products.get(productId);
		if (!item) throw new DomainError('Product not found.');
		const { name, unit, price, gstRate, hsn } = item;
		requireInteger(quantity, 1, `Enter a quantity for ${name}.`);
		const { problem, available } = toTillProduct(item, shelf);
		if (problem) throw new DomainError(problem);
		const batches = shelf.take(productId, quantity);
		if (!batches) {
			throw new DomainError(`Only ${formatQuantity(available, unit)} of ${name} in stock.`);
		}
		const amount = lineAmount(unit, quantity, price);
		requireInteger(discount, 0, `The discount on ${name} is not valid.`);
		if (discount > amount) {
			throw new DomainError(`The discount on ${name} is more than the line amount.`);
		}
		const total = amount - discount;
		return {
			productId,
			productName: name,
			hsn,
			unit,
			quantity,
			price,
			gstRate,
			discount,
			discountReason: discount
				? requireText(discountReason, `Enter a reason for the discount on ${name}.`)
				: '',
			...splitGst(total, gstRate),
			total,
			batches
		};
	});
}

/** Total of a cart at current prices, after discounts. */
export async function cartTotal(ctx: Context, lines: CartLine[]): Promise<number> {
	return sum(await priceLines(ctx.db, ctx, lines), (l) => l.total);
}

function parsePhone(value = ''): string {
	const phone = value.replace(/[\s-]/g, '').replace(/^\+91/, '');
	if (phone && !/^\d{10}$/.test(phone)) throw new DomainError('Enter a 10-digit phone number.');
	return phone;
}

/** The cart of this checkout key was billed, but it has changed since. */
export class CartChangedError extends DomainError {
	override name = 'CartChangedError';
	constructor(
		readonly saleId: number,
		readonly invoiceNumber: string,
		note = ''
	) {
		super(
			`This cart was already billed as ${invoiceNumber} and has changed since. Nothing new was billed.${note}`
		);
	}
}

/** The bill already made with this checkout key, if any. */
async function findBilled(executor: Executor, { checkoutKey, lines }: CheckoutInput) {
	const billed = await executor
		.select({
			saleId: sale.id,
			invoiceNumber: sale.invoiceNumber,
			productId: saleLine.productId,
			quantity: saleLine.quantity,
			discount: saleLine.discount
		})
		.from(sale)
		.innerJoin(saleLine, eq(saleLine.saleId, sale.id))
		.where(eq(sale.checkoutKey, checkoutKey));
	if (billed.length === 0) return undefined;
	const contents = (items: CartLine[]) =>
		items
			.map((l) => `${l.productId}:${l.quantity}:${l.discount ?? 0}`)
			.sort()
			.join();
	const { saleId, invoiceNumber } = billed[0];
	return { saleId, invoiceNumber, sameCart: contents(billed) === contents(lines) };
}

/** Returns the Owner who approved the discounts, if there are any. */
async function approveDiscounts(ctx: Context, input: CheckoutInput) {
	if (!input.lines.some((l) => l.discount)) return undefined;
	if (!input.ownerPin) throw new DomainError('A discount needs the Owner PIN.');
	return approveWithPin(ctx, input.ownerPin);
}

/** Every rule of a checkout that can be checked without changing anything. */
async function priceCheckout(executor: Executor, ctx: Context, input: CheckoutInput) {
	await requireDayOpen(executor, today(ctx));
	const customerPhone = parsePhone(input.customerPhone);
	const lines = await priceLines(executor, ctx, input.lines);
	const total = sum(lines, (l) => l.total);
	if (total !== input.shownTotal) {
		throw new DomainError(
			`The total is now ${formatRupees(total)}, not ${formatRupees(input.shownTotal)}. A price has changed: remove the items and add them again.`
		);
	}
	return { customerPhone, lines, total };
}

function requireCheckoutBasics(input: CheckoutInput) {
	requireText(input.checkoutKey, 'The checkout key is missing.');
	requireInteger(input.shownTotal, 0, 'The total is not valid.');
	if (input.payment.method !== 'cash') {
		requireText(input.payment.gatewayReference, 'The payment reference is missing.');
	}
}

/**
 * Checks a checkout before the gateway takes money. Returns the existing sale
 * when this cart was already billed, so it is not paid for twice. Throws
 * CartChangedError when the cart has changed since.
 */
export async function checkCheckout(
	ctx: Context,
	input: CheckoutInput
): Promise<{ saleId?: number }> {
	requireCheckoutBasics(input);
	const billed = await findBilled(ctx.db, input);
	if (billed && !billed.sameCart) throw new CartChangedError(billed.saleId, billed.invoiceNumber);
	if (billed) return { saleId: billed.saleId };
	await approveDiscounts(ctx, input);
	await priceCheckout(ctx.db, ctx, input);
	return {};
}

/**
 * Keeps a gateway payment that did not become a sale. Does nothing when the
 * reference is already recorded.
 */
async function recordLoosePayment(
	tx: Transaction,
	ctx: Context,
	values: {
		checkoutKey: string;
		method: 'upi' | 'card';
		status: 'failed' | 'timed_out' | 'reversed';
		amount: number;
		gatewayReference: string;
	}
) {
	await tx
		.insert(payment)
		.values({ ...values, kind: 'payment', businessDate: today(ctx), createdAt: ctx.now })
		.onConflictDoNothing({ target: payment.gatewayReference });
}

/** Records a gateway attempt that took no money. The same cart can be paid again. */
export async function recordFailedPayment(
	ctx: Context,
	attempt: {
		checkoutKey: string;
		method: 'upi' | 'card';
		status: 'failed' | 'timed_out';
		amount: number;
		gatewayReference: string;
	}
) {
	requireText(attempt.checkoutKey, 'The checkout key is missing.');
	requireText(attempt.gatewayReference, 'The payment reference is missing.');
	requireInteger(attempt.amount, 0, 'The amount is not valid.');
	await ctx.db.transaction((tx) => recordLoosePayment(tx, ctx, attempt));
}

/**
 * Bills a cart: stock, payment, audit and invoice number succeed or fail
 * together. A repeated checkout key returns the existing sale, or throws
 * CartChangedError when the cart has changed since. A gateway payment that does
 * not become a sale is recorded as reversed, whatever went wrong.
 */
export async function completeSale(
	ctx: Context,
	input: CheckoutInput
): Promise<{ saleId: number; alreadyCompleted: boolean }> {
	requireCheckoutBasics(input);
	const paid = input.payment;
	// In this order, so a twin request finishing in between is seen as the existing sale.
	const used =
		paid.method !== 'cash' &&
		(await ctx.db.$count(payment, eq(payment.gatewayReference, paid.gatewayReference))) > 0;
	const existing = await findBilled(ctx.db, input);
	if (used && !existing) {
		throw new DomainError('This payment was already used or reversed. Take a new payment.');
	}
	let failure: unknown;
	if (!existing) {
		try {
			const saleId = await billCart(ctx, input);
			if (saleId) return { saleId, alreadyCompleted: false };
		} catch (error) {
			failure = error;
		}
	}

	// Either this key was billed before or billing failed. A sale can be saved even though
	// the answer got lost, so only the database knows.
	const { billed, reversed } = await settle(ctx, input);
	const note =
		reversed && paid.method !== 'cash'
			? ` The ${paymentLabels[paid.method]} payment of ${formatRupees(input.shownTotal)} was reversed.`
			: '';
	if (billed && !billed.sameCart) {
		throw new CartChangedError(billed.saleId, billed.invoiceNumber, note);
	}
	if (billed) return { saleId: billed.saleId, alreadyCompleted: !failure };
	if (!note) throw failure;
	const problem = failure instanceof DomainError ? failure.message : 'The bill could not be saved.';
	throw new DomainError(problem + note, { cause: failure });
}

/**
 * Finds the bill of a checkout that did not go through normally, and records its
 * gateway payment as reversed unless that payment belongs to the bill. One write
 * transaction, so a sale still being saved is finished or gone before it looks.
 */
async function settle(ctx: Context, input: CheckoutInput) {
	const { checkoutKey, shownTotal: amount, payment: paid } = input;
	return ctx.db.transaction(async (tx) => {
		const billed = await findBilled(tx, input);
		if (paid.method === 'cash') return { billed, reversed: false };
		await recordLoosePayment(tx, ctx, { ...paid, checkoutKey, status: 'reversed', amount });
		const [{ status }] = await tx
			.select({ status: payment.status })
			.from(payment)
			.where(eq(payment.gatewayReference, paid.gatewayReference));
		return { billed, reversed: status === 'reversed' };
	});
}

/** Returns the sale id, or undefined when a twin request has just used the checkout key. */
async function billCart(ctx: Context, input: CheckoutInput): Promise<number | undefined> {
	const { checkoutKey, payment: paid } = input;
	const approvedBy = await approveDiscounts(ctx, input);
	const businessDate = today(ctx);
	return ctx.db.transaction(async (tx) => {
		if (await findBilled(tx, input)) return undefined;

		const { customerPhone, lines, total } = await priceCheckout(tx, ctx, input);
		if (paid.method === 'cash') {
			requireInteger(paid.tendered, total, 'The cash received is less than the total.');
		}
		const invoiceNumber = await nextDocumentNumber(tx, ctx, 'invoice');
		const [{ saleId }] = await tx
			.insert(sale)
			.values({
				invoiceNumber,
				checkoutKey,
				status: 'completed',
				businessDate,
				customerPhone,
				discount: sum(lines, (l) => l.discount),
				taxable: sum(lines, (l) => l.taxable),
				cgst: sum(lines, (l) => l.cgst),
				sgst: sum(lines, (l) => l.sgst),
				total,
				cashierId: ctx.user.id,
				createdAt: ctx.now
			})
			.returning({ saleId: sale.id });
		const lineIds: number[] = [];
		for (const part of inParts(lines)) {
			const created = await tx
				.insert(saleLine)
				.values(part.map((line) => ({ saleId, ...line })))
				.returning({ id: saleLine.id });
			lineIds.push(...inInsertOrder(created));
		}
		const allocations = lines.flatMap((line, i) =>
			line.batches.map((b) => ({ saleLineId: lineIds[i], ...b }))
		);
		for (const part of inParts(allocations)) await tx.insert(saleLineBatch).values(part);
		await moveStock(
			tx,
			ctx,
			allocations.map(({ batchId, quantity }) => ({ batchId, quantity: -quantity })),
			{ type: 'sale', sourceId: saleId }
		);
		await audit(
			tx,
			ctx,
			...lines
				.filter((line) => line.discount)
				.map((line) => ({
					action: 'sale.discount',
					entityId: saleId,
					summary: `${formatRupees(line.discount)} off ${line.productName} on bill ${invoiceNumber}`,
					reason: line.discountReason,
					approvedBy
				}))
		);
		await tx.insert(payment).values({
			...paid,
			saleId,
			checkoutKey,
			kind: 'payment',
			status: 'succeeded',
			amount: total,
			businessDate,
			createdAt: ctx.now
		});
		return saleId;
	});
}

// ---------- Bills ----------

/** Finds bills by part of the invoice number or phone, and by date. Newest first, at most 50. */
export async function searchBills(ctx: Context, query: { text?: string; date?: string }) {
	const text = (query.text ?? '').replace(/\s/g, '');
	return ctx.db
		.select({
			id: sale.id,
			invoiceNumber: sale.invoiceNumber,
			status: sale.status,
			customerPhone: sale.customerPhone,
			total: sale.total,
			createdAt: sale.createdAt,
			cashier: user.name,
			method: payment.method
		})
		.from(sale)
		.innerJoin(user, eq(user.id, sale.cashierId))
		.innerJoin(payment, and(eq(payment.saleId, sale.id), eq(payment.kind, 'payment')))
		.where(
			and(
				text
					? sql`(instr(${sale.invoiceNumber}, ${text}) > 0 or instr(${sale.customerPhone}, ${text}) > 0)`
					: undefined,
				query.date ? eq(sale.businessDate, query.date) : undefined
			)
		)
		.orderBy(desc(sale.createdAt), desc(sale.id))
		.limit(50);
}

/** One bill with everything the receipt and the bill page show. */
export async function getBill(ctx: Context, saleId: number) {
	const [row] = await ctx.db
		.select({ sale, cashier: user.name })
		.from(sale)
		.innerJoin(user, eq(user.id, sale.cashierId))
		.where(eq(sale.id, saleId));
	if (!row) throw new DomainError('Bill not found.');
	const payments = await ctx.db
		.select()
		.from(payment)
		.where(eq(payment.saleId, saleId))
		.orderBy(asc(payment.id));
	const lines = await ctx.db
		.select()
		.from(saleLine)
		.where(eq(saleLine.saleId, saleId))
		.orderBy(asc(saleLine.id));
	const returned = await ctx.db
		.select({ line: saleReturnLine, returnNumber: saleReturn.returnNumber })
		.from(saleReturnLine)
		.innerJoin(saleReturn, eq(saleReturn.id, saleReturnLine.saleReturnId))
		.where(eq(saleReturn.saleId, saleId))
		.orderBy(asc(saleReturnLine.id));
	return {
		...row.sale,
		cashier: row.cashier,
		payment: payments.find((p) => p.kind === 'payment')!,
		refunds: payments.filter((p) => p.kind === 'refund'),
		lines: lines.map((line) => ({
			...line,
			returnedQuantity: sum(
				returned.filter((r) => r.line.saleLineId === line.id),
				(r) => r.line.quantity
			)
		})),
		returnedLines: returned.map((r) => ({ ...r.line, returnNumber: r.returnNumber }))
	};
}

export type Bill = Awaited<ReturnType<typeof getBill>>;

/** Throws when the bill cannot be voided now. */
async function requireVoidable(executor: Executor, ctx: Context, saleId: number) {
	const [bill] = await executor.select().from(sale).where(eq(sale.id, saleId));
	if (!bill) throw new DomainError('Bill not found.');
	if (bill.status === 'voided') throw new DomainError('This bill is already voided.');
	if (bill.businessDate !== today(ctx)) {
		throw new DomainError('A bill can only be voided on the day of the sale.');
	}
	if (await executor.$count(saleReturn, eq(saleReturn.saleId, saleId))) {
		throw new DomainError('A bill with returned items cannot be voided.');
	}
	await requireDayOpen(executor, bill.businessDate);
	return bill;
}

/** Why the bill cannot be voided now, or null when it can. */
export const voidProblem = (ctx: Context, saleId: number) =>
	problemOf(requireVoidable(ctx.db, ctx, saleId));

/** Cancels a whole bill on its own day. The bill stays on record. */
export async function voidSale(
	ctx: Context,
	input: { saleId: number; pin: string; reason: string }
) {
	const { saleId } = input;
	const reason = requireText(input.reason, 'Enter a reason for the void.');
	await requireVoidable(ctx.db, ctx, saleId);
	const approvedBy = await approveWithPin(ctx, input.pin);
	await ctx.db.transaction(async (tx) => {
		const bill = await requireVoidable(tx, ctx, saleId);
		const allocations = await tx
			.select({ batchId: saleLineBatch.batchId, quantity: saleLineBatch.quantity })
			.from(saleLineBatch)
			.innerJoin(saleLine, eq(saleLine.id, saleLineBatch.saleLineId))
			.where(eq(saleLine.saleId, saleId));
		await moveStock(tx, ctx, allocations, { type: 'void', sourceId: saleId, reason });
		await tx
			.update(sale)
			.set({ status: 'voided', voidedAt: ctx.now, voidReason: reason })
			.where(eq(sale.id, saleId));
		const [{ method }] = await tx
			.select({ method: payment.method })
			.from(payment)
			.where(and(eq(payment.saleId, saleId), eq(payment.kind, 'payment')));
		await tx.insert(payment).values({
			saleId,
			kind: 'refund',
			method,
			status: 'succeeded',
			amount: bill.total,
			businessDate: bill.businessDate,
			createdAt: ctx.now
		});
		const summary = `Voided bill ${bill.invoiceNumber} of ${formatRupees(bill.total)}`;
		await audit(tx, ctx, { action: 'sale.void', entityId: saleId, summary, reason, approvedBy });
		await recordQualityIssue(tx, ctx, {
			category: 'billing_void',
			sourceId: saleId,
			description: `${summary}: ${reason}`
		});
	});
}
