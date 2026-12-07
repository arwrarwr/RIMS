import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { hasExpired, isCalendarDate } from '#lib/dates.ts';
import { formatQuantity, lineAmount } from '#lib/money.ts';
import type { Executor, Transaction } from '../db/client.ts';
import {
	batch,
	goodsReceipt,
	goodsReceiptLine,
	product,
	purchaseOrder,
	purchaseOrderLine,
	purchaseOrderStatuses,
	supplier
} from '../db/schema.ts';
import {
	audit,
	type Context,
	DomainError,
	inParts,
	nextDocumentNumber,
	parseGstin,
	recordQualityIssue,
	requireInteger,
	requireOwner,
	requireText,
	today
} from './context.ts';
import { addBatches, requireExpiry } from './stock.ts';

export { purchaseOrderStatuses };
export type PurchaseOrderStatus = (typeof purchaseOrderStatuses)[number];

// ---------- Suppliers ----------

export interface SupplierInput {
	name: string;
	contactName: string;
	phone: string;
	email: string;
	address: string;
	gstin: string;
	active: boolean;
}

async function checkSupplier(tx: Transaction, input: SupplierInput, id = 0) {
	const values = {
		name: requireText(input.name, 'Enter the supplier name.'),
		contactName: input.contactName.trim(),
		phone: input.phone.trim(),
		email: input.email.trim(),
		address: input.address.trim(),
		gstin: parseGstin(input.gstin),
		active: input.active
	};
	if (values.email && !/^\S+@\S+\.\S+$/.test(values.email)) {
		throw new DomainError('Enter a valid email address.');
	}
	const sameName = eq(sql`lower(${supplier.name})`, values.name.toLowerCase());
	if (await tx.$count(supplier, and(sameName, ne(supplier.id, id)))) {
		throw new DomainError(`${values.name} already exists.`);
	}
	return values;
}

export async function createSupplier(ctx: Context, input: SupplierInput): Promise<number> {
	requireOwner(ctx);
	return ctx.db.transaction(async (tx) => {
		const [created] = await tx
			.insert(supplier)
			.values({ ...(await checkSupplier(tx, input)), createdAt: ctx.now })
			.returning({ id: supplier.id });
		return created.id;
	});
}

export async function updateSupplier(ctx: Context, id: number, input: SupplierInput) {
	requireOwner(ctx);
	await ctx.db.transaction(async (tx) => {
		const values = await checkSupplier(tx, input, id);
		const [updated] = await tx.update(supplier).set(values).where(eq(supplier.id, id)).returning();
		if (!updated) throw new DomainError('Supplier not found.');
	});
}

export async function getSupplier(ctx: Context, id: number) {
	requireOwner(ctx);
	const [found] = await ctx.db.select().from(supplier).where(eq(supplier.id, id));
	if (!found) throw new DomainError('Supplier not found.');
	return found;
}

export async function listSuppliers(ctx: Context) {
	requireOwner(ctx);
	return ctx.db
		.select()
		.from(supplier)
		.orderBy(sql`lower(${supplier.name})`);
}

// ---------- Purchase orders ----------

export interface PurchaseOrderInput {
	supplierId: number;
	expectedDate: string;
	notes: string;
	/** Cost is before GST, per piece or per kilogram. */
	lines: { productId: number; quantity: number; cost: number }[];
}

/** The order repeats goods already on order. The Owner may go ahead with `allowDuplicate`. */
export class DuplicateOrderError extends DomainError {
	override name = 'DuplicateOrderError';
}

function checkExpectedDate(ctx: Context, date: string) {
	if (!isCalendarDate(date) || date < today(ctx)) {
		throw new DomainError('The expected delivery date must be today or later.');
	}
}

async function checkOrder(tx: Transaction, ctx: Context, input: PurchaseOrderInput) {
	const { supplierId, expectedDate, lines } = input;
	checkExpectedDate(ctx, expectedDate);
	if (!(await tx.$count(supplier, and(eq(supplier.id, supplierId), eq(supplier.active, true))))) {
		throw new DomainError('Choose an active supplier.');
	}
	if (lines.length === 0) throw new DomainError('Add at least one product.');
	const productIds = lines.map((line) => line.productId);
	if (new Set(productIds).size < lines.length) {
		throw new DomainError('A product is on the order more than once. Combine its quantities.');
	}
	const orderable = and(inArray(product.id, productIds), eq(product.active, true));
	if ((await tx.$count(product, orderable)) < lines.length) {
		throw new DomainError('Every line needs an active product.');
	}
	for (const line of lines) {
		requireInteger(line.quantity, 1, 'Each quantity must be more than zero.');
		requireInteger(line.cost, 0, 'Each cost price must be zero or more.');
	}
	return { supplierId, expectedDate, notes: input.notes.trim() };
}

