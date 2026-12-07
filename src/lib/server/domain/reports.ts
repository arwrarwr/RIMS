import { and, asc, between, type Column, eq, gt, sql } from 'drizzle-orm';
import { addDays, hasExpired } from '#lib/dates.ts';
import { comparableQuantity, lineAmount, splitGst } from '#lib/money.ts';
import {
	batch,
	category,
	product,
	sale,
	saleLine,
	saleLineBatch,
	saleReturn,
	saleReturnLine,
	stockMovement
} from '../db/schema.ts';
import { type Context, requireOwner, today } from './context.ts';
import type { DateRange } from './period.ts';

const MOVERS = 10;

/** What one product added to a day's figures. Returns are negative. */
interface Entry {
	date: string;
	productId: number;
	quantity: number;
	/** Including GST. */
	sales: number;
	returns: number;
	taxable: number;
	cost: number;
}

/** lineAmount() in SQL, for sums over many lines. */
const costOf = (unit: Column, quantity: Column, cost: Column) =>
	sql`case ${unit} when 'weight' then round(${quantity} * ${cost} / 1000.0) else ${quantity} * ${cost} end`;

async function salesEntries(ctx: Context, range: DateRange): Promise<Entry[]> {
	const soldInRange = and(
		eq(sale.status, 'completed'),
		between(sale.businessDate, range.from, range.to)
	);
	const returnedInRange = and(
		eq(sale.status, 'completed'),
		between(saleReturn.businessDate, range.from, range.to)
	);
	const [sold, costs, returned, restocked] = await Promise.all([
		ctx.db
			.select({
				date: sale.businessDate,
				productId: saleLine.productId,
				quantity: sql`sum(${saleLine.quantity})`.mapWith(Number),
				sales: sql`sum(${saleLine.total})`.mapWith(Number),
				taxable: sql`sum(${saleLine.taxable})`.mapWith(Number)
			})
			.from(saleLine)
			.innerJoin(sale, eq(sale.id, saleLine.saleId))
			.where(soldInRange)
			.groupBy(sale.businessDate, saleLine.productId),
		ctx.db
			.select({
				date: sale.businessDate,
				productId: saleLine.productId,
				cost: sql`sum(${costOf(saleLine.unit, saleLineBatch.quantity, saleLineBatch.cost)})`.mapWith(
					Number
				)
			})
			.from(saleLineBatch)
			.innerJoin(saleLine, eq(saleLine.id, saleLineBatch.saleLineId))
			.innerJoin(sale, eq(sale.id, saleLine.saleId))
			.where(soldInRange)
			.groupBy(sale.businessDate, saleLine.productId),
		ctx.db
			.select({
				date: saleReturn.businessDate,
				productId: saleLine.productId,
				gstRate: saleLine.gstRate,
				quantity: saleReturnLine.quantity,
				refund: saleReturnLine.refund
			})
			.from(saleReturnLine)
			.innerJoin(saleReturn, eq(saleReturn.id, saleReturnLine.saleReturnId))
			.innerJoin(saleLine, eq(saleLine.id, saleReturnLine.saleLineId))
			.innerJoin(sale, eq(sale.id, saleReturn.saleId))
			.where(returnedInRange),
		// Only resellable goods go back into a batch, so the ledger knows the exact cost given back.
		ctx.db
			.select({
				date: saleReturn.businessDate,
				productId: stockMovement.productId,
				unit: product.unit,
				quantity: stockMovement.quantity,
				cost: batch.cost
			})
			.from(stockMovement)
			.innerJoin(saleReturn, eq(saleReturn.id, stockMovement.sourceId))
			.innerJoin(sale, eq(sale.id, saleReturn.saleId))
			.innerJoin(batch, eq(batch.id, stockMovement.batchId))
			.innerJoin(product, eq(product.id, stockMovement.productId))
			.where(and(eq(stockMovement.type, 'return'), returnedInRange))
	]);
	const nothing = { quantity: 0, sales: 0, returns: 0, taxable: 0, cost: 0 };
	return [
		...sold.map((r) => ({ ...nothing, ...r })),
		...costs.map((r) => ({ ...nothing, ...r })),
		...returned.map(({ date, productId, gstRate, quantity, refund }) => ({
			...nothing,
			date,
			productId,
			quantity: -quantity,
			returns: refund,
			taxable: -splitGst(refund, gstRate).taxable
		})),
		...restocked.map(({ date, productId, unit, quantity, cost }) => ({
			...nothing,
			date,
			productId,
			cost: -lineAmount(unit, quantity, cost)
		}))
	];
}

function sumEntries(entries: Entry[]) {
	const sum = { sales: 0, returns: 0, taxable: 0, cost: 0, margin: 0 };
	for (const e of entries) {
		sum.sales += e.sales;
		sum.returns += e.returns;
		sum.taxable += e.taxable;
		sum.cost += e.cost;
	}
	sum.margin = sum.taxable - sum.cost;
	return sum;
}

/** Stretches a range to whole months, so that months can be compared. */
function wholeMonths(range: DateRange): DateRange {
	const nextMonth = addDays(`${range.to.slice(0, 7)}-28`, 4).slice(0, 7);
	return { from: `${range.from.slice(0, 7)}-01`, to: addDays(`${nextMonth}-01`, -1) };
}

