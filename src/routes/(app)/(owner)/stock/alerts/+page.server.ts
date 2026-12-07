import { dateInIndia } from '#lib/dates.ts';
import {
	listExpired,
	listLowStock,
	listNearExpiry,
	NEAR_EXPIRY_DAYS
} from '#lib/server/domain/inventory.ts';
import { contextFrom } from '#lib/server/request.ts';
import { numberFromUrl } from '../labels.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const days = Math.min(numberFromUrl(event.url.searchParams.get('days')) ?? NEAR_EXPIRY_DAYS, 999);
	return {
		days,
		today: dateInIndia(ctx.now),
		expired: await listExpired(ctx),
		nearExpiry: await listNearExpiry(ctx, days),
		lowStock: await listLowStock(ctx)
	};
};
