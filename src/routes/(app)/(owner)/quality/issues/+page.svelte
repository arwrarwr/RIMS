<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import Pager from '#lib/components/pager.svelte';
	import PeriodFilter from '#lib/components/period-filter.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { categoryLabels, type QualityCategory } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const message = $derived(form && 'message' in form ? form.message : undefined);

	/** The page that shows what caused an issue. Complaints have none. */
	const sourceLinks: Record<QualityCategory, ((id: number) => string) | null> = {
		billing_void: (id) => `/bills/${id}`,
		customer_return: (id) => `/bills/${id}`,
		goods_rejected: (id) => `/purchase-orders/${id}`,
		stock_variance: (id) => `/stock/counts/${id}`,
		cash_variance: () => '/day-closing',
		customer_complaint: null
	};
</script>

<PageHeader
	title="Issues & complaints"
	description="Voids, returns, rejected goods, stock and cash differences are logged automatically"
/>
<FormMessage {message} />

<PeriodFilter range={data.range}>
	<Field.Field class="w-auto">
		<Field.FieldLabel for="category">Category</Field.FieldLabel>
		<NativeSelect.Root id="category" name="category" value={data.category ?? ''}>
			<NativeSelect.Option value="">All</NativeSelect.Option>
			{#each Object.entries(categoryLabels) as [value, label] (value)}
				<NativeSelect.Option {value}>{label}</NativeSelect.Option>
			{/each}
		</NativeSelect.Root>
	</Field.Field>
</PeriodFilter>

<Card.Root>
	<Card.Header>
		<Card.Title>
			<h2>{data.category ? categoryLabels[data.category] : 'All quality issues'}</h2>
		</Card.Title>
		<Card.Description>
			{data.issues.total} from {formatDate(data.range.from)} to {formatDate(data.range.to)}
		</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if data.issues.rows.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Date</Table.Head>
						<Table.Head>Category</Table.Head>
						<Table.Head>What happened</Table.Head>
						<Table.Head>Recorded by</Table.Head>
						<Table.Head><span class="sr-only">Source</span></Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.issues.rows as issue (issue.id)}
						{@const link = sourceLinks[issue.category]}
						<Table.Row>
							<Table.Cell>{formatDate(issue.occurredOn)}</Table.Cell>
							<Table.Cell>{categoryLabels[issue.category]}</Table.Cell>
							<Table.Cell class="min-w-64 whitespace-normal">{issue.description}</Table.Cell>
							<Table.Cell>{issue.recordedBy}</Table.Cell>
							<Table.Cell class="text-right">
								{#if link && issue.recordId !== null}
									<a href={link(issue.recordId)} class="underline underline-offset-4">
										Open<span class="sr-only"> source of: {issue.description}</span>
									</a>
								{/if}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
			<Pager current={data.page} pages={data.issues.pages} />
		{:else}
			<p class="text-muted-foreground">No quality issues match these filters.</p>
		{/if}
	</Card.Content>
</Card.Root>

<Card.Root class="max-w-xl print:hidden">
	<Card.Header><Card.Title><h2>Record a complaint</h2></Card.Title></Card.Header>
	<Card.Content>
		<form method="POST" action="?/complain" use:enhance={toastSuccess}>
			<Field.FieldGroup>
				<Field.Field>
					<Field.FieldLabel for="occurredOn">Date</Field.FieldLabel>
					<Input
						id="occurredOn"
						name="occurredOn"
						type="date"
						value={data.today}
						max={data.today}
						required
					/>
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="description">
						What did the customer complain about?
					</Field.FieldLabel>
					<Textarea id="description" name="description" required />
				</Field.Field>
				<Button type="submit">Record complaint</Button>
			</Field.FieldGroup>
		</form>
	</Card.Content>
</Card.Root>
