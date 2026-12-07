import { saveStoreSettings } from '#lib/server/domain/users.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await saveStoreSettings(contextFrom(event), {
				name: form.text('name'),
				address: form.text('address'),
				phone: form.text('phone'),
				gstin: form.text('gstin')
			});
			return { success: 'Store details saved.' };
		})
};
