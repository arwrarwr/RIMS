<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Empty from '#lib/components/ui/empty/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatPrice, formatQuantity } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<PageHeader title="Product lookup" description="Check the price and stock of a product" />

<search>
	<form class="flex max-w-xl gap-2" data-sveltekit-keepfocus>
		<Input
			name="q"
			type="search"
			aria-label="Name, SKU or barcode"
			placeholder="Name, SKU or barcode"
			value={data.query}
			onfocus={(event: FocusEvent & { currentTarget: HTMLInputElement }) =>
				event.currentTarget.select()}
			autocomplete="off"
			autofocus
		/>
		<Button type="submit">Search</Button>
	</form>
</search>

{#if data.products.length}
	<Card.Root>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Product</Table.Head>
						<Table.Head>SKU</Table.Head>
						<Table.Head>Barcode</Table.Head>
						<Table.Head class="text-right">Price</Table.Head>
						<Table.Head class="text-right">Available</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.products as product (product.id)}
						<Table.Row>
							<Table.Cell class="font-medium">
								{product.name}
								{#if product.brand}
									<span class="text-muted-foreground">{product.brand}</span>
								{/if}
							</Table.Cell>
							<Table.Cell>{product.sku}</Table.Cell>
							<Table.Cell>{product.barcode}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatPrice(product.price, product.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{#if !product.active}
									<Badge variant="destructive">Not for sale</Badge>
								{:else if product.available}
									{formatQuantity(product.available, product.unit)}
								{:else}
									<Badge variant="destructive">Out of stock</Badge>
								{/if}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
{:else if data.query}
	<Empty.Root>
		<Empty.Header>
			<Empty.Title>No product found</Empty.Title>
			<Empty.Description>Nothing matches "{data.query}".</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/if}
