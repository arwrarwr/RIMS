import { asc, eq, sql } from 'drizzle-orm';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import type { Database, Transaction } from '../db/client.ts';
import { account, ownerPin, session, storeSettings, user } from '../db/schema.ts';
import {
	audit,
	type Context,
	DomainError,
	isUniqueViolation,
	parseGstin,
	requireOwner,
	requireText,
	type Role
} from './context.ts';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MINUTES = 5;

/**
 * Creates a sign-in account. Checks no permission: for createCashier and setup
 * scripts only. `alongside` runs in the same transaction.
 */
export async function createAccount(
	db: Database,
	input: { name: string; email: string; password: string; role: Role },
	now: Date,
	alongside?: (tx: Transaction, id: string) => Promise<void>
): Promise<string> {
	const name = requireText(input.name, 'Enter a name.');
	const email = input.email.trim().toLowerCase();
	if (!/^\S+@\S+\.\S+$/.test(email)) throw new DomainError('Enter a valid email address.');
	if (input.password.length < 8 || input.password.length > 128) {
		throw new DomainError('The password must have 8 to 128 characters.');
	}
	const id = crypto.randomUUID();
	const password = await hashPassword(input.password);
	const timestamps = { createdAt: now, updatedAt: now };
	try {
		await db.transaction(async (tx) => {
			await tx.insert(user).values({ id, name, email, role: input.role, ...timestamps });
			await tx.insert(account).values({
				id: crypto.randomUUID(),
				accountId: id,
				providerId: 'credential',
				userId: id,
				password,
				...timestamps
			});
			await alongside?.(tx, id);
		});
	} catch (error) {
		if (isUniqueViolation(error, 'user.email')) {
			throw new DomainError('An account with this email already exists.');
		}
		throw error;
	}
	return id;
}

export async function createCashier(
	ctx: Context,
	input: { name: string; email: string; password: string }
) {
	requireOwner(ctx);
	return createAccount(ctx.db, { ...input, role: 'cashier' }, ctx.now, (tx, id) =>
		audit(tx, ctx, {
			action: 'user.create',
			entityId: id,
			summary: `Created Cashier ${input.name.trim()}`
		})
	);
}

/** Activates or deactivates a Cashier. Deactivating also signs them out. */
export async function setCashierActive(ctx: Context, userId: string, active: boolean) {
	requireOwner(ctx);
	await ctx.db.transaction(async (tx) => {
		const [target] = await tx.select().from(user).where(eq(user.id, userId));
		if (target?.role !== 'cashier') throw new DomainError('Cashier not found.');
		await tx.update(user).set({ active, updatedAt: ctx.now }).where(eq(user.id, userId));
		if (!active) await tx.delete(session).where(eq(session.userId, userId));
		await audit(tx, ctx, {
			action: active ? 'user.activate' : 'user.deactivate',
			entityId: userId,
			summary: `${active ? 'Activated' : 'Deactivated'} Cashier ${target.name}`
		});
	});
}

export async function listUsers(ctx: Context) {
	requireOwner(ctx);
	return ctx.db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
			active: user.active
		})
		.from(user)
		.orderBy(asc(user.name));
}

export async function hasOwnerPin(ctx: Context) {
	return (await ctx.db.$count(ownerPin, eq(ownerPin.userId, ctx.user.id))) > 0;
}

/** Sets the acting Owner's PIN and clears any lock. */
export async function setOwnerPin(ctx: Context, pin: string) {
	requireOwner(ctx);
	if (!/^\d{4,6}$/.test(pin)) throw new DomainError('The PIN must be 4 to 6 digits.');
	const pinHash = await hashPassword(pin);
	await ctx.db.transaction(async (tx) => {
		await tx
			.insert(ownerPin)
			.values({ userId: ctx.user.id, pinHash })
			.onConflictDoUpdate({
				target: ownerPin.userId,
				set: { pinHash, failedAttempts: 0, lockedUntil: null }
			});
		await audit(tx, ctx, {
			action: 'user.set_pin',
			entityId: ctx.user.id,
			summary: 'Changed the Owner PIN'
		});
	});
}

