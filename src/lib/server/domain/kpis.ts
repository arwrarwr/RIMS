import { and, between, eq, gte, inArray, isNotNull, lt, ne, not, sql } from 'drizzle-orm';
import { addDays, dateInIndia, daysBetween } from '#lib/dates.ts';
import { formatRupees, lineAmount } from '#lib/money.ts';
import { percent } from '#lib/quality.ts';
import {
	auditLog,
	batch,
	correctiveAction,
	dayClosing,
	goodsReceipt,
	kpiTarget,
	ownerPin,
	payment,
	product,
	purchaseOrder,
	qualityIssue,
	sale,
	stockCount,
	stockCountLine,
	stockMovement
} from '../db/schema.ts';
import { hasReturn, isProblemBill } from './bill-errors.ts';
import { audit, type Context, DomainError, requireOwner, today } from './context.ts';
import { type DateRange, daysIn, inRange, startOfDay } from './period.ts';
import { slowMovingStock } from './reports.ts';
import { isExpired } from './stock.ts';
import { supplierScorecards } from './supplier-scorecards.ts';

interface KpiDefinition {
	label: string;
	/** Money is in paise, as everywhere else. A plain number may exceed 100. */
	unit: 'percent' | 'money' | 'days' | 'number';
	better: 'higher' | 'lower';
	/** Default target. */
	target: number;
	definition: string;
}

const kpis = {
	bill_error_rate: {
		label: 'Bill error rate',
		unit: 'percent',
		better: 'lower',
		target: 2,
		definition: 'Bills of the period that were voided or had a return, out of all its bills.'
	},
	return_rate: {
		label: 'Return rate',
		unit: 'percent',
		better: 'lower',
		target: 2,
		definition: 'Bills of the period that had a return, out of all its bills.'
	},
	exception_rate: {
		label: 'Exceptions per 100 bills',
		unit: 'number',
		better: 'lower',
		target: 6,
		definition: 'Voids, line discounts and returns made in the period, per 100 bills.'
	},
	payment_success_rate: {
		label: 'Payment success rate',
		unit: 'percent',
		better: 'higher',
		target: 95,
		definition: 'UPI and card attempts that paid for a bill, out of all attempts.'
	},
	complaint_rate: {
		label: 'Complaint rate',
		unit: 'percent',
		better: 'lower',
		target: 1,
		definition: 'Customer complaints per 100 bills.'
	},
	inventory_accuracy: {
		label: 'Inventory accuracy',
		unit: 'percent',
		better: 'higher',
		target: 95,
		definition: 'Counted batches that matched the system exactly, from posted stock counts.'
	},
	stockout_rate: {
		label: 'Stockout rate',
		unit: 'percent',
		better: 'lower',
		target: 5,
		definition: 'Active products with no saleable stock at the end of the period.'
	},
	slow_moving_stock: {
		label: 'Slow-moving stock percentage',
		unit: 'percent',
		better: 'lower',
		target: 25,
		definition:
			'Value of the stock now held in the slow movers of the sales report, out of all stock.'
	},
	expiry_write_off: {
		label: 'Expiry write-offs',
		unit: 'money',
		better: 'lower',
		target: 100_000,
		definition: 'Cost of stock written off after its expiry date, per 30 days.'
	},
	supplier_rejection_rate: {
		label: 'Supplier rejection rate',
		unit: 'percent',
		better: 'lower',
		target: 2,
		definition: 'Rejected quantity out of delivered quantity.'
	},
	on_time_delivery_rate: {
		label: 'On-time delivery rate',
		unit: 'percent',
		better: 'higher',
		target: 90,
		definition:
			'Orders fully accepted by their expected date, out of orders due, received or cancelled late.'
	},
	procurement_lead_time: {
		label: 'Procurement lead time',
		unit: 'days',
		better: 'lower',
		target: 4,
		definition: 'Average days from order date to final receipt, for orders completed in the period.'
	},
	cash_variance: {
		label: 'Cash variance',
		unit: 'money',
		better: 'lower',
		target: 5_000,
		definition: 'Average difference per day closing. Short and excess cash both count.'
	},
	failed_pin_attempts: {
		label: 'Failed PIN attempts',
		unit: 'number',
		better: 'lower',
		target: 5,
		definition: 'Wrong Owner PINs typed at the till, per 30 days.'
	},
	action_closure_rate: {
		label: 'Corrective action closure rate',
		unit: 'percent',
		better: 'higher',
		target: 90,
		definition: 'Closed actions, out of actions past their due date or closed before it.'
	}
} satisfies Record<string, KpiDefinition>;

