import { redirect } from '@sveltejs/kit';
import { createStockCount, listBatchesToCount } from '#lib/server/domain/inventory.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import { batchLabel } from '../../labels.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const includeSoldOut = event.url.searchParams.has('soldOut');
	return {
		includeSoldOut,
		batches: await listBatchesToCount(contextFrom(event), { includeSoldOut })
	};
};

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const ctx = contextFrom(event);
			const form = await readForm(event);
			const batchIds = [...form.data.keys()]
				.filter((name) => /^counted-\d{1,15}$/.test(name) && form.text(name))
				.map((name) => Number(name.slice('counted-'.length)));
			// A batch may have sold out while the shelf was being counted.
			const batches = await listBatchesToCount(ctx, { includeSoldOut: true, batchIds });
			const countId = await createStockCount(ctx, {
				notes: form.text('notes'),
				lines: batches.map((b) => ({
					batchId: b.id,
					countedQuantity: form.quantity(
						`counted-${b.id}`,
						b.unit,
						`The quantity for ${b.productName}, batch ${batchLabel(b.id, b.batchNumber)},`
					)
				}))
			});
			redirect(303, `/stock/counts/${countId}`);
		})
};
