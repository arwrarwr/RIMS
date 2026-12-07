import { fail, type RequestEvent } from '@sveltejs/kit';
import { dateInIndia } from '#lib/dates.ts';
import { listProducts } from '#lib/server/domain/catalogue.ts';
import { type Context, DomainError } from '#lib/server/domain/context.ts';
import {
	DuplicateOrderError,
	listSuppliers,
	type PurchaseOrderInput
} from '#lib/server/domain/purchasing.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import { rowKeys } from './row-keys.ts';

/** The choices offered by order-form.svelte. */
export async function orderChoices(ctx: Context) {
	const suppliers = (await listSuppliers(ctx)).filter((supplier) => supplier.active);
	const products = await listProducts(ctx, { active: true });
	return {
		today: dateInIndia(ctx.now),
		suppliers: suppliers.map(({ id, name }) => ({ id, name })),
		products: products.map(({ id, name, sku, unit }) => ({ id, name, sku, unit }))
	};
}

/**
 * Handles a submitted order-form.svelte. A duplicate order comes back with
 * `duplicate` set, so the form can offer to save it anyway.
 */
export const saveOrder = (
	event: RequestEvent,
	save: (
		ctx: Context,
		input: PurchaseOrderInput,
		options: { allowDuplicate: boolean }
	) => Promise<never>
) =>
	attempt(async () => {
		const ctx = contextFrom(event);
		const form = await readForm(event);
		const products = new Map((await listProducts(ctx, { active: true })).map((p) => [p.id, p]));
		const lines = rowKeys(form.data).map((row) => {
			const product = products.get(form.id(`product-${row}`, 'Product'));
			if (!product) throw new DomainError('Every line needs an active product.');
			return {
				productId: product.id,
				quantity: form.quantity(`quantity-${row}`, product.unit, `The quantity of ${product.name}`),
				cost: form.rupees(`cost-${row}`, `The cost price of ${product.name}`)
			};
		});
		const input = {
			supplierId: form.id('supplierId', 'Supplier'),
			expectedDate: form.date('expectedDate', 'Expected delivery date'),
			notes: form.text('notes'),
			lines
		};
		try {
			return await save(ctx, input, { allowDuplicate: form.data.has('allowDuplicate') });
		} catch (e) {
			if (!(e instanceof DuplicateOrderError)) throw e;
			return fail(409, { message: e.message, duplicate: true });
		}
	});
