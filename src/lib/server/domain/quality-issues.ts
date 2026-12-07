import { and, asc, between, desc, eq, sql } from 'drizzle-orm';
import { isCalendarDate } from '#lib/dates.ts';
import type { QualityCategory } from '#lib/quality.ts';
import { goodsReceipt, qualityIssue, saleReturn, user } from '../db/schema.ts';
import {
	type Context,
	DomainError,
	recordQualityIssue,
	requireOwner,
	requireText,
	today
} from './context.ts';
import type { DateRange } from './period.ts';

const PAGE_SIZE = 50;

export async function recordComplaint(
	ctx: Context,
	input: { description: string; occurredOn: string }
) {
	requireOwner(ctx);
	const description = requireText(input.description, 'Describe the complaint.');
	if (!isCalendarDate(input.occurredOn)) throw new DomainError('Date is not valid.');
	if (input.occurredOn > today(ctx)) throw new DomainError('The date is in the future.');
	await recordQualityIssue(ctx.db, ctx, {
		category: 'customer_complaint',
		description,
		occurredOn: input.occurredOn
	});
}

/** Newest first, one page at a time. */
export async function listIssues(
	ctx: Context,
	range: DateRange,
	options: { category?: QualityCategory; page?: number } = {}
) {
	requireOwner(ctx);
	const where = and(
		between(qualityIssue.occurredOn, range.from, range.to),
		options.category && eq(qualityIssue.category, options.category)
	);
	const total = await ctx.db.$count(qualityIssue, where);
	const rows = await ctx.db
		.select({
			id: qualityIssue.id,
			category: qualityIssue.category,
			/** The record to open: the bill of a return, the order of a goods receipt, else the source. */
			recordId: sql<
				number | null
			>`coalesce(${saleReturn.saleId}, ${goodsReceipt.purchaseOrderId}, ${qualityIssue.sourceId})`,
			description: qualityIssue.description,
			occurredOn: qualityIssue.occurredOn,
			recordedBy: user.name
		})
		.from(qualityIssue)
		.innerJoin(user, eq(user.id, qualityIssue.createdBy))
		.leftJoin(
			saleReturn,
			and(eq(qualityIssue.category, 'customer_return'), eq(saleReturn.id, qualityIssue.sourceId))
		)
		.leftJoin(
			goodsReceipt,
			and(eq(qualityIssue.category, 'goods_rejected'), eq(goodsReceipt.id, qualityIssue.sourceId))
		)
		.where(where)
		.orderBy(desc(qualityIssue.occurredOn), desc(qualityIssue.id))
		.limit(PAGE_SIZE)
		.offset(((options.page ?? 1) - 1) * PAGE_SIZE);
	return { rows, total, pages: Math.ceil(total / PAGE_SIZE) };
}

/** Issues per category, largest first. The vital few are those needed to reach 80%. */
export async function paretoOfIssues(ctx: Context, range: DateRange) {
	requireOwner(ctx);
	const count = sql`count(*)`.mapWith(Number);
	const rows = await ctx.db
		.select({ category: qualityIssue.category, count })
		.from(qualityIssue)
		.where(between(qualityIssue.occurredOn, range.from, range.to))
		.groupBy(qualityIssue.category)
		.orderBy(desc(count), asc(qualityIssue.category));
	const total = rows.reduce((sum, r) => sum + r.count, 0);
	let running = 0;
	const bars = rows.map((r) => {
		const vital = running * 100 < total * 80;
		running += r.count;
		return {
			...r,
			share: (r.count * 100) / total,
			cumulative: (running * 100) / total,
			vital
		};
	});
	return { bars, total };
}
