import {
	addFishboneCause,
	getFishbone,
	removeFishboneCause
} from '#lib/server/domain/improvement.ts';
import { idFrom, notFound } from '#lib/server/not-found.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	fishbone: await getFishbone(contextFrom(event), idFrom(event.params)).catch(notFound)
});

export const actions: Actions = {
	add: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await addFishboneCause(contextFrom(event), {
				fishboneId: idFrom(event.params),
				heading: form.text('heading'),
				cause: form.text('cause')
			});
			return { success: 'Cause added.' };
		}),
	remove: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await removeFishboneCause(contextFrom(event), form.id('causeId', 'Cause'));
			return { success: 'Cause removed.' };
		})
};
