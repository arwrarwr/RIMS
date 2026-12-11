import { beforeEach, describe, expect, it } from 'vite-plus/test';
import {
	dayClosing,
	goodsReceipt,
	goodsReceiptLine,
	payment,
	purchaseOrder,
	purchaseOrderLine,
	sale,
	saleReturn,
	stockCount,
	stockCountLine,
	supplier
} from '../db/schema.ts';
import { recordQualityIssue } from './context.ts';
import { listAuditLog } from './audit-log.ts';
import { billErrorChart, listProblemBills } from './bill-errors.ts';
import {
	addFishboneCause,
	createCorrectiveAction,
	createFishbone,
	getCorrectiveAction,
	getFishbone,
	listCorrectiveActions,
	moveCorrectiveAction,
	removeFishboneCause
} from './improvement.ts';
import { type KpiKey, kpiDashboard, setKpiTarget } from './kpis.ts';
import { listIssues, paretoOfIssues, recordComplaint } from './quality-issues.ts';
import { supplierScorecards } from './supplier-scorecards.ts';
import { cancelPurchaseOrder, createPurchaseOrder, markPurchaseOrderSent } from './purchasing.ts';
import { completeSale, voidSale } from './sales.ts';
import { moveStock } from './stock.ts';
import { at, createTestStore, NOW, type TestStore } from './testing.ts';
import { setCashierActive, setOwnerPin } from './users.ts';

const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };

let store: TestStore;
let documentCount: number;
beforeEach(async () => {
	store = await createTestStore();
	documentCount = 0;
});

/** Adds bills for a day. The first `voided` of them are voided. Returns their ids. */
async function addBills(businessDate: string, bills: number, voided = 0) {
	const rows = Array.from({ length: bills }, (_, i) => {
		const key = `S${++documentCount}`;
		return {
			invoiceNumber: key,
			checkoutKey: key,
			status: i < voided ? ('voided' as const) : ('completed' as const),
			voidReason: i < voided ? 'Wrong item' : null,
			businessDate,
			discount: 0,
			taxable: 10_000,
			cgst: 250,
			sgst: 250,
			total: 10_500,
			cashierId: 'cashier',
			createdAt: NOW
		};
	});
	const created = await store.db.insert(sale).values(rows).returning({ id: sale.id });
	return created.map((s) => s.id);
}

async function addReturn(saleId: number, businessDate: string) {
	await store.db.insert(saleReturn).values({
		returnNumber: `R${++documentCount}`,
		requestKey: `R${documentCount}`,
		saleId,
		businessDate,
		refundMethod: 'cash',
		refund: 100,
		processedBy: 'cashier',
		approvedBy: 'owner',
		createdAt: NOW
	});
}

describe('p-chart of the bill error rate', () => {
	it('puts three-sigma limits around the overall proportion and marks unusual days', async () => {
		await addBills('2026-12-01', 100, 2);
		await addBills('2026-12-03', 100, 2);
		await addBills('2026-12-04', 100, 26);
		const chart = await billErrorChart(store.owner, DECEMBER);
		// p̄ = 30/300 = 0.1 and sigma = sqrt(0.1 × 0.9 / 100) = 0.03.
		expect(chart.centre).toBeCloseTo(0.1);
		expect(chart.points.map((p) => p.date)).toEqual(['2026-12-01', '2026-12-03', '2026-12-04']);
		expect(chart.points[0].upper).toBeCloseTo(0.19);
		expect(chart.points[0].lower).toBeCloseTo(0.01);
		expect(chart.points.map((p) => p.outOfControl)).toEqual([false, false, true]);
		expect(chart.unreliableDays).toBe(0);
	});

	it('widens the limits on quiet days, keeps them within 0 and 1 and warns', async () => {
		await addBills('2026-12-01', 4, 2);
		const chart = await billErrorChart(store.owner, DECEMBER);
		expect(chart.points[0]).toMatchObject({ rate: 0.5, lower: 0, upper: 1, outOfControl: false });
		expect(chart).toMatchObject({ unreliableDays: 1, billsNeeded: 10 });
	});

	it('counts a bill once, on its sale date, however often it is returned', async () => {
		const [bill] = await addBills('2026-12-01', 10);
		await addBills('2026-12-05', 10);
		await addReturn(bill, '2026-12-05');
		await addReturn(bill, '2026-12-06');
		const chart = await billErrorChart(store.owner, DECEMBER);
		expect(chart.points.map((p) => p.errors)).toEqual([1, 0]);
		const problems = await listProblemBills(store.owner, { from: '2026-12-01', to: '2026-12-01' });
		expect(problems).toHaveLength(1);
		expect(problems[0]).toMatchObject({ id: bill, returns: 2 });
	});

	it('has no centre line without bills', async () => {
		expect(await billErrorChart(store.owner, DECEMBER)).toMatchObject({ centre: null, points: [] });
	});
});

