import {
	cancelPurchaseOrder,
	closeShortOrder,
	getPurchaseOrder,
	markPurchaseOrderSent
} from '#lib/server/domain/purchasing.ts';
import { idFrom, notFound } from '#lib/server/not-found.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	order: await getPurchaseOrder(contextFrom(event), idFrom(event.params)).catch(notFound)
});

export const actions: Actions = {
	send: (event) =>
		attempt(async () => {
			await markPurchaseOrderSent(contextFrom(event), idFrom(event.params));
			return { success: 'Order marked as sent.' };
		}),
	cancel: (event) =>
		attempt(async () => {
			const { text } = await readForm(event);
			await cancelPurchaseOrder(contextFrom(event), idFrom(event.params), text('reason'));
			return { success: 'Order cancelled.' };
		}),
	close: (event) =>
		attempt(async () => {
			const { text } = await readForm(event);
			await closeShortOrder(contextFrom(event), idFrom(event.params), text('reason'));
			return { success: 'Order closed.' };
		})
};
