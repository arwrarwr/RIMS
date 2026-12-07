import { and, asc, desc, eq, gte, lt } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { addDays } from '#lib/dates.ts';
import { auditLog, user } from '../db/schema.ts';
import { type Context, requireOwner } from './context.ts';
import { type DateRange, startOfDay } from './period.ts';

const PAGE_SIZE = 50;

/** Newest first, one page at a time, with the actions to filter by. */
export async function listAuditLog(
	ctx: Context,
	range: DateRange,
	options: { action?: string; page?: number } = {}
) {
	requireOwner(ctx);
	const where = and(
		gte(auditLog.createdAt, startOfDay(range.from)),
		lt(auditLog.createdAt, startOfDay(addDays(range.to, 1))),
		options.action ? eq(auditLog.action, options.action) : undefined
	);
	const approver = alias(user, 'approver');
	const [total, rows, actions] = await Promise.all([
		ctx.db.$count(auditLog, where),
		ctx.db
			.select({
				id: auditLog.id,
				action: auditLog.action,
				summary: auditLog.summary,
				reason: auditLog.reason,
				createdAt: auditLog.createdAt,
				user: user.name,
				approvedBy: approver.name
			})
			.from(auditLog)
			.innerJoin(user, eq(user.id, auditLog.userId))
			.leftJoin(approver, eq(approver.id, auditLog.approvedBy))
			.where(where)
			.orderBy(desc(auditLog.createdAt), desc(auditLog.id))
			.limit(PAGE_SIZE)
			.offset(((options.page ?? 1) - 1) * PAGE_SIZE),
		ctx.db.selectDistinct({ action: auditLog.action }).from(auditLog).orderBy(asc(auditLog.action))
	]);
	return {
		rows,
		total,
		pages: Math.ceil(total / PAGE_SIZE),
		actions: actions.map((a) => a.action)
	};
}
