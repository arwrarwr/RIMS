import { paretoOfIssues } from '#lib/server/domain/quality-issues.ts';
import { rangeFrom } from '#lib/server/filters.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const range = rangeFrom(ctx, event.url, 90);
	return { range, pareto: await paretoOfIssues(ctx, range) };
};
