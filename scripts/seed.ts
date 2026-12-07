/**
 * Fills an empty local database with about three months of sample data ending
 * yesterday. Everything goes through the domain operations, so the data obeys
 * the same rules as real use.
 *
 * Usage: bun run db:seed   (uses DATABASE_URL, which must be a local file)
 * Set DEMO_PASSWORD and DEMO_PIN to choose the demo sign-in.
 *
 * Planted patterns:
 * - Returns are the largest kind of quality issue, mostly damaged packets.
 * - Sharma Dairy delivers late and gets many goods rejected.
 * - One day, 20 days ago, has far too many billing errors.
 * - Returns fall after the first corrective action.
 * - Paneer has only expired stock, so the till refuses it.
 */
import { gt } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { addDays, dateInIndia } from '#lib/dates.ts';
import type { Unit } from '#lib/money.ts';
import { openDatabase } from '#lib/server/db/client.ts';
import { batch, user } from '#lib/server/db/schema.ts';
import { createBrand, createCategory, createProduct } from '#lib/server/domain/catalogue.ts';
import type { Context } from '#lib/server/domain/context.ts';
import { closeDay, dayTotals } from '#lib/server/domain/day-closing.ts';
import {
	addOpeningStock,
	createStockCount,
	listBatchesToCount,
	listExpired,
	postStockCount,
	writeOff
} from '#lib/server/domain/inventory.ts';
import {
	closeShortOrder,
	createPurchaseOrder,
	createSupplier,
	getPurchaseOrder,
	markPurchaseOrderSent,
	receiveGoods
} from '#lib/server/domain/purchasing.ts';
import {
	addFishboneCause,
	createCorrectiveAction,
	createFishbone,
	moveCorrectiveAction
} from '#lib/server/domain/improvement.ts';
import { recordComplaint } from '#lib/server/domain/quality-issues.ts';
import { processReturn } from '#lib/server/domain/returns.ts';
import {
	cartTotal,
	completeSale,
	getBill,
	recordFailedPayment,
	voidSale
} from '#lib/server/domain/sales.ts';
import { availableStock } from '#lib/server/domain/stock.ts';
import { createAccount, saveStoreSettings, setOwnerPin } from '#lib/server/domain/users.ts';

const url = process.env.DATABASE_URL ?? '';
if (!url.startsWith('file:')) {
	console.error('DATABASE_URL must be a local file. Import that file into Turso afterwards.');
	process.exit(1);
}
const db = openDatabase(url);
await migrate(db, { migrationsFolder: 'drizzle' });
if (await db.$count(user)) {
	console.error('The database already has data. Delete the file first.');
	process.exit(1);
}

// ---------- Helpers ----------

/** Fixed seed, so every run tells the same story. */
let state = 20261207;
function random() {
	state = (state + 0x6d2b79f5) | 0;
	let t = Math.imul(state ^ (state >>> 15), 1 | state);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const chance = (probability: number) => random() < probability;
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];

const DAYS = 90;
const today = dateInIndia(new Date());
/** The date `offset` days from today; negative is the past. */
const day = (offset: number) => addDays(today, offset);
/** Minutes after midnight in India. */
const instant = (date: string, minutes: number) =>
	new Date(Date.parse(`${date}T00:00:00+05:30`) + minutes * 60_000);

// ---------- People and store ----------

const password = process.env.DEMO_PASSWORD || 'demo1234';
const pin = process.env.DEMO_PIN || '1234';
const opening = instant(day(-DAYS - 1), 10 * 60);
const ownerId = await createAccount(
	db,
	{ name: 'Asha Kulkarni', email: 'owner@demo.local', password, role: 'owner' },
	opening
);
const cashierId = await createAccount(
	db,
	{ name: 'Ravi Patil', email: 'cashier@demo.local', password, role: 'cashier' },
	opening
);
const owner = (now: Date): Context => ({ db, user: { id: ownerId, role: 'owner' }, now });
const cashier = (now: Date): Context => ({ db, user: { id: cashierId, role: 'cashier' }, now });

