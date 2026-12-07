import { listStock } from '#lib/server/domain/inventory.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const search = event.url.searchParams.get('q') ?? '';
	return { search, products: await listStock(contextFrom(event), search) };
};