/**
 * Counts a PIN attempt before it is checked, so parallel guesses cannot pass the
 * limit. The last attempt allowed sets the lock at once. Returns undefined while
 * a lock is active.
 */
async function reservePinAttempt(ctx: Context) {
	const now = ctx.now.getTime();
	// A lock that is over starts a new count.
	const attempts = sql`case when ${ownerPin.lockedUntil} is null then ${ownerPin.failedAttempts} else 0 end + 1`;
	const pins = await ctx.db.transaction((tx) =>
		tx
			.update(ownerPin)
			.set({
				failedAttempts: attempts,
				lockedUntil: sql`case when ${attempts} >= ${MAX_PIN_ATTEMPTS} then ${now + PIN_LOCK_MINUTES * 60_000} end`
			})
			.where(sql`not exists (select 1 from ${ownerPin} where ${ownerPin.lockedUntil} > ${now})`)
			.returning()
	);
	if (pins.length === 0) return undefined;
	return {
		pins,
		number: Math.max(...pins.map((p) => p.failedAttempts)),
		/** Set when this attempt used up the limit. */
		lock: pins.find((p) => p.lockedUntil)?.lockedUntil ?? null
	};
}

/**
 * Checks a PIN typed at the till and returns the approving Owner's id. At most
 * five attempts are checked before a lock of five minutes; a right PIN starts
 * the count again.
 *
 * Call before opening a transaction: a failed attempt must be kept even though
 * the operation itself is refused.
 */
export async function approveWithPin(ctx: Context, pin: string): Promise<string> {
	if (!(await ctx.db.$count(ownerPin))) throw new DomainError('The Owner has not set a PIN yet.');
	const attempt = await reservePinAttempt(ctx);
	if (!attempt) throw new DomainError('Too many wrong PINs. Try again in a few minutes.');
	for (const p of attempt.pins) {
		if (!(await verifyPassword({ hash: p.pinHash, password: pin }))) continue;
		// Lifts only the lock this attempt set itself, never one set by a later attempt.
		await ctx.db.transaction((tx) =>
			tx
				.update(ownerPin)
				.set({ failedAttempts: 0, lockedUntil: null })
				.where(
					sql`(select max(${ownerPin.lockedUntil}) from ${ownerPin}) is ${attempt.lock?.getTime() ?? null}`
				)
		);
		return p.userId;
	}
	const entityId = ctx.user.id;
	const failed = {
		action: 'user.pin_failed',
		entityId,
		summary: `Wrong Owner PIN, attempt ${attempt.number} of ${MAX_PIN_ATTEMPTS}`
	};
	const locked = {
		action: 'user.pin_locked',
		entityId,
		summary: `Owner PIN locked for ${PIN_LOCK_MINUTES} minutes`
	};
	await ctx.db.transaction((tx) => audit(tx, ctx, failed, ...(attempt.lock ? [locked] : [])));
	throw new DomainError(
		attempt.lock
			? `Wrong Owner PIN. No PIN is accepted for the next ${PIN_LOCK_MINUTES} minutes.`
			: 'Wrong Owner PIN.'
	);
}

export async function getStoreSettings(db: Database) {
	const [settings] = await db.select().from(storeSettings);
	return settings ?? { id: 1, name: 'My Supermarket', address: '', phone: '', gstin: '' };
}

export async function saveStoreSettings(
	ctx: Context,
	input: { name: string; address: string; phone: string; gstin: string }
) {
	requireOwner(ctx);
	const values = {
		name: requireText(input.name, 'Enter the store name.'),
		address: requireText(input.address, 'Enter the store address.'),
		phone: input.phone.trim(),
		gstin: parseGstin(input.gstin)
	};
	await ctx.db.transaction(async (tx) => {
		await tx
			.insert(storeSettings)
			.values({ id: 1, ...values })
			.onConflictDoUpdate({ target: storeSettings.id, set: values });
		await audit(tx, ctx, {
			action: 'settings.update',
			entityId: 1,
			summary: 'Changed the store details'
		});
	});
}
