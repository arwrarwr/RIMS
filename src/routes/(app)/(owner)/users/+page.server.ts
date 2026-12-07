import {
	createCashier,
	hasOwnerPin,
	listUsers,
	setCashierActive,
	setOwnerPin
} from '#lib/server/domain/users.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	return { users: await listUsers(ctx), hasPin: await hasOwnerPin(ctx) };
};

export const actions: Actions = {
	create: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await createCashier(contextFrom(event), {
				name: form.text('name'),
				email: form.text('email'),
				password: form.text('password')
			});
			return { success: 'Cashier created.' };
		}),
	setActive: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await setCashierActive(
				contextFrom(event),
				form.text('userId'),
				form.text('active') === 'true'
			);
			return { success: 'Cashier updated.' };
		}),
	setPin: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await setOwnerPin(contextFrom(event), form.text('pin'));
			return { success: 'PIN saved.' };
		})
};