export type KpiKey = keyof typeof kpis;
export type KpiUnit = KpiDefinition['unit'];

function findKpi(key: string): KpiDefinition {
	if (!Object.hasOwn(kpis, key)) throw new DomainError('KPI not found.');
	return kpis[key as KpiKey];
}

/** The unit in which a target for this KPI is typed. */
export const kpiUnit = (key: string): KpiUnit => findKpi(key).unit;

interface Measurement {
	/** Null when there was nothing to measure. */
	value: number | null;
	/** The figures behind the value. */
	detail: string;
}

const ratio = (part: number, whole: number, noun: string): Measurement => ({
	value: percent(part, whole),
	detail: `${part} of ${whole} ${noun}`
});

const countAudited = (ctx: Context, range: DateRange, actions: string[]) =>
	ctx.db.$count(
		auditLog,
		and(
			inArray(auditLog.action, actions),
			gte(auditLog.createdAt, startOfDay(range.from)),
			lt(auditLog.createdAt, startOfDay(addDays(range.to, 1)))
		)
	);

async function measureBills(ctx: Context, range: DateRange) {
	const [bills] = await ctx.db
		.select({
			total: sql`count(*)`.mapWith(Number),
			errors: sql`coalesce(sum(${isProblemBill}), 0)`.mapWith(Number),
			returned: sql`coalesce(sum(${hasReturn}), 0)`.mapWith(Number)
		})
		.from(sale)
		.where(between(sale.businessDate, range.from, range.to));
	const complaints = await ctx.db.$count(
		qualityIssue,
		and(
			eq(qualityIssue.category, 'customer_complaint'),
			between(qualityIssue.occurredOn, range.from, range.to)
		)
	);
	const exceptions = await countAudited(ctx, range, ['sale.void', 'sale.discount', 'sale.return']);
	return {
		exception_rate: {
			value: percent(exceptions, bills.total),
			detail: `${exceptions} exceptions, ${bills.total} bills`
		},
		bill_error_rate: ratio(bills.errors, bills.total, 'bills'),
		return_rate: ratio(bills.returned, bills.total, 'bills'),
		complaint_rate: {
			value: percent(complaints, bills.total),
			detail: `${complaints} complaints, ${bills.total} bills`
		}
	};
}

async function measureAccuracy(ctx: Context, range: DateRange) {
	const [lines] = await ctx.db
		.select({
			total: sql`count(*)`.mapWith(Number),
			matched:
				sql`coalesce(sum(${stockCountLine.countedQuantity} = ${stockCountLine.systemQuantity}), 0)`.mapWith(
					Number
				)
		})
		.from(stockCountLine)
		.innerJoin(stockCount, eq(stockCount.id, stockCountLine.stockCountId))
		.where(
			and(eq(stockCount.status, 'posted'), between(stockCount.countDate, range.from, range.to))
		);
	return { inventory_accuracy: ratio(lines.matched, lines.total, 'counted batches') };
}

