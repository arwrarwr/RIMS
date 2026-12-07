import {
	createBrand,
	createCategory,
	listCategories,
	listProducts,
	setProductActive
} from '#lib/server/domain/catalogue.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const params = event.url.searchParams;
	const filter = {
		query: params.get('q') ?? '',
		category: params.get('category') ?? '',
		status: params.get('status') ?? ''
	};
	return {
		filter,
		categories: await listCategories(ctx),
		products: await listProducts(ctx, {
			query: filter.query,
			categoryId: Number(filter.category) || undefined,
			active: filter.status ? filter.status === 'active' : undefined
		})
	};
};

export const actions: Actions = {
	setActive: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const id = form.id('productId', 'Product');
			await setProductActive(contextFrom(event), id, form.text('active') === 'true');
			return { success: 'Product updated.' };
		}),
	// The product form posts here too.
	createCategory: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const id = await createCategory(contextFrom(event), form.text('name'));
			return { success: 'Category added.', id };
		}),
	createBrand: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const id = await createBrand(contextFrom(event), form.text('name'));
			return { success: 'Brand added.', id };
		})
};