/** Accepted and rejected quantities per order line. */
async function deliveredByLine(executor: Executor, orderLineIds: number[]) {
	const rows = await executor
		.select({
			id: goodsReceiptLine.purchaseOrderLineId,
			accepted: sql`sum(${goodsReceiptLine.acceptedQuantity})`.mapWith(Number),
			rejected: sql`sum(${goodsReceiptLine.rejectedQuantity})`.mapWith(Number)
		})
		.from(goodsReceiptLine)
		.where(inArray(goodsReceiptLine.purchaseOrderLineId, orderLineIds))
		.groupBy(goodsReceiptLine.purchaseOrderLineId);
	const delivered = new Map(rows.map((row) => [row.id, row]));
	return (orderLineId: number) => delivered.get(orderLineId) ?? { accepted: 0, rejected: 0 };
}

/**
 * Describes open orders still waiting for any of the same products from the
 * same supplier, such as 'PO/26-27/0001 (Milk)'. Empty when there are none.
 */
async function describeDuplicates(tx: Transaction, input: PurchaseOrderInput, orderId = 0) {
	const rows = await tx
		.select({
			lineId: purchaseOrderLine.id,
			quantity: purchaseOrderLine.quantity,
			poNumber: purchaseOrder.poNumber,
			product: product.name
		})
		.from(purchaseOrderLine)
		.innerJoin(purchaseOrder, eq(purchaseOrder.id, purchaseOrderLine.purchaseOrderId))
		.innerJoin(product, eq(product.id, purchaseOrderLine.productId))
		.where(
			and(
				eq(purchaseOrder.supplierId, input.supplierId),
				ne(purchaseOrder.id, orderId),
				inArray(purchaseOrder.status, ['draft', 'sent', 'partially_received']),
				inArray(
					purchaseOrderLine.productId,
					input.lines.map((line) => line.productId)
				)
			)
		)
		.orderBy(asc(purchaseOrder.id), asc(purchaseOrderLine.id));
	const delivered = await deliveredByLine(
		tx,
		rows.map((row) => row.lineId)
	);
	const waiting = rows.filter((row) => delivered(row.lineId).accepted < row.quantity);
	return [...Map.groupBy(waiting, (row) => row.poNumber)]
		.map(([poNumber, lines]) => `${poNumber} (${lines.map((line) => line.product).join(', ')})`)
		.join(', ');
}

/** Refuses a duplicate order, or audits it when the Owner chose to go ahead. */
async function checkDuplicates(
	tx: Transaction,
	ctx: Context,
	input: PurchaseOrderInput,
	order: { id: number; poNumber: string },
	allowDuplicate: boolean
) {
	const duplicates = await describeDuplicates(tx, input, order.id);
	if (!duplicates) return;
	if (!allowDuplicate) {
		throw new DuplicateOrderError(`Already on order from this supplier: ${duplicates}.`);
	}
	await audit(tx, ctx, {
		action: 'purchase_order.duplicate',
		entityId: order.id,
		summary: `Saved ${order.poNumber} although already on order: ${duplicates}`
	});
}

const orderLineValues = (purchaseOrderId: number, input: PurchaseOrderInput) =>
	input.lines.map(({ productId, quantity, cost }) => ({
		purchaseOrderId,
		productId,
		quantity,
		cost
	}));

/** Creates a draft order. Throws DuplicateOrderError unless `allowDuplicate` is set. */
export async function createPurchaseOrder(
	ctx: Context,
	input: PurchaseOrderInput,
	{ allowDuplicate = false } = {}
): Promise<number> {
	requireOwner(ctx);
	return ctx.db.transaction(async (tx) => {
		const values = await checkOrder(tx, ctx, input);
		const [order] = await tx
			.insert(purchaseOrder)
			.values({
				...values,
				poNumber: await nextDocumentNumber(tx, ctx, 'purchaseOrder'),
				status: 'draft',
				orderDate: today(ctx),
				createdBy: ctx.user.id,
				createdAt: ctx.now
			})
			.returning();
		await checkDuplicates(tx, ctx, input, order, allowDuplicate);
		await tx.insert(purchaseOrderLine).values(orderLineValues(order.id, input));
		return order.id;
	});
}

