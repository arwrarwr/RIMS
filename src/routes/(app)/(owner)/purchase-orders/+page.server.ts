import { listPurchaseOrders, purchaseOrderStatuses } from '#lib/server/domain/purchasing.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const param = event.url.searchParams.get('status');
	const status = purchaseOrderStatuses.find((s) => s === param);
	return { status, orders: await listPurchaseOrders(contextFrom(event), { status }) };
};
