<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import { formatDate, formatDateTime } from '#lib/dates.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { categoryLabels, stageLabels } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const message = $derived(form && 'message' in form ? form.message : undefined);
	const action = $derived(data.action);

	const steps = $derived([
		{ stage: 'plan', help: 'What will change, and how?', notes: action.planNotes },
		{ stage: 'do', help: 'What was carried out?', notes: action.doNotes },
		{ stage: 'check', help: 'What do the figures show now?', notes: action.checkNotes },
		{ stage: 'act', help: 'How is the fix made permanent?', notes: action.actNotes }
	] as const);
	const current = $derived(steps.find((s) => s.stage === action.stage));

	const moveLabel = (to: (typeof action.nextStages)[number]) =>
		to === 'closed'
			? 'Close action'
			: to === 'plan'
				? 'Fix failed, back to Plan'
				: `Move to ${stageLabels[to]}`;
</script>

<PageHeader title="Corrective action" description={action.title}>
	<Button href="/quality/actions" variant="outline">All actions</Button>
</PageHeader>
<FormMessage {message} />

<Card.Root>
	<Card.Header>
		<Card.Title><h2>{action.title}</h2></Card.Title>
		<Card.Action class="flex gap-2">
			{#if action.overdue}<Badge variant="destructive">Overdue</Badge>{/if}
			<Badge variant="secondary">{stageLabels[action.stage]}</Badge>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		<dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
			<dt class="text-muted-foreground">Reason</dt>
			<dd class="whitespace-pre-line">{action.reason}</dd>
			<dt class="text-muted-foreground">Responsible</dt>
			<dd>{action.responsible}</dd>
			<dt class="text-muted-foreground">Due</dt>
			<dd>{formatDate(action.dueDate)}</dd>
			{#if action.category}
				<dt class="text-muted-foreground">Issue category</dt>
				<dd>{categoryLabels[action.category]}</dd>
			{/if}
			{#if action.fishboneId}
				<dt class="text-muted-foreground">Fishbone</dt>
				<dd>
					<a href="/quality/fishbone/{action.fishboneId}" class="underline underline-offset-4">
						{action.problem}
					</a>
				</dd>
			{/if}
			{#if action.closedAt}
				<dt class="text-muted-foreground">Closed</dt>
				<dd>{formatDateTime(action.closedAt)}</dd>
				<dt class="text-muted-foreground">Verification</dt>
				<dd class="whitespace-pre-line">{action.verification}</dd>
			{/if}
		</dl>
	</Card.Content>
</Card.Root>

<ol class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
	{#each steps as step (step.stage)}
		<li class="flex" aria-current={step.stage === action.stage ? 'step' : undefined}>
			<Card.Root class="w-full break-inside-avoid">
				<Card.Header>
					<Card.Title><h3>{stageLabels[step.stage]}</h3></Card.Title>
					<Card.Description>{step.help}</Card.Description>
					{#if step.stage === action.stage}
						<Card.Action><Badge>Now</Badge></Card.Action>
					{/if}
				</Card.Header>
				<Card.Content>
					{#if step.notes}
						<p class="wrap-break-word whitespace-pre-line">{step.notes}</p>
					{:else}
						<p class="text-muted-foreground">No notes yet</p>
					{/if}
				</Card.Content>
			</Card.Root>
		</li>
	{/each}
</ol>

{#if current}
	<Card.Root class="max-w-xl print:hidden">
		<Card.Header>
			<Card.Title><h2>Finish {stageLabels[current.stage]}</h2></Card.Title>
		</Card.Header>
		<Card.Content>
			<form method="POST" use:enhance={toastSuccess}>
				<input type="hidden" name="from" value={action.stage} />
				<Field.FieldGroup>
					<Field.Field>
						<Field.FieldLabel for="notes">{stageLabels[current.stage]} notes</Field.FieldLabel>
						<Textarea id="notes" name="notes" required />
						<Field.FieldDescription>{current.help}</Field.FieldDescription>
					</Field.Field>
					{#if action.stage === 'act'}
						<Field.Field>
							<Field.FieldLabel for="verification">Verification</Field.FieldLabel>
							<Textarea id="verification" name="verification" required />
							<Field.FieldDescription>
								Evidence that the fix worked, such as a KPI before and after.
							</Field.FieldDescription>
						</Field.Field>
					{/if}
					<div class="flex flex-wrap gap-2">
						{#each action.nextStages as to (to)}
							<Button
								type="submit"
								name="to"
								value={to}
								variant={to === 'plan' ? 'outline' : 'default'}
							>
								{moveLabel(to)}
							</Button>
						{/each}
					</div>
				</Field.FieldGroup>
			</form>
		</Card.Content>
	</Card.Root>
{/if}