async function findOrder(executor: Executor, id: number) {
	const [order] = await executor.select().from(purchaseOrder).where(eq(purchaseOrder.id, id));
	if (!order) throw new DomainError('Purchase order not found.');
	return order;
}

async function findDraft(tx: Transaction, id: number) {
	const order = await findOrder(tx, id);
	if (order.status !== 'draft') throw new DomainError('This order is no longer a draft.');
	return order;
}

const setStatus = (tx: Transaction, id: number, status: PurchaseOrderStatus) =>
	tx.update(purchaseOrder).set({ status }).where(eq(purchaseOrder.id, id));

/** Replaces the contents of a draft. Duplicates are treated as in createPurchaseOrder. */
export async function updatePurchaseOrder(
	ctx: Context,
	id: number,
	input: PurchaseOrderInput,
	{ allowDuplicate = false } = {}
) {
	requireOwner(ctx);
	await ctx.db.transaction(async (tx) => {
		const order = await findDraft(tx, id);
		const values = await checkOrder(tx, ctx, input);
		await checkDuplicates(tx, ctx, input, order, allowDuplicate);
		await tx.update(purchaseOrder).set(values).where(eq(purchaseOrder.id, id));
		await tx.delete(purchaseOrderLine).where(eq(purchaseOrderLine.purchaseOrderId, id));
		await tx.insert(purchaseOrderLine).values(orderLineValues(id, input));
	});
}

export async function markPurchaseOrderSent(ctx: Context, id: number) {
	requireOwner(ctx);
	await ctx.db.transaction(async (tx) => {
		const order = await findDraft(tx, id);
		checkExpectedDate(ctx, order.expectedDate);
		await tx
			.update(purchaseOrder)
			.set({ status: 'sent', sentAt: ctx.now })
			.where(eq(purchaseOrder.id, id));
	});
}

/** Cancels an order of which nothing has been delivered. */
export async function cancelPurchaseOrder(ctx: Context, id: number, reason: string) {
	requireOwner(ctx);
	const why = requireText(reason, 'Enter a reason for cancelling.');
	await ctx.db.transaction(async (tx) => {
		const order = await findOrder(tx, id);
		if (order.status !== 'draft' && order.status !== 'sent') {
			throw new DomainError('Only a draft or sent order can be cancelled.');
		}
		await tx
			.update(purchaseOrder)
			.set({ status: 'cancelled', cancelledAt: ctx.now })
			.where(eq(purchaseOrder.id, id));
		await audit(tx, ctx, {
			action: 'purchase_order.cancel',
			entityId: id,
			summary: `Cancelled ${order.poNumber}`,
			reason: why
		});
	});
}

async function orderLines(executor: Executor, orderId: number) {
	const rows = await executor
		.select({
			id: purchaseOrderLine.id,
			productId: product.id,
			name: product.name,
			sku: product.sku,
			unit: product.unit,
			quantity: purchaseOrderLine.quantity,
			cost: purchaseOrderLine.cost
		})
		.from(purchaseOrderLine)
		.innerJoin(product, eq(product.id, purchaseOrderLine.productId))
		.where(eq(purchaseOrderLine.purchaseOrderId, orderId))
		.orderBy(asc(purchaseOrderLine.id));
	const delivered = await deliveredByLine(
		executor,
		rows.map((row) => row.id)
	);
	return rows.map((row) => {
		const { accepted, rejected } = delivered(row.id);
		return {
			...row,
			amount: lineAmount(row.unit, row.quantity, row.cost),
			accepted,
			rejected,
			/** Still to be delivered in good condition. */
			outstanding: Math.max(0, row.quantity - accepted)
		};
	});
}

/** One order with its supplier, lines and goods receipts. */
export async function getPurchaseOrder(ctx: Context, id: number) {
	requireOwner(ctx);
	const order = await findOrder(ctx.db, id);
	const lines = await orderLines(ctx.db, id);
	return {
		...order,
		supplier: await getSupplier(ctx, order.supplierId),
		lines,
		receipts: await orderReceipts(ctx.db, id),
		total: lines.reduce((sum, line) => sum + line.amount, 0),
		late: isLate(ctx, order)
	};
}

