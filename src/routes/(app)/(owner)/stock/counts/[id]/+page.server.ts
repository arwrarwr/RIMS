import { cancelStockCount, getStockCount, postStockCount } from '#lib/server/domain/inventory.ts';
import { idFrom, notFound } from '#lib/server/not-found.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => ({
	count: await getStockCount(contextFrom(event), idFrom(event.params)).catch(notFound)
});

export const actions: Actions = {
	post: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const reasons = new Map(
				[...form.data.keys()]
					.filter((name) => name.startsWith('reason-'))
					.map((name) => [Number(name.slice('reason-'.length)), form.text(name)])
			);
			await postStockCount(contextFrom(event), idFrom(event.params), reasons);
			return { success: 'Stock count posted.' };
		}),
	cancel: (event) =>
		attempt(async () => {
			await cancelStockCount(contextFrom(event), idFrom(event.params));
			return { success: 'Stock count cancelled.' };
		})
};
