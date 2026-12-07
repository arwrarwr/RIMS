import { searchProducts } from '#lib/server/domain/catalogue.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const query = event.url.searchParams.get('q')?.trim() ?? '';
	return { query, products: await searchProducts(contextFrom(event), query) };
};
