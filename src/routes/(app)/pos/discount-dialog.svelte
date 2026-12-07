<script lang="ts">
	import { untrack } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Dialog from '#lib/components/ui/dialog/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { formatRupees, parseRupees, rupeesInput } from '#lib/money.ts';
	import { grossAmount, type TillLine } from './till.ts';

	let {
		line,
		onapply,
		onclose
	}: {
		line: TillLine;
		onapply: (discount: number, reason: string) => void;
		onclose: () => void;
	} = $props();

	const gross = $derived(grossAmount(line));
	let amount = $state(untrack(() => (line.discount ? rupeesInput(line.discount) : '')));
	let reason = $state(untrack(() => line.discountReason));
	let problem = $state('');

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const discount = parseRupees(amount);
		if (!discount) problem = 'Enter the discount in rupees.';
		else if (discount > gross) problem = `The discount cannot be more than ${formatRupees(gross)}.`;
		else if (!reason.trim()) problem = 'Enter a reason.';
		else onapply(discount, reason.trim());
	}
</script>

<Dialog.Root open onOpenChange={onclose}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Discount on {line.product.name}</Dialog.Title>
			<Dialog.Description>
				Line amount {formatRupees(gross)}. The Owner approves it with the PIN at payment.
			</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={submit} novalidate>
			<Field.FieldGroup>
				<Field.Field>
					<Field.FieldLabel for="discount">Discount in ₹</Field.FieldLabel>
					<Input id="discount" inputmode="decimal" autocomplete="off" bind:value={amount} />
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="discount-reason">Reason</Field.FieldLabel>
					<Input id="discount-reason" autocomplete="off" bind:value={reason} />
				</Field.Field>
				{#if problem}<Field.FieldError>{problem}</Field.FieldError>{/if}
				<div class="flex justify-end gap-2">
					{#if line.discount}
						<Button variant="outline" onclick={() => onapply(0, '')}>Remove discount</Button>
					{/if}
					<Button type="submit">Apply</Button>
				</div>
			</Field.FieldGroup>
		</form>
	</Dialog.Content>
</Dialog.Root>
