import { error } from '@sveltejs/kit';
import { dateInIndia } from '#lib/dates.ts';
import { DomainError } from '#lib/server/domain/context.ts';
import { getProductStock, stockLedger, writeOff } from '#lib/server/domain/inventory.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import { numberFromUrl } from '../labels.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const product = await getProductStock(ctx, numberFromUrl(event.params.productId) ?? 0);
	if (!product) error(404, 'Product not found.');
	const page = numberFromUrl(event.url.searchParams.get('page')) ?? 1;
	return {
		product,
		ledger: await stockLedger(ctx, product.id, page),
		batchToWriteOff: event.url.searchParams.get('batch') ?? '',
		today: dateInIndia(ctx.now)
	};
};

export const actions: Actions = {
	// Writes stock off. The default action, because a named one would drop ?batch and ?page.
	default: (event) =>
		attempt(async () => {
			const ctx = contextFrom(event);
			const form = await readForm(event);
			const batchId = form.id('batchId', 'Batch');
			const product = await getProductStock(ctx, numberFromUrl(event.params.productId) ?? 0);
			if (!product?.batches.some((b) => b.id === batchId)) {
				throw new DomainError('This batch has no stock left.');
			}
			await writeOff(ctx, {
				batchId,
				quantity: form.quantity('quantity', product.unit, 'Quantity'),
				reason: form.text('reason')
			});
			return { success: 'Stock written off.' };
		})
};
