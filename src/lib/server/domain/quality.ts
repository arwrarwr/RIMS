import { and, asc, between, desc, eq, gte, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { addDays, dateInIndia, isCalendarDate } from '#lib/dates.ts';
import { formatRupees, lineAmount, type Unit } from '#lib/money.ts';
import type { PdcaStage, QualityCategory } from '#lib/quality.ts';
import {
	auditLog,
	batch,
	correctiveAction,
	dayClosing,
	fishbone,
	fishboneCause,
	fishboneHeadings,
	goodsReceipt,
	goodsReceiptLine,
	kpiTarget,
	product,
	purchaseOrder,
	purchaseOrderLine,
	qualityIssue,
	sale,
	saleReturn,
	stockCount,
	stockCountLine,
	stockMovement,
	supplier,
	user
} from '../db/schema.ts';
import {
	audit,
	type Context,
	DomainError,
	recordQualityIssue,
	requireOwner,
	requireText,
	today
} from './context.ts';
import { type DateRange, daysIn, inRange, startOfDay } from './period.ts';

const PAGE_SIZE = 50;

// ---------- Issues ----------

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

// ---------- p-chart ----------

const hasReturn = sql`exists (select 1 from ${saleReturn} where ${saleReturn.saleId} = ${sale.id})`;

/** A bill with several problems is still one bill, counted on its sale date. */
const isProblemBill = or(eq(sale.status, 'voided'), hasReturn);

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

// ---------- Supplier scorecards ----------

const percent = (part: number, whole: number) => (whole > 0 ? (part * 100) / whole : null);

/** Grams as kilograms, so that 1 kg weighs as much in a total as 1 piece. */
const comparable = (quantity: number, unit: Unit) =>
	unit === 'weight' ? quantity / 1000 : quantity;

const emptyTally = () => ({
	orders: 0,
	onTime: 0,
	ordered: 0,
	filled: 0,
	delivered: 0,
	rejected: 0
});

const scores = (t: ReturnType<typeof emptyTally>) => ({
	orders: t.orders,
	onTime: t.onTime,
	onTimeRate: percent(t.onTime, t.orders),
	rejectionRate: percent(t.rejected, t.delivered),
	fillRate: percent(t.filled, t.ordered)
});

/**
 * Delivery performance per supplier.
 *
 * An order is judged once it is received or its expected date has passed. It
 * belongs to the period of its expected date, or of its last receipt when it
 * was completed earlier. Rejections belong to the date of the receipt.
 */
export async function supplierScorecards(ctx: Context, range: DateRange) {
	requireOwner(ctx);
	const counted = inArray(purchaseOrder.status, ['sent', 'partially_received', 'received']);
	const [suppliers, lines, receipts] = await Promise.all([
		ctx.db.select().from(supplier).orderBy(asc(supplier.name)),
		ctx.db
			.select({
				id: purchaseOrderLine.id,
				orderId: purchaseOrder.id,
				supplierId: purchaseOrder.supplierId,
				status: purchaseOrder.status,
				expectedDate: purchaseOrder.expectedDate,
				quantity: purchaseOrderLine.quantity,
				unit: product.unit
			})
			.from(purchaseOrderLine)
			.innerJoin(purchaseOrder, eq(purchaseOrder.id, purchaseOrderLine.purchaseOrderId))
			.innerJoin(product, eq(product.id, purchaseOrderLine.productId))
			.where(counted),
		ctx.db
			.select({
				lineId: goodsReceiptLine.purchaseOrderLineId,
				date: goodsReceipt.receivedDate,
				accepted: goodsReceiptLine.acceptedQuantity,
				rejected: goodsReceiptLine.rejectedQuantity
			})
			.from(goodsReceiptLine)
			.innerJoin(goodsReceipt, eq(goodsReceipt.id, goodsReceiptLine.goodsReceiptId))
			.innerJoin(purchaseOrder, eq(purchaseOrder.id, goodsReceipt.purchaseOrderId))
			.where(counted)
			.orderBy(asc(goodsReceipt.receivedDate))
	]);

	const tallies = new Map(suppliers.map((s) => [s.id, emptyTally()]));
	const receiptsByLine = Map.groupBy(receipts, (r) => r.lineId);
	for (const orderLines of Map.groupBy(lines, (l) => l.orderId).values()) {
		const { supplierId, status, expectedDate } = orderLines[0];
		const tally = tallies.get(supplierId)!;
		let lastReceipt = '';
		/** The day every line reached its ordered quantity, if it has. */
		let completedOn: string | null = '';
		const filled = orderLines.map((line) => {
			let accepted = 0;
			let reachedOn: string | null = null;
			for (const r of receiptsByLine.get(line.id) ?? []) {
				accepted += r.accepted;
				if (reachedOn === null && accepted >= line.quantity) reachedOn = r.date;
				if (r.date > lastReceipt) lastReceipt = r.date;
				if (inRange(r.date, range)) {
					tally.delivered += comparable(r.accepted + r.rejected, line.unit);
					tally.rejected += comparable(r.rejected, line.unit);
				}
			}
			if (reachedOn === null) completedOn = null;
			else if (completedOn !== null && reachedOn > completedOn) completedOn = reachedOn;
			return comparable(Math.min(accepted, line.quantity), line.unit);
		});

		const finishedOn = completedOn ?? (status === 'received' && lastReceipt ? lastReceipt : null);
		if (finishedOn === null && expectedDate >= today(ctx)) continue;
		const judgedOn = finishedOn !== null && finishedOn < expectedDate ? finishedOn : expectedDate;
		if (!inRange(judgedOn, range)) continue;
		tally.orders += 1;
		if (completedOn !== null && completedOn <= expectedDate) tally.onTime += 1;
		for (const [i, line] of orderLines.entries()) {
			tally.ordered += comparable(line.quantity, line.unit);
			tally.filled += filled[i];
		}
	}

	const overall = emptyTally();
	for (const tally of tallies.values()) {
		for (const key of Object.keys(overall) as (keyof typeof overall)[]) overall[key] += tally[key];
	}
	return {
		suppliers: suppliers
			.map((s) => ({
				id: s.id,
				name: s.name,
				active: s.active,
				...scores(tallies.get(s.id)!)
			}))
			.filter((s) => s.active || s.orders > 0 || s.rejectionRate !== null),
		overall: scores(overall)
	};
}

// ---------- KPI dashboard ----------

interface KpiDefinition {
	label: string;
	/** Money is in paise, as everywhere else. */
	unit: 'percent' | 'money';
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
		definition: 'Orders fully accepted by their expected date, out of orders due or received.'
	},
	cash_variance: {
		label: 'Cash variance',
		unit: 'money',
		better: 'lower',
		target: 5_000,
		definition: 'Average difference per day closing. Short and excess cash both count.'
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
	return {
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
		.where(
			and(
				lt(stockMovement.createdAt, nextDay),
				sql`(${batch.expiryDate} is null or ${batch.expiryDate} >= ${end})`
			)
		)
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
		measureActions(ctx, range)
	]);
	const [bills, accuracy, stockouts, writeOffs, suppliers, cash, actions] = measured;
	const measurements: Record<KpiKey, Measurement> = {
		...bills,
		...accuracy,
		...stockouts,
		...writeOffs,
		...suppliers,
		...cash,
		...actions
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

/** `target` is a percentage, or paise for money KPIs. */
export async function setKpiTarget(ctx: Context, key: string, target: number) {
	requireOwner(ctx);
	if (!Object.hasOwn(kpis, key)) throw new DomainError('KPI not found.');
	const kpi = kpis[key as KpiKey];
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
			summary: `Set the ${kpi.label} target to ${kpi.unit === 'money' ? formatRupees(target) : `${target}%`}`
		});
	});
}