const setup = owner(opening);
await setOwnerPin(setup, pin);
await saveStoreSettings(setup, {
	name: 'Annapurna Supermarket (demo)',
	address: '12 Market Road, Pune 411001',
	phone: '020 0000 0000',
	gstin: '27ABCDE1234F1Z5'
});

// ---------- Catalogue ----------

/** Delivery behaviour. `late` and `reject` are chances per order and per order line. */
const suppliers = {
	dairy: { name: 'Sharma Dairy', lead: 1, late: 0.4, reject: 0.2 },
	staples: { name: 'Deccan Grains & Staples', lead: 3, late: 0.06, reject: 0.02 },
	fresh: { name: 'Green Valley Produce', lead: 1, late: 0.08, reject: 0.05 },
	snacks: { name: 'Sahyadri Foods', lead: 3, late: 0.1, reject: 0.03 },
	home: { name: 'CleanHome Distributors', lead: 4, late: 0.05, reject: 0.01 }
};
type SupplierKey = keyof typeof suppliers;

const supplierIds = new Map<SupplierKey, number>();
for (const [key, { name }] of Object.entries(suppliers) as [SupplierKey, { name: string }][]) {
	const id = await createSupplier(setup, {
		name,
		contactName: '',
		phone: '',
		email: '',
		address: 'Pune',
		gstin: '',
		active: true
	});
	supplierIds.set(key, id);
}

type Row = [
	name: string,
	category: string,
	brand: string | null,
	supplier: SupplierKey,
	hsn: string,
	gstPercent: number,
	unit: Unit,
	priceRupees: number,
	/** Days until expiry on delivery; 0 means it does not expire. */
	shelfLife: number,
	popularity: number
];
const rows: Row[] = [
	['Amul Taaza Toned Milk 500 ml', 'Dairy', 'Amul', 'dairy', '0401', 0, 'piece', 29, 6, 14],
	['Amul Masti Dahi 400 g', 'Dairy', 'Amul', 'dairy', '0403', 5, 'piece', 38, 10, 7],
	['Amul Butter 100 g', 'Dairy', 'Amul', 'dairy', '0405', 5, 'piece', 58, 120, 4],
	['Amul Cheese Slices 200 g', 'Dairy', 'Amul', 'dairy', '0406', 5, 'piece', 140, 90, 2],
	['Britannia Brown Bread 400 g', 'Bakery', 'Britannia', 'snacks', '1905', 0, 'piece', 50, 9, 6],
	['Basmati Rice / Chawal (loose)', 'Staples', null, 'staples', '1006', 0, 'weight', 110, 300, 6],
	['Toor Dal (loose)', 'Staples', null, 'staples', '0713', 0, 'weight', 160, 300, 5],
	['Sugar / Cheeni (loose)', 'Staples', null, 'staples', '1701', 5, 'weight', 46, 300, 5],
	['Aashirvaad Atta 5 kg', 'Staples', 'Aashirvaad', 'staples', '1101', 5, 'piece', 255, 90, 4],
	['Tata Salt 1 kg', 'Staples', 'Tata', 'staples', '2501', 0, 'piece', 28, 0, 3],
	['Fortune Sunflower Oil 1 L', 'Staples', 'Fortune', 'staples', '1512', 5, 'piece', 165, 270, 5],
	['Onion / Pyaz', 'Fruit & Vegetables', null, 'fresh', '0703', 0, 'weight', 35, 20, 9],
	['Potato / Aloo', 'Fruit & Vegetables', null, 'fresh', '0701', 0, 'weight', 30, 25, 8],
	['Tomato / Tamatar', 'Fruit & Vegetables', null, 'fresh', '0702', 0, 'weight', 40, 8, 8],
	['Banana / Kela', 'Fruit & Vegetables', null, 'fresh', '0803', 0, 'weight', 55, 6, 5],
	['Parle-G Biscuits 250 g', 'Snacks', 'Parle', 'snacks', '1905', 5, 'piece', 30, 180, 8],
	[
		"Haldiram's Aloo Bhujia 150 g",
		'Snacks',
		"Haldiram's",
		'snacks',
		'2106',
		5,
		'piece',
		40,
		120,
		8
	],
	['Maggi Masala Noodles 280 g', 'Snacks', 'Maggi', 'snacks', '1902', 5, 'piece', 56, 240, 7],
	['Cadbury Dairy Milk 50 g', 'Snacks', 'Cadbury', 'snacks', '1806', 5, 'piece', 45, 270, 5],
	['Tata Tea Gold 250 g', 'Beverages', 'Tata', 'snacks', '0902', 5, 'piece', 135, 365, 3],
	['Bru Instant Coffee 50 g', 'Beverages', 'Bru', 'snacks', '2101', 5, 'piece', 165, 365, 2],
	['Thums Up 750 ml', 'Beverages', 'Thums Up', 'snacks', '2202', 40, 'piece', 40, 150, 5],
	['Surf Excel Powder 1 kg', 'Household', 'Surf Excel', 'home', '3402', 18, 'piece', 150, 0, 3],
	['Vim Dishwash Bar 200 g', 'Household', 'Vim', 'home', '3401', 18, 'piece', 22, 0, 4],
	[
		'Mysore Sandal Soap 125 g',
		'Personal Care',
		'Mysore Sandal',
		'home',
		'3401',
		5,
		'piece',
		70,
		720,
		5
	],
	['Dabur Red Toothpaste 150 g', 'Personal Care', 'Dabur', 'home', '3306', 5, 'piece', 95, 720, 3],
	[
		'Clinic Plus Shampoo 180 ml',
		'Personal Care',
		'Clinic Plus',
		'home',
		'3305',
		5,
		'piece',
		120,
		720,
		1
	],
	['Lizol Floor Cleaner 1 L', 'Household', 'Lizol', 'home', '3402', 18, 'piece', 199, 720, 1]
];

