import { redirect } from '@sveltejs/kit';
import { createProduct } from '#lib/server/domain/catalogue.ts';
import { attempt, contextFrom } from '#lib/server/request.ts';
import { productChoices, readProduct } from '../product-form.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => productChoices(contextFrom(event));

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const { input } = await readProduct(event);
			await createProduct(contextFrom(event), input);
			redirect(303, '/products');
		})
};
