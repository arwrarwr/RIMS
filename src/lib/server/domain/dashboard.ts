import { and, between, eq, sql } from 'drizzle-orm';
import { addDays } from '#lib/dates.ts';
import { payment, paymentMethods, sale } from '../db/schema.ts';
import { billErrorChart } from './bill-errors.ts';
import { type Context, requireOwner, today } from './context.ts';
import type { DateRange } from './period.ts';
import { paretoOfIssues } from './quality-issues.ts';
import { salesReport } from './reports.ts';
import { supplierScorecards } from './supplier-scorecards.ts';

/** Bills per payment method. Voided bills do not count. */
async function billsByMethod(ctx: Context, range: DateRange) {
	const rows = await ctx.db
		.select({ method: payment.method, bills: sql`count(*)`.mapWith(Number) })
		.from(payment)
		.innerJoin(sale, eq(sale.id, payment.saleId))
		.where(
			and(
				eq(payment.kind, 'payment'),
				eq(payment.status, 'succeeded'),
				eq(sale.status, 'completed'),
				between(sale.businessDate, range.from, range.to)
			)
		)
		.groupBy(payment.method);
	return paymentMethods.map((method) => ({
		method,
		bills: rows.find((r) => r.method === method)?.bills ?? 0
	}));
}

/** The figures behind the dashboard graphs. Sales are net of returns. */
export async function dashboardGraphs(ctx: Context, range: DateRange) {
	requireOwner(ctx);
	const [report, methods, errors, issues, { suppliers }] = await Promise.all([
		salesReport(ctx, range, 'day'),
		billsByMethod(ctx, range),
		billErrorChart(ctx, range),
		paretoOfIssues(ctx, range),
		supplierScorecards(ctx, range)
	]);
	const { total, periods, categories } = report;
	const sales = total.sales - total.returns;

	const byDate = new Map(periods.map((p) => [p.period, p]));
	// Starts at the first day with sales, and leaves out today because it is not over yet.
	const yesterday = addDays(today(ctx), -1);
	const end = range.to < yesterday ? range.to : yesterday;
	const days: { date: string; sales: number; bills: number }[] = [];
	for (let date = periods.at(-1)?.period; date && date <= end; date = addDays(date, 1)) {
		const day = byDate.get(date);
		days.push({ date, sales: day ? day.sales - day.returns : 0, bills: day?.bills ?? 0 });
	}

	return {
		sales,
		margin: total.margin,
		/** Of net sales before GST. */
		marginRate: total.taxable > 0 ? (total.margin * 100) / total.taxable : null,
		bills: total.bills,
		averageBill: total.bills ? total.sales / total.bills : null,
		days,
		categories: categories.filter((c) => c.sales > 0),
		methods,
		errors: { points: errors.points, centre: errors.centre },
		issues: issues.bars,
		/** Suppliers with judged orders, least punctual first. */
		suppliers: suppliers
			.flatMap(({ id, name, orders, onTime, onTimeRate }) =>
				onTimeRate === null ? [] : [{ id, name, orders, onTime, onTimeRate }]
			)
			.sort((a, b) => a.onTimeRate - b.onTimeRate)
	};
}
