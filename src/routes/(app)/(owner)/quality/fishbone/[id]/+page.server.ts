import { error } from '@sveltejs/kit';
import { addFishboneCause, getFishbone, removeFishboneCause } from '#lib/server/domain/quality.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const fishbone = await getFishbone(contextFrom(event), Number(event.params.id));
	if (!fishbone) error(404, 'Fishbone not found.');
	return { fishbone };
};

export const actions: Actions = {
	add: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await addFishboneCause(contextFrom(event), {
				fishboneId: Number(event.params.id),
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
