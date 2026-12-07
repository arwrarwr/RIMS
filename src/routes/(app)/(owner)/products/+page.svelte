<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Empty from '#lib/components/ui/empty/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { formatGst, formatPrice, formatQuantity } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const message = $derived(form && 'message' in form ? form.message : undefined);
</script>

<PageHeader title="Products" description="Everything the store sells">
	<Button href="/products/new">New product</Button>
</PageHeader>
<FormMessage {message} />

<search>
	<form class="flex flex-wrap gap-2">
		<Input
			name="q"
			type="search"
			class="w-64"
			aria-label="Name, brand, SKU or barcode"
			placeholder="Name, brand, SKU or barcode"
			value={data.filter.query}
		/>
		<NativeSelect name="category" aria-label="Category" value={data.filter.category}>
			<NativeSelectOption value="">All categories</NativeSelectOption>
			{#each data.categories as category (category.id)}
				<NativeSelectOption value={String(category.id)}>{category.name}</NativeSelectOption>
			{/each}
		</NativeSelect>
		<NativeSelect name="status" aria-label="Status" value={data.filter.status}>
			<NativeSelectOption value="">Active and inactive</NativeSelectOption>
			<NativeSelectOption value="active">Active</NativeSelectOption>
			<NativeSelectOption value="inactive">Inactive</NativeSelectOption>
		</NativeSelect>
		<Button type="submit" variant="outline">Filter</Button>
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
						<Table.Head>Category</Table.Head>
						<Table.Head class="text-right">GST</Table.Head>
						<Table.Head class="text-right">Price</Table.Head>
						<Table.Head class="text-right">Available</Table.Head>
						<Table.Head>Status</Table.Head>
						<Table.Head><span class="sr-only">Actions</span></Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.products as product (product.id)}
						<Table.Row>
							<Table.Cell class="font-medium">
								<a class="underline-offset-4 hover:underline" href="/products/{product.id}">
									{product.name}
								</a>
								{#if product.brand}
									<span class="text-muted-foreground">{product.brand}</span>
								{/if}
							</Table.Cell>
							<Table.Cell>{product.sku}</Table.Cell>
							<Table.Cell>{product.category}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{formatGst(product.gstRate)}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatPrice(product.price, product.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(product.available, product.unit)}
							</Table.Cell>
							<Table.Cell>
								<Badge variant={product.active ? 'secondary' : 'outline'}>
									{product.active ? 'Active' : 'Inactive'}
								</Badge>
							</Table.Cell>
							<Table.Cell class="text-right">
								<form method="POST" action="?/setActive" use:enhance={toastSuccess}>
									<input type="hidden" name="productId" value={product.id} />
									<input type="hidden" name="active" value={String(!product.active)} />
									<Button
										type="submit"
										variant="outline"
										size="sm"
										aria-label="{product.active ? 'Deactivate' : 'Activate'} {product.name}"
									>
										{product.active ? 'Deactivate' : 'Activate'}
									</Button>
								</form>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
{:else}
	<Empty.Root>
		<Empty.Header>
			<Empty.Title>No products</Empty.Title>
			<Empty.Description>Add a product or change the filter.</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/if}
