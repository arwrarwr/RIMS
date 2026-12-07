import { rmSync } from 'node:fs';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { openDatabase } from '#lib/server/db/client.ts';
import { createAccount, saveStoreSettings, setOwnerPin } from '#lib/server/domain/users.ts';

/** Rebuilds e2e.db with an Owner (PIN 1234) and a Cashier. Runs before the preview server starts. */
for (const suffix of ['', '-wal', '-shm']) rmSync(`e2e.db${suffix}`, { force: true });

const db = openDatabase('file:e2e.db');
await migrate(db, { migrationsFolder: 'drizzle' });
const now = new Date();
const password = 'password123';
const id = await createAccount(
	db,
	{ name: 'Asha', email: 'owner@example.com', password, role: 'owner' },
	now
);
await createAccount(
	db,
	{ name: 'Ravi', email: 'cashier@example.com', password, role: 'cashier' },
	now
);
const owner = { db, user: { id, role: 'owner' as const }, now };
await setOwnerPin(owner, '1234');
await saveStoreSettings(owner, {
	name: 'Test Mart',
	address: '1 Market Road, Pune',
	phone: '',
	gstin: '27ABCDE1234F1Z5'
});
process.exit(0);
