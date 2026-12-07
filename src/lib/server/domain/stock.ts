import { and, asc, eq, gt, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Executor, Transaction } from '../db/client.ts';
import { batch, stockMovement } from '../db/schema.ts';
import { type Context, DomainError, requireInteger, today } from './context.ts';

/*
 * The only code that changes batch quantities. Every change writes a stock
 * movement, so the ledger always explains the stock.
 */

type MovementDetails = Pick<typeof stockMovement.$inferInsert, 'type' | 'sourceId' | 'reason'>;

/** Adds a new batch and its first movement. Returns the batch id. */
export async function addBatch(
	tx: Transaction,
	ctx: Context,
	input: {
		productId: number;
		batchNumber: string;
		expiryDate: string | null;
		cost: number;
		quantity: number;
	},
	movement: MovementDetails
): Promise<number> {
	const { quantity, ...details } = input;
	requireInteger(quantity, 1, 'Quantity must be more than zero.');
	requireInteger(details.cost, 0, 'Cost must be zero or more.');
	const [created] = await tx
		.insert(batch)
		.values({ ...details, remainingQuantity: quantity, receivedAt: ctx.now })
		.returning({ id: batch.id });
	await tx.insert(stockMovement).values({
		...movement,
		batchId: created.id,
		productId: details.productId,
		quantity,
		userId: ctx.user.id,
		createdAt: ctx.now
	});
	return created.id;
}

/** Changes an existing batch by a signed quantity. Refuses to go below zero. */
export async function moveStock(
	tx: Transaction,
	ctx: Context,
	change: { batchId: number; quantity: number },
	movement: MovementDetails
) {
	if (!Number.isSafeInteger(change.quantity) || change.quantity === 0) {
		throw new DomainError('Quantity must not be zero.');
	}
	const remaining = sql`${batch.remainingQuantity} + ${change.quantity}`;
	const [updated] = await tx
		.update(batch)
		.set({ remainingQuantity: remaining })
		.where(and(eq(batch.id, change.batchId), gte(remaining, 0)))
		.returning({ productId: batch.productId });
	if (!updated) throw new DomainError('Not enough stock in this batch.');
	await tx.insert(stockMovement).values({
		...movement,
		batchId: change.batchId,
		productId: updated.productId,
		quantity: change.quantity,
		userId: ctx.user.id,
		createdAt: ctx.now
	});
}

const saleable = (ctx: Context) =>
	and(
		gt(batch.remainingQuantity, 0),
		or(isNull(batch.expiryDate), gte(batch.expiryDate, today(ctx)))
	);

/** Saleable quantity per product id. Expired batches do not count; a missing id means none. */
export async function availableStock(
	executor: Executor,
	ctx: Context,
	productIds?: number[]
): Promise<Map<number, number>> {
	const rows = await executor
		.select({
			productId: batch.productId,
			quantity: sql`sum(${batch.remainingQuantity})`.mapWith(Number)
		})
		.from(batch)
		.where(and(saleable(ctx), productIds && inArray(batch.productId, productIds)))
		.groupBy(batch.productId);
	return new Map(rows.map((r) => [r.productId, r.quantity]));
}

/**
 * Chooses batches for a sale: earliest expiry first, batches without expiry
 * last, oldest receipt first within a tie. Returns null when stock is short.
 * Does not change stock.
 */
export async function chooseBatches(
	tx: Transaction,
	ctx: Context,
	productId: number,
	quantity: number
): Promise<{ batchId: number; quantity: number; cost: number }[] | null> {
	const candidates = await tx
		.select()
		.from(batch)
		.where(and(eq(batch.productId, productId), saleable(ctx)))
		.orderBy(
			sql`${batch.expiryDate} is null`,
			asc(batch.expiryDate),
			asc(batch.receivedAt),
			asc(batch.id)
		);
	const chosen = [];
	let needed = quantity;
	for (const b of candidates) {
		if (needed === 0) break;
		const take = Math.min(needed, b.remainingQuantity);
		chosen.push({ batchId: b.id, quantity: take, cost: b.cost });
		needed -= take;
	}
	return needed === 0 ? chosen : null;
}
