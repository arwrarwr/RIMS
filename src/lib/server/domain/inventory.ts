import { and, asc, desc, eq, gt, gte, inArray, lt, lte, or, type SQL, sql } from 'drizzle-orm';
import { addDays, hasExpired } from '#lib/dates.ts';
import { formatQuantity } from '#lib/money.ts';
import type { Executor, Transaction } from '../db/client.ts';
import {
	batch,
	category,
	goodsReceipt,
	product,
	sale,
	saleReturn,
	stockCount,
	stockCountLine,
	stockMovement,
	user
} from '../db/schema.ts';
import {
	audit,
	type Context,
	DomainError,
	inParts,
	recordQualityIssue,
	requireInteger,
	requireOwner,
	requireText,
	today,
	valuesById
} from './context.ts';
import { addBatches, isExpired, moveStock, requireExpiry, sellingOrder } from './stock.ts';

const LEDGER_PAGE_SIZE = 25;
export const NEAR_EXPIRY_DAYS = 30;

// ---------- Current stock ----------

async function selectStock(ctx: Context, where: SQL | undefined) {
	const expired = isExpired(today(ctx));
	return ctx.db
		.select({
			id: product.id,
			name: product.name,
			sku: product.sku,
			unit: product.unit,
			active: product.active,
			reorderLevel: product.reorderLevel,
			category: category.name,
			saleable:
				sql`coalesce(sum(case when ${expired} then 0 else ${batch.remainingQuantity} end), 0)`
					.mapWith(Number)
					.as('saleable'),
			expired: sql`coalesce(sum(case when ${expired} then ${batch.remainingQuantity} end), 0)`
				.mapWith(Number)
				.as('expired')
		})
		.from(product)
		.innerJoin(category, eq(category.id, product.categoryId))
		.leftJoin(batch, and(eq(batch.productId, product.id), gt(batch.remainingQuantity, 0)))
		.where(where)
		.groupBy(product.id)
		.orderBy(sql`${product.name} collate nocase`, asc(product.id));
}

/**
 * Every active product, and inactive ones that still have stock. `search`
 * matches part of the name or SKU, or the whole barcode.
 */
export async function listStock(ctx: Context, search = '') {
	requireOwner(ctx);
	const text = search.trim().toLowerCase();
	const rows = await selectStock(
		ctx,
		text
			? or(
					sql`instr(lower(${product.name}), ${text}) > 0`,
					sql`instr(lower(${product.sku}), ${text}) > 0`,
					sql`lower(${product.barcode}) = ${text}`
				)
			: undefined
	);
	return rows.filter((p) => p.active || p.saleable + p.expired > 0);
}

/** A product's stock with its non-empty batches, in selling order. */
export async function getProductStock(ctx: Context, productId: number) {
	requireOwner(ctx);
	const [stock] = await selectStock(ctx, eq(product.id, productId));
	if (!stock) throw new DomainError('Product not found.');
	const batches = await ctx.db
		.select({
			id: batch.id,
			batchNumber: batch.batchNumber,
			expiryDate: batch.expiryDate,
			cost: batch.cost,
			quantity: batch.remainingQuantity,
			receivedAt: batch.receivedAt
		})
		.from(batch)
		.where(and(eq(batch.productId, productId), gt(batch.remainingQuantity, 0)))
		.orderBy(...sellingOrder);
	return { ...stock, batches };
}

// ---------- Opening stock ----------

/** Adds goods already on the shelf, without a purchase order. Returns the batch id. */
export async function addOpeningStock(
	ctx: Context,
	input: {
		productId: number;
		quantity: number;
		/** Per piece or per kilogram, in paise. */
		cost: number;
		batchNumber?: string;
		expiryDate?: string | null;
		/** The product does not expire. Needed when there is no expiry date. */
		noExpiry?: boolean;
	}
): Promise<number> {
	requireOwner(ctx);
	return ctx.db.transaction(async (tx) => {
		const [target] = await tx.select().from(product).where(eq(product.id, input.productId));
		if (!target) throw new DomainError('Product not found.');
		if (!target.active) throw new DomainError(`${target.name} is inactive.`);
		const expiryDate = requireExpiry(input, target.name);
		if (hasExpired(expiryDate, today(ctx))) {
			throw new DomainError('This stock has already expired.');
		}
		const { quantity, cost, batchNumber = '' } = input;
		const [batchId] = await addBatches(
			tx,
			ctx,
			[{ productId: target.id, quantity, cost, batchNumber: batchNumber.trim(), expiryDate }],
			{ type: 'opening' }
		);
		return batchId;
	});
}

