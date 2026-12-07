<script lang="ts">
	import { enhance } from '$app/forms';
	import EmptyState from '#lib/components/empty-state.svelte';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { categoryLabels, stageLabels } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const overdue = $derived(data.actions.filter((a) => a.overdue).length);
	const open = $derived(data.actions.filter((a) => a.stage !== 'closed').length);
</script>

<PageHeader
	title="Corrective actions"
	description="Each fix moves through Plan, Do, Check and Act before it is closed"
>
	<Button href="#new">New action</Button>
</PageHeader>
<FormMessage {form} />

<Card.Root>
	<Card.Header>
		<Card.Title><h2>{open} open, {overdue} overdue</h2></Card.Title>
	</Card.Header>
	<Card.Content>
		{#if data.actions.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Action</Table.Head>
						<Table.Head>Issue category</Table.Head>
						<Table.Head>Responsible</Table.Head>
						<Table.Head>Due</Table.Head>
						<Table.Head>Stage</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.actions as action (action.id)}
						<Table.Row>
							<Table.Cell class="min-w-64 whitespace-normal">
								<a
									href="/quality/actions/{action.id}"
									class="font-medium underline underline-offset-4"
								>
									{action.title}
								</a>
							</Table.Cell>
							<Table.Cell>{action.category ? categoryLabels[action.category] : ''}</Table.Cell>
							<Table.Cell>{action.responsible}</Table.Cell>
							<Table.Cell>
								{formatDate(action.dueDate)}
								{#if action.overdue}<Badge variant="destructive">Overdue</Badge>{/if}
							</Table.Cell>
							<Table.Cell>
								<Badge variant={action.stage === 'closed' ? 'outline' : 'secondary'}>
									{stageLabels[action.stage]}
								</Badge>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		{:else}
			<EmptyState text="No corrective actions yet." />
		{/if}
	</Card.Content>
</Card.Root>

<Card.Root id="new" class="max-w-xl scroll-mt-4 print:hidden">
	<Card.Header><Card.Title><h2>New corrective action</h2></Card.Title></Card.Header>
	<Card.Content>
		<form method="POST" use:enhance>
			<Field.FieldGroup>
				<Field.Field>
					<Field.FieldLabel for="title">What will be done?</Field.FieldLabel>
					<Input id="title" name="title" autocomplete="off" required />
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="reason">Why is it needed?</Field.FieldLabel>
					<Textarea id="reason" name="reason" required />
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="responsible">Responsible person</Field.FieldLabel>
					<Input id="responsible" name="responsible" autocomplete="off" required />
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="dueDate">Due date</Field.FieldLabel>
					<Input id="dueDate" name="dueDate" type="date" min={data.today} required />
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="category">Issue category (optional)</Field.FieldLabel>
					<NativeSelect.Root id="category" name="category">
						<NativeSelect.Option value="">None</NativeSelect.Option>
						{#each Object.entries(categoryLabels) as [value, label] (value)}
							<NativeSelect.Option {value}>{label}</NativeSelect.Option>
						{/each}
					</NativeSelect.Root>
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="fishboneId">Fishbone (optional)</Field.FieldLabel>
					<NativeSelect.Root id="fishboneId" name="fishboneId" value={data.fishbone}>
						<NativeSelect.Option value="">None</NativeSelect.Option>
						{#each data.fishbones as fishbone (fishbone.id)}
							<NativeSelect.Option value={String(fishbone.id)}>
								{fishbone.problem}
							</NativeSelect.Option>
						{/each}
					</NativeSelect.Root>
				</Field.Field>
				<Button type="submit">Create action</Button>
			</Field.FieldGroup>
		</form>
	</Card.Content>
</Card.Root>
