import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { openDatabase } from '../db/client.ts';
import { category, product, supplier, user } from '../db/schema.ts';
import type { Context } from './context.ts';
import { addBatches } from './stock.ts';

/** 10 December 2026, 11:30 in India. */
export const NOW = new Date('2026-12-10T06:00:00Z');
export const TODAY = '2026-12-10';

/** A fresh migrated database file with an Owner, a Cashier, a category (1) and a supplier (1). */
export async function createTestStore() {
	const dir = mkdtempSync(join(tmpdir(), 'tqm-test-'));
	let statements = 0;
	const db = openDatabase(`file:${join(dir, 'test.db').replaceAll('\\', '/')}`, undefined, {
		logQuery: () => void statements++
	});
	await migrate(db, { migrationsFolder: 'drizzle' });
	await db.insert(user).values([
		{ id: 'owner', name: 'Asha', email: 'owner@test.local', role: 'owner', updatedAt: NOW },
		{ id: 'cashier', name: 'Ravi', email: 'cashier@test.local', role: 'cashier', updatedAt: NOW }
	]);
	await db.insert(category).values({ id: 1, name: 'Grocery' });
	await db.insert(supplier).values({ id: 1, name: 'Test Supplier', createdAt: NOW });

	const owner: Context = { db, user: { id: 'owner', role: 'owner' }, now: NOW };
	const cashier: Context = { db, user: { id: 'cashier', role: 'cashier' }, now: NOW };

	return {
		db,
		owner,
		cashier,
		/** How many statements `run` sends. On Turso each one is a round trip. */
		async countStatements(run: () => Promise<unknown>) {
			const before = statements;
			await run();
			return statements - before;
		},
		/** Defaults: sold per piece at ₹105 including 5% GST. Returns the product id. */
		async addProduct(values: Partial<typeof product.$inferInsert> = {}) {
			const [row] = await db
				.insert(product)
				.values({
					name: 'Test Product',
					categoryId: 1,
					sku: randomUUID(),
					hsn: '1905',
					gstRate: 500,
					unit: 'piece',
					price: 10_500,
					createdAt: NOW,
					...values
				})
				.returning({ id: product.id });
			return row.id;
		},
		/** Adds a batch as opening stock, without expiry unless given. Returns the batch id. */
		addStock(
			productId: number,
			quantity: number,
			values: { expiryDate?: string; cost?: number; batchNumber?: string } = {}
		) {
			return db.transaction(async (tx) => {
				const item = { productId, quantity, batchNumber: '', expiryDate: null, cost: 8_000 };
				const [id] = await addBatches(tx, owner, [{ ...item, ...values }], { type: 'opening' });
				return id;
			});
		}
	};
}

export type TestStore = Awaited<ReturnType<typeof createTestStore>>;

/** The same user at another moment. */
export const at = (ctx: Context, instant: string): Context => ({ ...ctx, now: new Date(instant) });
