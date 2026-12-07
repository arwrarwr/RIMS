import { sql } from 'drizzle-orm';
import { check, index, integer, real, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { user } from './auth.schema.ts';

export * from './auth.schema.ts';

/*
 * Conventions
 * - Money: integer paise.
 * - Quantity: integer pieces, or grams for products sold by weight.
 * - Prices and costs: per piece, or per kilogram for products sold by weight.
 * - GST rate: integer basis points (500 = 5%).
 * - Calendar dates: 'YYYY-MM-DD' text in Indian time. Instants: timestamps.
 */

const id = () => integer('id').primaryKey({ autoIncrement: true });
const instant = (name: string) => integer(name, { mode: 'timestamp_ms' });
const userRef = (name: string) => text(name).references(() => user.id);

// ---------- Access ----------

export const ownerPin = sqliteTable('owner_pin', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id),
	pinHash: text('pin_hash').notNull(),
	failedAttempts: integer('failed_attempts').notNull().default(0),
	lockedUntil: instant('locked_until')
});

export const storeSettings = sqliteTable('store_settings', {
	id: integer('id').primaryKey(),
	name: text('name').notNull(),
	address: text('address').notNull(),
	phone: text('phone').notNull().default(''),
	gstin: text('gstin').notNull().default('')
});

/** Gap-free document numbers; see nextDocumentNumber(). */
export const counter = sqliteTable('counter', {
	name: text('name').primaryKey(),
	value: integer('value').notNull()
});

// ---------- Catalogue ----------

export const category = sqliteTable('category', {
	id: id(),
	name: text('name').notNull().unique()
});

export const brand = sqliteTable('brand', { id: id(), name: text('name').notNull().unique() });

export const product = sqliteTable('product', {
	id: id(),
	name: text('name').notNull(),
	categoryId: integer('category_id')
		.notNull()
		.references(() => category.id),
	brandId: integer('brand_id').references(() => brand.id),
	sku: text('sku').notNull().unique(),
	barcode: text('barcode').unique(),
	hsn: text('hsn').notNull(),
	gstRate: integer('gst_rate').notNull(),
	unit: text('unit', { enum: ['piece', 'weight'] }).notNull(),
	price: integer('price').notNull(),
	reorderLevel: integer('reorder_level').notNull().default(0),
	active: integer('active', { mode: 'boolean' }).notNull().default(true),
	createdAt: instant('created_at').notNull()
});

// ---------- Purchasing ----------

export const supplier = sqliteTable('supplier', {
	id: id(),
	name: text('name').notNull().unique(),
	contactName: text('contact_name').notNull().default(''),
	phone: text('phone').notNull().default(''),
	email: text('email').notNull().default(''),
	address: text('address').notNull().default(''),
	gstin: text('gstin').notNull().default(''),
	active: integer('active', { mode: 'boolean' }).notNull().default(true),
	createdAt: instant('created_at').notNull()
});

export const purchaseOrderStatuses = [
	'draft',
	'sent',
	'partially_received',
	'received',
	'cancelled'
] as const;

export const purchaseOrder = sqliteTable('purchase_order', {
	id: id(),
	poNumber: text('po_number').notNull().unique(),
	supplierId: integer('supplier_id')
		.notNull()
		.references(() => supplier.id),
	status: text('status', { enum: purchaseOrderStatuses }).notNull(),
	orderDate: text('order_date').notNull(),
	expectedDate: text('expected_date').notNull(),
	notes: text('notes').notNull().default(''),
	createdBy: userRef('created_by').notNull(),
	createdAt: instant('created_at').notNull(),
	sentAt: instant('sent_at'),
	cancelledAt: instant('cancelled_at')
});

export const purchaseOrderLine = sqliteTable(
	'purchase_order_line',
	{
		id: id(),
		purchaseOrderId: integer('purchase_order_id')
			.notNull()
			.references(() => purchaseOrder.id),
		productId: integer('product_id')
			.notNull()
			.references(() => product.id),
		quantity: integer('quantity').notNull(),
		cost: integer('cost').notNull()
	},
	(t) => [unique().on(t.purchaseOrderId, t.productId)]
);

