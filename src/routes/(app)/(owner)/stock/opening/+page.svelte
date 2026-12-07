<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { unitLabel } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let productId = $derived(
		data.products.some((p) => String(p.id) === data.chosen) ? data.chosen : ''
	);
	const unit = $derived(
		unitLabel(data.products.find((p) => String(p.id) === productId)?.unit ?? 'piece')
	);
	let noExpiry = $state(false);
</script>

<PageHeader
	title="Opening stock"
	description="Goods already on the shelf when you start using the system. Receive new deliveries through a purchase order."
>
	<Button href="/stock" variant="outline">Back to stock</Button>
</PageHeader>
<FormMessage {form} />

<Card.Root class="max-w-xl">
	<Card.Header>
		<Card.Title><h2>Add a batch</h2></Card.Title>
		<Card.Description>Add each expiry date as its own batch.</Card.Description>
	</Card.Header>
	<Card.Content>
		<form method="POST" use:enhance={toastSuccess}>
			<Field.FieldGroup>
				<Field.Field>
					<Field.FieldLabel for="productId">Product</Field.FieldLabel>
					<NativeSelect.Root
						id="productId"
						name="productId"
						class="w-full"
						bind:value={productId}
						required
					>
						<NativeSelect.Option value="">Choose a product</NativeSelect.Option>
						{#each data.products as product (product.id)}
							<NativeSelect.Option value={String(product.id)}>
								{product.name} ({product.sku})
							</NativeSelect.Option>
						{/each}
					</NativeSelect.Root>
				</Field.Field>
				<div class="grid gap-5 sm:grid-cols-2">
					<Field.Field>
						<Field.FieldLabel for="quantity">
							Quantity ({unit})
						</Field.FieldLabel>
						<Input id="quantity" name="quantity" inputmode="decimal" autocomplete="off" required />
					</Field.Field>
					<Field.Field>
						<Field.FieldLabel for="cost">
							Cost price (₹ per {unit})
						</Field.FieldLabel>
						<Input id="cost" name="cost" inputmode="decimal" autocomplete="off" required />
					</Field.Field>
					<Field.Field>
						<Field.FieldLabel for="batchNumber">Batch number (optional)</Field.FieldLabel>
						<Input id="batchNumber" name="batchNumber" autocomplete="off" />
					</Field.Field>
					<div class="flex flex-col gap-2">
						<Field.Field>
							<Field.FieldLabel for="expiryDate">Expiry date</Field.FieldLabel>
							<Input
								id="expiryDate"
								name="expiryDate"
								type="date"
								min={data.today}
								disabled={noExpiry}
								required
							/>
						</Field.Field>
						<Field.Field orientation="horizontal">
							<Checkbox id="noExpiry" name="noExpiry" bind:checked={noExpiry} />
							<Field.FieldLabel for="noExpiry">No expiry</Field.FieldLabel>
						</Field.Field>
					</div>
				</div>
				<Button type="submit">Add opening stock</Button>
			</Field.FieldGroup>
		</form>
	</Card.Content>
</Card.Root>
