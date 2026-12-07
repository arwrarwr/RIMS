import { error } from '@sveltejs/kit';
import { DomainError } from './domain/context.ts';

/** The numeric `[id]` of a route. Anything else is a 404. */
export function idFrom(params: { id: string }): number {
	if (!/^\d{1,15}$/.test(params.id)) error(404, 'Not found.');
	return Number(params.id);
}

/** For `load`: `await getProduct(ctx, id).catch(notFound)` shows a 404 page for an unknown id. */
export function notFound(e: unknown): never {
	if (e instanceof DomainError) error(404, e.message);
	throw e;
}
