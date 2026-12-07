import { and, asc, desc, eq, getTableColumns, lt, notInArray, sql } from 'drizzle-orm';
import { formatDate, isCalendarDate } from '#lib/dates.ts';
import { formatRupees } from '#lib/money.ts';
import type { Executor } from '../db/client.ts';
import { dayClosing, payment, paymentMethods, sale, user } from '../db/schema.ts';
import {
	audit,
	type Context,
	DomainError,
	recordQualityIssue,
	requireInteger,
	requireOwner,
	today
} from './context.ts';

/** Sales, voids and returns are refused once their day is closed. */
export async function requireDayOpen(executor: Executor, businessDate: string) {
	if (await executor.$count(dayClosing, eq(dayClosing.businessDate, businessDate))) {
		throw new DomainError(`${formatDate(businessDate)} is already closed.`);
	}
}

/** Money that really moved on a day. Failed and reversed payments do not count. */
async function methodTotals(executor: Executor, businessDate: string) {
	const rows = await executor
		.select({
			method: payment.method,
			kind: payment.kind,
			amount: sql`sum(${payment.amount})`.mapWith(Number)
		})
		.from(payment)
		.where(and(eq(payment.businessDate, businessDate), eq(payment.status, 'succeeded')))
		.groupBy(payment.method, payment.kind);
	const totals = (method: (typeof paymentMethods)[number]) => {
		const amount = (kind: 'payment' | 'refund') =>
			rows.find((r) => r.method === method && r.kind === kind)?.amount ?? 0;
		return {
			in: amount('payment'),
			out: amount('refund'),
			net: amount('payment') - amount('refund')
		};
	};
	return { cash: totals('cash'), upi: totals('upi'), card: totals('card') };
}

/** Payments and refunds per method, with the number of bills (voided ones included). */
export async function dayTotals(ctx: Context, businessDate: string) {
	requireOwner(ctx);
	const onDay = eq(sale.businessDate, businessDate);
	return {
		...(await methodTotals(ctx.db, businessDate)),
		bills: await ctx.db.$count(sale, onDay),
		voided: await ctx.db.$count(sale, and(onDay, eq(sale.status, 'voided')))
	};
}

/**
 * Closes a day for good by comparing counted cash with what should be in the
 * drawer. Closing today stops the till, so it needs `confirmToday`.
 */
export async function closeDay(
	ctx: Context,
	input: {
		businessDate: string;
		openingCash: number;
		countedCash: number;
		notes: string;
		confirmToday?: boolean;
	}
) {
	requireOwner(ctx);
	const { businessDate, openingCash, countedCash } = input;
	if (!isCalendarDate(businessDate)) throw new DomainError('The date is not valid.');
	if (businessDate > today(ctx)) throw new DomainError('A future day cannot be closed.');
	if (businessDate === today(ctx) && !input.confirmToday) {
		throw new DomainError(
			'Closing today stops all sales, voids and returns for the rest of the day. Confirm that you want this.'
		);
	}
	requireInteger(openingCash, 0, 'Enter the opening cash.');
	requireInteger(countedCash, 0, 'Enter the counted cash.');
	return ctx.db.transaction(async (tx) => {
		await requireDayOpen(tx, businessDate);
		const { cash, upi, card } = await methodTotals(tx, businessDate);
		const expectedCash = openingCash + cash.net;
		const variance = countedCash - expectedCash;
		const [closing] = await tx
			.insert(dayClosing)
			.values({
				businessDate,
				openingCash,
				cashIn: cash.in,
				cashOut: cash.out,
				expectedCash,
				countedCash,
				variance,
				upiTotal: upi.net,
				cardTotal: card.net,
				notes: input.notes.trim(),
				closedBy: ctx.user.id,
				createdAt: ctx.now
			})
			.returning();
		const result =
			variance === 0
				? 'cash matches'
				: `${formatRupees(Math.abs(variance))} ${variance < 0 ? 'short' : 'over'}`;
		const summary = `Closed ${formatDate(businessDate)}: ${result}`;
		await audit(tx, ctx, {
			action: 'day.close',
			entityId: closing.id,
			summary,
			reason: closing.notes
		});
		if (variance !== 0) {
			await recordQualityIssue(tx, ctx, {
				category: 'cash_variance',
				sourceId: closing.id,
				description: `Cash was ${result}${closing.notes ? `: ${closing.notes}` : ''}`,
				occurredOn: businessDate
			});
		}
		return closing;
	});
}

/** Closings, latest day first, at most 60. */
export async function listClosings(ctx: Context) {
	requireOwner(ctx);
	return ctx.db
		.select({ ...getTableColumns(dayClosing), closedBy: user.name })
		.from(dayClosing)
		.innerJoin(user, eq(user.id, dayClosing.closedBy))
		.orderBy(desc(dayClosing.businessDate))
		.limit(60);
}

/** The closing of one day, if it is closed. */
export async function getClosing(ctx: Context, businessDate: string) {
	requireOwner(ctx);
	const [closing] = await ctx.db
		.select()
		.from(dayClosing)
		.where(eq(dayClosing.businessDate, businessDate));
	return closing;
}

/** Earlier days with payments that nobody closed, oldest first. */
export async function unclosedDays(ctx: Context): Promise<string[]> {
	requireOwner(ctx);
	const closed = ctx.db.select({ date: dayClosing.businessDate }).from(dayClosing);
	const rows = await ctx.db
		.selectDistinct({ date: payment.businessDate })
		.from(payment)
		.where(
			and(
				eq(payment.status, 'succeeded'),
				lt(payment.businessDate, today(ctx)),
				notInArray(payment.businessDate, closed)
			)
		)
		.orderBy(asc(payment.businessDate));
	return rows.map((r) => r.date);
}
