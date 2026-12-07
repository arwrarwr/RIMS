import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema.ts';

/** Opens a database. Free of SvelteKit imports so scripts and tests can use it too. */
export function openDatabase(url: string, authToken?: string) {
	const client = createClient({ url, authToken: authToken || undefined, timeout: 5000 });
	return drizzle(client, { schema });
}

export type Database = ReturnType<typeof openDatabase>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Anything queries can run on. */
export type Executor = Database | Transaction;
