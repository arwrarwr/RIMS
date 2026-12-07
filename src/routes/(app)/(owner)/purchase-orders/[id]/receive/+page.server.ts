import { redirect } from '@sveltejs/kit';
import { dateInIndia } from '#lib/dates.ts';
import { DomainError } from '#lib/server/domain/context.ts';
import { getPurchaseOrder, receiveGoods } from '#lib/server/domain/purchasing.ts';
import { idFrom, notFound } from '#lib/server/not-found.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import { rowKeys } from '../../row-keys.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const order = await getPurchaseOrder(ctx, idFrom(event.params)).catch(notFound);
	if (order.status !== 'sent' && order.status !== 'partially_received') {
		redirect(303, `/purchase-orders/${order.id}`);
	}
	return { order, today: dateInIndia(ctx.now) };
};

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const ctx = contextFrom(event);
			const form = await readForm(event);
			const order = await getPurchaseOrder(ctx, idFrom(event.params));
			const lines = rowKeys(form.data).map((row) => {
				const orderLineId = form.id(`line-${row}`, 'Product');
				const item = order.lines.find((line) => line.id === orderLineId);
				if (!item) throw new DomainError('A product is not on this order.');
				/** An empty quantity means none. */
				const quantity = (name: string, label: string) =>
					form.text(name) ? form.quantity(name, item.unit, `${label} of ${item.name}`) : 0;
				const accepted = quantity(`accepted-${row}`, 'Accepted quantity');
				const expiryDate = form.optionalDate(`expiry-${row}`, `Expiry date of ${item.name}`);
				// Without this, a forgotten date would count as stock that never expires.
				if (accepted && !expiryDate && !form.data.has(`no-expiry-${row}`)) {
					throw new DomainError(`Enter the expiry date of ${item.name}, or tick "No expiry".`);
				}
				return {
					orderLineId,
					accepted,
					rejected: quantity(`rejected-${row}`, 'Rejected quantity'),
					rejectReason: form.text(`reason-${row}`),
					batchNumber: form.text(`batch-${row}`),
					expiryDate
				};
			});
			await receiveGoods(ctx, { purchaseOrderId: order.id, notes: form.text('notes'), lines });
			redirect(303, `/purchase-orders/${order.id}`);
		})
};
