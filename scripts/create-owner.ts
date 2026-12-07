/**
 * Creates the first Owner account in the database named in .env.
 * Usage: bun scripts/create-owner.ts "Name" email password pin
 */
import { openDatabase } from '#lib/server/db/client.ts';
import { createAccount, setOwnerPin } from '#lib/server/domain/users.ts';

const [name, email, password, pin] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!name || !email || !password || !pin || !url) {
	console.error('Usage: bun scripts/create-owner.ts "Name" email password pin');
	process.exit(1);
}

const db = openDatabase(url, process.env.DATABASE_AUTH_TOKEN);
const now = new Date();
const id = await createAccount(db, { name, email, password, role: 'owner' }, now);
await setOwnerPin({ db, user: { id, role: 'owner' }, now }, pin);
console.log(`Owner ${email} created.`);
process.exit(0);
