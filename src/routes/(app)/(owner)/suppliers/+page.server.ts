import { listSuppliers } from '#lib/server/domain/purchasing.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	suppliers: await listSuppliers(contextFrom(event))
});
