import { and, asc, eq } from 'drizzle-orm';
import { daysBetween, financialYear } from '#lib/dates.ts';
import { formatQuantity, formatRupees } from '#lib/money.ts';
import { type PaymentMethod, paymentLabels, refundFor, RETURN_DAYS } from '#lib/payments.ts';
import type { Executor, Transaction } from '../db/client.ts';
import {
	batch,
	payment,
	sale,
	saleLine,
	saleLineBatch,
	saleReturn,
	saleReturnLine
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
import { problemOf } from './sales.ts';
import { moveStock } from './stock.ts';
import { approveWithPin } from './users.ts';

export interface ReturnLineInput {
	saleLineId: number;
	quantity: number;
	condition: 'resellable' | 'damaged';
	reason: string;
}

/** Throws when nothing on the bill can be returned now. */
async function requireReturnable(executor: Executor, ctx: Context, saleId: number) {
	const [bill] = await executor.select().from(sale).where(eq(sale.id, saleId));
	if (!bill) throw new DomainError('Bill not found.');
	if (bill.status === 'voided') throw new DomainError('This bill was voided.');
	if (daysBetween(bill.businessDate, today(ctx)) > RETURN_DAYS) {
		throw new DomainError(`Items can be returned within ${RETURN_DAYS} days of the sale.`);
	}
	await requireDayOpen(executor, today(ctx));
	return bill;
}

/** Why the bill takes no returns now, or null when it does. */
export const returnProblem = (ctx: Context, saleId: number) =>
	problemOf(requireReturnable(ctx.db, ctx, saleId));

/**
 * Takes back items from a bill. One `lines` entry per item and condition, so a
 * bill line can come back partly resellable and partly damaged.
 */
export async function processReturn(
	ctx: Context,
	input: { saleId: number; lines: ReturnLineInput[]; refundMethod: PaymentMethod; pin: string }
): Promise<{ returnId: number; refund: number }> {
	const { saleId, refundMethod } = input;
	if (input.lines.length === 0) throw new DomainError('Choose at least one item to return.');
	const lines = input.lines.map((line) => {
		requireInteger(line.quantity, 1, 'Enter a quantity for each returned item.');
		return { ...line, reason: requireText(line.reason, 'Enter a reason for each returned item.') };
	});
	await requireReturnable(ctx.db, ctx, saleId);
	const approvedBy = await approveWithPin(ctx, input.pin);
	const businessDate = today(ctx);
	const year = financialYear(businessDate);

	return ctx.db.transaction(async (tx) => {
		const bill = await requireReturnable(tx, ctx, saleId);
		const [{ method }] = await tx
			.select({ method: payment.method })
			.from(payment)
			.where(and(eq(payment.saleId, saleId), eq(payment.kind, 'payment')));
		if (refundMethod !== 'cash' && refundMethod !== method) {
			const original = method === 'cash' ? '' : ` or by ${paymentLabels[method]}`;
			throw new DomainError(`This bill can be refunded in cash${original} only.`);
		}
		const number = await nextNumber(tx, `return-${year}`);
		const returnNumber = `R${year}/${String(number).padStart(6, '0')}`;
		const [{ returnId }] = await tx
			.insert(saleReturn)
			.values({
				returnNumber,
				saleId,
				businessDate,
				refundMethod,
				refund: 0,
				processedBy: ctx.user.id,
				approvedBy,
				createdAt: ctx.now
			})
			.returning({ returnId: saleReturn.id });

		let refund = 0;
		const items = [];
		for (const line of lines) {
			const taken = await takeBack(tx, ctx, saleId, returnId, line);
			refund += taken.refund;
			items.push(taken.description);
		}
		await tx.update(saleReturn).set({ refund }).where(eq(saleReturn.id, returnId));
		await tx.insert(payment).values({
			saleId,
			saleReturnId: returnId,
			kind: 'refund',
			method: refundMethod,
			status: 'succeeded',
			amount: refund,
			businessDate,
			createdAt: ctx.now
		});
		const summary = `Return ${returnNumber} on bill ${bill.invoiceNumber}, ${formatRupees(refund)} refunded`;
		const reason = items.join('; ');
		await audit(tx, ctx, {
			action: 'sale.return',
			entityId: returnId,
			summary,
			reason,
			approvedBy
		});
		await recordQualityIssue(tx, ctx, {
			category: 'customer_return',
			sourceId: returnId,
			description: `${summary}: ${reason}`
		});
		return { returnId, refund };
	});
}

/** Books one returned item against the batches it was sold from. */
async function takeBack(
	tx: Transaction,
	ctx: Context,
	saleId: number,
	returnId: number,
	input: ReturnLineInput
) {
	const { saleLineId, quantity, reason } = input;
	const [sold] = await tx
		.select()
		.from(saleLine)
		.where(and(eq(saleLine.id, saleLineId), eq(saleLine.saleId, saleId)));
	if (!sold) throw new DomainError('That item is not on this bill.');
	const allocations = await tx
		.select({ allocation: saleLineBatch, expiryDate: batch.expiryDate })
		.from(saleLineBatch)
		.innerJoin(batch, eq(batch.id, saleLineBatch.batchId))
		.where(eq(saleLineBatch.saleLineId, saleLineId))
		.orderBy(asc(saleLineBatch.id));
	let returned = allocations.reduce((total, a) => total + a.allocation.returnedQuantity, 0);
	const left = sold.quantity - returned;
	if (left === 0) throw new DomainError(`${sold.productName} has already been returned.`);
	if (quantity > left) {
		throw new DomainError(
			`Only ${formatQuantity(left, sold.unit)} of ${sold.productName} can still be returned.`
		);
	}

	/** Returned quantities by what really happens to them. */
	const parts = { expired: 0, resellable: 0, damaged: 0 };
	let needed = quantity;
	for (const { allocation, expiryDate } of allocations) {
		const take = Math.min(needed, allocation.quantity - allocation.returnedQuantity);
		if (take === 0) continue;
		needed -= take;
		await tx
			.update(saleLineBatch)
			.set({ returnedQuantity: allocation.returnedQuantity + take })
			.where(eq(saleLineBatch.id, allocation.id));
		if (input.condition === 'damaged') {
			parts.damaged += take;
		} else if (expiryDate && expiryDate < today(ctx)) {
			parts.expired += take;
		} else {
			parts.resellable += take;
			await moveStock(
				tx,
				ctx,
				{ batchId: allocation.batchId, quantity: take },
				{ type: 'return', sourceId: returnId, reason }
			);
		}
	}

	const refund = refundFor(sold, returned, quantity);
	for (const part of ['expired', 'resellable', 'damaged'] as const) {
		if (parts[part] === 0) continue;
		await tx.insert(saleReturnLine).values({
			saleReturnId: returnId,
			saleLineId,
			quantity: parts[part],
			condition: part === 'resellable' ? 'resellable' : 'damaged',
			reason: part === 'expired' ? `${reason} (batch expired)` : reason,
			refund: refundFor(sold, returned, parts[part])
		});
		returned += parts[part];
	}
	return {
		refund,
		description: `${formatQuantity(quantity, sold.unit)} ${sold.productName}, ${input.condition} (${reason})`
	};
}
