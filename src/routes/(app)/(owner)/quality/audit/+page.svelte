<script lang="ts">
	import EmptyState from '#lib/components/empty-state.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import Pager from '#lib/components/pager.svelte';
	import PeriodFilter from '#lib/components/period-filter.svelte';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate, formatDateTime } from '#lib/dates.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** 'purchase_order.close_short' becomes 'Purchase order: close short'. */
	function actionLabel(action: string) {
		const text = action.replaceAll('_', ' ').replace('.', ': ');
		return text.charAt(0).toUpperCase() + text.slice(1);
	}
</script>

<PageHeader title="Audit log" description="Exceptions and sensitive changes: who, when and why" />

<PeriodFilter range={data.range}>
	<Field.Field class="w-auto">
		<Field.FieldLabel for="action">Action</Field.FieldLabel>
		<NativeSelect.Root id="action" name="action" value={data.action}>
			<NativeSelect.Option value="">All</NativeSelect.Option>
			{#each data.log.actions as action (action)}
				<NativeSelect.Option value={action}>{actionLabel(action)}</NativeSelect.Option>
			{/each}
		</NativeSelect.Root>
	</Field.Field>
</PeriodFilter>

<Card.Root>
	<Card.Header>
		<Card.Title><h2>{data.log.total} entries</h2></Card.Title>
		<Card.Description>
			{formatDate(data.range.from)} to {formatDate(data.range.to)}
		</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if data.log.rows.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Time</Table.Head>
						<Table.Head>Action</Table.Head>
						<Table.Head>What happened</Table.Head>
						<Table.Head>Reason</Table.Head>
						<Table.Head>User</Table.Head>
						<Table.Head>Approved by</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.log.rows as entry (entry.id)}
						<Table.Row>
							<Table.Cell>{formatDateTime(entry.createdAt)}</Table.Cell>
							<Table.Cell>{actionLabel(entry.action)}</Table.Cell>
							<Table.Cell class="min-w-56 whitespace-normal">{entry.summary}</Table.Cell>
							<Table.Cell class="min-w-40 whitespace-normal">{entry.reason}</Table.Cell>
							<Table.Cell>{entry.user}</Table.Cell>
							<Table.Cell>{entry.approvedBy ?? ''}</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
			<Pager current={data.page} pages={data.log.pages} />
		{:else}
			<EmptyState text="No entries match these filters." />
		{/if}
	</Card.Content>
</Card.Root>
