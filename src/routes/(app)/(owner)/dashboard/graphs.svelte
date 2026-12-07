<script lang="ts">
	import BarList from '#lib/components/charts/bar-list.svelte';
	import PaymentMix from '#lib/components/charts/payment-mix.svelte';
	import TrendChart from '#lib/components/charts/trend-chart.svelte';
	import EmptyState from '#lib/components/empty-state.svelte';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { formatRupees } from '#lib/money.ts';
	import { categoryLabels, formatPercent, rangeQuery } from '#lib/quality.ts';
	import type { dashboardGraphs } from '#lib/server/domain/dashboard.ts';

	let {
		graphs,
		range,
		onTimeTarget
	}: {
		graphs: Awaited<ReturnType<typeof dashboardGraphs>>;
		range: { from: string; to: string };
		/** Percent. */
		onTimeTarget: number;
	} = $props();

	const query = $derived(rangeQuery(range));

	const whole = new Intl.NumberFormat('en-IN', {
		style: 'currency',
		currency: 'INR',
		maximumFractionDigits: 0
	});
	const compact = new Intl.NumberFormat('en-IN', {
		style: 'currency',
		currency: 'INR',
		notation: 'compact',
		maximumFractionDigits: 1
	});
	const wholeRupees = (paise: number) => whole.format(paise / 100);
	const compactRupees = (paise: number) => compact.format(paise / 100);
	const percentTick = (value: number) => `${Number(value.toFixed(1))}%`;
	const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

	const badDays = $derived(graphs.errors.points.filter((p) => p.outOfControl).length);
	const lateSuppliers = $derived(graphs.suppliers.filter((s) => s.onTimeRate < onTimeTarget));
</script>

