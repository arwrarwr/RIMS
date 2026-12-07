<script lang="ts">
	import EmptyState from '#lib/components/empty-state.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import PeriodFilter from '#lib/components/period-filter.svelte';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { formatPercent } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const rows = $derived(data.scorecards.suppliers);
</script>

{#snippet score(value: number | null)}
	<Table.Cell class="text-right tabular-nums">
		{#if value === null}
			<span class="text-muted-foreground">No data</span>
		{:else}
			{formatPercent(value)}
		{/if}
	</Table.Cell>
{/snippet}

<PageHeader title="Supplier scorecards" description="Choose suppliers on evidence" />
<PeriodFilter range={data.range} />

<Card.Root>
	<Card.Header>
		<Card.Title><h2>Delivery performance</h2></Card.Title>
		<Card.Description>
			{formatDate(data.range.from)} to {formatDate(data.range.to)}
		</Card.Description>
	</Card.Header>
	<Card.Content>
		{#if rows.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Supplier</Table.Head>
						<Table.Head class="text-right">Orders</Table.Head>
						<Table.Head class="text-right">On-time delivery</Table.Head>
						<Table.Head class="text-right">Rejection rate</Table.Head>
						<Table.Head class="text-right">Fill rate</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each rows as supplier (supplier.id)}
						<Table.Row>
							<Table.Cell class="font-medium">{supplier.name}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{supplier.orders}</Table.Cell>
							{@render score(supplier.onTimeRate)}
							{@render score(supplier.rejectionRate)}
							{@render score(supplier.fillRate)}
						</Table.Row>
					{/each}
				</Table.Body>
				<Table.Footer>
					<Table.Row>
						<Table.Cell>All suppliers</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{data.scorecards.overall.orders}
						</Table.Cell>
						{@render score(data.scorecards.overall.onTimeRate)}
						{@render score(data.scorecards.overall.rejectionRate)}
						{@render score(data.scorecards.overall.fillRate)}
					</Table.Row>
				</Table.Footer>
			</Table.Root>
		{:else}
			<EmptyState text="No suppliers yet." />
		{/if}
	</Card.Content>
</Card.Root>

<Card.Root>
	<Card.Header><Card.Title><h2>How the figures are calculated</h2></Card.Title></Card.Header>
	<Card.Content>
		<dl class="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
			<dt class="font-medium">Orders</dt>
			<dd>
				Orders that are received or past their expected date. Drafts, cancelled orders and orders
				still within their expected date do not count. An order belongs to the period of its
				expected date, or of its last delivery if it was complete earlier.
			</dd>
			<dt class="font-medium">On-time delivery</dt>
			<dd>
				Orders where the accepted quantity of every product reached the ordered quantity by the
				expected date, out of the orders above.
			</dd>
			<dt class="font-medium">Rejection rate</dt>
			<dd>Rejected quantity out of delivered quantity, for goods receipts in the period.</dd>
			<dt class="font-medium">Fill rate</dt>
			<dd>
				Accepted quantity out of ordered quantity, for the orders above. An excess of one product
				does not make up for a shortage of another.
			</dd>
			<dt class="font-medium">Quantities</dt>
			<dd>Added up as pieces and kilograms, so 1 kg counts as much as 1 piece.</dd>
		</dl>
	</Card.Content>
</Card.Root>
