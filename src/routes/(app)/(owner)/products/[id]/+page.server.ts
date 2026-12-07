import { redirect } from '@sveltejs/kit';
import { getProduct, updateProduct } from '#lib/server/domain/catalogue.ts';
import { idFrom, notFound } from '#lib/server/not-found.ts';
import { attempt, contextFrom } from '#lib/server/request.ts';
import { productChoices, readProduct } from '../product-form.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const product = await getProduct(ctx, idFrom(event.params)).catch(notFound);
	return { product, ...(await productChoices(ctx)) };
};

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const { input, reason } = await readProduct(event);
			await updateProduct(contextFrom(event), idFrom(event.params), input, reason);
			redirect(303, '/products');
		})
};