{#snippet more(href: string, text: string)}
	<Card.Action class="print:hidden">
		<a {href} class="text-primary underline underline-offset-4">{text}</a>
	</Card.Action>
{/snippet}

<!-- @component The graphs at the top of the dashboard. -->
<div class="grid items-stretch gap-4 lg:grid-cols-6 [&>*]:break-inside-avoid">
	<Card.Root class="lg:col-span-6">
		<Card.Header>
			<Card.Title><h2>Sales per day</h2></Card.Title>
			<Card.Description>
				After returns, GST included. Today joins the line tomorrow.
			</Card.Description>
			{@render more(`/reports?${query}`, 'Sales report')}
		</Card.Header>
		<Card.Content class="grid gap-6 md:grid-cols-[13rem_1fr]">
			<dl class="flex flex-wrap content-start gap-x-8 gap-y-4 md:flex-col">
				<div
					class="flex flex-col gap-1.5 shelf-tag px-4 pt-3 pb-2 print:[print-color-adjust:exact]"
				>
					<dt>Net sales</dt>
					<dd class="text-5xl tag-figure">{wholeRupees(graphs.sales)}</dd>
				</div>
				<div>
					<dt class="text-muted-foreground">Bills</dt>
					<dd class="text-xl font-semibold">{graphs.bills.toLocaleString('en-IN')}</dd>
				</div>
				<div>
					<dt class="text-muted-foreground">Average bill</dt>
					<dd class="text-xl font-semibold">
						{graphs.averageBill === null ? '–' : wholeRupees(graphs.averageBill)}
					</dd>
				</div>
				<div>
					<dt class="text-muted-foreground">Gross margin</dt>
					<dd class="text-xl font-semibold">
						{wholeRupees(graphs.margin)}
						{#if graphs.marginRate !== null}
							<span class="text-sm font-normal text-muted-foreground">
								{formatPercent(graphs.marginRate)}
							</span>
						{/if}
					</dd>
				</div>
			</dl>
			<div class="min-w-0">
				{#if graphs.days.length > 1}
					<TrendChart
						label="Line chart of net sales per day"
						points={graphs.days.map((d) => ({
							date: d.date,
							value: d.sales,
							detail: plural(d.bills, 'bill')
						}))}
						format={formatRupees}
						formatTick={compactRupees}
						height={280}
					/>
				{:else}
					<EmptyState text="The line appears after two finished days of sales." />
				{/if}
			</div>
		</Card.Content>
	</Card.Root>

	<Card.Root class="lg:col-span-4">
		<Card.Header>
			<Card.Title><h2>Bills with an error</h2></Card.Title>
			<Card.Description>
				Voided or returned, by day of sale.
				{#if badDays}{plural(badDays, 'day')} outside the control limits, marked in red.{/if}
			</Card.Description>
			{@render more(`/quality/control-chart?${query}`, 'Control chart')}
		</Card.Header>
		<Card.Content class="flex flex-col gap-2">
			{#if graphs.errors.points.length > 1 && graphs.errors.centre !== null}
				<TrendChart
					label="Line chart of the share of bills with an error per day"
					points={graphs.errors.points.map((p) => ({
						date: p.date,
						value: p.rate * 100,
						detail: `${p.errors} of ${plural(p.bills, 'bill')}`,
						flagged: p.outOfControl
					}))}
					format={formatPercent}
					formatTick={percentTick}
					reference={{
						value: graphs.errors.centre * 100,
						label: `Average ${formatPercent(graphs.errors.centre * 100)}`
					}}
				/>
			{:else}
				<EmptyState text="The line appears after two days of sales." />
			{/if}
		</Card.Content>
	</Card.Root>

	<Card.Root class="lg:col-span-2">
		<Card.Header>
			<Card.Title><h2>Quality issues</h2></Card.Title>
			<Card.Description>Most frequent first</Card.Description>
			{@render more(`/quality/pareto?${query}`, 'Pareto chart')}
		</Card.Header>
		<Card.Content>
			{#if graphs.issues.length}
				<BarList
					bars={graphs.issues.map((i) => ({
						label: categoryLabels[i.category],
						value: i.count,
						text: String(i.count),
						href: `/quality/issues?category=${i.category}&${query}`
					}))}
				/>
			{:else}
				<EmptyState text="No quality issues in this period." />
			{/if}
		</Card.Content>
	</Card.Root>

	<Card.Root class="lg:col-span-2">
		<Card.Header>
			<Card.Title><h2>Sales by category</h2></Card.Title>
			<Card.Description>After returns, GST included</Card.Description>
		</Card.Header>
		<Card.Content>
			{#if graphs.categories.length}
				<BarList
					bars={graphs.categories.map((c) => ({
						label: c.name,
						value: c.sales,
						text: wholeRupees(c.sales)
					}))}
				/>
			{:else}
				<EmptyState text="No sales in this period." />
			{/if}
		</Card.Content>
	</Card.Root>

	<Card.Root class="lg:col-span-2">
		<Card.Header>
			<Card.Title><h2>How customers pay</h2></Card.Title>
			<Card.Description>Share of bills, without voided ones</Card.Description>
		</Card.Header>
		<Card.Content>
			{#if graphs.bills}
				<PaymentMix methods={graphs.methods} />
			{:else}
				<EmptyState text="No sales in this period." />
			{/if}
		</Card.Content>
	</Card.Root>

	<Card.Root class="lg:col-span-2">
		<Card.Header>
			<Card.Title><h2>Deliveries on time</h2></Card.Title>
			<Card.Description>
				The mark shows the {formatPercent(onTimeTarget, 0)} target.
				{#if lateSuppliers.length}Suppliers below it are red.{/if}
			</Card.Description>
			{@render more(`/quality/suppliers?${query}`, 'Scorecards')}
		</Card.Header>
		<Card.Content>
			{#if graphs.suppliers.length}
				<BarList
					max={100}
					target={onTimeTarget}
					bars={graphs.suppliers.map((s) => ({
						label: s.name,
						value: s.onTimeRate,
						text: formatPercent(s.onTimeRate, 0),
						flagged: s.onTimeRate < onTimeTarget
					}))}
				/>
			{:else}
				<EmptyState text="No deliveries were due in this period." />
			{/if}
		</Card.Content>
	</Card.Root>
</div>