describe('Pareto chart and issues', () => {
	async function addIssues(category: 'billing_void' | 'customer_return', count: number) {
		for (let i = 0; i < count; i++) {
			await recordQualityIssue(store.db, store.owner, { category, description: 'x', sourceId: i });
		}
	}

	it('orders categories by count and accumulates their share', async () => {
		await addIssues('billing_void', 1);
		await addIssues('customer_return', 8);
		await recordComplaint(store.owner, { description: 'Rude', occurredOn: '2026-12-09' });
		await recordComplaint(store.owner, { description: 'Old', occurredOn: '2026-11-30' });
		const pareto = await paretoOfIssues(store.owner, DECEMBER);
		expect(pareto.total).toBe(10);
		expect(pareto.bars.map((b) => [b.category, b.count, b.cumulative, b.vital])).toEqual([
			['customer_return', 8, 80, true],
			['billing_void', 1, 90, false],
			['customer_complaint', 1, 100, false]
		]);
	});

	it('opens the issues behind a bar', async () => {
		await addIssues('billing_void', 2);
		await recordComplaint(store.owner, { description: ' Stale bread ', occurredOn: '2026-12-09' });
		const { rows, total } = await listIssues(store.owner, DECEMBER, {
			category: 'customer_complaint'
		});
		expect(total).toBe(1);
		expect(rows[0]).toMatchObject({ description: 'Stale bread', recordedBy: 'Asha' });
	});

	it('refuses an empty, future or Cashier complaint', async () => {
		const complaint = { description: 'Queue', occurredOn: '2026-12-10' };
		await expect(recordComplaint(store.owner, { ...complaint, description: ' ' })).rejects.toThrow(
			'Describe'
		);
		await expect(
			recordComplaint(store.owner, { ...complaint, occurredOn: '2026-12-11' })
		).rejects.toThrow('future');
		await expect(recordComplaint(store.cashier, complaint)).rejects.toThrow('Only the Owner');
	});
});

/** Orders 10 of a new product unless told otherwise. Receipts are [date, accepted, rejected]. */
async function addOrder(
	expectedDate: string,
	receipts: [string, number, number][],
	values: Partial<typeof purchaseOrder.$inferInsert> & {
		productId?: number;
		quantity?: number;
	} = {}
) {
	const { productId = await store.addProduct(), quantity = 10, ...order } = values;
	const [po] = await store.db
		.insert(purchaseOrder)
		.values({
			poNumber: `PO${++documentCount}`,
			supplierId: 1,
			status: 'sent',
			orderDate: '2026-12-01',
			expectedDate,
			createdBy: 'owner',
			createdAt: NOW,
			...order
		})
		.returning();
	const [line] = await store.db
		.insert(purchaseOrderLine)
		.values({ purchaseOrderId: po.id, productId, quantity, cost: 8_000 })
		.returning();
	for (const [receivedDate, acceptedQuantity, rejectedQuantity] of receipts) {
		const [receipt] = await store.db
			.insert(goodsReceipt)
			.values({
				grnNumber: `GRN${++documentCount}`,
				requestKey: `GRN${documentCount}`,
				purchaseOrderId: po.id,
				receivedDate,
				receivedBy: 'owner',
				createdAt: NOW
			})
			.returning();
		await store.db.insert(goodsReceiptLine).values({
			goodsReceiptId: receipt.id,
			purchaseOrderLineId: line.id,
			acceptedQuantity,
			rejectedQuantity
		});
	}
}

