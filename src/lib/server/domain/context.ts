import { sql } from 'drizzle-orm';
import { dateInIndia } from '#lib/dates.ts';
import type { Database, Executor, Transaction } from '../db/client.ts';
import { auditLog, counter, qualityIssue } from '../db/schema.ts';

export type Role = 'owner' | 'cashier';

/** Everything an operation needs from outside: the database, who is acting and the time. */
export interface Context {
	db: Database;
	user: { id: string; role: Role };
	now: Date;
}

/** A broken business rule. The message is shown to the user. */
export class DomainError extends Error {
	override name = 'DomainError';
}

export function requireOwner(ctx: Context) {
	if (ctx.user.role !== 'owner') throw new DomainError('Only the Owner can do this.');
}

export const today = (ctx: Context) => dateInIndia(ctx.now);

/** Returns the trimmed text, or refuses when it is empty. */
export function requireText(value: string, message: string): string {
	const trimmed = value.trim();
	if (!trimmed) throw new DomainError(message);
	return trimmed;
}

export function requireInteger(value: number, min: number, message: string) {
	if (!Number.isSafeInteger(value) || value < min) throw new DomainError(message);
}

/** True when a write broke the UNIQUE constraint on `column`, given as 'table.column'. */
export function isUniqueViolation(error: unknown, column: string): boolean {
	for (let e = error; e instanceof Error; e = e.cause) {
		if (e.message.includes(`UNIQUE constraint failed: ${column}`)) return true;
	}
	return false;
}

/** Next number in a series. Call inside the transaction that uses it, so numbers have no gaps. */
export async function nextNumber(tx: Transaction, name: string): Promise<number> {
	const [row] = await tx
		.insert(counter)
		.values({ name, value: 1 })
		.onConflictDoUpdate({ target: counter.name, set: { value: sql`${counter.value} + 1` } })
		.returning();
	return row.value;
}

export async function audit(
	tx: Executor,
	ctx: Context,
	entry: {
		/** Dotted name such as 'sale.void'. */
		action: string;
		entityId: string | number;
		summary: string;
		reason?: string;
		approvedBy?: string;
	}
) {
	await tx.insert(auditLog).values({
		...entry,
		entityId: String(entry.entityId),
		userId: ctx.user.id,
		createdAt: ctx.now
	});
}

/** Records a quality issue. Call inside the transaction of the event that caused it. */
export async function recordQualityIssue(
	tx: Executor,
	ctx: Context,
	issue: {
		category: (typeof qualityIssue.$inferInsert)['category'];
		description: string;
		sourceId?: number;
		/** Defaults to today. */
		occurredOn?: string;
	}
) {
	await tx.insert(qualityIssue).values({
		...issue,
		occurredOn: issue.occurredOn ?? today(ctx),
		createdBy: ctx.user.id,
		createdAt: ctx.now
	});
}
