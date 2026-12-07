import { DomainError } from '#lib/server/domain/context.ts';
import { kpiDashboard, kpiUnit, setKpiTarget } from '#lib/server/domain/kpis.ts';
import { rangeFrom } from '#lib/server/filters.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const range = rangeFrom(ctx, event.url, 30);
	return { range, kpis: await kpiDashboard(ctx, range) };
};

export const actions: Actions = {
	setTarget: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const key = form.text('key');
			const value = form.text('target');
			if (!/^\d+(\.\d+)?$/.test(value)) throw new DomainError('Target is not valid.');
			await setKpiTarget(
				contextFrom(event),
				key,
				kpiUnit(key) === 'money' ? form.rupees('target', 'Target') : Number(value)
			);
			return { success: 'Target saved.' };
		})
};
