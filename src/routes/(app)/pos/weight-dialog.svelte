<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Dialog from '#lib/components/ui/dialog/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import {
		formatPrice,
		formatQuantity,
		formatRupees,
		lineAmount,
		parseQuantity
	} from '#lib/money.ts';
	import type { TillProduct } from '#lib/server/domain/sales.ts';

	let {
		product,
		available,
		onadd,
		onclose
	}: {
		product: TillProduct;
		/** Grams not yet in the cart. */
		available: number;
		onadd: (grams: number) => void;
		onclose: () => void;
	} = $props();

	let weight = $state('');
	let submitted = $state(false);
	const grams = $derived(parseQuantity(weight, 'weight'));
	const problem = $derived.by(() => {
		if (!grams) return 'Enter the weight in kilograms, such as 1.250.';
		if (grams > available) return `Only ${formatQuantity(available, 'weight')} left to sell.`;
		return undefined;
	});

	function submit(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (grams && !problem) onadd(grams);
	}
</script>

<Dialog.Root open onOpenChange={onclose}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>{product.name}</Dialog.Title>
			<Dialog.Description>
				{formatPrice(product.price, 'weight')}, {formatQuantity(available, 'weight')} available
			</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={submit} novalidate>
			<Field.FieldGroup>
				<Field.Field data-invalid={submitted && !!problem}>
					<Field.FieldLabel for="weight">Weight in kg</Field.FieldLabel>
					<Input
						id="weight"
						inputmode="decimal"
						autocomplete="off"
						placeholder="1.250"
						aria-invalid={submitted && !!problem}
						bind:value={weight}
					/>
					{#if submitted && problem}<Field.FieldError>{problem}</Field.FieldError>{/if}
				</Field.Field>
				<p class="text-lg font-semibold tabular-nums">
					{formatRupees(lineAmount('weight', grams ?? 0, product.price))}
				</p>
				<Button type="submit">Add to bill</Button>
			</Field.FieldGroup>
		</form>
	</Dialog.Content>
</Dialog.Root>
