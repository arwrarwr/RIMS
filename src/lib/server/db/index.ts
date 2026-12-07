import { building } from '$app/env';
import { DATABASE_AUTH_TOKEN, DATABASE_URL } from '$app/env/private';
import { type Database, openDatabase } from './client.ts';

// No page is prerendered, so builds never query. Opening libSQL while building crashes Node on Windows.
export const db = building ? ({} as Database) : openDatabase(DATABASE_URL, DATABASE_AUTH_TOKEN);
