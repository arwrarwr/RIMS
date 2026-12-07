import { formatDate, isCalendarDate } from '#lib/dates.ts';
import { formatRupees } from '#lib/money.ts';
import { today } from '#lib/server/domain/context.ts';
import {
	closeDay,
	dayTotals,
	getClosing,
	listClosings,
	unclosedDays
} from '#lib/server/domain/day-closing.ts';
import { attempt, contextFrom, readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const ctx = contextFrom(event);
	const given = event.url.searchParams.get('date') ?? '';
	const date = isCalendarDate(given) && given <= today(ctx) ? given : today(ctx);
	return {
		date,
		today: today(ctx),
		totals: await dayTotals(ctx, date),
		closing: await getClosing(ctx, date),
		unclosed: await unclosedDays(ctx),
		closings: await listClosings(ctx)
	};
};

export const actions: Actions = {
	default: (event) =>
		attempt(async () => {
			const form = await readForm(event);
			const closing = await closeDay(contextFrom(event), {
				businessDate: form.date('businessDate', 'Date'),
				openingCash: form.rupees('openingCash', 'Opening cash'),
				countedCash: form.rupees('countedCash', 'Counted cash'),
				notes: form.text('notes'),
				confirmToday: form.data.has('confirmToday')
			});
			const { variance } = closing;
			const result =
				variance === 0
					? 'Cash matches.'
					: `Cash is ${formatRupees(Math.abs(variance))} ${variance < 0 ? 'short' : 'over'}.`;
			return { success: `${formatDate(closing.businessDate)} closed. ${result}` };
		})
};
