import { getCorrectiveAction, moveCorrectiveAction } from '#lib/server/domain/improvement.ts';
import { idFrom, notFound } from '#lib/server/not-found.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	action: await getCorrectiveAction(contextFrom(event), idFrom(event.params)).catch(notFound)
});

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await moveCorrectiveAction(contextFrom(event), {
				id: idFrom(event.params),
				from: form.text('from'),
				to: form.text('to'),
				notes: form.text('notes'),
				verification: form.text('verification')
			});
			return { success: 'Action updated.' };
		})
};
