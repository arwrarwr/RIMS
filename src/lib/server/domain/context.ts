import { type Column, sql } from 'drizzle-orm';
import { dateInIndia, financialYear } from '#lib/dates.ts';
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

/** A GSTIN is optional, but must have the right shape when given. */
export function parseGstin(value: string): string {
	const gstin = value.trim().toUpperCase();
	if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
		throw new DomainError('The GSTIN is not valid.');
	}
	return gstin;
}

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

/** True when a write broke the UNIQUE constraint on `column`, given as 'table.column'. */
export function isUniqueViolation(error: unknown, column: string): boolean {
	for (let e = error; e instanceof Error; e = e.cause) {
		if (e.message.includes(`UNIQUE constraint failed: ${column}`)) return true;
	}
	return false;
}

const documentSeries = {
	invoice: { prefix: '', digits: 6 },
	return: { prefix: 'R', digits: 6 },
	purchaseOrder: { prefix: 'PO/', digits: 4 },
	goodsReceipt: { prefix: 'GRN/', digits: 4 }
};

/**
 * Next document number within the financial year, such as 'PO/26-27/0001'. Call
 * inside the transaction that uses it, so numbers have no gaps.
 */
export async function nextDocumentNumber(
	tx: Transaction,
	ctx: Context,
	document: keyof typeof documentSeries
): Promise<string> {
	const { prefix, digits } = documentSeries[document];
	const series = prefix + financialYear(today(ctx));
	const [row] = await tx
		.insert(counter)
		.values({ name: series, value: 1 })
		.onConflictDoUpdate({ target: counter.name, set: { value: sql`${counter.value} + 1` } })
		.returning();
	return `${series}/${String(row.value).padStart(digits, '0')}`;
}

/*
 * Turso ends a transaction after about five seconds and every statement is a
 * round trip, so operations write many rows with one statement.
 */

/** Rows for multi-row inserts, in parts that stay below SQLite's limit of 32,766 parameters. */
export function inParts<T>(rows: T[]): T[][] {
	const size = 1_000;
	return Array.from({ length: Math.ceil(rows.length / size) }, (_, i) =>
		rows.slice(i * size, (i + 1) * size)
	);
}

/** Ids from a multi-row insert. SQLite counts them up row by row but may return them in any order. */
export const inInsertOrder = (created: { id: number }[]) =>
	created.map((row) => row.id).sort((a, b) => a - b);

/** A value per row id for one UPDATE, sent as a single parameter. */
export function valuesById(id: Column, values: ReadonlyMap<number, number | string>) {
	const pairs = sql`json_each(${JSON.stringify([...values])})`;
	return {
		/** The value of the row being updated. */
		value: sql`(select value ->> 1 from ${pairs} where value ->> 0 = ${id})`,
		/** True for the rows that have a value. */
		included: sql`${id} in (select value ->> 0 from ${pairs})`
	};
}

interface AuditEntry {
	/** Dotted name such as 'sale.void'. */
	action: string;
	entityId: string | number;
	summary: string;
	reason?: string;
	approvedBy?: string;
}

export async function audit(tx: Executor, ctx: Context, ...entries: AuditEntry[]) {
	const rows = entries.map((entry) => ({
		...entry,
		entityId: String(entry.entityId),
		userId: ctx.user.id,
		createdAt: ctx.now
	}));
	for (const part of inParts(rows)) await tx.insert(auditLog).values(part);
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