/** Rebuilds the stock at the end of the period from the ledger. */
async function measureStockouts(ctx: Context, range: DateRange) {
	const end = range.to < today(ctx) ? range.to : today(ctx);
	const nextDay = startOfDay(addDays(end, 1));
	const inStock = ctx.db
		.select({ productId: stockMovement.productId })
		.from(stockMovement)
		.innerJoin(batch, eq(batch.id, stockMovement.batchId))
		.where(and(lt(stockMovement.createdAt, nextDay), not(isExpired(end))))
		.groupBy(stockMovement.productId)
		.having(sql`sum(${stockMovement.quantity}) > 0`);
	const active = and(eq(product.active, true), lt(product.createdAt, nextDay));
	const total = await ctx.db.$count(product, active);
	const stocked = await ctx.db.$count(product, and(active, inArray(product.id, inStock)));
	return { stockout_rate: ratio(total - stocked, total, 'products') };
}

async function measureWriteOffs(ctx: Context, range: DateRange) {
	const end = startOfDay(addDays(range.to, 1));
	const writeOffs = await ctx.db
		.select({
			quantity: stockMovement.quantity,
			createdAt: stockMovement.createdAt,
			expiryDate: batch.expiryDate,
			cost: batch.cost,
			unit: product.unit
		})
		.from(stockMovement)
		.innerJoin(batch, eq(batch.id, stockMovement.batchId))
		.innerJoin(product, eq(product.id, stockMovement.productId))
		.where(
			and(
				eq(stockMovement.type, 'write_off'),
				isNotNull(batch.expiryDate),
				gte(stockMovement.createdAt, startOfDay(range.from)),
				lt(stockMovement.createdAt, end)
			)
		);
	const value = writeOffs
		.filter((w) => w.expiryDate! < dateInIndia(w.createdAt))
		.reduce((sum, w) => sum + lineAmount(w.unit, -w.quantity, w.cost), 0);
	const hadStock = (await ctx.db.$count(stockMovement, lt(stockMovement.createdAt, end))) > 0;
	const days = daysIn(range);
	return {
		expiry_write_off: {
			value: hadStock ? (value * 30) / days : null,
			detail: `${formatRupees(value)} in ${days} days`
		}
	};
}

async function measureSuppliers(ctx: Context, range: DateRange) {
	const { overall } = await supplierScorecards(ctx, range);
	return {
		supplier_rejection_rate: { value: overall.rejectionRate, detail: 'All suppliers together' },
		on_time_delivery_rate: ratio(overall.onTime, overall.orders, 'orders')
	};
}

async function measureCash(ctx: Context, range: DateRange) {
	const [closings] = await ctx.db
		.select({
			count: sql`count(*)`.mapWith(Number),
			total: sql`coalesce(sum(abs(${dayClosing.variance})), 0)`.mapWith(Number)
		})
		.from(dayClosing)
		.where(between(dayClosing.businessDate, range.from, range.to));
	return {
		cash_variance: {
			value: closings.count ? closings.total / closings.count : null,
			detail: `${formatRupees(closings.total)} over ${closings.count} closings`
		}
	};
}

async function measurePayments(ctx: Context, range: DateRange) {
	const [attempts] = await ctx.db
		.select({
			total: sql`count(*)`.mapWith(Number),
			succeeded: sql`coalesce(sum(${payment.status} = 'succeeded'), 0)`.mapWith(Number)
		})
		.from(payment)
		.where(
			and(
				eq(payment.kind, 'payment'),
				ne(payment.method, 'cash'),
				between(payment.businessDate, range.from, range.to)
			)
		);
	return { payment_success_rate: ratio(attempts.succeeded, attempts.total, 'attempts') };
}

async function measureLeadTime(ctx: Context, range: DateRange) {
	const lastReceipt = sql<string>`max(${goodsReceipt.receivedDate})`;
	const orders = await ctx.db
		.select({ orderDate: purchaseOrder.orderDate, lastReceipt })
		.from(purchaseOrder)
		.innerJoin(goodsReceipt, eq(goodsReceipt.purchaseOrderId, purchaseOrder.id))
		.where(eq(purchaseOrder.status, 'received'))
		.groupBy(purchaseOrder.id)
		.having(between(lastReceipt, range.from, range.to));
	const days = orders.reduce((sum, o) => sum + daysBetween(o.orderDate, o.lastReceipt), 0);
	return {
		procurement_lead_time: {
			value: orders.length ? days / orders.length : null,
			detail: `${orders.length} orders`
		}
	};
}

