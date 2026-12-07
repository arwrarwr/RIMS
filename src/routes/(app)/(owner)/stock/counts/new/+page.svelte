<script lang="ts">
	import { enhance } from '$app/forms';
	import EmptyState from '#lib/components/empty-state.svelte';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { unitLabel } from '#lib/money.ts';
	import { batchLabel } from '../../labels.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let category = $state('');
	let search = $state('');
	const categories = $derived([...new Set(data.batches.map((b) => b.category))].sort());

	/** Filtered rows are only hidden, so quantities typed in them are still submitted. */
	const isShown = (batch: (typeof data.batches)[number]) =>
		(!category || batch.category === category) &&
		`${batch.productName} ${batch.sku}`.toLowerCase().includes(search.trim().toLowerCase());

	/** Enter after a quantity must not save a half-finished count. */
	function ignoreEnter(event: KeyboardEvent) {
		if (event.key === 'Enter') event.preventDefault();
	}
</script>

<PageHeader
	title="New stock count"
	description="Count the shelf and type what you find. Batches left empty are not counted."
>
	<Button href={data.includeSoldOut ? '/stock/counts/new' : '?soldOut'} variant="outline">
		{data.includeSoldOut ? 'Hide sold-out batches' : 'Include sold-out batches'}
	</Button>
</PageHeader>
<FormMessage {form} />

<div class="flex flex-wrap gap-2">
	<NativeSelect.Root bind:value={category} aria-label="Category">
		<NativeSelect.Option value="">All categories</NativeSelect.Option>
		{#each categories as name (name)}
			<NativeSelect.Option value={name}>{name}</NativeSelect.Option>
		{/each}
	</NativeSelect.Root>
	<Input
		type="search"
		bind:value={search}
		placeholder="Product name or SKU"
		aria-label="Filter products"
		class="max-w-xs"
	/>
</div>

<form method="POST" use:enhance>
	<Card.Root>
		<Card.Content class="flex flex-col gap-6">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Product</Table.Head>
						<Table.Head>Batch</Table.Head>
						<Table.Head>Expiry</Table.Head>
						<Table.Head>Category</Table.Head>
						<Table.Head>Counted</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.batches as batch (batch.id)}
						{@const label = batchLabel(batch.id, batch.batchNumber)}
						<Table.Row hidden={!isShown(batch)}>
							<Table.Cell class="font-medium">{batch.productName}</Table.Cell>
							<Table.Cell>{label}</Table.Cell>
							<Table.Cell>
								{batch.expiryDate ? formatDate(batch.expiryDate) : 'No expiry'}
							</Table.Cell>
							<Table.Cell>{batch.category}</Table.Cell>
							<Table.Cell>
								<div class="flex items-center gap-2">
									<Input
										name="counted-{batch.id}"
										inputmode="decimal"
										autocomplete="off"
										class="w-28"
										aria-label="Counted quantity of {batch.productName}, batch {label}"
										onkeydown={ignoreEnter}
									/>
									<span class="text-muted-foreground">{unitLabel(batch.unit)}</span>
								</div>
							</Table.Cell>
						</Table.Row>
					{:else}
						<Table.Row>
							<Table.Cell colspan={5} class="whitespace-normal">
								<EmptyState text="There is no stock to count." />
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
			<Field.Field class="max-w-xl">
				<Field.FieldLabel for="notes">Notes (optional)</Field.FieldLabel>
				<Input id="notes" name="notes" autocomplete="off" onkeydown={ignoreEnter} />
			</Field.Field>
		</Card.Content>
		<Card.Footer>
			<Button type="submit">Save and review</Button>
		</Card.Footer>
	</Card.Root>
</form>