/** An in-store barcode: numbers starting with 2 are never used by manufacturers. */
function barcode(index: number) {
	const digits = `20${String(index).padStart(10, '0')}`;
	const sum = [...digits].reduce((total, d, i) => total + Number(d) * (i % 2 ? 3 : 1), 0);
	return digits + String((10 - (sum % 10)) % 10);
}

const named = new Map<string, number>();
async function idOf(create: typeof createBrand, name: string) {
	const key = `${create === createBrand ? 'brand' : 'category'}:${name}`;
	const id = named.get(key) ?? (await create(setup, name));
	named.set(key, id);
	return id;
}

const BILLS_PER_DAY = 45;
const LINES_PER_BILL = 3;
const totalPopularity = rows.reduce((sum, r) => sum + r[9], 0);
/** Cost before GST, at a margin of about 18% of the price before GST. */
const costOf = (price: number, gstPercent: number) => Math.round((price * 82) / (100 + gstPercent));

interface Item {
	id: number;
	name: string;
	supplier: SupplierKey;
	unit: Unit;
	cost: number;
	shelfLife: number;
	popularity: number;
	/** Expected sales per day, in pieces or grams. */
	demand: number;
	reorderLevel: number;
}
const items: Item[] = [];
for (const [index, row] of rows.entries()) {
	const [name, category, brand, supplier, hsn, gst, unit, rupees, shelfLife, popularity] = row;
	const price = rupees * 100;
	const perLine = unit === 'weight' ? 1000 : 1.4;
	const demand = (BILLS_PER_DAY * LINES_PER_BILL * popularity * perLine) / totalPopularity;
	const step = unit === 'weight' ? 1000 : 1;
	const reorderLevel = Math.ceil((demand * (suppliers[supplier].lead + 1.5)) / step) * step;
	const id = await createProduct(setup, {
		name,
		categoryId: await idOf(createCategory, category),
		brandId: brand ? await idOf(createBrand, brand) : null,
		sku: `P${String(index + 1).padStart(3, '0')}`,
		barcode: unit === 'piece' ? barcode(index + 1) : null,
		hsn,
		gstRate: gst * 100,
		unit,
		price,
		reorderLevel
	});
	const cost = costOf(price, gst);
	items.push({ id, name, supplier, unit, cost, shelfLife, popularity, demand, reorderLevel });
}
const byId = new Map(items.map((i) => [i.id, i]));

