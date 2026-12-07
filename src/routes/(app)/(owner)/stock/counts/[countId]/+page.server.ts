import { error } from '@sveltejs/kit';
import { cancelStockCount, getStockCount, postStockCount } from '#lib/server/domain/inventory.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import { numberFromUrl } from '../../labels.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const count = await getStockCount(contextFrom(event), numberFromUrl(event.params.countId) ?? 0);
	if (!count) error(404, 'Stock count not found.');
	return { count };
};

export const actions: Actions = {
	post: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const reasons = new Map(
				[...form.data.keys()]
					.filter((name) => name.startsWith('reason-'))
					.map((name) => [Number(name.slice('reason-'.length)), form.text(name)])
			);
			await postStockCount(contextFrom(event), numberFromUrl(event.params.countId) ?? 0, reasons);
			return { success: 'Stock count posted.' };
		}),
	cancel: (event) =>
		attempt(async () => {
			await cancelStockCount(contextFrom(event), numberFromUrl(event.params.countId) ?? 0);
			return { success: 'Stock count cancelled.' };
		})
};