/**
 * Sales and gross margin per day or month, per category and per product.
 * Voided bills do not count. Returns count in the period they happen in.
 */
export async function salesReport(ctx: Context, chosen: DateRange, by: 'day' | 'month') {
	requireOwner(ctx);
	const range = by === 'month' ? wholeMonths(chosen) : chosen;
	const [entries, billsPerDay, products, stock] = await Promise.all([
		salesEntries(ctx, range),
		ctx.db
			.select({ date: sale.businessDate, bills: sql`count(*)`.mapWith(Number) })
			.from(sale)
			.where(and(eq(sale.status, 'completed'), between(sale.businessDate, range.from, range.to)))
			.groupBy(sale.businessDate),
		ctx.db
			.select({
				id: product.id,
				name: product.name,
				unit: product.unit,
				active: product.active,
				category: category.name
			})
			.from(product)
			.innerJoin(category, eq(category.id, product.categoryId))
			.orderBy(asc(product.name)),
		remainingStock(ctx)
	]);

	const periodOf = (date: string) => (by === 'month' ? date.slice(0, 7) : date);
	const bills = new Map<string, number>();
	for (const day of billsPerDay) {
		const period = periodOf(day.date);
		bills.set(period, (bills.get(period) ?? 0) + day.bills);
	}
	const periods = [...Map.groupBy(entries, (e) => periodOf(e.date))]
		.map(([period, list]) => ({ period, bills: bills.get(period) ?? 0, ...sumEntries(list) }))
		.sort((a, b) => b.period.localeCompare(a.period));
	const total = {
		bills: billsPerDay.reduce((sum, d) => sum + d.bills, 0),
		...sumEntries(entries)
	};

	const productById = new Map(products.map((p) => [p.id, p]));
	const netSales = total.sales - total.returns;
	const categories = [...Map.groupBy(entries, (e) => productById.get(e.productId)!.category)]
		.map(([name, list]) => {
			const { sales, returns, taxable, margin } = sumEntries(list);
			const net = sales - returns;
			return {
				name,
				sales: net,
				taxable,
				margin,
				share: netSales > 0 ? (net * 100) / netSales : null
			};
		})
		.sort((a, b) => b.sales - a.sales);

	const stockByProduct = Map.groupBy(stock, (b) => b.productId);
	const entriesByProduct = Map.groupBy(entries, (e) => e.productId);
	const movement = products.map((p) => {
		const list = entriesByProduct.get(p.id) ?? [];
		const batches = stockByProduct.get(p.id) ?? [];
		const { sales, returns } = sumEntries(list);
		const quantity = list.reduce((sum, e) => sum + e.quantity, 0);
		return {
			...p,
			quantity,
			comparable: comparableQuantity(quantity, p.unit),
			sales: sales - returns,
			stock: batches.reduce((sum, b) => sum + b.quantity, 0),
			stockValue: batches.reduce((sum, b) => sum + b.value, 0)
		};
	});
	const fastMovers = movement
		.filter((p) => p.quantity > 0)
		.sort((a, b) => b.comparable - a.comparable)
		.slice(0, MOVERS);
	const slowMovers = movement
		.filter((p) => p.stock > 0 && !fastMovers.includes(p))
		.sort((a, b) => a.comparable - b.comparable || b.stockValue - a.stockValue)
		.slice(0, MOVERS);

	return { range, periods, total, categories, fastMovers, slowMovers };
}

async function remainingStock(ctx: Context) {
	const batches = await ctx.db
		.select({
			productId: batch.productId,
			category: category.name,
			unit: product.unit,
			quantity: batch.remainingQuantity,
			cost: batch.cost,
			expiryDate: batch.expiryDate
		})
		.from(batch)
		.innerJoin(product, eq(product.id, batch.productId))
		.innerJoin(category, eq(category.id, product.categoryId))
		.where(gt(batch.remainingQuantity, 0));
	return batches.map((b) => ({
		...b,
		value: lineAmount(b.unit, b.quantity, b.cost),
		expired: hasExpired(b.expiryDate, today(ctx))
	}));
}

/** Current stock at batch cost. Expired stock still on the shelf is included and shown separately. */
export async function stockValue(ctx: Context) {
	requireOwner(ctx);
	const batches = await remainingStock(ctx);
	const sum = (list: typeof batches) => list.reduce((total, b) => total + b.value, 0);
	return {
		total: sum(batches),
		expired: sum(batches.filter((b) => b.expired)),
		categories: [...Map.groupBy(batches, (b) => b.category)]
			.map(([name, list]) => ({
				name,
				value: sum(list),
				expired: sum(list.filter((b) => b.expired))
			}))
			.sort((a, b) => b.value - a.value)
	};
}

/** Value of the stock held in the slow movers of a period, and of all stock. */
export async function slowMovingStock(ctx: Context, range: DateRange) {
	const { slowMovers } = await salesReport(ctx, range, 'day');
	return {
		slow: slowMovers.reduce((sum, p) => sum + p.stockValue, 0),
		total: (await stockValue(ctx)).total
	};
}