export const goodsReceipt = sqliteTable('goods_receipt', {
	id: id(),
	grnNumber: text('grn_number').notNull().unique(),
	/** Made by the form once per receipt, so a repeated request finds the existing one. */
	requestKey: text('request_key').notNull().unique(),
	purchaseOrderId: integer('purchase_order_id')
		.notNull()
		.references(() => purchaseOrder.id),
	receivedDate: text('received_date').notNull(),
	notes: text('notes').notNull().default(''),
	receivedBy: userRef('received_by').notNull(),
	createdAt: instant('created_at').notNull()
});

export const goodsReceiptLine = sqliteTable('goods_receipt_line', {
	id: id(),
	goodsReceiptId: integer('goods_receipt_id')
		.notNull()
		.references(() => goodsReceipt.id),
	purchaseOrderLineId: integer('purchase_order_line_id')
		.notNull()
		.references(() => purchaseOrderLine.id),
	acceptedQuantity: integer('accepted_quantity').notNull(),
	rejectedQuantity: integer('rejected_quantity').notNull(),
	rejectReason: text('reject_reason').notNull().default(''),
	/** Null when nothing was accepted. */
	batchId: integer('batch_id').references(() => batch.id)
});

// ---------- Inventory ----------

export const batch = sqliteTable(
	'batch',
	{
		id: id(),
		productId: integer('product_id')
			.notNull()
			.references(() => product.id),
		batchNumber: text('batch_number').notNull().default(''),
		/** Last day the batch may be sold. Null when the product does not expire. */
		expiryDate: text('expiry_date'),
		cost: integer('cost').notNull(),
		/** Changed only by domain/stock.ts, always together with a stock movement. */
		remainingQuantity: integer('remaining_quantity').notNull(),
		receivedAt: instant('received_at').notNull()
	},
	(t) => [
		index('batch_product_idx').on(t.productId),
		check('batch_not_negative', sql`${t.remainingQuantity} >= 0`)
	]
);

export const stockMovementTypes = [
	'opening',
	'receipt',
	'sale',
	'void',
	'return',
	'write_off',
	'count_adjustment'
] as const;

/** Append-only ledger. The movements of a batch add up to its remaining quantity. */
export const stockMovement = sqliteTable(
	'stock_movement',
	{
		id: id(),
		batchId: integer('batch_id')
			.notNull()
			.references(() => batch.id),
		productId: integer('product_id')
			.notNull()
			.references(() => product.id),
		quantity: integer('quantity').notNull(),
		type: text('type', { enum: stockMovementTypes }).notNull(),
		/** Id of the sale, receipt, return or count behind the movement. */
		sourceId: integer('source_id'),
		reason: text('reason').notNull().default(''),
		userId: userRef('user_id').notNull(),
		createdAt: instant('created_at').notNull()
	},
	(t) => [
		index('stock_movement_product_idx').on(t.productId, t.createdAt),
		index('stock_movement_batch_idx').on(t.batchId)
	]
);

export const stockCount = sqliteTable('stock_count', {
	id: id(),
	status: text('status', { enum: ['draft', 'posted', 'cancelled'] }).notNull(),
	countDate: text('count_date').notNull(),
	notes: text('notes').notNull().default(''),
	createdBy: userRef('created_by').notNull(),
	createdAt: instant('created_at').notNull(),
	postedAt: instant('posted_at')
});

export const stockCountLine = sqliteTable(
	'stock_count_line',
	{
		id: id(),
		stockCountId: integer('stock_count_id')
			.notNull()
			.references(() => stockCount.id),
		batchId: integer('batch_id')
			.notNull()
			.references(() => batch.id),
		systemQuantity: integer('system_quantity').notNull(),
		countedQuantity: integer('counted_quantity').notNull(),
		reason: text('reason').notNull().default('')
	},
	(t) => [unique().on(t.stockCountId, t.batchId)]
);

// ---------- Sales ----------

export const paymentMethods = ['cash', 'upi', 'card'] as const;