const isLate = (ctx: Context, order: { status: PurchaseOrderStatus; expectedDate: string }) =>
	(order.status === 'sent' || order.status === 'partially_received') &&
	order.expectedDate < today(ctx);

/** Orders, newest first. */
export async function listPurchaseOrders(
	ctx: Context,
	filter: { status?: PurchaseOrderStatus } = {}
) {
	requireOwner(ctx);
	const where = filter.status && eq(purchaseOrder.status, filter.status);
	const orders = await ctx.db
		.select({
			id: purchaseOrder.id,
			poNumber: purchaseOrder.poNumber,
			supplier: supplier.name,
			status: purchaseOrder.status,
			orderDate: purchaseOrder.orderDate,
			expectedDate: purchaseOrder.expectedDate
		})
		.from(purchaseOrder)
		.innerJoin(supplier, eq(supplier.id, purchaseOrder.supplierId))
		.where(where)
		.orderBy(desc(purchaseOrder.id));
	const lines = await ctx.db
		.select({
			orderId: purchaseOrderLine.purchaseOrderId,
			unit: product.unit,
			quantity: purchaseOrderLine.quantity,
			cost: purchaseOrderLine.cost
		})
		.from(purchaseOrderLine)
		.innerJoin(product, eq(product.id, purchaseOrderLine.productId))
		.innerJoin(purchaseOrder, eq(purchaseOrder.id, purchaseOrderLine.purchaseOrderId))
		.where(where);
	const totals = new Map<number, number>();
	for (const line of lines) {
		const amount = lineAmount(line.unit, line.quantity, line.cost);
		totals.set(line.orderId, (totals.get(line.orderId) ?? 0) + amount);
	}
	return orders.map((order) => ({
		...order,
		total: totals.get(order.id) ?? 0,
		late: isLate(ctx, order)
	}));
}

// ---------- Goods receipts ----------

export interface GoodsReceiptInput {
	/** Made by the form once per receipt, so a repeated request finds the existing one. */
	requestKey: string;
	purchaseOrderId: number;
	notes: string;
	/** A product that arrives in two batches has two lines. Lines without any quantity are ignored. */
	lines: {
		orderLineId: number;
		accepted: number;
		rejected: number;
		/** Required when anything is rejected. */
		rejectReason: string;
		batchNumber: string;
		/** Accepted goods need an expiry date or `noExpiry`. */
		expiryDate: string | null;
		noExpiry?: boolean;
	}[];
}

/**
 * Records a delivery against a sent order and returns the receipt id. Accepted
 * goods become batches; rejected goods become one quality issue. A delivery may
 * exceed the order. The order is received once every line is accepted in full.
 * A repeated request key returns the first receipt.
 */
