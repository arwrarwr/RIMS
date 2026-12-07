import { redirect } from '@sveltejs/kit';
import { createPurchaseOrder } from '#lib/server/domain/purchasing.ts';
import { contextFrom } from '#lib/server/request.ts';
import { orderChoices, saveOrder } from '../order-form.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	choices: await orderChoices(contextFrom(event))
});

export const actions: Actions = {
	default: (event) =>
		saveOrder(event, async (...order) => {
			redirect(303, `/purchase-orders/${await createPurchaseOrder(...order)}`);
		})
};
