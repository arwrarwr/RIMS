<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Empty from '#lib/components/ui/empty/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatQuantity } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<PageHeader title="Stock" description="What is on the shelf now">
	<Button href="/stock/opening">Add opening stock</Button>
</PageHeader>

<form method="GET" role="search" class="flex max-w-md gap-2">
	<Input
		name="q"
		type="search"
		value={data.search}
		placeholder="Name, SKU or barcode"
		aria-label="Search products"
	/>
	<Button type="submit" variant="outline">Search</Button>
</form>

<Card.Root>
	<Card.Content>
		{#if data.products.length === 0}
			<Empty.Root>
				<Empty.Header>
					<Empty.Title>No products found</Empty.Title>
					<Empty.Description>
						{data.search ? 'Try another search.' : 'Add products before adding stock.'}
					</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{:else}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Product</Table.Head>
						<Table.Head>SKU</Table.Head>
						<Table.Head>Category</Table.Head>
						<Table.Head class="text-right">Saleable</Table.Head>
						<Table.Head class="text-right">Expired</Table.Head>
						<Table.Head class="text-right">Reorder level</Table.Head>
						<Table.Head>Status</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.products as product (product.id)}
						<Table.Row>
							<Table.Cell class="font-medium">
								<a href="/stock/{product.id}" class="underline-offset-4 hover:underline">
									{product.name}
								</a>
							</Table.Cell>
							<Table.Cell>{product.sku}</Table.Cell>
							<Table.Cell>{product.category}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(product.saleable, product.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{product.expired ? formatQuantity(product.expired, product.unit) : '–'}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(product.reorderLevel, product.unit)}
							</Table.Cell>
							<Table.Cell>
								<div class="flex gap-1">
									{#if !product.active}
										<Badge variant="outline">Inactive</Badge>
									{:else if product.saleable === 0}
										<Badge variant="destructive">Out of stock</Badge>
									{:else if product.saleable <= product.reorderLevel}
										<Badge variant="secondary">Low</Badge>
									{/if}
									{#if product.expired}<Badge variant="destructive">Expired stock</Badge>{/if}
								</div>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		{/if}
	</Card.Content>
</Card.Root>
