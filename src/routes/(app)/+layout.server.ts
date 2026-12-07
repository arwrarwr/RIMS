import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getStoreSettings } from '#lib/server/domain/users.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.user) error(401, 'Sign in first.');
	return { user: locals.user, store: await getStoreSettings(db) };
};
