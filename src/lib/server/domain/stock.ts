import { and, asc, gt, inArray, not, sql } from 'drizzle-orm';
import { hasExpired, isCalendarDate } from '#lib/dates.ts';
import type { Executor, Transaction } from '../db/client.ts';
import { batch, stockMovement } from '../db/schema.ts';
import {
	type Context,
	DomainError,
	inInsertOrder,
	inParts,
	requireInteger,
	today,
	valuesById
} from './context.ts';

/*
 * The only code that changes batch quantities. Every change writes a stock
 * movement, so the ledger always explains the stock.
 */

type MovementDetails = Pick<typeof stockMovement.$inferInsert, 'type' | 'sourceId' | 'reason'>;

async function addMovements(
	tx: Transaction,
	ctx: Context,
	movements: (MovementDetails & { batchId: number; productId: number; quantity: number })[]
) {
	const rows = movements.map((m) => ({ ...m, userId: ctx.user.id, createdAt: ctx.now }));
	for (const part of inParts(rows)) await tx.insert(stockMovement).values(part);
}

/** Adds new batches and their first movements. Returns the batch ids in the same order. */
export async function addBatches(
	tx: Transaction,
	ctx: Context,
	batches: {
		productId: number;
		batchNumber: string;
		expiryDate: string | null;
		cost: number;
		quantity: number;
	}[],
	movement: MovementDetails
): Promise<number[]> {
	const rows = batches.map(({ quantity, ...details }) => {
		requireInteger(quantity, 1, 'Quantity must be more than zero.');
		requireInteger(details.cost, 0, 'Cost must be zero or more.');
		return { ...details, remainingQuantity: quantity, receivedAt: ctx.now };
	});
	const ids: number[] = [];
	for (const part of inParts(rows)) {
		const created = await tx.insert(batch).values(part).returning({ id: batch.id });
		ids.push(...inInsertOrder(created));
	}
	await addMovements(
		tx,
		ctx,
		batches.map(({ productId, quantity }, i) => ({
			...movement,
			batchId: ids[i],
			productId,
			quantity
		}))
	);
	return ids;
}

/** Changes existing batches by signed quantities. Refuses to take any of them below zero. */
export async function moveStock(
	tx: Transaction,
	ctx: Context,
	changes: {
		batchId: number;
		quantity: number;
		/** When it differs from the reason in `movement`. */
		reason?: string;
	}[],
	movement: MovementDetails
) {
	if (changes.length === 0) return;
	const totals = new Map<number, number>();
	for (const { batchId, quantity } of changes) {
		if (!Number.isSafeInteger(quantity) || quantity === 0) {
			throw new DomainError('Quantity must not be zero.');
		}
		totals.set(batchId, (totals.get(batchId) ?? 0) + quantity);
	}
	const { value, included } = valuesById(batch.id, totals);
	const remaining = sql`${batch.remainingQuantity} + ${value}`;
	const updated = await tx
		.update(batch)
		.set({ remainingQuantity: remaining })
		.where(and(included, sql`${remaining} >= 0`))
		.returning({ id: batch.id, productId: batch.productId });
	if (updated.length < totals.size) throw new DomainError('Not enough stock in this batch.');
	const productIds = new Map(updated.map((b) => [b.id, b.productId]));
	await addMovements(
		tx,
		ctx,
		changes.map((change) => ({
			...movement,
			...change,
			productId: productIds.get(change.batchId)!
		}))
	);
}

/** True for a batch that may no longer be sold on `date`. */
export const isExpired = (date: string) =>
	sql`(${batch.expiryDate} is not null and ${batch.expiryDate} < ${date})`;

/** Earliest expiry first, batches without expiry last, oldest receipt first within a tie. */
export const sellingOrder = [
	sql`${batch.expiryDate} is null`,
	asc(batch.expiryDate),
	asc(batch.receivedAt),
	asc(batch.id)
];

/**
 * The expiry date of incoming goods, or null for goods that do not expire. That
 * must be said with `noExpiry`, or a forgotten date would never expire.
 */
export function requireExpiry(
	goods: { expiryDate?: string | null; noExpiry?: boolean },
	name: string
): string | null {
	if (goods.expiryDate) {
		if (isCalendarDate(goods.expiryDate)) return goods.expiryDate;
		throw new DomainError(`Enter a valid expiry date for ${name}.`);
	}
	if (goods.noExpiry) return null;
	throw new DomainError(`Enter the expiry date of ${name}, or tick "No expiry".`);
}

/** Saleable quantity per product id. Expired batches do not count; a missing id means none. */
export async function availableStock(
	executor: Executor,
	ctx: Context
): Promise<Map<number, number>> {
	const rows = await executor
		.select({
			productId: batch.productId,
			quantity: sql`sum(${batch.remainingQuantity})`.mapWith(Number)
		})
		.from(batch)
		.where(and(gt(batch.remainingQuantity, 0), not(isExpired(today(ctx)))))
		.groupBy(batch.productId);
	return new Map(rows.map((r) => [r.productId, r.quantity]));
}

/** Reads the batches of some products once, to check and choose stock for a whole cart. */
export async function readShelf(executor: Executor, ctx: Context, productIds: number[]) {
	const batches = await executor
		.select()
		.from(batch)
		.where(and(inArray(batch.productId, productIds), gt(batch.remainingQuantity, 0)))
		.orderBy(...sellingOrder);
	const onShelf = Map.groupBy(batches, (b) => b.productId);
	const saleable = Map.groupBy(
		batches
			.filter((b) => !hasExpired(b.expiryDate, today(ctx)))
			.map((b) => ({ ...b, left: b.remainingQuantity })),
		(b) => b.productId
	);
	return {
		/** Saleable quantity. */
		available: (productId: number) =>
			(saleable.get(productId) ?? []).reduce((sum, b) => sum + b.remainingQuantity, 0),
		/** Nothing can be sold, but expired stock is still there. */
		onlyExpired: (productId: number) => onShelf.has(productId) && !saleable.has(productId),
		/**
		 * Sets batches aside in selling order, so the next call finds only the rest.
		 * Returns null when stock is short. Does not change stock.
		 */
		take(productId: number, quantity: number) {
			const chosen: { batchId: number; quantity: number; cost: number }[] = [];
			let needed = quantity;
			for (const b of saleable.get(productId) ?? []) {
				const take = Math.min(needed, b.left);
				if (take === 0) continue;
				chosen.push({ batchId: b.id, quantity: take, cost: b.cost });
				b.left -= take;
				needed -= take;
			}
			return needed === 0 ? chosen : null;
		}
	};
}