// ---------- Alerts ----------

/** Active products whose saleable stock is at or below the reorder level, even if never stocked. */
export async function listLowStock(ctx: Context) {
	requireOwner(ctx);
	const rows = await selectStock(ctx, eq(product.active, true));
	return rows.filter((p) => p.saleable <= p.reorderLevel);
}

async function selectDatedBatches(ctx: Context, where: SQL | undefined) {
	return ctx.db
		.select({
			id: batch.id,
			productId: product.id,
			productName: product.name,
			unit: product.unit,
			batchNumber: batch.batchNumber,
			expiryDate: sql<string>`${batch.expiryDate}`,
			quantity: batch.remainingQuantity
		})
		.from(batch)
		.innerJoin(product, eq(product.id, batch.productId))
		.where(and(gt(batch.remainingQuantity, 0), where))
		.orderBy(asc(batch.expiryDate), asc(batch.id));
}

/** Batches that can still be sold but expire within `days` days. */
export async function listNearExpiry(ctx: Context, days = NEAR_EXPIRY_DAYS) {
	requireOwner(ctx);
	const until = addDays(today(ctx), days);
	return selectDatedBatches(
		ctx,
		and(gte(batch.expiryDate, today(ctx)), lte(batch.expiryDate, until))
	);
}

/** Expired batches that still need a write-off. */
export async function listExpired(ctx: Context) {
	requireOwner(ctx);
	return selectDatedBatches(ctx, lt(batch.expiryDate, today(ctx)));
}

// ---------- Write-off ----------

/** Takes expired or damaged goods out of a batch. */
export async function writeOff(
	ctx: Context,
	input: { batchId: number; quantity: number; reason: string }
) {
	requireOwner(ctx);
	const reason = requireText(input.reason, 'Enter a reason for the write-off.');
	requireInteger(input.quantity, 1, 'Quantity must be more than zero.');
	await ctx.db.transaction(async (tx) => {
		const [target] = await tx
			.select({ name: product.name, unit: product.unit, batchNumber: batch.batchNumber })
			.from(batch)
			.innerJoin(product, eq(product.id, batch.productId))
			.where(eq(batch.id, input.batchId));
		if (!target) throw new DomainError('Batch not found.');
		await moveStock(tx, ctx, [{ batchId: input.batchId, quantity: -input.quantity }], {
			type: 'write_off',
			reason
		});
		const label = target.batchNumber ? ` (batch ${target.batchNumber})` : '';
		await audit(tx, ctx, {
			action: 'stock.write_off',
			entityId: input.batchId,
			summary: `Wrote off ${formatQuantity(input.quantity, target.unit)} of ${target.name}${label}`,
			reason
		});
	});
}

// ---------- Ledger ----------

/** One page of a product's stock movements, newest first. A page past the end gives the last one. */
export async function stockLedger(ctx: Context, productId: number, page = 1) {
	requireOwner(ctx);
	const ofProduct = eq(stockMovement.productId, productId);
	const total = await ctx.db.$count(stockMovement, ofProduct);
	const pages = Math.max(1, Math.ceil(total / LEDGER_PAGE_SIZE));
	const current = Math.min(Math.max(1, page), pages);
	const movements = await ctx.db
		.select({
			id: stockMovement.id,
			type: stockMovement.type,
			quantity: stockMovement.quantity,
			reason: stockMovement.reason,
			sourceId: stockMovement.sourceId,
			/** Number of the bill, goods receipt or return behind the movement. */
			document: sql<
				string | null
			>`coalesce(${sale.invoiceNumber}, ${goodsReceipt.grnNumber}, ${saleReturn.returnNumber})`,
			batchId: batch.id,
			batchNumber: batch.batchNumber,
			userName: user.name,
			createdAt: stockMovement.createdAt
		})
		.from(stockMovement)
		.innerJoin(batch, eq(batch.id, stockMovement.batchId))
		.innerJoin(user, eq(user.id, stockMovement.userId))
		.leftJoin(
			sale,
			and(inArray(stockMovement.type, ['sale', 'void']), eq(sale.id, stockMovement.sourceId))
		)
		.leftJoin(
			goodsReceipt,
			and(eq(stockMovement.type, 'receipt'), eq(goodsReceipt.id, stockMovement.sourceId))
		)
		.leftJoin(
			saleReturn,
			and(eq(stockMovement.type, 'return'), eq(saleReturn.id, stockMovement.sourceId))
		)
		.where(ofProduct)
		.orderBy(desc(stockMovement.createdAt), desc(stockMovement.id))
		.limit(LEDGER_PAGE_SIZE)
		.offset((current - 1) * LEDGER_PAGE_SIZE);
	return { movements, page: current, pages };
}

