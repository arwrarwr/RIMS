import { fail, redirect } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { DEMO_PASSWORD } from '$app/env/private';
import { auth } from '#lib/server/auth.ts';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { readForm } from '#lib/server/request.ts';
import type { Actions, PageServerLoad } from './$types';

/** Accounts made by the sample-data script. */
const demoAccounts = new Map([
	['owner', 'owner@demo.local'],
	['cashier', 'cashier@demo.local']
]);

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/');
	return { demo: DEMO_PASSWORD !== '' };
};

/** Returns why signing in was refused, or undefined when it worked. */
async function signIn(email: string, password: string) {
	const [account] = await db.select().from(user).where(eq(user.email, email));
	if (account && !account.active) return 'This account is deactivated. Ask the Owner.';
	try {
		await auth.api.signInEmail({ body: { email, password } });
	} catch (e) {
		if (e instanceof APIError) return 'Wrong email or password.';
		throw e;
	}
}

export const actions: Actions = {
	signIn: async (event) => {
		const form = await readForm(event);
		const email = form.text('email').toLowerCase();
		const password = form.data.get('password');
		const message = await signIn(email, typeof password === 'string' ? password : '');
		if (message) return fail(400, { email, message });
		redirect(303, '/');
	},
	/** The password stays on the server. */
	demo: async (event) => {
		const email = demoAccounts.get((await readForm(event)).text('role'));
		if (!DEMO_PASSWORD || !email) return fail(400, { message: 'Demo sign-in is not available.' });
		if (await signIn(email, DEMO_PASSWORD)) {
			return fail(400, {
				message: 'The demo account did not open. Load the sample data again, or sign in by email.'
			});
		}
		redirect(303, '/');
	}
};