async function measureSlowStock(ctx: Context, range: DateRange) {
	const { slow, total } = await slowMovingStock(ctx, range);
	return {
		slow_moving_stock: {
			value: percent(slow, total),
			detail: `${formatRupees(slow)} of ${formatRupees(total)}`
		}
	};
}

async function measurePins(ctx: Context, range: DateRange) {
	const failed = await countAudited(ctx, range, ['user.pin_failed']);
	const hasPin = (await ctx.db.$count(ownerPin)) > 0;
	const days = daysIn(range);
	return {
		failed_pin_attempts: {
			value: hasPin ? (failed * 30) / days : null,
			detail: `${failed} in ${days} days`
		}
	};
}

async function measureActions(ctx: Context, range: DateRange) {
	const actions = await ctx.db.select().from(correctiveAction);
	const judged = actions.filter((a) => {
		const closedOn = a.closedAt && dateInIndia(a.closedAt);
		if (!closedOn && a.dueDate >= today(ctx)) return false;
		return inRange(closedOn && closedOn < a.dueDate ? closedOn : a.dueDate, range);
	});
	const closed = judged.filter((a) => a.closedAt).length;
	return { action_closure_rate: ratio(closed, judged.length, 'actions') };
}

export async function kpiDashboard(ctx: Context, range: DateRange) {
	requireOwner(ctx);
	const [targets, ...measured] = await Promise.all([
		ctx.db.select().from(kpiTarget),
		measureBills(ctx, range),
		measureAccuracy(ctx, range),
		measureStockouts(ctx, range),
		measureWriteOffs(ctx, range),
		measureSuppliers(ctx, range),
		measureCash(ctx, range),
		measureActions(ctx, range),
		measurePayments(ctx, range),
		measureLeadTime(ctx, range),
		measureSlowStock(ctx, range),
		measurePins(ctx, range)
	]);
	const [bills, accuracy, stockouts, writeOffs, suppliers, cash, actions, ...more] = measured;
	const [payments, leadTime, slowStock, pins] = more;
	const measurements: Record<KpiKey, Measurement> = {
		...bills,
		...accuracy,
		...stockouts,
		...writeOffs,
		...suppliers,
		...cash,
		...actions,
		...payments,
		...leadTime,
		...slowStock,
		...pins
	};
	const chosen = new Map(targets.map((t) => [t.key, t.target]));
	return (Object.keys(kpis) as KpiKey[]).map((key) => {
		const kpi: KpiDefinition = kpis[key];
		const { value, detail } = measurements[key];
		const target = chosen.get(key) ?? kpi.target;
		const onTrack =
			value === null ? null : kpi.better === 'higher' ? value >= target : value <= target;
		return { key, ...kpi, value, detail, target, onTrack };
	});
}

const targetText: Record<KpiUnit, (target: number) => string> = {
	percent: (target) => `${target}%`,
	money: formatRupees,
	days: (target) => `${target} days`,
	number: String
};

/** `target` is in the unit of the KPI, paise for money. */
export async function setKpiTarget(ctx: Context, key: string, target: number) {
	requireOwner(ctx);
	const kpi = findKpi(key);
	if (!Number.isFinite(target) || target < 0) throw new DomainError('Target is not valid.');
	if (kpi.unit === 'percent' && target > 100) {
		throw new DomainError('The target must be a percentage from 0 to 100.');
	}
	await ctx.db.transaction(async (tx) => {
		await tx
			.insert(kpiTarget)
			.values({ key, target })
			.onConflictDoUpdate({ target: kpiTarget.key, set: { target } });
		await audit(tx, ctx, {
			action: 'kpi.set_target',
			entityId: key,
			summary: `Set the ${kpi.label} target to ${targetText[kpi.unit](target)}`
		});
	});
}
