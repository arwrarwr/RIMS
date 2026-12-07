import { and, asc, eq, inArray, isNotNull, or } from 'drizzle-orm';
import { dateInIndia } from '#lib/dates.ts';
import { comparableQuantity } from '#lib/money.ts';
import { percent } from '#lib/quality.ts';
import {
	goodsReceipt,
	goodsReceiptLine,
	product,
	purchaseOrder,
	purchaseOrderLine,
	supplier
} from '../db/schema.ts';
import { type Context, requireOwner, today } from './context.ts';
import { type DateRange, inRange } from './period.ts';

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
 * was completed earlier. A sent order cancelled after its expected date was not
 * on time. Rejections belong to the date of the receipt.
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
				cancelledAt: purchaseOrder.cancelledAt,
				quantity: purchaseOrderLine.quantity,
				unit: product.unit
			})
			.from(purchaseOrderLine)
			.innerJoin(purchaseOrder, eq(purchaseOrder.id, purchaseOrderLine.purchaseOrderId))
			.innerJoin(product, eq(product.id, purchaseOrderLine.productId))
			.where(
				or(counted, and(eq(purchaseOrder.status, 'cancelled'), isNotNull(purchaseOrder.sentAt)))
			),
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
		const { supplierId, status, expectedDate, cancelledAt } = orderLines[0];
		if (cancelledAt && dateInIndia(cancelledAt) <= expectedDate) continue;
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
					tally.delivered += comparableQuantity(r.accepted + r.rejected, line.unit);
					tally.rejected += comparableQuantity(r.rejected, line.unit);
				}
			}
			if (reachedOn === null) completedOn = null;
			else if (completedOn !== null && reachedOn > completedOn) completedOn = reachedOn;
			return comparableQuantity(Math.min(accepted, line.quantity), line.unit);
		});

		const finishedOn = completedOn ?? (status === 'received' && lastReceipt ? lastReceipt : null);
		if (finishedOn === null && expectedDate >= today(ctx)) continue;
		const judgedOn = finishedOn !== null && finishedOn < expectedDate ? finishedOn : expectedDate;
		if (!inRange(judgedOn, range)) continue;
		tally.orders += 1;
		if (completedOn !== null && completedOn <= expectedDate) tally.onTime += 1;
		for (const [i, line] of orderLines.entries()) {
			tally.ordered += comparableQuantity(line.quantity, line.unit);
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
