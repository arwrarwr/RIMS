import { dateInIndia } from '#lib/dates.ts';
import { DomainError } from '#lib/server/domain/context.ts';
import { addOpeningStock, getProductStock, listStock } from '#lib/server/domain/inventory.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	return {
		products: (await listStock(ctx)).filter((p) => p.active),
		chosen: event.url.searchParams.get('product') ?? '',
		today: dateInIndia(ctx.now)
	};
};

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const ctx = contextFrom(event);
			const form = await readForm(event);
			const product = await getProductStock(ctx, form.id('productId', 'Product'));
			if (!product) throw new DomainError('Product not found.');
			await addOpeningStock(ctx, {
				productId: product.id,
				quantity: form.quantity('quantity', product.unit, 'Quantity'),
				cost: form.rupees('cost', 'Cost price'),
				batchNumber: form.text('batchNumber'),
				expiryDate: form.optionalDate('expiryDate', 'Expiry date')
			});
			return { success: `Opening stock added for ${product.name}.` };
		})
};
