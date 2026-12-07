import type { RequestEvent } from '@sveltejs/kit';
import {
	gstRates,
	listBrands,
	listCategories,
	type ProductInput
} from '#lib/server/domain/catalogue.ts';
import type { Context } from '#lib/server/domain/context.ts';
import { readForm } from '#lib/server/request.ts';

/** The choices offered by product-form.svelte. */
export const productChoices = async (ctx: Context) => ({
	categories: await listCategories(ctx),
	brands: await listBrands(ctx),
	gstRates
});

/** Reads a submitted product-form.svelte. */
export async function readProduct(
	event: RequestEvent
): Promise<{ input: ProductInput; reason: string }> {
	const form = await readForm(event);
	const unit = form.text('unit') === 'weight' ? 'weight' : 'piece';
	return {
		input: {
			name: form.text('name'),
			categoryId: form.id('categoryId', 'Category'),
			brandId: form.text('brandId') ? form.id('brandId', 'Brand') : null,
			sku: form.text('sku'),
			barcode: form.text('barcode') || null,
			hsn: form.text('hsn'),
			gstRate: form.id('gstRate', 'GST rate'),
			unit,
			price: form.rupees('price', 'Selling price'),
			reorderLevel: form.quantity('reorderLevel', unit, 'Reorder level')
		},
		reason: form.text('reason')
	};
}
