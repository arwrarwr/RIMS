import { redirect } from '@sveltejs/kit';
import { isQualityCategory } from '#lib/quality.ts';
import { today } from '#lib/server/domain/context.ts';
import {
	createCorrectiveAction,
	listCorrectiveActions,
	listFishbones
} from '#lib/server/domain/improvement.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	return {
		actions: await listCorrectiveActions(ctx),
		fishbones: await listFishbones(ctx),
		/** Preselected when coming from a fishbone. */
		fishbone: event.url.searchParams.get('fishbone') ?? '',
		today: today(ctx)
	};
};

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const category = form.text('category');
			const id = await createCorrectiveAction(contextFrom(event), {
				title: form.text('title'),
				reason: form.text('reason'),
				responsible: form.text('responsible'),
				dueDate: form.date('dueDate', 'Due date'),
				category: isQualityCategory(category) ? category : null,
				fishboneId: form.text('fishboneId') ? form.id('fishboneId', 'Fishbone') : null
			});
			redirect(303, `/quality/actions/${id}`);
		})
};
