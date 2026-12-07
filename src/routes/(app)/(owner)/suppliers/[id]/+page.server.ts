import { redirect } from '@sveltejs/kit';
import { getSupplier, updateSupplier } from '#lib/server/domain/purchasing.ts';
import { idFrom, notFound } from '#lib/server/not-found.ts';
import { attempt, contextFrom } from '#lib/server/request.ts';
import { readSupplier } from '../supplier-form.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	supplier: await getSupplier(contextFrom(event), idFrom(event.params)).catch(notFound)
});

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const input = await readSupplier(event);
			await updateSupplier(contextFrom(event), idFrom(event.params), input);
			redirect(303, '/suppliers');
		})
};
