import { and, asc, eq, getTableColumns, inArray, ne, or, type SQL, sql } from 'drizzle-orm';
import { formatGst, formatPrice, type Unit } from '#lib/money.ts';
import type { Transaction } from '../db/client.ts';
import { batch, brand, category, product, purchaseOrderLine } from '../db/schema.ts';
import {
	audit,
	type Context,
	DomainError,
	requireInteger,
	requireOwner,
	requireText
} from './context.ts';
import { availableStock } from './stock.ts';

/** GST slabs a product can have, in basis points. */
export const gstRates = [0, 500, 1800, 4000];

export interface ProductInput {
	name: string;
	categoryId: number;
	brandId: number | null;
	sku: string;
	barcode: string | null;
	hsn: string;
	gstRate: number;
	unit: Unit;
	price: number;
	reorderLevel: number;
}

// ---------- Categories and brands ----------

async function createNamed(ctx: Context, table: typeof category | typeof brand, value: string) {
	requireOwner(ctx);
	const name = requireText(value, 'Enter a name.');
	return ctx.db.transaction(async (tx) => {
		if (await tx.$count(table, eq(sql`lower(${table.name})`, name.toLowerCase()))) {
			throw new DomainError(`${name} already exists.`);
		}
		const [created] = await tx.insert(table).values({ name }).returning({ id: table.id });
		return created.id;
	});
}

export const createCategory = (ctx: Context, name: string) => createNamed(ctx, category, name);
export const createBrand = (ctx: Context, name: string) => createNamed(ctx, brand, name);

export async function listCategories(ctx: Context) {
	requireOwner(ctx);
	return ctx.db.select().from(category).orderBy(asc(category.name));
}

export async function listBrands(ctx: Context) {
	requireOwner(ctx);
	return ctx.db.select().from(brand).orderBy(asc(brand.name));
}

// ---------- Products ----------

const upper = (column: typeof product.sku | typeof product.barcode) => sql`upper(${column})`;

/** Validates the input and returns the values to store. `id` is the product being edited, if any. */
async function checkProduct(tx: Transaction, input: ProductInput, id = 0) {
	const values = {
		name: requireText(input.name, 'Enter the product name.'),
		categoryId: input.categoryId,
		brandId: input.brandId,
		sku: requireText(input.sku, 'Enter the SKU.').toUpperCase(),
		barcode: input.barcode?.trim() || null,
		hsn: input.hsn.trim(),
		gstRate: input.gstRate,
		unit: input.unit,
		price: input.price,
		reorderLevel: input.reorderLevel
	};
	if (!/^\d{4}(\d{2}){0,2}$/.test(values.hsn)) {
		throw new DomainError('The HSN code must have 4, 6 or 8 digits.');
	}
	if (!gstRates.includes(values.gstRate)) throw new DomainError('Choose a valid GST rate.');
	requireInteger(values.price, 1, 'The selling price must be more than zero.');
	requireInteger(values.reorderLevel, 0, 'The reorder level must be zero or more.');
	if (!(await tx.$count(category, eq(category.id, values.categoryId)))) {
		throw new DomainError('Choose a category.');
	}
	if (values.brandId !== null && !(await tx.$count(brand, eq(brand.id, values.brandId)))) {
		throw new DomainError('Choose a brand from the list.');
	}
	// The till looks a scan up as either code, so SKUs and barcodes must not overlap.
	const codes = [values.sku, values.barcode?.toUpperCase()].filter((code) => code !== undefined);
	const [clash] = await tx
		.select()
		.from(product)
		.where(
			and(
				ne(product.id, id),
				or(inArray(upper(product.sku), codes), inArray(upper(product.barcode), codes))
			)
		);
	if (clash) {
		const code = [clash.sku, clash.barcode?.toUpperCase()].includes(values.sku) ? 'SKU' : 'barcode';
		throw new DomainError(`This ${code} is already used by ${clash.name}.`);
	}
	return values;
}

export async function createProduct(ctx: Context, input: ProductInput): Promise<number> {
	requireOwner(ctx);
	return ctx.db.transaction(async (tx) => {
		const values = await checkProduct(tx, input);
		const [created] = await tx
			.insert(product)
			.values({ ...values, createdAt: ctx.now })
			.returning({ id: product.id });
		return created.id;
	});
}

