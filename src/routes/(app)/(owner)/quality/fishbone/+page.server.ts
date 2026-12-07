import { redirect } from '@sveltejs/kit';
import { createFishbone, listFishbones } from '#lib/server/domain/improvement.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	fishbones: await listFishbones(contextFrom(event))
});

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const id = await createFishbone(contextFrom(event), { problem: form.text('problem') });
			redirect(303, `/quality/fishbone/${id}`);
		})
};
