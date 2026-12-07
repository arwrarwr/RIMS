import { redirect } from '@sveltejs/kit';
import { createSupplier } from '#lib/server/domain/purchasing.ts';
import { attempt, contextFrom } from '#lib/server/request.ts';
import { readSupplier } from '../supplier-form.server.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			await createSupplier(contextFrom(event), await readSupplier(event));
			redirect(303, '/suppliers');
		})
};