// ---------- Stock counts ----------

/** Batches for the count form. Expired ones are included because they are still on the shelf. */
export async function listBatchesToCount(
	ctx: Context,
	options: { includeSoldOut?: boolean; batchIds?: number[] } = {}
) {
	requireOwner(ctx);
	return ctx.db
		.select({
			id: batch.id,
			productName: product.name,
			sku: product.sku,
			unit: product.unit,
			category: category.name,
			batchNumber: batch.batchNumber,
			expiryDate: batch.expiryDate,
			receivedAt: batch.receivedAt
		})
		.from(batch)
		.innerJoin(product, eq(product.id, batch.productId))
		.innerJoin(category, eq(category.id, product.categoryId))
		.where(
			and(
				options.includeSoldOut ? undefined : gt(batch.remainingQuantity, 0),
				options.batchIds && inArray(batch.id, options.batchIds)
			)
		)
		.orderBy(sql`${product.name} collate nocase`, asc(product.id), ...sellingOrder);
}

/** Saves a draft count next to the system quantities of this moment. Returns the count id. */
export async function createStockCount(
	ctx: Context,
	input: { notes?: string; lines: { batchId: number; countedQuantity: number }[] }
): Promise<number> {
	requireOwner(ctx);
	const batchIds = input.lines.map((l) => l.batchId);
	if (batchIds.length === 0) throw new DomainError('Enter the quantity of at least one batch.');
	if (new Set(batchIds).size < batchIds.length) throw new DomainError('A batch is counted twice.');
	for (const line of input.lines) {
		requireInteger(line.countedQuantity, 0, 'Counted quantities must be zero or more.');
	}
	return ctx.db.transaction(async (tx) => {
		const batches = await tx
			.select({ id: batch.id, quantity: batch.remainingQuantity })
			.from(batch)
			.where(inArray(batch.id, batchIds));
		const systemQuantities = new Map(batches.map((b) => [b.id, b.quantity]));
		const [created] = await tx
			.insert(stockCount)
			.values({
				status: 'draft',
				countDate: today(ctx),
				notes: input.notes?.trim() ?? '',
				createdBy: ctx.user.id,
				createdAt: ctx.now
			})
			.returning({ id: stockCount.id });
		const lines = input.lines.map(({ batchId, countedQuantity }) => {
			const systemQuantity = systemQuantities.get(batchId);
			if (systemQuantity === undefined) throw new DomainError('Batch not found.');
			return { stockCountId: created.id, batchId, systemQuantity, countedQuantity };
		});
		for (const part of inParts(lines)) await tx.insert(stockCountLine).values(part);
		return created.id;
	});
}

export async function listStockCounts(ctx: Context) {
	requireOwner(ctx);
	return ctx.db
		.select({
			id: stockCount.id,
			status: stockCount.status,
			countDate: stockCount.countDate,
			notes: stockCount.notes,
			createdByName: user.name,
			lineCount: sql`count(*)`.mapWith(Number),
			differenceCount:
				sql`sum(${stockCountLine.countedQuantity} <> ${stockCountLine.systemQuantity})`.mapWith(
					Number
				)
		})
		.from(stockCount)
		.innerJoin(user, eq(user.id, stockCount.createdBy))
		.innerJoin(stockCountLine, eq(stockCountLine.stockCountId, stockCount.id))
		.groupBy(stockCount.id)
		.orderBy(desc(stockCount.createdAt), desc(stockCount.id));
}

