import { isQualityCategory } from '#lib/quality.ts';
import { today } from '#lib/server/domain/context.ts';
import { listIssues, recordComplaint } from '#lib/server/domain/quality-issues.ts';
import { pageFrom, rangeFrom } from '#lib/server/filters.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const range = rangeFrom(ctx, event.url, 90);
	const page = pageFrom(event.url);
	const chosen = event.url.searchParams.get('category') ?? '';
	const category = isQualityCategory(chosen) ? chosen : undefined;
	return {
		range,
		page,
		category,
		today: today(ctx),
		issues: await listIssues(ctx, range, { category, page })
	};
};

export const actions: Actions = {
	complain: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await recordComplaint(contextFrom(event), {
				description: form.text('description'),
				occurredOn: form.date('occurredOn', 'Date')
			});
			return { success: 'Complaint recorded.' };
		})
};
