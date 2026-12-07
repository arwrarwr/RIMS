import type { Context } from './domain/context.ts';
import { chooseRange } from './domain/period.ts';

/** The date range in `?from=` and `?to=`, by default the last `days` days. */
export const rangeFrom = (ctx: Context, url: URL, days: number) =>
	chooseRange(ctx, url.searchParams.get('from'), url.searchParams.get('to'), days);

/** The page number in `?page=`, starting at 1. */
export function pageFrom(url: URL): number {
	const page = url.searchParams.get('page') ?? '';
	return /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1;
}
