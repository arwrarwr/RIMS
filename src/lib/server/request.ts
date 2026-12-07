import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { isCalendarDate } from '#lib/dates.ts';
import { parseQuantity, parseRupees, type Unit } from '#lib/money.ts';
import { db } from './db/index.ts';
import { type Context, DomainError } from './domain/context.ts';

/** Builds the domain context for a signed-in request. */
export function contextFrom(event: RequestEvent): Context {
	if (!event.locals.user) error(401, 'Sign in first.');
	return { db, user: event.locals.user, now: new Date() };
}

/** Runs a form action, turning a broken business rule into `form.message`. */
export async function attempt<T>(run: () => Promise<T>) {
	try {
		return await run();
	} catch (e) {
		if (e instanceof DomainError) return fail(400, { message: e.message });
		throw e;
	}
}

/**
 * Typed readers for a submitted form. Bad input throws a DomainError naming the
 * field, so call them inside `attempt`.
 */
export async function readForm(event: RequestEvent) {
	const data = await event.request.formData();
	const text = (name: string) => {
		const value = data.get(name);
		return typeof value === 'string' ? value.trim() : '';
	};
	const valid = <T>(value: T | null, label: string): T => {
		if (value === null) throw new DomainError(`${label} is not valid.`);
		return value;
	};
	const date = (name: string, label: string) =>
		valid(isCalendarDate(text(name)) ? text(name) : null, label);
	return {
		data,
		text,
		date,
		/** Null when left empty. */
		optionalDate: (name: string, label: string) => (text(name) ? date(name, label) : null),
		id: (name: string, label: string) =>
			valid(/^\d{1,15}$/.test(text(name)) ? Number(text(name)) : null, label),
		rupees: (name: string, label: string) => valid(parseRupees(text(name)), label),
		quantity: (name: string, unit: Unit, label: string) =>
			valid(parseQuantity(text(name), unit), label)
	};
}