/** Saves an edited product. Price and GST changes are audited with the optional reason. */
export async function updateProduct(ctx: Context, id: number, input: ProductInput, reason = '') {
	requireOwner(ctx);
	await ctx.db.transaction(async (tx) => {
		const [before] = await tx.select().from(product).where(eq(product.id, id));
		if (!before) throw new DomainError('Product not found.');
		const values = await checkProduct(tx, input, id);
		const inUse =
			(await tx.$count(batch, eq(batch.productId, id))) +
			(await tx.$count(purchaseOrderLine, eq(purchaseOrderLine.productId, id)));
		if (values.unit !== before.unit && inUse) {
			throw new DomainError(
				'This product already has stock or orders, so it cannot switch between per piece and by weight. Add a new product instead.'
			);
		}
		await tx.update(product).set(values).where(eq(product.id, id));

		const changes = [];
		if (values.price !== before.price) {
			const from = formatPrice(before.price, before.unit);
			changes.push(`price ${from} to ${formatPrice(values.price, values.unit)}`);
		}
		if (values.gstRate !== before.gstRate) {
			changes.push(`GST ${formatGst(before.gstRate)} to ${formatGst(values.gstRate)}`);
		}
		if (changes.length) {
			await audit(tx, ctx, {
				action: 'product.update',
				entityId: id,
				summary: `Changed ${values.name}: ${changes.join(', ')}`,
				reason: reason.trim()
			});
		}
	});
}

export async function setProductActive(ctx: Context, id: number, active: boolean) {
	requireOwner(ctx);
	await ctx.db.transaction(async (tx) => {
		const [updated] = await tx
			.update(product)
			.set({ active })
			.where(eq(product.id, id))
			.returning();
		if (!updated) throw new DomainError('Product not found.');
		await audit(tx, ctx, {
			action: active ? 'product.activate' : 'product.deactivate',
			entityId: id,
			summary: `${active ? 'Activated' : 'Deactivated'} product ${updated.name}`
		});
	});
}

export async function getProduct(ctx: Context, id: number) {
	requireOwner(ctx);
	const [found] = await ctx.db.select().from(product).where(eq(product.id, id));
	if (!found) throw new DomainError('Product not found.');
	return found;
}

/** Every word must appear in the name, brand, SKU or barcode. */
const matchesWords = (query: string) =>
	and(
		...query
			.toLowerCase()
			.split(/\s+/)
			.filter(Boolean)
			.map((word) =>
				or(
					...[product.name, brand.name, product.sku, product.barcode].map(
						(column) => sql`instr(lower(${column}), ${word}) > 0`
					)
				)
			)
	);

async function selectProducts(ctx: Context, where: SQL | undefined, limit = -1) {
	const rows = await ctx.db
		.select({ ...getTableColumns(product), category: category.name, brand: brand.name })
		.from(product)
		.innerJoin(category, eq(category.id, product.categoryId))
		.leftJoin(brand, eq(brand.id, product.brandId))
		.where(where)
		.orderBy(sql`lower(${product.name})`, asc(product.id))
		.limit(limit);
	const stock = await availableStock(ctx.db, ctx);
	return rows.map((row) => ({ ...row, available: stock.get(row.id) ?? 0 }));
}

/**
 * Finds products for the counter, with the stock that may be sold.
 *
 * A full SKU or barcode returns just that product, even an inactive one, so the
 * till can say why it is refused. Anything else finds up to 20 active products.
 */
export async function searchProducts(ctx: Context, query: string) {
	const code = query.trim().toUpperCase();
	if (!code) return [];
	const exact = await selectProducts(
		ctx,
		or(eq(upper(product.sku), code), eq(upper(product.barcode), code))
	);
	if (exact.length) return exact;
	return selectProducts(ctx, and(eq(product.active, true), matchesWords(query)), 20);
}

/** All products with the stock that may be sold, for the Owner. */
export async function listProducts(
	ctx: Context,
	filter: { query?: string; categoryId?: number; active?: boolean } = {}
) {
	requireOwner(ctx);
	const { query = '', categoryId, active } = filter;
	return selectProducts(
		ctx,
		and(
			matchesWords(query),
			categoryId === undefined ? undefined : eq(product.categoryId, categoryId),
			active === undefined ? undefined : eq(product.active, active)
		)
	);
}
