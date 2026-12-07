import { and, asc, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { financialYear } from '#lib/dates.ts';
import { formatQuantity, formatRupees, lineAmount, splitGst } from '#lib/money.ts';
import { paymentLabels } from '#lib/payments.ts';
import type { Executor } from '../db/client.ts';
import {
	batch,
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
	nextNumber,
	recordQualityIssue,
	requireInteger,
	requireText,
	today
} from './context.ts';
import { requireDayOpen } from './day-closing.ts';
import { availableStock, chooseBatches, moveStock } from './stock.ts';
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
async function withStock(
	executor: Executor,
	ctx: Context,
	products: (typeof product.$inferSelect)[]
): Promise<Map<number, TillProduct>> {
	const ids = products.map((p) => p.id);
	const available = await availableStock(executor, ctx, ids);
	const onShelf = await executor
		.selectDistinct({ productId: batch.productId })
		.from(batch)
		.where(and(inArray(batch.productId, ids), gt(batch.remainingQuantity, 0)));
	const withAnyBatch = new Set(onShelf.map((b) => b.productId));
	const problem = ({ id, name, active }: (typeof products)[number]) => {
		if (!active) return `${name} is inactive and cannot be sold.`;
		if (available.has(id)) return null;
		if (withAnyBatch.has(id)) return `All stock of ${name} has expired. Do not sell it.`;
		return `${name} is out of stock.`;
	};
	return new Map(
		products.map((p) => [
			p.id,
			{
				id: p.id,
				name: p.name,
				sku: p.sku,
				unit: p.unit,
				price: p.price,
				gstRate: p.gstRate,
				available: available.get(p.id) ?? 0,
				problem: problem(p)
			}
		])
	);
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
	const found = await withStock(ctx.db, ctx, exact ? [exact, ...matches] : matches);
	return { exact: (exact && found.get(exact.id)) ?? null, results: [...found.values()] };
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

/** Prices a cart from the catalogue and refuses anything that cannot be sold. */
async function priceLines(executor: Executor, ctx: Context, lines: CartLine[]) {
	if (lines.length === 0) throw new DomainError('The cart is empty.');
	const ids = lines.map((l) => l.productId);
	const rows = await executor.select().from(product).where(inArray(product.id, ids));
	const products = new Map(rows.map((p) => [p.id, p]));
	const stock = await withStock(executor, ctx, rows);

	const wanted = new Map<number, number>();
	return lines.map(({ productId, quantity, discount = 0, discountReason = '' }) => {
		const item = products.get(productId);
		const onHand = stock.get(productId);
		if (!item || !onHand) throw new DomainError('Product not found.');
		const { name, unit, price, gstRate, hsn } = item;
		requireInteger(quantity, 1, `Enter a quantity for ${name}.`);
		if (onHand.problem) throw new DomainError(onHand.problem);
		wanted.set(productId, (wanted.get(productId) ?? 0) + quantity);
		if (wanted.get(productId)! > onHand.available) {
			throw new DomainError(`Only ${formatQuantity(onHand.available, unit)} of ${name} in stock.`);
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
			total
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

async function findByCheckoutKey(executor: Executor, checkoutKey: string) {
	const [row] = await executor
		.select({ saleId: sale.id })
		.from(sale)
		.where(eq(sale.checkoutKey, checkoutKey));
	return row?.saleId;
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
 * when this cart was already billed, so it is not paid for twice.
 */
export async function checkCheckout(
	ctx: Context,
	input: CheckoutInput
): Promise<{ saleId?: number }> {
	requireCheckoutBasics(input);
	const saleId = await findByCheckoutKey(ctx.db, input.checkoutKey);
	if (saleId) return { saleId };
	await approveDiscounts(ctx, input);
	await priceCheckout(ctx.db, ctx, input);
	return {};
}

/**
 * Keeps a gateway payment that did not become a sale. Does nothing when the
 * reference is already recorded.
 */
async function recordLoosePayment(
	ctx: Context,
	values: {
		checkoutKey: string;
		method: 'upi' | 'card';
		status: 'failed' | 'timed_out' | 'reversed';
		amount: number;
		gatewayReference: string;
	}
) {
	await ctx.db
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
	await recordLoosePayment(ctx, attempt);
}

/**
 * Bills a cart: stock, payment, audit and invoice number succeed or fail
 * together. A repeated checkout key returns the existing sale. When a gateway
 * payment cannot become a sale, it is recorded as reversed.
 */
export async function completeSale(
	ctx: Context,
	input: CheckoutInput
): Promise<{ saleId: number; alreadyCompleted: boolean }> {
	requireCheckoutBasics(input);
	const paid = input.payment;
	const reverse = async () => {
		if (paid.method === 'cash') return;
		const { checkoutKey, shownTotal: amount } = input;
		await recordLoosePayment(ctx, { ...paid, checkoutKey, status: 'reversed', amount });
	};

	// In this order, so a twin request finishing in between is seen as the existing sale.
	const used =
		paid.method !== 'cash' &&
		(await ctx.db.$count(payment, eq(payment.gatewayReference, paid.gatewayReference))) > 0;
	const existing = await findByCheckoutKey(ctx.db, input.checkoutKey);
	if (used && !existing) {
		throw new DomainError('This payment was already used or reversed. Take a new payment.');
	}
	try {
		const result = existing
			? { saleId: existing, alreadyCompleted: true }
			: await billCart(ctx, input);
		// A second payment for a billed cart goes back; the sale's own payment is already recorded.
		if (result.alreadyCompleted) await reverse();
		return result;
	} catch (error) {
		if (!(error instanceof DomainError) || paid.method === 'cash') throw error;
		await reverse();
		throw new DomainError(
			`${error.message} The ${paymentLabels[paid.method]} payment of ${formatRupees(input.shownTotal)} was reversed.`
		);
	}
}

async function billCart(ctx: Context, input: CheckoutInput) {
	const { checkoutKey, payment: paid } = input;
	const approvedBy = await approveDiscounts(ctx, input);
	const businessDate = today(ctx);
	const year = financialYear(businessDate);
	return ctx.db.transaction(async (tx) => {
		const existing = await findByCheckoutKey(tx, checkoutKey);
		if (existing) return { saleId: existing, alreadyCompleted: true };

		const { customerPhone, lines, total } = await priceCheckout(tx, ctx, input);
		if (paid.method === 'cash') {
			requireInteger(paid.tendered, total, 'The cash received is less than the total.');
		}
		const number = await nextNumber(tx, `invoice-${year}`);
		const invoiceNumber = `${year}/${String(number).padStart(6, '0')}`;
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
		for (const line of lines) {
			const [{ saleLineId }] = await tx
				.insert(saleLine)
				.values({ saleId, ...line })
				.returning({ saleLineId: saleLine.id });
			const batches = await chooseBatches(tx, ctx, line.productId, line.quantity);
			if (!batches) throw new DomainError(`Not enough ${line.productName} in stock.`);
			for (const { batchId, quantity, cost } of batches) {
				await tx.insert(saleLineBatch).values({ saleLineId, batchId, quantity, cost });
				await moveStock(
					tx,
					ctx,
					{ batchId, quantity: -quantity },
					{ type: 'sale', sourceId: saleId }
				);
			}
			if (line.discount) {
				await audit(tx, ctx, {
					action: 'sale.discount',
					entityId: saleId,
					summary: `${formatRupees(line.discount)} off ${line.productName} on bill ${invoiceNumber}`,
					reason: line.discountReason,
					approvedBy
				});
			}
		}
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
		return { saleId, alreadyCompleted: false };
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

/** The message of a refused check, or null when it passes. */
export async function problemOf(check: Promise<unknown>): Promise<string | null> {
	try {
		await check;
		return null;
	} catch (error) {
		if (error instanceof DomainError) return error.message;
		throw error;
	}
}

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
		for (const allocation of allocations) {
			await moveStock(tx, ctx, allocation, { type: 'void', sourceId: saleId, reason });
		}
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