export async function receiveGoods(ctx: Context, input: GoodsReceiptInput): Promise<number> {
	requireOwner(ctx);
	const { requestKey, purchaseOrderId } = input;
	requireText(requestKey, 'The request key is missing.');
	return ctx.db.transaction(async (tx) => {
		const [earlier] = await tx
			.select({ id: goodsReceipt.id })
			.from(goodsReceipt)
			.where(
				and(
					eq(goodsReceipt.requestKey, requestKey),
					eq(goodsReceipt.purchaseOrderId, purchaseOrderId)
				)
			);
		if (earlier) return earlier.id;
		const order = await findOrder(tx, purchaseOrderId);
		if (order.status === 'draft') throw new DomainError('Mark the order as sent first.');
		if (order.status !== 'sent' && order.status !== 'partially_received') {
			throw new DomainError(`This order is already ${order.status}.`);
		}

		const ordered = new Map((await orderLines(tx, order.id)).map((line) => [line.id, line]));
		const lines = input.lines.map((line) => {
			const item = ordered.get(line.orderLineId);
			if (!item) throw new DomainError('A product is not on this order.');
			requireInteger(line.accepted, 0, 'Accepted quantities must be zero or more.');
			requireInteger(line.rejected, 0, 'Rejected quantities must be zero or more.');
			const expiryDate = line.accepted ? requireExpiry(line, item.name) : null;
			if (hasExpired(expiryDate, today(ctx))) {
				throw new DomainError(`${item.name} has already expired. Reject it instead.`);
			}
			const rejectReason = line.rejected
				? requireText(line.rejectReason, `Enter a reason for rejecting ${item.name}.`)
				: '';
			return { ...line, item, expiryDate, rejectReason };
		});
		const delivered = lines.filter((line) => line.accepted || line.rejected);
		if (!delivered.length) throw new DomainError('Enter the quantity of at least one product.');

		const [receipt] = await tx
			.insert(goodsReceipt)
			.values({
				grnNumber: await nextDocumentNumber(tx, ctx, 'goodsReceipt'),
				requestKey,
				purchaseOrderId: order.id,
				receivedDate: today(ctx),
				notes: input.notes.trim(),
				receivedBy: ctx.user.id,
				createdAt: ctx.now
			})
			.returning();
		const accepted = delivered.filter((line) => line.accepted);
		const batchIds = await addBatches(
			tx,
			ctx,
			accepted.map((line) => ({
				productId: line.item.productId,
				batchNumber: line.batchNumber.trim(),
				expiryDate: line.expiryDate,
				cost: line.item.cost,
				quantity: line.accepted
			})),
			{ type: 'receipt', sourceId: receipt.id }
		);
		const receiptLines = delivered.map((line) => ({
			goodsReceiptId: receipt.id,
			purchaseOrderLineId: line.orderLineId,
			acceptedQuantity: line.accepted,
			rejectedQuantity: line.rejected,
			rejectReason: line.rejectReason,
			batchId: batchIds[accepted.indexOf(line)] ?? null
		}));
		for (const part of inParts(receiptLines)) await tx.insert(goodsReceiptLine).values(part);

		const rejected = delivered
			.filter((line) => line.rejected)
			.map(
				({ item, rejected, rejectReason }) =>
					`${formatQuantity(rejected, item.unit)} ${item.name} (${rejectReason})`
			);
		if (rejected.length) {
			const [from] = await tx.select().from(supplier).where(eq(supplier.id, order.supplierId));
			await recordQualityIssue(tx, ctx, {
				category: 'goods_rejected',
				sourceId: receipt.id,
				description: `${receipt.grnNumber} from ${from.name}: rejected ${rejected.join(', ')}`
			});
		}

		const complete = [...ordered.values()].every((item) => {
			const now = accepted.filter((line) => line.item === item);
			return now.reduce((sum, line) => sum + line.accepted, item.accepted) >= item.quantity;
		});
		await setStatus(tx, order.id, complete ? 'received' : 'partially_received');
		return receipt.id;
	});
}

/** Stops waiting for the rest of a partly delivered order, which then counts as received. */
export async function closeShortOrder(ctx: Context, id: number, reason: string) {
	requireOwner(ctx);
	const why = requireText(reason, 'Enter a reason for closing the order.');
	await ctx.db.transaction(async (tx) => {
		const order = await findOrder(tx, id);
		if (order.status !== 'partially_received') {
			throw new DomainError('Only a partially received order can be closed short.');
		}
		await setStatus(tx, id, 'received');
		await audit(tx, ctx, {
			action: 'purchase_order.close_short',
			entityId: id,
			summary: `Closed ${order.poNumber} without the remaining goods`,
			reason: why
		});
	});
}

async function orderReceipts(executor: Executor, orderId: number) {
	const receipts = await executor
		.select()
		.from(goodsReceipt)
		.where(eq(goodsReceipt.purchaseOrderId, orderId))
		.orderBy(asc(goodsReceipt.id));
	const lines = await executor
		.select({
			id: goodsReceiptLine.id,
			receiptId: goodsReceiptLine.goodsReceiptId,
			name: product.name,
			unit: product.unit,
			accepted: goodsReceiptLine.acceptedQuantity,
			rejected: goodsReceiptLine.rejectedQuantity,
			rejectReason: goodsReceiptLine.rejectReason,
			batchNumber: batch.batchNumber,
			expiryDate: batch.expiryDate
		})
		.from(goodsReceiptLine)
		.innerJoin(goodsReceipt, eq(goodsReceipt.id, goodsReceiptLine.goodsReceiptId))
		.innerJoin(purchaseOrderLine, eq(purchaseOrderLine.id, goodsReceiptLine.purchaseOrderLineId))
		.innerJoin(product, eq(product.id, purchaseOrderLine.productId))
		.leftJoin(batch, eq(batch.id, goodsReceiptLine.batchId))
		.where(eq(goodsReceipt.purchaseOrderId, orderId))
		.orderBy(asc(goodsReceiptLine.id));
	return receipts.map((receipt) => ({
		...receipt,
		lines: lines.filter((line) => line.receiptId === receipt.id)
	}));
}
