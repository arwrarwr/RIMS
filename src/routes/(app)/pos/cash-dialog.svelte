<script lang="ts">
	import FormMessage from '#lib/components/form-message.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Dialog from '#lib/components/ui/dialog/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { formatRupees, parseRupees, rupeesInput } from '#lib/money.ts';
	import PinField from '#lib/components/pin-field.svelte';
	import type { PayDialogProps } from './till.ts';

	let { total, needsPin, pay, onclose }: PayDialogProps = $props();

	let tendered = $state('');
	let pin = $state('');
	let busy = $state(false);
	let message = $state<string>();
	const received = $derived(parseRupees(tendered));
	const change = $derived(received === null ? null : received - total);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		if (received === null) {
			message = 'Enter the cash received.';
			return;
		}
		if (received < total) {
			message = 'The cash received is less than the total.';
			return;
		}
		busy = true;
		const reply = await pay('complete', { method: 'cash', tendered: received }, pin);
		busy = false;
		message = reply.message;
	}
</script>

<Dialog.Root bind:open={() => true, () => busy || onclose()}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Cash payment</Dialog.Title>
			<Dialog.Description>Total {formatRupees(total)}</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={submit} novalidate>
			<Field.FieldGroup>
				<FormMessage {message} />
				<Field.Field>
					<Field.FieldLabel for="tendered">Cash received in ₹</Field.FieldLabel>
					<div class="flex gap-2">
						<Input id="tendered" inputmode="decimal" autocomplete="off" bind:value={tendered} />
						<Button variant="outline" onclick={() => (tendered = rupeesInput(total))}>Exact</Button>
					</div>
				</Field.Field>
				{#if needsPin}<PinField bind:value={pin} />{/if}
				<p class="flex items-baseline justify-between" aria-live="polite">
					<span>Change due</span>
					<span class="text-2xl font-semibold tabular-nums">
						{change !== null && change >= 0 ? formatRupees(change) : '–'}
					</span>
				</p>
				<Button type="submit" size="lg" disabled={busy}>Complete sale</Button>
			</Field.FieldGroup>
		</form>
	</Dialog.Content>
</Dialog.Root>
