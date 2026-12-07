<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import {
		formatRupees,
		lineAmount,
		parseQuantity,
		parseRupees,
		quantityInput,
		rupeesInput,
		type Unit
	} from '#lib/money.ts';

	let {
		order,
		choices,
		back,
		form
	}: {
		order?: {
			supplierId: number;
			expectedDate: string;
			notes: string;
			lines: { productId: number; unit: Unit; quantity: number; cost: number }[];
		};
		choices: {
			today: string;
			suppliers: { id: number; name: string }[];
			products: { id: number; name: string; sku: string; unit: Unit }[];
		};
		back: string;
		form: { message: string; duplicate?: boolean } | null;
	} = $props();

	let nextKey = 0;
	const emptyRow = () => ({ key: nextKey++, productId: '', quantity: '', cost: '' });
	let rows = $state(
		untrack(() => order)?.lines.map((line) => ({
			key: nextKey++,
			productId: String(line.productId),
			quantity: quantityInput(line.quantity, line.unit),
			cost: rupeesInput(line.cost)
		})) ?? [emptyRow()]
	);
	let saving = $state(false);

	const units = $derived(new Map(choices.products.map((p) => [String(p.id), p.unit])));
	const amounts = $derived(
		rows.map((row) => {
			const unit = units.get(row.productId) ?? 'piece';
			return lineAmount(unit, parseQuantity(row.quantity, unit) ?? 0, parseRupees(row.cost) ?? 0);
		})
	);
	const total = $derived(amounts.reduce((sum, amount) => sum + amount, 0));
</script>

<!-- @component Purchase order details, for a new order or a draft. -->
<form
	method="POST"
	use:enhance={() => {
		saving = true;
		return async ({ update }) => {
			await update();
			saving = false;
		};
	}}
>
	<Card.Root>
		<Card.Content>
			<Field.FieldGroup>
				<div class="grid gap-5 sm:grid-cols-2">
					<Field.Field>
						<Field.FieldLabel for="supplierId">Supplier</Field.FieldLabel>
						<NativeSelect
							id="supplierId"
							name="supplierId"
							value={String(order?.supplierId ?? '')}
							required
						>
							<NativeSelectOption value="">Choose a supplier</NativeSelectOption>
							{#each choices.suppliers as supplier (supplier.id)}
								<NativeSelectOption value={String(supplier.id)}>{supplier.name}</NativeSelectOption>
							{/each}
						</NativeSelect>
					</Field.Field>
					<Field.Field>
						<Field.FieldLabel for="expectedDate">Expected delivery date</Field.FieldLabel>
						<Input
							id="expectedDate"
							name="expectedDate"
							type="date"
							min={choices.today}
							value={order?.expectedDate}
							required
						/>
					</Field.Field>
				</div>

				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>Product</Table.Head>
							<Table.Head>Quantity</Table.Head>
							<Table.Head>Cost before GST (₹)</Table.Head>
							<Table.Head class="text-right">Amount</Table.Head>
							<Table.Head><span class="sr-only">Actions</span></Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each rows as row, index (row.key)}
							{@const unit = units.get(row.productId)}
							<Table.Row>
								<Table.Cell>
									<input type="hidden" name="row" value={row.key} />
									<NativeSelect
										name="product-{row.key}"
										class="w-full min-w-48"
										aria-label="Product {index + 1}"
										bind:value={row.productId}
										required
									>
										<NativeSelectOption value="">Choose a product</NativeSelectOption>
										{#each choices.products as product (product.id)}
											<NativeSelectOption value={String(product.id)}>
												{product.name} ({product.sku})
											</NativeSelectOption>
										{/each}
									</NativeSelect>
								</Table.Cell>
								<Table.Cell>
									<div class="flex items-center gap-2">
										<Input
											name="quantity-{row.key}"
											class="w-24"
											aria-label="Quantity {index + 1}"
											bind:value={row.quantity}
											inputmode="decimal"
											autocomplete="off"
											required
										/>
										<span class="w-6 text-muted-foreground">
											{unit === 'weight' ? 'kg' : unit && 'pc'}
										</span>
									</div>
								</Table.Cell>
								<Table.Cell>
									<div class="flex items-center gap-2">
										<Input
											name="cost-{row.key}"
											class="w-28"
											aria-label="Cost {index + 1}"
											bind:value={row.cost}
											inputmode="decimal"
											autocomplete="off"
											required
										/>
										<span class="w-12 text-muted-foreground">
											{unit === 'weight' ? 'per kg' : unit && 'per pc'}
										</span>
									</div>
								</Table.Cell>
								<Table.Cell class="text-right tabular-nums">
									{formatRupees(amounts[index])}
								</Table.Cell>
								<Table.Cell class="text-right">
									<Button
										variant="ghost"
										size="sm"
										aria-label="Remove product {index + 1}"
										disabled={rows.length === 1}
										onclick={() => rows.splice(index, 1)}
									>
										Remove
									</Button>
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
					<Table.Footer>
						<Table.Row>
							<Table.Cell colspan={3}>Total before GST</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{formatRupees(total)}</Table.Cell>
							<Table.Cell></Table.Cell>
						</Table.Row>
					</Table.Footer>
				</Table.Root>
				<div>
					<Button variant="outline" onclick={() => rows.push(emptyRow())}>Add product</Button>
				</div>

				<Field.Field>
					<Field.FieldLabel for="notes">Notes for the supplier</Field.FieldLabel>
					<Textarea id="notes" name="notes" value={order?.notes} />
				</Field.Field>

				<FormMessage message={form?.message} />
				<div class="flex gap-2">
					<Button type="submit" disabled={saving}>Save draft</Button>
					{#if form?.duplicate}
						<Button
							type="submit"
							variant="destructive"
							name="allowDuplicate"
							value="true"
							disabled={saving}
						>
							Order again anyway
						</Button>
					{/if}
					<Button href={back} variant="outline">Back</Button>
				</div>
			</Field.FieldGroup>
		</Card.Content>
	</Card.Root>
</form>
