<script lang="ts">
	import EmptyState from '#lib/components/empty-state.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import PeriodFilter from '#lib/components/period-filter.svelte';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { formatQuantity, formatRupees } from '#lib/money.ts';
	import { formatPercent } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const report = $derived(data.report);
	const total = $derived(report.total);

	const marginShare = (margin: number, taxable: number) =>
		taxable > 0 ? formatPercent((margin * 100) / taxable) : 'No data';

	/** '2026-12-10' or '2026-12'. */
	const periodLabel = (period: string) =>
		period.length === 7 ? formatDate(`${period}-01`).replace(/^\d+ /, '') : formatDate(period);

	const figures = $derived([
		{ label: 'Net sales', value: formatRupees(total.sales - total.returns), note: 'Including GST' },
		{ label: 'Bills', value: total.bills.toLocaleString('en-IN'), note: 'Without voided bills' },
		{
			label: 'Gross margin',
			value: formatRupees(total.margin),
			note: `${marginShare(total.margin, total.taxable)} of taxable value`
		},
		{
			label: 'Stock value now',
			value: formatRupees(data.stock.total),
			note: `At cost, ${formatRupees(data.stock.expired)} of it expired`
		}
	]);
</script>

{#snippet money(value: number)}
	<Table.Cell class="text-right tabular-nums">{formatRupees(value)}</Table.Cell>
{/snippet}

{#snippet movers(title: string, description: string, products: typeof report.fastMovers)}
	<Card.Root class="break-inside-avoid">
		<Card.Header>
			<Card.Title><h2>{title}</h2></Card.Title>
			<Card.Description>{description}</Card.Description>
		</Card.Header>
		<Card.Content>
			{#if products.length}
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>Product</Table.Head>
							<Table.Head class="text-right">Sold</Table.Head>
							<Table.Head class="text-right">In stock</Table.Head>
							<Table.Head class="text-right">Stock at cost</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each products as product (product.id)}
							<Table.Row>
								<Table.Cell class="whitespace-normal">{product.name}</Table.Cell>
								<Table.Cell class="text-right tabular-nums">
									{formatQuantity(product.quantity, product.unit)}
								</Table.Cell>
								<Table.Cell class="text-right tabular-nums">
									{formatQuantity(product.stock, product.unit)}
								</Table.Cell>
								{@render money(product.stockValue)}
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			{:else}
				<EmptyState text="No products to show." />
			{/if}
		</Card.Content>
	</Card.Root>
{/snippet}

<PageHeader title="Reports" description="Sales, gross margin, movers and stock value" />
<PeriodFilter range={report.range}>
	<Field.Field class="w-auto">
		<Field.FieldLabel for="by">Show by</Field.FieldLabel>
		<NativeSelect.Root id="by" name="by" value={data.by}>
			<NativeSelect.Option value="day">Day</NativeSelect.Option>
			<NativeSelect.Option value="month">Whole months</NativeSelect.Option>
		</NativeSelect.Root>
	</Field.Field>
</PeriodFilter>

<dl class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
	{#each figures as figure (figure.label)}
		<Card.Root size="sm">
			<Card.Content class="flex flex-col gap-1">
				<dt class="text-muted-foreground">{figure.label}</dt>
				<dd class="text-2xl font-semibold">{figure.value}</dd>
				<dd class="text-muted-foreground">{figure.note}</dd>
			</Card.Content>
		</Card.Root>
	{/each}
</dl>

<Card.Root>
	<Card.Header>
		<Card.Title>
			<h2>{data.by === 'month' ? 'Monthly' : 'Daily'} sales and gross margin</h2>
		</Card.Title>
		<Card.Description>
			{formatDate(report.range.from)} to {formatDate(report.range.to)}. Gross margin is the taxable
			value minus the batch cost of the goods. Returns are subtracted when they happen, and give
			their cost back only if the goods can be sold again. Write-offs are not included.
		</Card.Description>
	</Card.Header>
	<Card.Content>
		{#if report.periods.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{data.by === 'month' ? 'Month' : 'Day'}</Table.Head>
						<Table.Head class="text-right">Bills</Table.Head>
						<Table.Head class="text-right">Sales</Table.Head>
						<Table.Head class="text-right">Returns</Table.Head>
						<Table.Head class="text-right">Net sales</Table.Head>
						<Table.Head class="text-right">Taxable value</Table.Head>
						<Table.Head class="text-right">Cost</Table.Head>
						<Table.Head class="text-right">Gross margin</Table.Head>
						<Table.Head class="text-right">Margin %</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each report.periods as row (row.period)}
						<Table.Row>
							<Table.Cell>{periodLabel(row.period)}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{row.bills}</Table.Cell>
							{@render money(row.sales)}
							{@render money(row.returns)}
							{@render money(row.sales - row.returns)}
							{@render money(row.taxable)}
							{@render money(row.cost)}
							{@render money(row.margin)}
							<Table.Cell class="text-right tabular-nums">
								{marginShare(row.margin, row.taxable)}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
				<Table.Footer>
					<Table.Row>
						<Table.Cell>Total</Table.Cell>
						<Table.Cell class="text-right tabular-nums">{total.bills}</Table.Cell>
						{@render money(total.sales)}
						{@render money(total.returns)}
						{@render money(total.sales - total.returns)}
						{@render money(total.taxable)}
						{@render money(total.cost)}
						{@render money(total.margin)}
						<Table.Cell class="text-right tabular-nums">
							{marginShare(total.margin, total.taxable)}
						</Table.Cell>
					</Table.Row>
				</Table.Footer>
			</Table.Root>
		{:else}
			<EmptyState text="No sales in this period." />
		{/if}
	</Card.Content>
</Card.Root>

<div class="grid items-start gap-6 xl:grid-cols-2">
	<Card.Root class="break-inside-avoid">
		<Card.Header>
			<Card.Title><h2>Sales by category</h2></Card.Title>
			<Card.Description>Net of returns, including GST</Card.Description>
		</Card.Header>
		<Card.Content>
			{#if report.categories.length}
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>Category</Table.Head>
							<Table.Head class="text-right">Net sales</Table.Head>
							<Table.Head class="text-right">Share</Table.Head>
							<Table.Head class="text-right">Gross margin</Table.Head>
							<Table.Head class="text-right">Margin %</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each report.categories as row (row.name)}
							<Table.Row>
								<Table.Cell>{row.name}</Table.Cell>
								{@render money(row.sales)}
								<Table.Cell class="text-right tabular-nums">
									{row.share === null ? 'No data' : formatPercent(row.share)}
								</Table.Cell>
								{@render money(row.margin)}
								<Table.Cell class="text-right tabular-nums">
									{marginShare(row.margin, row.taxable)}
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			{:else}
				<EmptyState text="No sales in this period." />
			{/if}
		</Card.Content>
	</Card.Root>

	<Card.Root class="break-inside-avoid">
		<Card.Header>
			<Card.Title><h2>Current stock value</h2></Card.Title>
			<Card.Description>
				At batch cost, today. Expired stock is still on the shelf.
			</Card.Description>
		</Card.Header>
		<Card.Content>
			{#if data.stock.categories.length}
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>Category</Table.Head>
							<Table.Head class="text-right">Value</Table.Head>
							<Table.Head class="text-right">Of which expired</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each data.stock.categories as row (row.name)}
							<Table.Row>
								<Table.Cell>{row.name}</Table.Cell>
								{@render money(row.value)}
								{@render money(row.expired)}
							</Table.Row>
						{/each}
					</Table.Body>
					<Table.Footer>
						<Table.Row>
							<Table.Cell>Total</Table.Cell>
							{@render money(data.stock.total)}
							{@render money(data.stock.expired)}
						</Table.Row>
					</Table.Footer>
				</Table.Root>
			{:else}
				<EmptyState text="No stock on hand." />
			{/if}
		</Card.Content>
	</Card.Root>

	{@render movers(
		'Fast movers',
		'Most sold in the period, in pieces or kilograms',
		report.fastMovers
	)}
	{@render movers('Slow movers', 'In stock now and least sold in the period', report.slowMovers)}
</div>
