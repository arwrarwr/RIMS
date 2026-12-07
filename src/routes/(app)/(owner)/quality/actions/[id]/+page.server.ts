import { error } from '@sveltejs/kit';
import { getCorrectiveAction, moveCorrectiveAction } from '#lib/server/domain/quality.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const action = await getCorrectiveAction(contextFrom(event), Number(event.params.id));
	if (!action) error(404, 'Corrective action not found.');
	return { action };
};

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await moveCorrectiveAction(contextFrom(event), {
				id: Number(event.params.id),
				from: form.text('from'),
				to: form.text('to'),
				notes: form.text('notes'),
				verification: form.text('verification')
			});
			return { success: 'Action updated.' };
		})
};