const expiryFrom = (date: string, { shelfLife }: Item) =>
	shelfLife ? addDays(date, shelfLife) : null;
/** Up to ten days of sales, less for goods that spoil quickly. */
function orderQuantity({ demand, shelfLife, unit }: Item) {
	const cover = Math.min(10, shelfLife ? Math.max(2, shelfLife * 0.45) : 10);
	const pack = unit === 'weight' ? 5000 : 6;
	return Math.max(1, Math.ceil((demand * cover) / pack)) * pack;
}
for (const item of items) {
	await addOpeningStock(setup, {
		productId: item.id,
		quantity: orderQuantity(item) + item.reorderLevel,
		cost: item.cost,
		batchNumber: 'OPENING',
		expiryDate: expiryFrom(day(-DAYS - 1), item),
		noExpiry: !item.shelfLife
	});
}

// ---------- Purchasing ----------

interface OpenOrder {
	id: number;
	supplier: SupplierKey;
	arrives: string;
	lines: { id: number; item: Item; quantity: number }[];
}
let openOrders: OpenOrder[] = [];
let toCloseShort: { id: number; on: string }[] = [];

async function placeOrder(ctx: Context, supplier: SupplierKey, wanted: Item[], expected?: string) {
	const { lead, late } = suppliers[supplier];
	const date = dateInIndia(ctx.now);
	const expectedDate = expected ?? addDays(date, lead);
	const id = await createPurchaseOrder(
		ctx,
		{
			supplierId: supplierIds.get(supplier)!,
			expectedDate,
			notes: '',
			lines: wanted.map((item) => ({
				productId: item.id,
				quantity: orderQuantity(item),
				cost: item.cost
			}))
		},
		{ allowDuplicate: true }
	);
	await markPurchaseOrderSent(ctx, id);
	const order = await getPurchaseOrder(ctx, id);
	openOrders.push({
		id,
		supplier,
		arrives: addDays(expectedDate, chance(late) ? between(1, 2) : 0),
		lines: order.lines.map((l) => ({
			id: l.id,
			item: byId.get(l.productId)!,
			quantity: l.quantity
		}))
	});
}

const rejectReasons: Record<SupplierKey, string[]> = {
	dairy: ['Leaking pouches', 'Delivered warm', 'Too close to expiry'],
	staples: ['Torn bags'],
	fresh: ['Rotten on arrival', 'Bruised'],
	snacks: ['Crushed packets'],
	home: ['Leaking bottles']
};

async function receiveOrder(ctx: Context, order: OpenOrder) {
	const date = dateInIndia(ctx.now);
	const lines = order.lines.map(({ id, item, quantity }) => {
		const share = chance(suppliers[order.supplier].reject) ? 0.1 + random() * 0.25 : 0;
		const step = item.unit === 'weight' ? 1000 : 1;
		const rejected = Math.ceil((quantity * share) / step) * step;
		return {
			orderLineId: id,
			accepted: quantity - rejected,
			rejected,
			rejectReason: rejected ? pick(rejectReasons[order.supplier]) : '',
			batchNumber: `${date.slice(2).replaceAll('-', '')}-${item.id}`,
			expiryDate: expiryFrom(date, item),
			noExpiry: !item.shelfLife
		};
	});
	await receiveGoods(ctx, {
		requestKey: crypto.randomUUID(),
		purchaseOrderId: order.id,
		notes: '',
		lines
	});
	if (lines.some((l) => l.rejected)) toCloseShort.push({ id: order.id, on: addDays(date, 2) });
}