export const sale = sqliteTable(
	'sale',
	{
		id: id(),
		invoiceNumber: text('invoice_number').notNull().unique(),
		/** Sent by the till once per checkout, so a repeated request finds the existing sale. */
		checkoutKey: text('checkout_key').notNull().unique(),
		status: text('status', { enum: ['completed', 'voided'] }).notNull(),
		businessDate: text('business_date').notNull(),
		customerPhone: text('customer_phone').notNull().default(''),
		discount: integer('discount').notNull(),
		taxable: integer('taxable').notNull(),
		cgst: integer('cgst').notNull(),
		sgst: integer('sgst').notNull(),
		total: integer('total').notNull(),
		cashierId: userRef('cashier_id').notNull(),
		createdAt: instant('created_at').notNull(),
		voidedAt: instant('voided_at'),
		voidReason: text('void_reason')
	},
	(t) => [index('sale_business_date_idx').on(t.businessDate)]
);

/** Copies product details at the time of sale so old invoices never change. */
export const saleLine = sqliteTable(
	'sale_line',
	{
		id: id(),
		saleId: integer('sale_id')
			.notNull()
			.references(() => sale.id),
		productId: integer('product_id')
			.notNull()
			.references(() => product.id),
		productName: text('product_name').notNull(),
		hsn: text('hsn').notNull(),
		unit: text('unit', { enum: ['piece', 'weight'] }).notNull(),
		quantity: integer('quantity').notNull(),
		price: integer('price').notNull(),
		gstRate: integer('gst_rate').notNull(),
		discount: integer('discount').notNull().default(0),
		discountReason: text('discount_reason').notNull().default(''),
		taxable: integer('taxable').notNull(),
		cgst: integer('cgst').notNull(),
		sgst: integer('sgst').notNull(),
		/** After discount, including GST. */
		total: integer('total').notNull()
	},
	(t) => [index('sale_line_sale_idx').on(t.saleId), index('sale_line_product_idx').on(t.productId)]
);

export const saleLineBatch = sqliteTable(
	'sale_line_batch',
	{
		id: id(),
		saleLineId: integer('sale_line_id')
			.notNull()
			.references(() => saleLine.id),
		batchId: integer('batch_id')
			.notNull()
			.references(() => batch.id),
		quantity: integer('quantity').notNull(),
		/** Batch cost at the time of sale, for margin. */
		cost: integer('cost').notNull(),
		/** How much of this allocation customers have brought back. */
		returnedQuantity: integer('returned_quantity').notNull().default(0)
	},
	(t) => [index('sale_line_batch_line_idx').on(t.saleLineId)]
);

export const saleReturn = sqliteTable(
	'sale_return',
	{
		id: id(),
		returnNumber: text('return_number').notNull().unique(),
		/** Made by the form once per return, so a repeated request finds the existing one. */
		requestKey: text('request_key').notNull().unique(),
		saleId: integer('sale_id')
			.notNull()
			.references(() => sale.id),
		businessDate: text('business_date').notNull(),
		refundMethod: text('refund_method', { enum: paymentMethods }).notNull(),
		refund: integer('refund').notNull(),
		processedBy: userRef('processed_by').notNull(),
		approvedBy: userRef('approved_by').notNull(),
		createdAt: instant('created_at').notNull()
	},
	(t) => [index('sale_return_sale_idx').on(t.saleId)]
);

export const saleReturnLine = sqliteTable('sale_return_line', {
	id: id(),
	saleReturnId: integer('sale_return_id')
		.notNull()
		.references(() => saleReturn.id),
	saleLineId: integer('sale_line_id')
		.notNull()
		.references(() => saleLine.id),
	quantity: integer('quantity').notNull(),
	condition: text('condition', { enum: ['resellable', 'damaged'] }).notNull(),
	reason: text('reason').notNull(),
	refund: integer('refund').notNull()
});

export const payment = sqliteTable(
	'payment',
	{
		id: id(),
		/** Null for attempts that never became a sale. */
		saleId: integer('sale_id').references(() => sale.id),
		saleReturnId: integer('sale_return_id').references(() => saleReturn.id),
		checkoutKey: text('checkout_key'),
		kind: text('kind', { enum: ['payment', 'refund'] }).notNull(),
		method: text('method', { enum: paymentMethods }).notNull(),
		status: text('status', {
			enum: ['succeeded', 'failed', 'timed_out', 'reversed']
		}).notNull(),
		/** Always positive; `kind` gives the direction. */
		amount: integer('amount').notNull(),
		/** Cash handed over by the customer. */
		tendered: integer('tendered'),
		gatewayReference: text('gateway_reference').unique(),
		businessDate: text('business_date').notNull(),
		createdAt: instant('created_at').notNull()
	},
	(t) => [
		index('payment_business_date_idx').on(t.businessDate),
		index('payment_sale_idx').on(t.saleId)
	]
);

