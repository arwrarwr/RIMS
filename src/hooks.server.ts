import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { building } from '$app/env';
import { auth } from '#lib/server/auth.ts';

/**
 * Route access is decided here rather than in layouts, so it also covers form
 * actions and endpoints: `(app)` needs a signed-in user, `(owner)` the Owner.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const session = await auth.api.getSession({ headers: event.request.headers });
	if (session?.user.active) {
		const { id, name, role } = session.user;
		event.locals.user = { id, name, role: role === 'owner' ? 'owner' : 'cashier' };
	}

	const route = event.route.id ?? '';
	if (route.startsWith('/(app)') && !event.locals.user) redirect(303, '/login');
	if (route.includes('/(owner)') && event.locals.user?.role !== 'owner') {
		return new Response('Only the Owner can open this page.', { status: 403 });
	}

	return svelteKitHandler({ event, resolve, auth, building });
};
