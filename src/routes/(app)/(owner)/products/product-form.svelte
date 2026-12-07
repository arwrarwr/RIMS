<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.ts';
	import { formatGst, quantityInput, rupeesInput } from '#lib/money.ts';
	import type { ProductInput } from '#lib/server/domain/catalogue.ts';
	import NewName from './new-name.svelte';

	interface Named {
		id: number;
		name: string;
	}
	let {
		product,
		categories,
		brands,
		gstRates
	}: { product?: ProductInput; categories: Named[]; brands: Named[]; gstRates: number[] } =
		$props();

	// Starting values only: adding a category reloads the page data and must not undo edits.
	const initial = untrack(() => product);
	let unit = $state(initial?.unit ?? 'piece');
	let categoryId = $state(String(initial?.categoryId ?? ''));
	let brandId = $state(String(initial?.brandId ?? ''));
</script>

<!-- @component Product details, for a new product or an existing one. -->
<div class="grid items-start gap-6 lg:grid-cols-3">
	<Card.Root class="lg:col-span-2">
		<Card.Content>
			<form method="POST" use:enhance>
				<Field.FieldGroup>
					<Field.Field>
						<Field.FieldLabel for="name">Name</Field.FieldLabel>
						<Input id="name" name="name" value={initial?.name} autocomplete="off" required />
					</Field.Field>
					<div class="grid gap-5 sm:grid-cols-2">
						<Field.Field>
							<Field.FieldLabel for="categoryId">Category</Field.FieldLabel>
							<NativeSelect id="categoryId" name="categoryId" bind:value={categoryId} required>
								<NativeSelectOption value="">Choose a category</NativeSelectOption>
								{#each categories as category (category.id)}
									<NativeSelectOption value={String(category.id)}>
										{category.name}
									</NativeSelectOption>
								{/each}
							</NativeSelect>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="brandId">Brand</Field.FieldLabel>
							<NativeSelect id="brandId" name="brandId" bind:value={brandId}>
								<NativeSelectOption value="">No brand</NativeSelectOption>
								{#each brands as brand (brand.id)}
									<NativeSelectOption value={String(brand.id)}>{brand.name}</NativeSelectOption>
								{/each}
							</NativeSelect>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="sku">SKU</Field.FieldLabel>
							<Input id="sku" name="sku" value={initial?.sku} autocomplete="off" required />
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="barcode">Barcode (optional)</Field.FieldLabel>
							<!-- A scanner ends with Enter, which would submit the unfinished form. -->
							<Input
								id="barcode"
								name="barcode"
								value={initial?.barcode}
								autocomplete="off"
								onkeydown={(event: KeyboardEvent) => {
									if (event.key === 'Enter') event.preventDefault();
								}}
							/>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="hsn">HSN code</Field.FieldLabel>
							<Input id="hsn" name="hsn" value={initial?.hsn} inputmode="numeric" required />
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="gstRate">GST rate</Field.FieldLabel>
							<NativeSelect
								id="gstRate"
								name="gstRate"
								value={String(initial?.gstRate ?? '')}
								required
							>
								<NativeSelectOption value="">Choose a rate</NativeSelectOption>
								{#each gstRates as rate (rate)}
									<NativeSelectOption value={String(rate)}>{formatGst(rate)}</NativeSelectOption>
								{/each}
							</NativeSelect>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="unit">Sold</Field.FieldLabel>
							<NativeSelect id="unit" name="unit" bind:value={unit}>
								<NativeSelectOption value="piece">Per piece</NativeSelectOption>
								<NativeSelectOption value="weight">By weight</NativeSelectOption>
							</NativeSelect>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="price">
								Selling price per {unit === 'weight' ? 'kg' : 'piece'}, with GST (₹)
							</Field.FieldLabel>
							<Input
								id="price"
								name="price"
								value={initial && rupeesInput(initial.price)}
								inputmode="decimal"
								autocomplete="off"
								required
							/>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="reorderLevel">
								Reorder level ({unit === 'weight' ? 'kg' : 'pieces'})
							</Field.FieldLabel>
							<Input
								id="reorderLevel"
								name="reorderLevel"
								value={initial ? quantityInput(initial.reorderLevel, initial.unit) : '0'}
								inputmode="decimal"
								autocomplete="off"
								required
							/>
						</Field.Field>
						{#if product}
							<Field.Field>
								<Field.FieldLabel for="reason">Reason for a price or GST change</Field.FieldLabel>
								<Input id="reason" name="reason" autocomplete="off" />
								<Field.FieldDescription>Kept in the audit log.</Field.FieldDescription>
							</Field.Field>
						{/if}
					</div>
					<div class="flex gap-2">
						<Button type="submit">Save product</Button>
						<Button href="/products" variant="outline">Back</Button>
					</div>
				</Field.FieldGroup>
			</form>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header><Card.Title><h2>Missing from the list?</h2></Card.Title></Card.Header>
		<Card.Content class="flex flex-col gap-5">
			<NewName
				label="New category"
				action="/products?/createCategory"
				oncreated={(id) => (categoryId = String(id))}
			/>
			<NewName
				label="New brand"
				action="/products?/createBrand"
				oncreated={(id) => (brandId = String(id))}
			/>
		</Card.Content>
	</Card.Root>
</div>
