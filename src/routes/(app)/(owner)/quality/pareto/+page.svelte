<script lang="ts">
	import ParetoChart from '#lib/components/charts/pareto-chart.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import PeriodFilter from '#lib/components/period-filter.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Empty from '#lib/components/ui/empty/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { categoryLabels, formatPercent, rangeQuery } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const bars = $derived(
		data.pareto.bars.map((bar) => ({
			...bar,
			label: categoryLabels[bar.category],
			href: `/quality/issues?category=${bar.category}&${rangeQuery(data.range)}`
		}))
	);
	const vital = $derived(bars.filter((b) => b.vital));
</script>

<PageHeader
	title="Pareto chart"
	description="Which kinds of quality issue cause most of the trouble"
/>
<PeriodFilter range={data.range} />

<Card.Root class="break-inside-avoid">
	<Card.Header>
		<Card.Title><h2>Quality issues by category</h2></Card.Title>
		<Card.Description>
			{formatDate(data.range.from)} to {formatDate(data.range.to)}, {data.pareto.total} issues
		</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if bars.length}
			<ParetoChart
				{bars}
				label="Pareto chart of {data.pareto.total} quality issues. The largest category is {bars[0]
					.label} with {formatPercent(bars[0].share)}."
			/>
			<p>
				{new Intl.ListFormat('en').format(vital.map((b) => b.label))}
				{vital.length === 1 ? 'makes' : 'make'} up {formatPercent(
					vital[vital.length - 1].cumulative
				)} of all issues. Work on {vital.length === 1 ? 'this category' : 'these categories'} first.
			</p>
		{:else}
			<Empty.Root>
				<Empty.Header>
					<Empty.Title>No quality issues in this period</Empty.Title>
					<Empty.Description>Choose a longer period to see a chart.</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{/if}
	</Card.Content>
</Card.Root>

{#if bars.length}
	<Card.Root class="break-inside-avoid">
		<Card.Header><Card.Title><h2>Chart data</h2></Card.Title></Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Category</Table.Head>
						<Table.Head class="text-right">Issues</Table.Head>
						<Table.Head class="text-right">Share</Table.Head>
						<Table.Head class="text-right">Cumulative</Table.Head>
						<Table.Head>Group</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each bars as bar (bar.category)}
						<Table.Row>
							<Table.Cell>
								<a href={bar.href} class="font-medium underline underline-offset-4">{bar.label}</a>
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{bar.count}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{formatPercent(bar.share)}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatPercent(bar.cumulative)}
							</Table.Cell>
							<Table.Cell>
								<Badge variant={bar.vital ? 'secondary' : 'outline'}>
									{bar.vital ? 'Vital few' : 'Other'}
								</Badge>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
{/if}