async function selectCountLines(executor: Executor, countId: number) {
	return executor
		.select({
			id: stockCountLine.id,
			batchId: batch.id,
			productId: product.id,
			productName: product.name,
			unit: product.unit,
			batchNumber: batch.batchNumber,
			expiryDate: batch.expiryDate,
			systemQuantity: stockCountLine.systemQuantity,
			countedQuantity: stockCountLine.countedQuantity,
			/** Counted minus system. Negative means stock is missing. */
			difference: sql`${stockCountLine.countedQuantity} - ${stockCountLine.systemQuantity}`.mapWith(
				Number
			),
			reason: stockCountLine.reason,
			remainingQuantity: batch.remainingQuantity
		})
		.from(stockCountLine)
		.innerJoin(batch, eq(batch.id, stockCountLine.batchId))
		.innerJoin(product, eq(product.id, batch.productId))
		.where(eq(stockCountLine.stockCountId, countId))
		.orderBy(sql`${product.name} collate nocase`, asc(stockCountLine.id));
}

export async function getStockCount(ctx: Context, countId: number) {
	requireOwner(ctx);
	const [count] = await ctx.db
		.select({
			id: stockCount.id,
			status: stockCount.status,
			countDate: stockCount.countDate,
			notes: stockCount.notes,
			createdByName: user.name,
			createdAt: stockCount.createdAt,
			postedAt: stockCount.postedAt
		})
		.from(stockCount)
		.innerJoin(user, eq(user.id, stockCount.createdBy))
		.where(eq(stockCount.id, countId));
	if (!count) throw new DomainError('Stock count not found.');
	return { ...count, lines: await selectCountLines(ctx.db, countId) };
}

/** Moves a draft to its final status. Refuses when that has already happened. */
async function finishDraft(
	tx: Transaction,
	countId: number,
	change: { status: 'posted' | 'cancelled'; postedAt?: Date }
) {
	const [updated] = await tx
		.update(stockCount)
		.set(change)
		.where(and(eq(stockCount.id, countId), eq(stockCount.status, 'draft')))
		.returning();
	if (updated) return updated;
	const [existing] = await tx.select().from(stockCount).where(eq(stockCount.id, countId));
	throw new DomainError(
		existing ? `This stock count is already ${existing.status}.` : 'Stock count not found.'
	);
}

/**
 * Approves a draft count. Applies each counted-minus-system difference, so
 * movements made since the count stay correct. `reasons` is keyed by batch id
 * and must cover every line that differs.
 */
export async function postStockCount(
	ctx: Context,
	countId: number,
	reasons: ReadonlyMap<number, string> = new Map()
) {
	requireOwner(ctx);
	await ctx.db.transaction(async (tx) => {
		const count = await finishDraft(tx, countId, { status: 'posted', postedAt: ctx.now });
		const lines = await selectCountLines(tx, countId);
		const differing = lines.filter((l) => l.difference !== 0);
		const changes = differing.map((line) => {
			const reason = requireText(
				reasons.get(line.batchId) ?? '',
				`Enter a reason for the difference in ${line.productName}.`
			);
			if (line.remainingQuantity + line.difference < 0) {
				throw new DomainError(
					`${line.productName} has moved since the count and its stock would go below zero. Cancel this count and count again.`
				);
			}
			return { lineId: line.id, batchId: line.batchId, quantity: line.difference, reason };
		});
		const { value, included } = valuesById(
			stockCountLine.id,
			new Map(changes.map((c) => [c.lineId, c.reason]))
		);
		await tx.update(stockCountLine).set({ reason: value }).where(included);
		await moveStock(
			tx,
			ctx,
			changes.map(({ batchId, quantity, reason }) => ({ batchId, quantity, reason })),
			{ type: 'count_adjustment', sourceId: countId }
		);
		const result = `${differing.length} of ${lines.length} batches differed`;
		await audit(tx, ctx, {
			action: 'stock.count_post',
			entityId: countId,
			summary: `Posted stock count ${countId}: ${result}`,
			reason: [...new Set(changes.map((c) => c.reason))].join('; ')
		});
		if (differing.length > 0) {
			await recordQualityIssue(tx, ctx, {
				category: 'stock_variance',
				sourceId: countId,
				description: `Stock count ${countId}: ${result}`,
				occurredOn: count.countDate
			});
		}
	});
}

/** Discards a draft count. It stays on record but never changes stock. */
export async function cancelStockCount(ctx: Context, countId: number) {
	requireOwner(ctx);
	await ctx.db.transaction(async (tx) => {
		await finishDraft(tx, countId, { status: 'cancelled' });
		await audit(tx, ctx, {
			action: 'stock.count_cancel',
			entityId: countId,
			summary: `Cancelled stock count ${countId}`
		});
	});
}
