import { redirect } from '@sveltejs/kit';
import { getPurchaseOrder, updatePurchaseOrder } from '#lib/server/domain/purchasing.ts';
import { idFrom, notFound } from '#lib/server/not-found.ts';
import { contextFrom } from '#lib/server/request.ts';
import { orderChoices, saveOrder } from '../../order-form.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const order = await getPurchaseOrder(ctx, idFrom(event.params)).catch(notFound);
	if (order.status !== 'draft') redirect(303, `/purchase-orders/${order.id}`);
	return { order, choices: await orderChoices(ctx) };
};

export const actions: Actions = {
	default: (event) =>
		saveOrder(event, async (ctx, input, options) => {
			await updatePurchaseOrder(ctx, idFrom(event.params), input, options);
			redirect(303, `/purchase-orders/${event.params.id}`);
		})
};