describe('supplier scorecards', () => {
	const scorecard = async () => (await supplierScorecards(store.owner, DECEMBER)).suppliers[0];

	it('measures on-time delivery, rejections and fill rate', async () => {
		await addOrder('2026-12-05', [['2026-12-05', 10, 0]]);
		await addOrder('2026-12-05', [
			['2026-12-04', 6, 4],
			['2026-12-06', 4, 0]
		]);
		await addOrder('2026-12-08', [['2026-12-08', 6, 0]]);
		await addOrder('2026-12-09', []);
		const card = await scorecard();
		expect(card).toMatchObject({ orders: 4, onTimeRate: 25, fillRate: 65 });
		// 4 rejected of 30 delivered.
		expect(card.rejectionRate).toBeCloseTo(13.333);
	});

	it('leaves out drafts, cancelled orders and orders not yet due', async () => {
		await addOrder('2026-12-05', [], { status: 'draft' });
		await addOrder('2026-12-05', [['2026-12-05', 1, 9]], { status: 'cancelled' });
		await addOrder('2026-12-10', []);
		expect(await scorecard()).toMatchObject({
			orders: 0,
			onTimeRate: null,
			rejectionRate: null,
			fillRate: null
		});
	});

	it('counts a sent order cancelled after its expected date as not on time', async () => {
		const orderId = async (send: boolean) => {
			const id = await createPurchaseOrder(store.owner, {
				supplierId: 1,
				expectedDate: '2026-12-12',
				notes: '',
				lines: [{ productId: await store.addProduct(), quantity: 10, cost: 8_000 }]
			});
			if (send) await markPurchaseOrderSent(store.owner, id);
			return id;
		};
		const card = async () =>
			(await supplierScorecards(at(store.owner, '2026-12-14T06:00:00Z'), DECEMBER)).suppliers[0];
		const lastDay = at(store.owner, '2026-12-12T18:29:00Z');
		const tooLate = at(store.owner, '2026-12-12T18:31:00Z');
		await cancelPurchaseOrder(lastDay, await orderId(true), 'Not needed');
		await cancelPurchaseOrder(tooLate, await orderId(false), 'Never sent');
		expect(await card()).toMatchObject({ orders: 0, onTimeRate: null });
		const overdue = await orderId(true);
		expect(await card()).toMatchObject({ orders: 1, onTimeRate: 0 });
		await cancelPurchaseOrder(tooLate, overdue, 'Did not come');
		expect(await card()).toMatchObject({ orders: 1, onTimeRate: 0, fillRate: 0 });
	});

	it('counts an order received before its due date at once', async () => {
		await addOrder('2027-01-15', [['2026-12-09', 10, 0]], { status: 'received' });
		expect(await scorecard()).toMatchObject({ orders: 1, onTimeRate: 100, fillRate: 100 });
	});

	it('does not let an excess hide a shortage, nor grams outweigh pieces', async () => {
		await addOrder('2026-12-05', [['2026-12-05', 20, 0]]);
		const rice = await store.addProduct({ unit: 'weight' });
		await addOrder('2026-12-05', [['2026-12-05', 0, 10_000]], {
			productId: rice,
			quantity: 10_000
		});
		const card = await scorecard();
		expect(card.fillRate).toBe(50);
		// 10 kg rejected of 20 pieces and 10 kg delivered.
		expect(card.rejectionRate).toBeCloseTo(33.333);
	});

	it('keeps suppliers apart', async () => {
		await store.db.insert(supplier).values({ id: 2, name: 'Weak Supplier', createdAt: NOW });
		await addOrder('2026-12-05', [['2026-12-05', 10, 0]]);
		await addOrder('2026-12-05', [], { supplierId: 2 });
		const { suppliers, overall } = await supplierScorecards(store.owner, DECEMBER);
		expect(suppliers.map((s) => [s.name, s.onTimeRate])).toEqual([
			['Test Supplier', 100],
			['Weak Supplier', 0]
		]);
		expect(overall.onTimeRate).toBe(50);
	});
});

