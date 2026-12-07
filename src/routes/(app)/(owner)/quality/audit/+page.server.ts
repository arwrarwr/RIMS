import { listAuditLog } from '#lib/server/domain/audit-log.ts';
import { pageFrom, rangeFrom } from '#lib/server/filters.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const range = rangeFrom(ctx, event.url, 30);
	const page = pageFrom(event.url);
	const action = event.url.searchParams.get('action') ?? '';
	return { range, page, action, log: await listAuditLog(ctx, range, { action, page }) };
};