async function morning(date: string) {
	const ctx = owner(instant(date, 8 * 60));
	for (const order of openOrders.filter((o) => o.arrives <= date)) await receiveOrder(ctx, order);
	openOrders = openOrders.filter((o) => o.arrives > date);
	for (const { id } of toCloseShort.filter((o) => o.on <= date)) {
		await closeShortOrder(ctx, id, 'Supplier will not replace the rejected goods');
	}
	toCloseShort = toCloseShort.filter((o) => o.on > date);
	for (const b of await listExpired(ctx)) {
		await writeOff(ctx, { batchId: b.id, quantity: b.quantity, reason: 'Expired' });
	}
}

async function reorder(date: string) {
	const ctx = owner(instant(date, 21 * 60 + 15));
	const stock = await availableStock(db, ctx);
	const onOrder = new Set(openOrders.flatMap((o) => o.lines.map((l) => l.item.id)));
	for (const key of supplierIds.keys()) {
		const low = items.filter(
			(i) =>
				i.supplier === key && !onOrder.has(i.id) && (stock.get(i.id) ?? 0) <= i.reorderLevel * 1.2
		);
		if (low.length) await placeOrder(ctx, key, low);
	}
}

// ---------- Billing ----------

interface PlannedReturn {
	saleId: number;
	on: string;
}
let plannedReturns: PlannedReturn[] = [];

function pickItem(): Item {
	let target = random() * totalPopularity;
	for (const item of items) {
		target -= item.popularity;
		if (target <= 0) return item;
	}
	return items[0];
}

/** Bills one customer. Returns null when nothing they want is in stock. */
async function sell(now: Date, stock: Map<number, number>) {
	const ctx = cashier(now);
	const cart = new Map<number, number>();
	for (let n = between(1, LINES_PER_BILL * 2 - 1); n > 0; n--) {
		const item = pickItem();
		const quantity =
			item.unit === 'weight' ? between(2, 8) * 200 : pick([1, 1, 1, 1, 1, 1, 2, 2, 2, 2]);
		const left = stock.get(item.id) ?? 0;
		if (cart.has(item.id) || left < quantity) continue;
		cart.set(item.id, quantity);
		stock.set(item.id, left - quantity);
	}
	if (cart.size === 0) return null;

	const lines = [...cart].map(([productId, quantity]) => ({ productId, quantity }));
	const discounted = chance(0.01);
	if (discounted) Object.assign(lines[0], { discount: 500, discountReason: 'Dented packet' });
	const shownTotal = await cartTotal(ctx, lines);
	const checkoutKey = crypto.randomUUID();
	const method = pick(['cash', 'cash', 'cash', 'upi', 'upi', 'upi', 'upi', 'card'] as const);
	if (method !== 'cash' && chance(0.03)) {
		await recordFailedPayment(ctx, {
			checkoutKey,
			method,
			status: pick(['failed', 'timed_out']),
			amount: shownTotal,
			gatewayReference: `DEMO-${crypto.randomUUID()}`
		});
	}
	const { saleId } = await completeSale(ctx, {
		checkoutKey,
		lines,
		shownTotal,
		ownerPin: discounted ? pin : undefined,
		payment:
			method === 'cash'
				? { method, tendered: Math.ceil(shownTotal / 10_000) * 10_000 }
				: { method, gatewayReference: `DEMO-${crypto.randomUUID()}` }
	});
	return saleId;
}

const returnReasons = [
	'Packet damaged',
	'Packet damaged',
	'Packet damaged',
	'Spoiled',
	'Spoiled',
	'Wrong item',
	'Changed mind'
];

async function returnItem(now: Date, saleId: number) {
	const ctx = cashier(now);
	const bill = await getBill(ctx, saleId);
	const line = pick(bill.lines);
	const reason = pick(returnReasons);
	await processReturn(ctx, {
		requestKey: crypto.randomUUID(),
		saleId,
		refundMethod: 'cash',
		pin,
		lines: [
			{
				saleLineId: line.id,
				quantity: line.unit === 'weight' ? line.quantity : 1,
				condition: reason === 'Wrong item' || reason === 'Changed mind' ? 'resellable' : 'damaged',
				reason
			}
		]
	});
}

const BAD_DAY = -20;
const FIX_DAY = -45;