describe('KPI dashboard', () => {
	const kpi = async (key: KpiKey, range = DECEMBER, ctx = store.owner) =>
		(await kpiDashboard(ctx, range)).find((k) => k.key === key)!;

	it('shows no data instead of zero in an empty store', async () => {
		const kpis = await kpiDashboard(store.owner, DECEMBER);
		expect(kpis).toHaveLength(15);
		expect(kpis.filter((k) => k.value !== null || k.onTrack !== null)).toEqual([]);
	});

	it('measures bill errors, returns and complaints against bills', async () => {
		const [, , bill] = await addBills('2026-12-02', 50, 2);
		await addReturn(bill, '2026-12-03');
		await recordComplaint(store.owner, { description: 'Queue', occurredOn: '2026-12-09' });
		expect(await kpi('bill_error_rate')).toMatchObject({ value: 6, target: 2, onTrack: false });
		expect((await kpi('return_rate')).value).toBe(2);
		expect((await kpi('complaint_rate')).value).toBe(2);
	});

	it('measures inventory accuracy from posted counts only', async () => {
		const batchIds: number[] = [];
		for (let i = 0; i < 4; i++) {
			batchIds.push(await store.addStock(await store.addProduct(), 10));
		}
		const count = async (status: 'draft' | 'posted', counted: number[]) => {
			const [created] = await store.db
				.insert(stockCount)
				.values({ status, countDate: '2026-12-09', createdBy: 'owner', createdAt: NOW })
				.returning();
			await store.db.insert(stockCountLine).values(
				counted.map((countedQuantity, i) => ({
					stockCountId: created.id,
					batchId: batchIds[i],
					systemQuantity: 10,
					countedQuantity
				}))
			);
		};
		await count('posted', [10, 10, 9, 10]);
		await count('draft', [0, 0]);
		expect((await kpi('inventory_accuracy')).value).toBe(75);
	});

	it('measures stockouts at the end of the period', async () => {
		await store.addProduct({ active: false });
		await store.addStock(await store.addProduct(), 5, { expiryDate: '2026-12-09' });
		const batchId = await store.addStock(await store.addProduct(), 5);
		expect((await kpi('stockout_rate')).value).toBe(50);
		const nextDay = at(store.owner, '2026-12-11T06:00:00Z');
		await store.db.transaction((tx) =>
			moveStock(tx, nextDay, [{ batchId, quantity: -5 }], { type: 'sale' })
		);
		expect((await kpi('stockout_rate', DECEMBER, nextDay)).value).toBe(100);
		const untilTenth = { from: '2026-12-01', to: '2026-12-10' };
		expect((await kpi('stockout_rate', untilTenth, nextDay)).value).toBe(50);
	});

	it('values expired write-offs at cost, per 30 days', async () => {
		const loose = await store.addProduct({ unit: 'weight' });
		const expired = await store.addStock(loose, 5_000, { expiryDate: '2026-12-09', cost: 6_000 });
		const damaged = await store.addStock(loose, 5_000, { expiryDate: '2026-12-20', cost: 6_000 });
		for (const batchId of [expired, damaged]) {
			await store.db.transaction((tx) =>
				moveStock(tx, store.owner, [{ batchId, quantity: -2_500 }], { type: 'write_off' })
			);
		}
		// 2.5 kg at ₹60 is ₹150 in 15 days.
		const halfMonth = { from: '2026-12-01', to: '2026-12-15' };
		expect((await kpi('expiry_write_off', halfMonth)).value).toBe(30_000);
		expect((await kpi('expiry_write_off', { from: '2026-12-11', to: '2026-12-20' })).value).toBe(0);
	});

	it('averages cash differences without letting over and short cancel out', async () => {
		for (const [businessDate, variance] of [
			['2026-12-01', -5_000],
			['2026-12-02', 5_000]
		] as const) {
			await store.db.insert(dayClosing).values({
				businessDate,
				openingCash: 0,
				cashIn: 0,
				cashOut: 0,
				expectedCash: 10_000,
				countedCash: 10_000 + variance,
				variance,
				upiTotal: 0,
				cardTotal: 0,
				closedBy: 'owner',
				createdAt: NOW
			});
		}
		expect((await kpi('cash_variance')).value).toBe(5_000);
	});

	it('measures UPI and card attempts that paid for a bill', async () => {
		const [saleId] = await addBills('2026-12-02', 1);
		for (const [i, attempt] of (
			[
				{ status: 'succeeded', method: 'upi', saleId },
				{ status: 'failed', method: 'upi' },
				{ status: 'timed_out', method: 'card' },
				{ status: 'reversed', method: 'card' },
				{ status: 'succeeded', method: 'cash', saleId },
				{ status: 'succeeded', method: 'upi', saleId, kind: 'refund' }
			] as const
		).entries()) {
			await store.db.insert(payment).values({
				kind: 'payment',
				amount: 10_500,
				gatewayReference: `ref-${i}`,
				businessDate: '2026-12-02',
				createdAt: NOW,
				...attempt
			});
		}
		expect(await kpi('payment_success_rate')).toMatchObject({ value: 25, onTrack: false });
	});

	it('averages the days from order to final receipt of completed orders', async () => {
		const received = { status: 'received' } as const;
		await addOrder('2026-12-05', [['2026-12-03', 10, 0]], received);
		await addOrder(
			'2026-12-05',
			[
				['2026-12-02', 5, 0],
				['2026-12-07', 5, 0]
			],
			received
		);
		await addOrder('2026-12-05', [['2026-12-09', 5, 0]], { status: 'partially_received' });
		// Ordered on 1 December: 2 and 6 days.
		expect(await kpi('procurement_lead_time')).toMatchObject({ value: 4, unit: 'days' });
	});

	it('values stock in the slow movers of the sales report against all stock', async () => {
		await setOwnerPin(store.owner, '4321');
		const soap = await store.addProduct();
		await store.addStock(soap, 4);
		await store.addStock(await store.addProduct({ name: 'Dusty' }), 1);
		await completeSale(store.cashier, {
			checkoutKey: 'soap',
			lines: [{ productId: soap, quantity: 1 }],
			shownTotal: 10_500,
			payment: { method: 'cash', tendered: 10_500 }
		});
		// ₹80 of dusty stock beside ₹240 of soap.
		expect((await kpi('slow_moving_stock')).value).toBe(25);
	});

	it('counts exceptions per 100 bills and wrong PINs per 30 days', async () => {
		await setOwnerPin(store.owner, '4321');
		const soap = await store.addProduct();
		await store.addStock(soap, 10);
		const sell = async (checkoutKey: string, discount: number) => {
			const { saleId } = await completeSale(store.cashier, {
				checkoutKey,
				lines: [{ productId: soap, quantity: 1, discount, discountReason: 'Dented' }],
				shownTotal: 10_500 - discount,
				ownerPin: '4321',
				payment: { method: 'cash', tendered: 10_500 }
			});
			return saleId;
		};
		const saleId = await sell('a', 500);
		await sell('b', 0);
		const tenDays = { from: '2026-12-01', to: '2026-12-10' };
		expect((await kpi('failed_pin_attempts')).value).toBe(0);
		const reason = 'Mistake';
		await expect(voidSale(store.cashier, { saleId, pin: '1', reason })).rejects.toThrow('PIN');
		await voidSale(store.cashier, { saleId, pin: '4321', reason });
		// One discount and one void on two bills.
		expect((await kpi('exception_rate')).value).toBe(100);
		expect((await kpi('failed_pin_attempts', tenDays)).value).toBe(3);
		await setKpiTarget(store.owner, 'exception_rate', 120);
		expect((await kpi('exception_rate')).onTrack).toBe(true);
	});

	it('judges a KPI against the target the Owner sets', async () => {
		await addOrder('2026-12-05', [['2026-12-05', 8, 2]]);
		await addOrder('2026-12-05', [['2026-12-05', 10, 0]]);
		expect(await kpi('supplier_rejection_rate')).toMatchObject({ value: 10, onTrack: false });
		expect(await kpi('on_time_delivery_rate')).toMatchObject({ value: 50, onTrack: false });
		await setKpiTarget(store.owner, 'supplier_rejection_rate', 10);
		await setKpiTarget(store.owner, 'on_time_delivery_rate', 50);
		expect(await kpi('supplier_rejection_rate')).toMatchObject({ target: 10, onTrack: true });
		expect((await kpi('on_time_delivery_rate')).onTrack).toBe(true);
		await expect(setKpiTarget(store.owner, 'return_rate', 101)).rejects.toThrow('0 to 100');
		await expect(setKpiTarget(store.cashier, 'return_rate', 1)).rejects.toThrow('Only the Owner');
	});
});

