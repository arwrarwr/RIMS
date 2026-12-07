import { createClient } from '@libsql/client';
import type { Logger } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema.ts';

/** Opens a database. Free of SvelteKit imports so scripts and tests can use it too. */
export function openDatabase(url: string, authToken?: string, logger?: Logger) {
	const client = createClient({ url, authToken: authToken || undefined, timeout: 5000 });
	const db = drizzle(client, { schema, logger });
	if (url.startsWith('file:')) queueTransactions(db);
	return db;
}

/**
 * Runs transactions one after another. A local file allows one writer, and a
 * second one would block this process, so the first could never finish.
 */
function queueTransactions(db: Pick<Database, 'transaction'>) {
	const transaction = db.transaction.bind(db);
	let last: Promise<unknown> = Promise.resolve();
	db.transaction = (run, config) => {
		const result = last.then(() => transaction(run, config));
		last = result.catch(() => {});
		return result;
	};
}

export type Database = ReturnType<typeof openDatabase>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Anything queries can run on. */
export type Executor = Database | Transaction;
