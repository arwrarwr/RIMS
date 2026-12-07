<script lang="ts">
	import EmptyState from '#lib/components/empty-state.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { daysBetween, formatDate } from '#lib/dates.ts';
	import { formatQuantity } from '#lib/money.ts';
	import { batchLabel } from '../labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function relativeDay(date: string) {
		const days = daysBetween(data.today, date);
		if (days === 0) return 'today';
		const count = `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'}`;
		return days < 0 ? `${count} ago` : `in ${count}`;
	}
</script>

{#snippet batchTable(batches: PageProps['data']['expired'], empty: string)}
	<Table.Root>
		<Table.Header>
			<Table.Row>
				<Table.Head>Product</Table.Head>
				<Table.Head>Batch</Table.Head>
				<Table.Head>Expiry</Table.Head>
				<Table.Head class="text-right">Quantity</Table.Head>
				<Table.Head><span class="sr-only">Actions</span></Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each batches as batch (batch.id)}
				{@const label = batchLabel(batch.id, batch.batchNumber)}
				<Table.Row>
					<Table.Cell class="font-medium">
						<a href="/stock/{batch.productId}" class="underline-offset-4 hover:underline">
							{batch.productName}
						</a>
					</Table.Cell>
					<Table.Cell>{label}</Table.Cell>
					<Table.Cell>
						{formatDate(batch.expiryDate)}
						<span class="text-muted-foreground">({relativeDay(batch.expiryDate)})</span>
					</Table.Cell>
					<Table.Cell class="text-right tabular-nums">
						{formatQuantity(batch.quantity, batch.unit)}
					</Table.Cell>
					<Table.Cell class="text-right">
						<Button
							href="/stock/{batch.productId}?batch={batch.id}"
							variant="outline"
							size="sm"
							aria-label="Write off {batch.productName}, batch {label}"
						>
							Write off
						</Button>
					</Table.Cell>
				</Table.Row>
			{:else}
				<Table.Row>
					<Table.Cell colspan={5} class="whitespace-normal"><EmptyState text={empty} /></Table.Cell>
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
{/snippet}

<PageHeader title="Stock alerts" description="Stock to write off, clear or reorder" />

<Card.Root>
	<Card.Header>
		<Card.Title><h2>Expired, awaiting write-off ({data.expired.length})</h2></Card.Title>
		<Card.Description>Billing already refuses this stock. Take it off the shelf.</Card.Description>
	</Card.Header>
	<Card.Content>{@render batchTable(data.expired, 'No expired stock.')}</Card.Content>
</Card.Root>

<Card.Root>
	<Card.Header>
		<Card.Title><h2>Near expiry ({data.nearExpiry.length})</h2></Card.Title>
		<Card.Description>Expires within {data.days} days.</Card.Description>
		<Card.Action>
			<form method="GET">
				<Field.Field orientation="horizontal">
					<Field.FieldLabel for="days">Days ahead</Field.FieldLabel>
					<Input
						id="days"
						name="days"
						type="number"
						min={0}
						max={999}
						value={data.days}
						class="w-20"
						required
					/>
					<Button type="submit" variant="outline">Show</Button>
				</Field.Field>
			</form>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		{@render batchTable(data.nearExpiry, 'Nothing expires in this period.')}
	</Card.Content>
</Card.Root>

<Card.Root>
	<Card.Header>
		<Card.Title><h2>Low stock ({data.lowStock.length})</h2></Card.Title>
		<Card.Description>Saleable stock at or below the reorder level.</Card.Description>
	</Card.Header>
	<Card.Content>
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head>Product</Table.Head>
					<Table.Head>Category</Table.Head>
					<Table.Head class="text-right">Saleable</Table.Head>
					<Table.Head class="text-right">Reorder level</Table.Head>
					<Table.Head>Status</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each data.lowStock as product (product.id)}
					<Table.Row>
						<Table.Cell class="font-medium">
							<a href="/stock/{product.id}" class="underline-offset-4 hover:underline">
								{product.name}
							</a>
						</Table.Cell>
						<Table.Cell>{product.category}</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{formatQuantity(product.saleable, product.unit)}
						</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{formatQuantity(product.reorderLevel, product.unit)}
						</Table.Cell>
						<Table.Cell>
							{#if product.saleable === 0}
								<Badge variant="destructive">Out of stock</Badge>
							{:else}
								<Badge variant="secondary">Low</Badge>
							{/if}
						</Table.Cell>
					</Table.Row>
				{:else}
					<Table.Row>
						<Table.Cell colspan={5} class="whitespace-normal">
							<EmptyState text="Every product is above its reorder level." />
						</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</Card.Content>
</Card.Root>
