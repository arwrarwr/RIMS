<script lang="ts">
	import PChart from '#lib/components/charts/p-chart.svelte';
	import EmptyState from '#lib/components/empty-state.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import PeriodFilter from '#lib/components/period-filter.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Empty from '#lib/components/ui/empty/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { formatRupees } from '#lib/money.ts';
	import { formatPercent, rangeQuery } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const chart = $derived(data.chart);
	const points = $derived(
		chart.points.map((p) => ({ ...p, href: `?${rangeQuery(data.range)}&day=${p.date}#bills` }))
	);
	const unusual = $derived(points.filter((p) => p.outOfControl));
</script>

<PageHeader
	title="Control chart"
	description="Daily bill error rate, to tell unusual days from normal variation"
/>
<PeriodFilter range={data.range} />

<Card.Root class="break-inside-avoid">
	<Card.Header>
		<Card.Title><h2>p-chart of the bill error rate</h2></Card.Title>
		<Card.Description>
			{formatDate(data.range.from)} to {formatDate(data.range.to)}, {chart.errors} of {chart.bills} bills
			voided or returned
		</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if chart.centre !== null}
			<PChart
				{points}
				centre={chart.centre}
				selected={data.selected?.date}
				label="p-chart of the bill error rate over {points.length} days. The centre line is {formatPercent(
					chart.centre * 100
				)}. Days out of control: {unusual.length}."
			/>
			<p>
				{#if unusual.length}
					Out of control: {unusual.map((p) => formatDate(p.date)).join(', ')}. Look for a special
					cause on {unusual.length === 1 ? 'this day' : 'these days'}.
				{:else}
					No day is out of control. The variation looks normal.
				{/if}
			</p>
			{#if chart.unreliableDays}
				<Alert.Root role="note">
					<Alert.Title>
						The limits are unreliable on {chart.unreliableDays} of {points.length} days
					</Alert.Title>
					<Alert.Description>
						{#if chart.billsNeeded}
							At this error rate a day needs at least {chart.billsNeeded} bills for dependable limits.
							Treat a point outside the limits on a quieter day as a hint to look, not as proof.
						{:else}
							Every bill had the same result, so there is no variation to set limits from.
						{/if}
					</Alert.Description>
				</Alert.Root>
			{/if}
			<p class="text-sm text-muted-foreground">
				A bill counts once, on its sale date, if it was voided or had a return. The limits are p̄ ± 3
				× √(p̄(1 − p̄) / n), where n is the day's bill count. Days without bills are left out. Recent
				days can still rise, because customers have 7 days to return goods.
			</p>
		{:else}
			<Empty.Root>
				<Empty.Header>
					<Empty.Title>No bills in this period</Empty.Title>
					<Empty.Description>Choose a longer period to see a chart.</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{/if}
	</Card.Content>
</Card.Root>

{#if data.selected}
	<Card.Root id="bills" class="scroll-mt-4">
		<Card.Header>
			<Card.Title><h2>Bills behind {formatDate(data.selected.date)}</h2></Card.Title>
			<Card.Description>Bills sold on this day that were voided or had a return</Card.Description>
		</Card.Header>
		<Card.Content>
			{#if data.selected.bills.length}
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>Bill</Table.Head>
							<Table.Head>Cashier</Table.Head>
							<Table.Head>Problem</Table.Head>
							<Table.Head>Reason</Table.Head>
							<Table.Head class="text-right">Total</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each data.selected.bills as bill (bill.id)}
							<Table.Row>
								<Table.Cell>
									<a href="/bills/{bill.id}" class="font-medium underline underline-offset-4">
										{bill.invoiceNumber}
									</a>
								</Table.Cell>
								<Table.Cell>{bill.cashier}</Table.Cell>
								<Table.Cell>{bill.voided ? 'Voided' : 'Returned'}</Table.Cell>
								<Table.Cell class="min-w-48 whitespace-normal">
									{bill.voided ? bill.voidReason : bill.returnReasons}
								</Table.Cell>
								<Table.Cell class="text-right tabular-nums">{formatRupees(bill.total)}</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			{:else}
				<EmptyState text="No bill from this day was voided or returned." />
			{/if}
		</Card.Content>
	</Card.Root>
{/if}

{#if points.length}
	<Card.Root>
		<Card.Header>
			<Card.Title><h2>Chart data</h2></Card.Title>
			<Card.Description>Open a day to see its voided and returned bills</Card.Description>
		</Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Day</Table.Head>
						<Table.Head class="text-right">Bills</Table.Head>
						<Table.Head class="text-right">Voided or returned</Table.Head>
						<Table.Head class="text-right">Error rate</Table.Head>
						<Table.Head class="text-right">LCL</Table.Head>
						<Table.Head class="text-right">UCL</Table.Head>
						<Table.Head>Status</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each points as point (point.date)}
						<Table.Row>
							<Table.Cell>
								<a href={point.href} class="underline underline-offset-4">
									{formatDate(point.date)}
								</a>
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{point.bills}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{point.errors}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatPercent(point.rate * 100)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatPercent(point.lower * 100)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatPercent(point.upper * 100)}
							</Table.Cell>
							<Table.Cell>
								{#if point.outOfControl}
									<Badge variant="destructive">Out of control</Badge>
								{:else}
									In control
								{/if}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
{/if}