async function trade(offset: number) {
	const date = day(offset);
	const stock = await availableStock(db, owner(instant(date, 9 * 60)));
	const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
	const bills = between(BILLS_PER_DAY - 8, BILLS_PER_DAY + 4) + (weekend ? 12 : 0);
	const voidRate = offset === BAD_DAY ? 0.2 : 0.012;
	const returnRate = offset < FIX_DAY ? 0.045 : 0.022;

	const dueReturns = plannedReturns.filter((r) => r.on <= date);
	plannedReturns = plannedReturns.filter((r) => r.on > date);
	for (const [i, { saleId }] of dueReturns.entries()) {
		await returnItem(instant(date, 9 * 60 + 30 + i), saleId);
	}
	for (let i = 0; i < bills; i++) {
		const minutes = 10 * 60 + Math.floor((i * 630) / bills);
		const saleId = await sell(instant(date, minutes), stock);
		if (!saleId) continue;
		if (chance(voidRate)) {
			await voidSale(cashier(instant(date, minutes + 2)), {
				saleId,
				pin,
				reason:
					offset === BAD_DAY
						? 'Shelf price did not match the bill'
						: pick(['Item billed twice', 'Wrong item scanned', 'Customer left'])
			});
		} else if (chance(returnRate)) {
			plannedReturns.push({ saleId, on: addDays(date, between(1, 3)) });
		}
	}
}

async function closing(date: string) {
	const ctx = owner(instant(date, 21 * 60));
	const openingCash = 500_000;
	const { cash } = await dayTotals(ctx, date);
	const variance = chance(0.14) ? pick([-20_000, -10_000, -5_000, -2_000, 1_000, 5_000]) : 0;
	await closeDay(ctx, {
		businessDate: date,
		openingCash,
		countedCash: openingCash + cash.net + variance,
		notes: '',
		confirmToday: true
	});
}

async function countStock(date: string) {
	const ctx = owner(instant(date, 21 * 60 + 5));
	// The count form hides system quantities, so read them from the table.
	const stocked = await db.select().from(batch).where(gt(batch.remainingQuantity, 0));
	const onShelf = new Map(stocked.map((b) => [b.id, b.remainingQuantity]));
	const batches = (await listBatchesToCount(ctx)).filter(() => chance(0.5));
	const reasons = new Map<number, string>();
	const lines = batches.map((b) => {
		const step = b.unit === 'weight' ? 200 : 1;
		const quantity = onShelf.get(b.id) ?? 0;
		const missing = chance(0.07) ? Math.min(quantity, step * between(1, 2)) : 0;
		if (missing) reasons.set(b.id, pick(['Missing from shelf', 'Damaged and thrown away']));
		return { batchId: b.id, countedQuantity: quantity - missing };
	});
	if (lines.length) await postStockCount(ctx, await createStockCount(ctx, { lines }), reasons);
}

// ---------- Quality work ----------

const complaints = [
	'Waited more than ten minutes at the counter',
	'Milk turned sour on the day of purchase',
	'Shelf price lower than billed price',
	'Could not find staff to help',
	'Biscuits were crushed inside the packet'
];

const noon = (offset: number) => owner(instant(day(offset), 12 * 60));

/** Improvement work by day. */
const actions: Record<number, () => Promise<void>> = {};
let packetFix = 0;
let supplierFix = 0;
actions[-60] = async () => {
	const fishboneId = await createFishbone(noon(-60), {
		problem: 'Too many returns of damaged packets'
	});
	const causes = [
		['Man', 'Heavy items stacked on soft packets'],
		['Man', 'New staff not trained in handling'],
		['Machine', 'Trolley with a broken wheel tips over'],
		['Method', 'Packets not checked before shelving'],
		['Material', 'Thin outer cartons from suppliers'],
		['Measurement', 'Damage in the storeroom is not recorded'],
		['Environment', 'Storeroom too crowded']
	];
	for (const [heading, cause] of causes) {
		await addFishboneCause(noon(-60), { fishboneId, heading, cause });
	}
	packetFix = await createCorrectiveAction(noon(-60), {
		title: 'Check packets before shelving and limit stack height',
		reason: 'Returns are the largest quality issue, and most are damaged packets',
		responsible: 'Ravi Patil',
		dueDate: day(-15),
		category: 'customer_return',
		fishboneId
	});
};
actions[-55] = () =>
	moveCorrectiveAction(noon(-55), {
		id: packetFix,
		from: 'plan',
		to: 'do',
		notes: 'Wrote a one-page checklist. Maximum stack height: four cartons.'
	});
