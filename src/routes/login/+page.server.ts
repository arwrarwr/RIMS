import { fail, redirect } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { auth } from '#lib/server/auth.ts';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/');
};

export const actions: Actions = {
	default: async (event) => {
		const form = await readForm(event);
		const email = form.text('email').toLowerCase();
		const [account] = await db.select().from(user).where(eq(user.email, email));
		if (account && !account.active) {
			return fail(403, { email, message: 'This account is deactivated. Ask the Owner.' });
		}
		const password = form.data.get('password');
		try {
			await auth.api.signInEmail({
				body: { email, password: typeof password === 'string' ? password : '' }
			});
		} catch (e) {
			if (e instanceof APIError) return fail(400, { email, message: 'Wrong email or password.' });
			throw e;
		}
		redirect(303, '/');
	}
};
