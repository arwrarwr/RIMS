import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { auditLog } from '../db/schema.ts';
import {
	createBrand,
	createCategory,
	createProduct,
	getProduct,
	listProducts,
	searchProducts,
	setProductActive,
	updateProduct
} from './catalogue.ts';
import { createTestStore, type TestStore } from './testing.ts';

let store: TestStore;
beforeEach(async () => {
	store = await createTestStore();
});

const rice = {
	name: 'Basmati Rice 1 kg',
	categoryId: 1,
	brandId: null,
	sku: 'RICE-1',
	barcode: '8901000000011',
	hsn: '1006',
	gstRate: 500,
	unit: 'piece' as const,
	price: 12_000,
	reorderLevel: 10
};

describe('adding products', () => {
	it('stores the product, in a new category and brand', async () => {
		const categoryId = await createCategory(store.owner, ' Staples ');
		const brandId = await createBrand(store.owner, 'Himalaya Farms');
		const id = await createProduct(store.owner, { ...rice, categoryId, brandId, sku: ' rice-1 ' });
		expect(await getProduct(store.owner, id)).toMatchObject({
			...rice,
			categoryId,
			brandId,
			active: true
		});
		await expect(createCategory(store.owner, 'staples')).rejects.toThrow('already exists');
		await expect(createBrand(store.owner, 'HIMALAYA FARMS')).rejects.toThrow('already exists');
	});

	it('is only for the Owner', async () => {
		await expect(createProduct(store.cashier, rice)).rejects.toThrow('Only the Owner');
		await expect(createCategory(store.cashier, 'X')).rejects.toThrow('Only the Owner');
	});

	it('refuses details that cannot be billed', async () => {
		const refused = [
			[{ name: ' ' }, 'name'],
			[{ sku: '' }, 'SKU'],
			[{ hsn: '12' }, 'HSN'],
			[{ gstRate: 1300 }, 'GST rate'],
			[{ price: 0 }, 'price'],
			[{ reorderLevel: -1 }, 'reorder level'],
			[{ categoryId: 99 }, 'category'],
			[{ brandId: 99 }, 'brand']
		] as const;
		for (const [change, message] of refused) {
			await expect(createProduct(store.owner, { ...rice, ...change })).rejects.toThrow(message);
		}
	});
});

describe('SKUs and barcodes', () => {
	it('never lets one code mean two products', async () => {
		await createProduct(store.owner, rice);
		const other = { ...rice, sku: 'DAL-1', barcode: '8901000000028' };
		for (const clash of [
			{ sku: 'rice-1' },
			{ barcode: rice.barcode },
			{ sku: rice.barcode },
			{ barcode: 'RICE-1' }
		]) {
			await expect(createProduct(store.owner, { ...other, ...clash })).rejects.toThrow(
				'already used by Basmati Rice 1 kg'
			);
		}
		await expect(createProduct(store.owner, other)).resolves.toBeGreaterThan(0);
	});

	it('allows many products without a barcode', async () => {
		await createProduct(store.owner, { ...rice, barcode: null });
		const second = await createProduct(store.owner, { ...rice, sku: 'DAL-1', barcode: ' ' });
		expect((await getProduct(store.owner, second)).barcode).toBeNull();
	});
});

describe('changing products', () => {
	const audits = () =>
		store.db
			.select({ action: auditLog.action, summary: auditLog.summary, reason: auditLog.reason })
			.from(auditLog);

	it('audits price, GST and status changes, and nothing else', async () => {
		const id = await createProduct(store.owner, rice);
		await updateProduct(store.owner, id, { ...rice, name: 'Rice' });
		expect(await audits()).toEqual([]);

		await updateProduct(store.owner, id, { ...rice, price: 13_000, gstRate: 0 }, 'New MRP');
		await setProductActive(store.owner, id, false);
		const [change, deactivation] = await audits();
		expect(change).toMatchObject({ action: 'product.update', reason: 'New MRP' });
		expect(change.summary).toMatch(/Basmati.*price .*120\.00 to .*130\.00, GST 5% to 0%/);
		expect(deactivation.action).toBe('product.deactivate');
		expect(await getProduct(store.owner, id)).toMatchObject({ price: 13_000, active: false });
	});

	it('keeps codes unique but lets a product keep its own', async () => {
		await createProduct(store.owner, rice);
		const id = await createProduct(store.owner, { ...rice, sku: 'DAL-1', barcode: null });
		await expect(updateProduct(store.owner, id, rice)).rejects.toThrow('already used');
		await updateProduct(store.owner, id, { ...rice, name: 'Dal', sku: 'DAL-1', barcode: null });
		expect((await getProduct(store.owner, id)).name).toBe('Dal');
	});

	it('refuses to switch between pieces and weight once there is stock', async () => {
		const id = await createProduct(store.owner, rice);
		await updateProduct(store.owner, id, { ...rice, unit: 'weight' });
		await store.addStock(id, 500);
		await expect(updateProduct(store.owner, id, rice)).rejects.toThrow('cannot switch');
	});
});

describe('searching', () => {
	beforeEach(async () => {
		const id = await createProduct(store.owner, rice);
		await store.addStock(id, 4);
		await store.addStock(id, 9, { expiryDate: '2026-12-01' });
		const old = { ...rice, name: 'Old Rice 100%', sku: 'OLD-1', barcode: '8901000000035' };
		await setProductActive(store.owner, await createProduct(store.owner, old), false);
		await createProduct(store.owner, { ...rice, name: 'Salt', sku: 'SALT', barcode: null });
	});
	const names = async (query: string) =>
		(await searchProducts(store.cashier, query)).map((p) => p.name);

	it('shows a Cashier the price and unexpired stock', async () => {
		expect(await searchProducts(store.cashier, 'rice basm')).toMatchObject([
			{ name: 'Basmati Rice 1 kg', price: 12_000, available: 4, active: true }
		]);
		expect(await searchProducts(store.cashier, 'salt')).toMatchObject([{ available: 0 }]);
	});

	it('finds by part of a name, SKU or barcode, without inactive products', async () => {
		expect(await names('rice')).toEqual(['Basmati Rice 1 kg']);
		expect(await names('ce-1')).toEqual(['Basmati Rice 1 kg']);
		expect(await names('890100')).toEqual(['Basmati Rice 1 kg']);
		expect(await names('%')).toEqual([]);
		expect(await names('  ')).toEqual([]);
	});

	it('returns only the scanned product for a full code, even when inactive', async () => {
		expect(await names('salt')).toEqual(['Salt']);
		expect(await searchProducts(store.cashier, ' 8901000000035 ')).toMatchObject([
			{ name: 'Old Rice 100%', active: false }
		]);
	});

	it('lists everything, filtered, for the Owner only', async () => {
		await expect(listProducts(store.cashier)).rejects.toThrow('Only the Owner');
		expect((await listProducts(store.owner)).map((p) => p.name)).toEqual([
			'Basmati Rice 1 kg',
			'Old Rice 100%',
			'Salt'
		]);
		const inactive = await listProducts(store.owner, { query: 'rice', active: false });
		expect(inactive.map((p) => p.name)).toEqual(['Old Rice 100%']);
		expect(await listProducts(store.owner, { categoryId: 2 })).toEqual([]);
	});
});