// ---------- Fishbone ----------

/** Returns the fishbone id. */
export async function createFishbone(ctx: Context, input: { problem: string }): Promise<number> {
	requireOwner(ctx);
	const [created] = await ctx.db
		.insert(fishbone)
		.values({
			problem: requireText(input.problem, 'Describe the problem.'),
			createdBy: ctx.user.id,
			createdAt: ctx.now
		})
		.returning({ id: fishbone.id });
	return created.id;
}

/** Returns the cause id. */
export async function addFishboneCause(
	ctx: Context,
	input: { fishboneId: number; heading: string; cause: string }
): Promise<number> {
	requireOwner(ctx);
	const heading = fishboneHeadings.find((h) => h === input.heading);
	if (!heading) throw new DomainError('Choose a heading.');
	const cause = requireText(input.cause, 'Describe the cause.');
	return ctx.db.transaction(async (tx) => {
		await requireFishbone(tx, input.fishboneId);
		const [created] = await tx
			.insert(fishboneCause)
			.values({ fishboneId: input.fishboneId, heading, cause })
			.returning({ id: fishboneCause.id });
		return created.id;
	});
}

export async function removeFishboneCause(ctx: Context, causeId: number) {
	requireOwner(ctx);
	await ctx.db.delete(fishboneCause).where(eq(fishboneCause.id, causeId));
}

/** Newest first. */
export async function listFishbones(ctx: Context) {
	requireOwner(ctx);
	return ctx.db
		.select({
			id: fishbone.id,
			problem: fishbone.problem,
			createdAt: fishbone.createdAt,
			causes: ctx.db.$count(fishboneCause, eq(fishboneCause.fishboneId, fishbone.id)),
			actions: ctx.db.$count(correctiveAction, eq(correctiveAction.fishboneId, fishbone.id))
		})
		.from(fishbone)
		.innerJoin(user, eq(user.id, fishbone.createdBy))
		.orderBy(desc(fishbone.id));
}

