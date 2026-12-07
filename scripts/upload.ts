/**
 * Copies a local database file into an empty online database, such as Turso.
 * Usage: bun run db:upload   (copies DATABASE_URL to UPLOAD_URL with UPLOAD_TOKEN)
 */
import { createClient } from '@libsql/client';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { openDatabase } from '#lib/server/db/client.ts';
import { user } from '#lib/server/db/schema.ts';

const { DATABASE_URL: from = '', UPLOAD_URL: to = '', UPLOAD_TOKEN: token } = process.env;
if (!from.startsWith('file:') || !to) {
	console.error('Set DATABASE_URL to a local file and UPLOAD_URL to the online database.');
	process.exit(1);
}

const targetDb = openDatabase(to, token);
await migrate(targetDb, { migrationsFolder: 'drizzle' });
if (await targetDb.$count(user)) {
	console.error('The online database already has data. Use an empty one.');
	process.exit(1);
}

const source = createClient({ url: from });
const target = createClient({ url: to, authToken: token || undefined });
const quote = (name: string) => `"${name}"`;

/** Sign-in sessions stay on this computer. The migration table is already filled. */
const skipped = ['session', 'verification', '__drizzle_migrations'];
const { rows: tables } = await source.execute(
	"select name from sqlite_master where type = 'table' and name not like 'sqlite_%'"
);
const pending = new Map<string, string[]>();
for (const { name } of tables as unknown as { name: string }[]) {
	if (skipped.includes(name)) continue;
	const { rows } = await source.execute(`pragma foreign_key_list(${quote(name)})`);
	pending.set(
		name,
		rows.map((r) => r.table as string)
	);
}

const ROWS_PER_STATEMENT = 50;
const STATEMENTS_PER_BATCH = 20;

while (pending.size) {
	// Copy a table only after the tables it refers to.
	const next = [...pending].find(([, parents]) => !parents.some((p) => pending.has(p)));
	if (!next) throw new Error('Tables refer to each other in a circle.');
	const [table] = next;
	pending.delete(table);

	const { rows, columns } = await source.execute(`select * from ${quote(table)}`);
	const statements = [];
	for (let i = 0; i < rows.length; i += ROWS_PER_STATEMENT) {
		const chunk = rows.slice(i, i + ROWS_PER_STATEMENT);
		const values = `(${columns.map(() => '?').join(', ')})`;
		statements.push({
			sql: `insert into ${quote(table)} (${columns.map(quote).join(', ')}) values ${chunk.map(() => values).join(', ')}`,
			args: chunk.flatMap((row) => columns.map((_, c) => row[c]))
		});
	}
	for (let i = 0; i < statements.length; i += STATEMENTS_PER_BATCH) {
		await target.batch(statements.slice(i, i + STATEMENTS_PER_BATCH), 'write');
	}
	console.log(`${table}: ${rows.length}`);
}
console.log('Upload complete.');
process.exit(0);