actions[FIX_DAY] = () =>
	moveCorrectiveAction(noon(FIX_DAY), {
		id: packetFix,
		from: 'do',
		to: 'check',
		notes: 'Checklist in use at every delivery. Staff trained.'
	});
actions[BAD_DAY] = async () => {
	await recordComplaint(noon(BAD_DAY), {
		description: 'Several customers were charged more than the shelf price',
		occurredOn: day(BAD_DAY)
	});
};
actions[-18] = async () => {
	await moveCorrectiveAction(noon(-18), {
		id: packetFix,
		from: 'check',
		to: 'act',
		notes: 'Compared the return rate before and after the change on the dashboard.'
	});
	supplierFix = await createCorrectiveAction(noon(-18), {
		title: 'Agree delivery standards with Sharma Dairy',
		reason: 'Lowest on-time delivery and highest rejection rate of all suppliers',
		responsible: 'Asha Kulkarni',
		dueDate: day(10),
		category: 'goods_rejected'
	});
	await createCorrectiveAction(noon(-18), {
		title: 'Check shelf labels every morning after price changes',
		reason: 'Wrong shelf labels caused a spike in voided bills',
		responsible: 'Ravi Patil',
		dueDate: day(-3),
		category: 'billing_void'
	});
};
actions[-14] = () =>
	moveCorrectiveAction(noon(-14), {
		id: packetFix,
		from: 'act',
		to: 'closed',
		notes: 'Checklist is now part of the receiving procedure.',
		verification: 'The return rate fell after the change and stayed lower for four weeks.'
	});
actions[-10] = () =>
	moveCorrectiveAction(noon(-10), {
		id: supplierFix,
		from: 'plan',
		to: 'do',
		notes: 'Shared the scorecard with the supplier and asked for insulated crates.'
	});

// ---------- Run ----------

for (let offset = -DAYS; offset < 0; offset++) {
	const date = day(offset);
	await morning(date);
	await actions[offset]?.();
	await trade(offset);
	if (chance(0.12)) {
		await recordComplaint(owner(instant(date, 20 * 60)), {
			description: pick(complaints),
			occurredOn: date
		});
	}
	await closing(date);
	if (offset % 14 === 0) await countStock(date);
	await reorder(date);
	if (offset % 15 === 0) console.log(`${date} done`);
}

// For the demo: a delivery to receive today, and a product with only expired stock.
await placeOrder(
	owner(instant(day(-1), 21 * 60 + 30)),
	'dairy',
	items.filter((i) => i.supplier === 'dairy'),
	today
);
const dairy = await idOf(createCategory, 'Dairy');
const beforeExpiry = owner(instant(day(-12), 22 * 60));
const paneer = await createProduct(beforeExpiry, {
	name: 'Amul Malai Paneer 200 g',
	categoryId: dairy,
	brandId: await idOf(createBrand, 'Amul'),
	sku: 'P099',
	barcode: barcode(99),
	hsn: '0406',
	gstRate: 0,
	unit: 'piece',
	price: 9_500,
	reorderLevel: 4
});
await addOpeningStock(beforeExpiry, {
	productId: paneer,
	quantity: 6,
	cost: 7_800,
	batchNumber: 'DEMO-EXPIRED',
	expiryDate: day(-1)
});

console.log('Sample data ready. Sign in as owner@demo.local or cashier@demo.local.');
console.log(`Password ${password}, Owner PIN ${pin}.`);
process.exit(0);
