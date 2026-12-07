import { asc, desc, eq, sql } from 'drizzle-orm';
import { isCalendarDate } from '#lib/dates.ts';
import type { PdcaStage, QualityCategory } from '#lib/quality.ts';
import { correctiveAction, fishbone, fishboneCause, fishboneHeadings } from '../db/schema.ts';
import { type Context, DomainError, requireOwner, requireText, today } from './context.ts';

// ---------- Fishbone ----------

/** Returns the fishbone id. */
export async function createFishbone(ctx: Context, input: { problem: string }): Promise<number> {
	requireOwner(ctx);
	const [created] = await ctx.db
		.insert(fishbone)
		.values({
			problem: requireText(input.problem, 'Describe the problem.'),
			createdBy: ctx.user.id,
			createdAt: ctx.now
		})
		.returning({ id: fishbone.id });
	return created.id;
}

/** Returns the cause id. */
export async function addFishboneCause(
	ctx: Context,
	input: { fishboneId: number; heading: string; cause: string }
): Promise<number> {
	requireOwner(ctx);
	const heading = fishboneHeadings.find((h) => h === input.heading);
	if (!heading) throw new DomainError('Choose a heading.');
	const cause = requireText(input.cause, 'Describe the cause.');
	return ctx.db.transaction(async (tx) => {
		await requireFishbone(tx, input.fishboneId);
		const [created] = await tx
			.insert(fishboneCause)
			.values({ fishboneId: input.fishboneId, heading, cause })
			.returning({ id: fishboneCause.id });
		return created.id;
	});
}

export async function removeFishboneCause(ctx: Context, causeId: number) {
	requireOwner(ctx);
	await ctx.db.delete(fishboneCause).where(eq(fishboneCause.id, causeId));
}

/** Newest first. */
export async function listFishbones(ctx: Context) {
	requireOwner(ctx);
	return ctx.db
		.select({
			id: fishbone.id,
			problem: fishbone.problem,
			createdAt: fishbone.createdAt,
			causes: ctx.db.$count(fishboneCause, eq(fishboneCause.fishboneId, fishbone.id)),
			actions: ctx.db.$count(correctiveAction, eq(correctiveAction.fishboneId, fishbone.id))
		})
		.from(fishbone)
		.orderBy(desc(fishbone.id));
}

/** A problem with its causes under every heading, and the actions it led to. */
export async function getFishbone(ctx: Context, id: number) {
	requireOwner(ctx);
	const [diagram] = await ctx.db.select().from(fishbone).where(eq(fishbone.id, id));
	if (!diagram) throw new DomainError('Fishbone not found.');
	const causes = await ctx.db
		.select()
		.from(fishboneCause)
		.where(eq(fishboneCause.fishboneId, id))
		.orderBy(asc(fishboneCause.id));
	const actions = (await listCorrectiveActions(ctx)).filter((a) => a.fishboneId === id);
	return {
		...diagram,
		headings: fishboneHeadings.map((heading) => ({
			heading,
			causes: causes.filter((c) => c.heading === heading)
		})),
		actions
	};
}

async function requireFishbone(tx: Pick<Context['db'], '$count'>, id: number) {
	if (!(await tx.$count(fishbone, eq(fishbone.id, id)))) {
		throw new DomainError('Fishbone not found.');
	}
}

// ---------- Corrective actions ----------

/** Where an action may go from each stage. A failed check goes back to Plan. */
const nextStages: Record<PdcaStage, PdcaStage[]> = {
	plan: ['do'],
	do: ['check'],
	check: ['act', 'plan'],
	act: ['closed'],
	closed: []
};

const stageNotes = {
	plan: 'planNotes',
	do: 'doNotes',
	check: 'checkNotes',
	act: 'actNotes'
} as const;

/** Starts in Plan. Returns the action id. */
export async function createCorrectiveAction(
	ctx: Context,
	input: {
		title: string;
		reason: string;
		responsible: string;
		dueDate: string;
		category?: QualityCategory | null;
		fishboneId?: number | null;
	}
): Promise<number> {
	requireOwner(ctx);
	const { category = null, fishboneId = null, dueDate } = input;
	const text = {
		title: requireText(input.title, 'Say what will be done.'),
		reason: requireText(input.reason, 'Say why the action is needed.'),
		responsible: requireText(input.responsible, 'Name the responsible person.')
	};
	if (!isCalendarDate(dueDate)) throw new DomainError('Due date is not valid.');
	if (dueDate < today(ctx)) throw new DomainError('The due date is in the past.');
	return ctx.db.transaction(async (tx) => {
		if (fishboneId !== null) await requireFishbone(tx, fishboneId);
		const [created] = await tx
			.insert(correctiveAction)
			.values({
				...text,
				dueDate,
				category,
				fishboneId,
				stage: 'plan',
				createdBy: ctx.user.id,
				createdAt: ctx.now
			})
			.returning({ id: correctiveAction.id });
		return created.id;
	});
}

/**
 * Moves an action one PDCA stage on, or from Check back to Plan. `from` is the
 * stage the user saw, so a repeated request cannot move it twice. Notes belong
 * to the stage being left; a second round is added below the first.
 */
export async function moveCorrectiveAction(
	ctx: Context,
	input: { id: number; from: string; to: string; notes: string; verification?: string }
) {
	requireOwner(ctx);
	const from = input.from as PdcaStage;
	const to = nextStages[from]?.find((stage) => stage === input.to);
	if (!to || from === 'closed') {
		throw new DomainError('An action moves one stage at a time, or from Check back to Plan.');
	}
	const notes = requireText(input.notes, 'Enter notes for the stage you are finishing.');
	const closing =
		to === 'closed'
			? {
					verification: requireText(
						input.verification ?? '',
						'Record how you verified the result before closing.'
					),
					closedAt: ctx.now
				}
			: {};
	await ctx.db.transaction(async (tx) => {
		const [action] = await tx
			.select()
			.from(correctiveAction)
			.where(eq(correctiveAction.id, input.id));
		if (!action) throw new DomainError('Corrective action not found.');
		if (action.stage !== from) throw new DomainError('This action has already moved on.');
		const column = stageNotes[from];
		await tx
			.update(correctiveAction)
			.set({
				stage: to,
				[column]: action[column] ? `${action[column]}\n\n${notes}` : notes,
				...closing
			})
			.where(eq(correctiveAction.id, input.id));
	});
}

const withOverdue = <T extends { stage: PdcaStage; dueDate: string }>(ctx: Context, action: T) => ({
	...action,
	overdue: action.stage !== 'closed' && action.dueDate < today(ctx)
});

/** Open actions by due date, so overdue ones come first, then closed ones, newest first. */
export async function listCorrectiveActions(ctx: Context) {
	requireOwner(ctx);
	const actions = await ctx.db
		.select()
		.from(correctiveAction)
		.orderBy(
			sql`${correctiveAction.closedAt} is not null`,
			desc(correctiveAction.closedAt),
			asc(correctiveAction.dueDate),
			asc(correctiveAction.id)
		);
	return actions.map((a) => withOverdue(ctx, a));
}

export async function getCorrectiveAction(ctx: Context, id: number) {
	requireOwner(ctx);
	const [row] = await ctx.db
		.select({ action: correctiveAction, problem: fishbone.problem })
		.from(correctiveAction)
		.leftJoin(fishbone, eq(fishbone.id, correctiveAction.fishboneId))
		.where(eq(correctiveAction.id, id));
	if (!row) throw new DomainError('Corrective action not found.');
	return {
		...withOverdue(ctx, row.action),
		problem: row.problem,
		nextStages: nextStages[row.action.stage]
	};
}
