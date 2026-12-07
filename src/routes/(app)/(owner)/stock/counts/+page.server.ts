import { listStockCounts } from '#lib/server/domain/inventory.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	counts: await listStockCounts(contextFrom(event))
});
