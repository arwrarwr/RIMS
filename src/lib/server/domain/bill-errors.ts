import { and, asc, between, eq, or, sql } from 'drizzle-orm';
import { sale, saleReturn, user } from '../db/schema.ts';
import { type Context, requireOwner } from './context.ts';
import type { DateRange } from './period.ts';

export const hasReturn = sql`exists (select 1 from ${saleReturn} where ${saleReturn.saleId} = ${sale.id})`;

/** A bill with several problems is still one bill, counted on its sale date. */
export const isProblemBill = or(eq(sale.status, 'voided'), hasReturn);

/** Smallest expected number of good and of bad bills for the limits to be trusted. */
const MIN_EXPECTED = 5;

/** Daily share of bills later voided or returned, with three-sigma limits. Skips days without bills. */
export async function billErrorChart(ctx: Context, range: DateRange) {
	requireOwner(ctx);
	const days = await ctx.db
		.select({
			date: sale.businessDate,
			bills: sql`count(*)`.mapWith(Number),
			errors: sql`sum(${isProblemBill})`.mapWith(Number)
		})
		.from(sale)
		.where(between(sale.businessDate, range.from, range.to))
		.groupBy(sale.businessDate)
		.orderBy(asc(sale.businessDate));
	const bills = days.reduce((sum, d) => sum + d.bills, 0);
	const errors = days.reduce((sum, d) => sum + d.errors, 0);
	const centre = bills ? errors / bills : null;
	const p = centre ?? 0;
	const rarer = Math.min(errors, bills - errors);
	const points = days.map((d) => {
		const rate = d.errors / d.bills;
		const spread = 3 * Math.sqrt((p * (1 - p)) / d.bills);
		const upper = Math.min(1, p + spread);
		const lower = Math.max(0, p - spread);
		// The tolerance keeps a point that lies exactly on a limit inside it.
		const outOfControl = rate > upper + 1e-9 || rate < lower - 1e-9;
		return { ...d, rate, upper, lower, outOfControl };
	});
	return {
		points,
		centre,
		bills,
		errors,
		/** Days with too few bills for the limits to mean much. */
		unreliableDays: days.filter((d) => d.bills * rarer < MIN_EXPECTED * bills).length,
		/** Bills a day needs for reliable limits. Null when every bill had the same result. */
		billsNeeded: rarer ? Math.ceil((MIN_EXPECTED * bills) / rarer) : null
	};
}

/** The voided or returned bills behind the p-chart, by sale date. */
export async function listProblemBills(ctx: Context, range: DateRange) {
	requireOwner(ctx);
	return ctx.db
		.select({
			id: sale.id,
			invoiceNumber: sale.invoiceNumber,
			businessDate: sale.businessDate,
			total: sale.total,
			cashier: user.name,
			voidReason: sale.voidReason,
			voided: sql`${sale.status} = 'voided'`.mapWith(Boolean),
			returns: ctx.db.$count(saleReturn, eq(saleReturn.saleId, sale.id)),
			returnReasons: sql<string | null>`(
				select group_concat(distinct srl.reason) from sale_return_line srl
				join sale_return sr on sr.id = srl.sale_return_id where sr.sale_id = ${sale.id})`
		})
		.from(sale)
		.innerJoin(user, eq(user.id, sale.cashierId))
		.where(and(between(sale.businessDate, range.from, range.to), isProblemBill))
		.orderBy(asc(sale.businessDate), asc(sale.id));
}