describe('fishbone', () => {
	it('keeps causes under the standard headings', async () => {
		const id = await createFishbone(store.owner, { problem: 'Too many voids' });
		await addFishboneCause(store.owner, { fishboneId: id, heading: 'Man', cause: 'New Cashier' });
		const wrong = await addFishboneCause(store.owner, {
			fishboneId: id,
			heading: 'Method',
			cause: 'Oops'
		});
		await removeFishboneCause(store.owner, wrong);
		const diagram = await getFishbone(store.owner, id);
		expect(diagram.headings.map((h) => [h.heading, h.causes.map((c) => c.cause)])).toEqual([
			['Man', ['New Cashier']],
			['Machine', []],
			['Method', []],
			['Material', []],
			['Measurement', []],
			['Environment', []]
		]);
		await expect(
			addFishboneCause(store.owner, { fishboneId: id, heading: 'Money', cause: 'x' })
		).rejects.toThrow('heading');
		await expect(
			addFishboneCause(store.owner, { fishboneId: 99, heading: 'Man', cause: 'x' })
		).rejects.toThrow('not found');
	});
});

describe('corrective actions', () => {
	const plan = {
		title: 'Train Cashiers',
		reason: 'Voids are the top issue',
		responsible: 'Ravi',
		dueDate: '2026-12-15'
	};

	it('needs a responsible person, a reason and a due date that is not past', async () => {
		for (const [change, message] of [
			[{ responsible: ' ' }, 'responsible'],
			[{ reason: '' }, 'why'],
			[{ dueDate: '2026-12-09' }, 'past'],
			[{ dueDate: 'soon' }, 'not valid'],
			[{ fishboneId: 9 }, 'not found']
		] as const) {
			await expect(createCorrectiveAction(store.owner, { ...plan, ...change })).rejects.toThrow(
				message
			);
		}
	});

	it('moves one PDCA stage at a time and closes only when verified', async () => {
		const id = await createCorrectiveAction(store.owner, plan);
		const move = (from: string, to: string, notes = `${from} done`, verification = '') =>
			moveCorrectiveAction(store.owner, { id, from, to, notes, verification });
		await expect(move('plan', 'check')).rejects.toThrow('one stage');
		await expect(move('plan', 'do', ' ')).rejects.toThrow('notes');
		await move('plan', 'do');
		await expect(move('plan', 'do')).rejects.toThrow('already moved');
		await move('do', 'check');
		await move('check', 'act');
		await expect(move('act', 'closed')).rejects.toThrow('verif');
		await move('act', 'closed', 'New rule', 'Voids fell from 4% to 1%');
		expect(await getCorrectiveAction(store.owner, id)).toMatchObject({
			stage: 'closed',
			planNotes: 'plan done',
			actNotes: 'New rule',
			verification: 'Voids fell from 4% to 1%',
			closedAt: NOW
		});
		await expect(move('closed', 'plan')).rejects.toThrow('one stage');
	});

	it('returns to Plan when the check fails, and keeps the first round of notes', async () => {
		const id = await createCorrectiveAction(store.owner, plan);
		for (const [from, to] of [
			['plan', 'do'],
			['do', 'check'],
			['check', 'plan']
		]) {
			await moveCorrectiveAction(store.owner, { id, from, to, notes: `${from} 1` });
		}
		await moveCorrectiveAction(store.owner, { id, from: 'plan', to: 'do', notes: 'plan 2' });
		expect(await getCorrectiveAction(store.owner, id)).toMatchObject({
			stage: 'do',
			planNotes: 'plan 1\n\nplan 2',
			checkNotes: 'check 1'
		});
	});

	it('lists overdue actions first and measures the closure rate', async () => {
		await createCorrectiveAction(store.owner, { ...plan, title: 'Later', dueDate: '2026-12-20' });
		await createCorrectiveAction(store.owner, { ...plan, title: 'Late' });
		const id = await createCorrectiveAction(store.owner, { ...plan, title: 'Done' });
		for (const [from, to] of [
			['plan', 'do'],
			['do', 'check'],
			['check', 'act'],
			['act', 'closed']
		]) {
			await moveCorrectiveAction(store.owner, { id, from, to, notes: 'x', verification: 'y' });
		}
		const later = at(store.owner, '2026-12-16T06:00:00Z');
		const actions = await listCorrectiveActions(later);
		expect(actions.map((a) => [a.title, a.overdue])).toEqual([
			['Late', true],
			['Later', false],
			['Done', false]
		]);
		const kpis = await kpiDashboard(later, DECEMBER);
		expect(kpis.find((k) => k.key === 'action_closure_rate')?.value).toBe(50);
	});
});

describe('audit log', () => {
	it('filters by action and Indian date', async () => {
		await setCashierActive(store.owner, 'cashier', false);
		await setKpiTarget(at(store.owner, '2026-12-10T19:00:00Z'), 'return_rate', 1);
		const all = await listAuditLog(store.owner, DECEMBER);
		expect(all.rows.map((r) => r.action)).toEqual(['kpi.set_target', 'user.deactivate']);
		expect(all.rows[0]).toMatchObject({ user: 'Asha', approvedBy: null });
		expect(all.actions).toEqual(['kpi.set_target', 'user.deactivate']);
		const eleventh = { from: '2026-12-11', to: '2026-12-11' };
		expect((await listAuditLog(store.owner, eleventh)).total).toBe(1);
		expect((await listAuditLog(store.owner, eleventh, { action: 'user.deactivate' })).total).toBe(
			0
		);
		await expect(listAuditLog(store.cashier, DECEMBER)).rejects.toThrow('Only the Owner');
	});
});
