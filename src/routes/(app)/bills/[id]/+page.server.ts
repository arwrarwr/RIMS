import { error } from '@sveltejs/kit';
import { formatRupees } from '#lib/money.ts';
import { DomainError } from '#lib/server/domain/context.ts';
import { processReturn, returnProblem } from '#lib/server/domain/returns.ts';
import { getBill, voidProblem, voidSale } from '#lib/server/domain/sales.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const saleId = Number(event.params.id);
	try {
		return {
			bill: await getBill(ctx, saleId),
			voidProblem: await voidProblem(ctx, saleId),
			returnProblem: await returnProblem(ctx, saleId)
		};
	} catch (e) {
		if (e instanceof DomainError) error(404, e.message);
		throw e;
	}
};

export const actions: Actions = {
	void: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			await voidSale(contextFrom(event), {
				saleId: Number(event.params.id),
				reason: form.text('reason'),
				pin: form.text('pin')
			});
			return { success: 'Bill voided.' };
		}),
	return: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const ctx = contextFrom(event);
			const saleId = Number(event.params.id);
			const bill = await getBill(ctx, saleId);
			const lines = bill.lines.flatMap((line) =>
				(['resellable', 'damaged'] as const)
					.filter((condition) => form.text(`${condition}-${line.id}`))
					.map((condition) => ({
						saleLineId: line.id,
						quantity: form.quantity(
							`${condition}-${line.id}`,
							line.unit,
							`Quantity of ${line.productName}`
						),
						condition,
						reason: form.text(`reason-${line.id}`)
					}))
					.filter((l) => l.quantity > 0)
			);
			const method = form.text('refundMethod');
			const { refund } = await processReturn(ctx, {
				saleId,
				lines,
				refundMethod: method === 'upi' || method === 'card' ? method : 'cash',
				pin: form.text('pin')
			});
			return { success: `Return saved. Refund ${formatRupees(refund)}.` };
		})
};