/** A problem with its causes under every heading, and the actions it led to. */
export async function getFishbone(ctx: Context, id: number) {
	requireOwner(ctx);
	const [diagram] = await ctx.db.select().from(fishbone).where(eq(fishbone.id, id));
	if (!diagram) return null;
	const causes = await ctx.db
		.select()
		.from(fishboneCause)
		.where(eq(fishboneCause.fishboneId, id))
		.orderBy(asc(fishboneCause.id));
	const actions = (await listCorrectiveActions(ctx)).filter((a) => a.fishboneId === id);
	return {
		...diagram,
		headings: fishboneHeadings.map((heading) => ({
			heading,
			causes: causes.filter((c) => c.heading === heading)
		})),
		actions
	};
}

async function requireFishbone(tx: Pick<Context['db'], '$count'>, id: number) {
	if (!(await tx.$count(fishbone, eq(fishbone.id, id)))) {
		throw new DomainError('Fishbone not found.');
	}
}

// ---------- Corrective actions ----------

/** Where an action may go from each stage. A failed check goes back to Plan. */
const nextStages: Record<PdcaStage, PdcaStage[]> = {
	plan: ['do'],
	do: ['check'],
	check: ['act', 'plan'],
	act: ['closed'],
	closed: []
};

const stageNotes = {
	plan: 'planNotes',
	do: 'doNotes',
	check: 'checkNotes',
	act: 'actNotes'
} as const;

/** Starts in Plan. Returns the action id. */
export async function createCorrectiveAction(
	ctx: Context,
	input: {
		title: string;
		reason: string;
		responsible: string;
		dueDate: string;
		category?: QualityCategory | null;
		fishboneId?: number | null;
	}
): Promise<number> {
	requireOwner(ctx);
	const { category = null, fishboneId = null, dueDate } = input;
	const text = {
		title: requireText(input.title, 'Say what will be done.'),
		reason: requireText(input.reason, 'Say why the action is needed.'),
		responsible: requireText(input.responsible, 'Name the responsible person.')
	};
	if (!isCalendarDate(dueDate)) throw new DomainError('Due date is not valid.');
	if (dueDate < today(ctx)) throw new DomainError('The due date is in the past.');
	return ctx.db.transaction(async (tx) => {
		if (fishboneId !== null) await requireFishbone(tx, fishboneId);
		const [created] = await tx
			.insert(correctiveAction)
			.values({
				...text,
				dueDate,
				category,
				fishboneId,
				stage: 'plan',
				createdBy: ctx.user.id,
				createdAt: ctx.now
			})
			.returning({ id: correctiveAction.id });
		return created.id;
	});
}

/**
 * Moves an action one PDCA stage on, or from Check back to Plan. `from` is the
 * stage the user saw, so a repeated request cannot move it twice. Notes belong
 * to the stage being left; a second round is added below the first.
 */
export async function moveCorrectiveAction(
	ctx: Context,
	input: { id: number; from: string; to: string; notes: string; verification?: string }
) {
	requireOwner(ctx);
	const from = input.from as PdcaStage;
	const to = nextStages[from]?.find((stage) => stage === input.to);
	if (!to || from === 'closed') {
		throw new DomainError('An action moves one stage at a time, or from Check back to Plan.');
	}
	const notes = requireText(input.notes, 'Enter notes for the stage you are finishing.');
	const closing =
		to === 'closed'
			? {
					verification: requireText(
						input.verification ?? '',
						'Record how you verified the result before closing.'
					),
					closedAt: ctx.now
				}
			: {};
	await ctx.db.transaction(async (tx) => {
		const [action] = await tx
			.select()
			.from(correctiveAction)
			.where(eq(correctiveAction.id, input.id));
		if (!action) throw new DomainError('Corrective action not found.');
		if (action.stage !== from) throw new DomainError('This action has already moved on.');
		const column = stageNotes[from];
		await tx
			.update(correctiveAction)
			.set({
				stage: to,
				[column]: action[column] ? `${action[column]}\n\n${notes}` : notes,
				...closing
			})
			.where(eq(correctiveAction.id, input.id));
	});
}

const withOverdue = <T extends { stage: PdcaStage; dueDate: string }>(ctx: Context, action: T) => ({
	...action,
	overdue: action.stage !== 'closed' && action.dueDate < today(ctx)
});

/** Open actions by due date, so overdue ones come first, then closed ones, newest first. */
export async function listCorrectiveActions(ctx: Context) {
	requireOwner(ctx);
	const actions = await ctx.db
		.select()
		.from(correctiveAction)
		.orderBy(
			sql`${correctiveAction.closedAt} is not null`,
			desc(correctiveAction.closedAt),
			asc(correctiveAction.dueDate),
			asc(correctiveAction.id)
		);
	return actions.map((a) => withOverdue(ctx, a));
}

export async function getCorrectiveAction(ctx: Context, id: number) {
	requireOwner(ctx);
	const [row] = await ctx.db
		.select({ action: correctiveAction, problem: fishbone.problem })
		.from(correctiveAction)
		.leftJoin(fishbone, eq(fishbone.id, correctiveAction.fishboneId))
		.where(eq(correctiveAction.id, id));
	if (!row) return null;
	return {
		...withOverdue(ctx, row.action),
		problem: row.problem,
		nextStages: nextStages[row.action.stage]
	};
}

// ---------- Audit log ----------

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