export const dayClosing = sqliteTable('day_closing', {
	id: id(),
	businessDate: text('business_date').notNull().unique(),
	openingCash: integer('opening_cash').notNull(),
	cashIn: integer('cash_in').notNull(),
	cashOut: integer('cash_out').notNull(),
	expectedCash: integer('expected_cash').notNull(),
	countedCash: integer('counted_cash').notNull(),
	/** Counted minus expected. Negative means cash is missing. */
	variance: integer('variance').notNull(),
	/** Net of refunds. */
	upiTotal: integer('upi_total').notNull(),
	cardTotal: integer('card_total').notNull(),
	notes: text('notes').notNull().default(''),
	closedBy: userRef('closed_by').notNull(),
	createdAt: instant('created_at').notNull()
});

// ---------- Quality ----------

export const qualityCategories = [
	'billing_void',
	'customer_return',
	'goods_rejected',
	'stock_variance',
	'cash_variance',
	'customer_complaint'
] as const;

export const fishboneHeadings = [
	'Man',
	'Machine',
	'Method',
	'Material',
	'Measurement',
	'Environment'
] as const;

export const pdcaStages = ['plan', 'do', 'check', 'act', 'closed'] as const;

export const qualityIssue = sqliteTable(
	'quality_issue',
	{
		id: id(),
		category: text('category', { enum: qualityCategories }).notNull(),
		/** Id of the sale, return, goods receipt, stock count or day closing. Null for complaints. */
		sourceId: integer('source_id'),
		description: text('description').notNull(),
		occurredOn: text('occurred_on').notNull(),
		createdBy: userRef('created_by').notNull(),
		createdAt: instant('created_at').notNull()
	},
	(t) => [index('quality_issue_date_idx').on(t.occurredOn, t.category)]
);

export const fishbone = sqliteTable('fishbone', {
	id: id(),
	problem: text('problem').notNull(),
	createdBy: userRef('created_by').notNull(),
	createdAt: instant('created_at').notNull()
});

export const fishboneCause = sqliteTable('fishbone_cause', {
	id: id(),
	fishboneId: integer('fishbone_id')
		.notNull()
		.references(() => fishbone.id),
	heading: text('heading', { enum: fishboneHeadings }).notNull(),
	cause: text('cause').notNull()
});

export const correctiveAction = sqliteTable('corrective_action', {
	id: id(),
	title: text('title').notNull(),
	/** Why the action is needed. */
	reason: text('reason').notNull(),
	category: text('category', { enum: qualityCategories }),
	fishboneId: integer('fishbone_id').references(() => fishbone.id),
	responsible: text('responsible').notNull(),
	dueDate: text('due_date').notNull(),
	stage: text('stage', { enum: pdcaStages }).notNull(),
	planNotes: text('plan_notes').notNull().default(''),
	doNotes: text('do_notes').notNull().default(''),
	checkNotes: text('check_notes').notNull().default(''),
	actNotes: text('act_notes').notNull().default(''),
	/** Evidence that the fix worked. Required to close. */
	verification: text('verification').notNull().default(''),
	createdBy: userRef('created_by').notNull(),
	createdAt: instant('created_at').notNull(),
	closedAt: instant('closed_at')
});

/** Targets the Owner has changed. Defaults live in code. */
export const kpiTarget = sqliteTable('kpi_target', {
	key: text('key').primaryKey(),
	target: real('target').notNull()
});

export const auditLog = sqliteTable(
	'audit_log',
	{
		id: id(),
		/** Dotted name such as 'sale.void'. */
		action: text('action').notNull(),
		entityId: text('entity_id').notNull(),
		summary: text('summary').notNull(),
		reason: text('reason').notNull().default(''),
		userId: userRef('user_id').notNull(),
		/** Owner whose PIN approved the action. */
		approvedBy: userRef('approved_by'),
		createdAt: instant('created_at').notNull()
	},
	(t) => [index('audit_log_created_idx').on(t.createdAt)]
);
