import { and, asc, eq } from 'drizzle-orm';
import { daysBetween, hasExpired } from '#lib/dates.ts';
import { formatQuantity, formatRupees } from '#lib/money.ts';
import { type PaymentMethod, paymentLabels, refundFor, RETURN_DAYS } from '#lib/payments.ts';
import type { Executor } from '../db/client.ts';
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
	inParts,
	nextDocumentNumber,
	problemOf,
	recordQualityIssue,
	requireInteger,
	requireText,
	today,
	valuesById
} from './context.ts';
import { requireDayOpen } from './day-closing.ts';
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

/** The return already saved by an earlier copy of the same request, if any. */
async function findReturn(executor: Executor, input: { requestKey: string; saleId: number }) {
	const [found] = await executor
		.select({ returnId: saleReturn.id, refund: saleReturn.refund })
		.from(saleReturn)
		.where(and(eq(saleReturn.requestKey, input.requestKey), eq(saleReturn.saleId, input.saleId)));
	return found;
}

/**
 * Takes back items from a bill. One `lines` entry per item and condition, so a
 * bill line can come back partly resellable and partly damaged. A repeated
 * request key returns the first result.
 */
export async function processReturn(
	ctx: Context,
	input: {
		/** Made by the form once per return. */
		requestKey: string;
		saleId: number;
		lines: ReturnLineInput[];
		refundMethod: PaymentMethod;
		pin: string;
	}
): Promise<{ returnId: number; refund: number }> {
	const { requestKey, saleId, refundMethod } = input;
	requireText(requestKey, 'The request key is missing.');
	const earlier = await findReturn(ctx.db, input);
	if (earlier) return earlier;
	if (input.lines.length === 0) throw new DomainError('Choose at least one item to return.');
	const lines = input.lines.map((line) => {
		requireInteger(line.quantity, 1, 'Enter a quantity for each returned item.');
		return { ...line, reason: requireText(line.reason, 'Enter a reason for each returned item.') };
	});
	await requireReturnable(ctx.db, ctx, saleId);
	const approvedBy = await approveWithPin(ctx, input.pin);
	const businessDate = today(ctx);

	return ctx.db.transaction(async (tx) => {
		const twin = await findReturn(tx, input);
		if (twin) return twin;
		const bill = await requireReturnable(tx, ctx, saleId);
		const [{ method }] = await tx
			.select({ method: payment.method })
			.from(payment)
			.where(and(eq(payment.saleId, saleId), eq(payment.kind, 'payment')));
		if (refundMethod !== 'cash' && refundMethod !== method) {
			const original = method === 'cash' ? '' : ` or by ${paymentLabels[method]}`;
			throw new DomainError(`This bill can be refunded in cash${original} only.`);
		}
		const { refund, items, returnLines, restocked, returnedQuantities } = await planReturn(
			tx,
			ctx,
			saleId,
			lines
		);

		const returnNumber = await nextDocumentNumber(tx, ctx, 'return');
		const [{ returnId }] = await tx
			.insert(saleReturn)
			.values({
				returnNumber,
				requestKey,
				saleId,
				businessDate,
				refundMethod,
				refund,
				processedBy: ctx.user.id,
				approvedBy,
				createdAt: ctx.now
			})
			.returning({ returnId: saleReturn.id });
		for (const part of inParts(returnLines)) {
			await tx
				.insert(saleReturnLine)
				.values(part.map((line) => ({ saleReturnId: returnId, ...line })));
		}
		const { value, included } = valuesById(saleLineBatch.id, returnedQuantities);
		await tx.update(saleLineBatch).set({ returnedQuantity: value }).where(included);
		await moveStock(tx, ctx, restocked, { type: 'return', sourceId: returnId });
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

/** Matches returned items with the batches they were sold from. Changes nothing. */
async function planReturn(
	executor: Executor,
	ctx: Context,
	saleId: number,
	lines: ReturnLineInput[]
) {
	const soldLines = await executor.select().from(saleLine).where(eq(saleLine.saleId, saleId));
	const allocations = await executor
		.select({
			id: saleLineBatch.id,
			saleLineId: saleLineBatch.saleLineId,
			batchId: saleLineBatch.batchId,
			quantity: saleLineBatch.quantity,
			returnedQuantity: saleLineBatch.returnedQuantity,
			expiryDate: batch.expiryDate
		})
		.from(saleLineBatch)
		.innerJoin(saleLine, eq(saleLine.id, saleLineBatch.saleLineId))
		.innerJoin(batch, eq(batch.id, saleLineBatch.batchId))
		.where(eq(saleLine.saleId, saleId))
		.orderBy(asc(saleLineBatch.id));

	const plan = {
		refund: 0,
		/** One description per returned item. */
		items: [] as string[],
		returnLines: [] as Omit<typeof saleReturnLine.$inferInsert, 'saleReturnId'>[],
		restocked: [] as { batchId: number; quantity: number; reason: string }[],
		/** New total per allocation that changes. */
		returnedQuantities: new Map<number, number>()
	};
	for (const { saleLineId, quantity, condition, reason } of lines) {
		const sold = soldLines.find((l) => l.id === saleLineId);
		if (!sold) throw new DomainError('That item is not on this bill.');
		const soldFrom = allocations.filter((a) => a.saleLineId === saleLineId);
		let returned = soldFrom.reduce((total, a) => total + a.returnedQuantity, 0);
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
		for (const allocation of soldFrom) {
			const take = Math.min(needed, allocation.quantity - allocation.returnedQuantity);
			if (take === 0) continue;
			needed -= take;
			allocation.returnedQuantity += take;
			plan.returnedQuantities.set(allocation.id, allocation.returnedQuantity);
			if (condition === 'damaged') {
				parts.damaged += take;
			} else if (hasExpired(allocation.expiryDate, today(ctx))) {
				parts.expired += take;
			} else {
				parts.resellable += take;
				plan.restocked.push({ batchId: allocation.batchId, quantity: take, reason });
			}
		}

		for (const part of ['expired', 'resellable', 'damaged'] as const) {
			if (parts[part] === 0) continue;
			const refund = refundFor(sold, returned, parts[part]);
			plan.returnLines.push({
				saleLineId,
				quantity: parts[part],
				condition: part === 'resellable' ? 'resellable' : 'damaged',
				reason: part === 'expired' ? `${reason} (batch expired)` : reason,
				refund
			});
			plan.refund += refund;
			returned += parts[part];
		}
		plan.items.push(
			`${formatQuantity(quantity, sold.unit)} ${sold.productName}, ${condition} (${reason})`
		);
	}
	return plan;
}
