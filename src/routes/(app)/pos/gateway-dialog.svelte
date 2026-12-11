<script lang="ts">
	import { onMount } from 'svelte';
	import FormMessage from '#lib/components/form-message.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Dialog from '#lib/components/ui/dialog/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Spinner } from '#lib/components/ui/spinner/index.ts';
	import { formatRupees } from '#lib/money.ts';
	import { randomId } from '#lib/random-id.ts';
	import { paymentLabels } from '#lib/payments.ts';
	import PinField from '#lib/components/pin-field.svelte';
	import type { PayDialogProps } from './till.ts';
	import UpiQr from './upi-qr.svelte';

	let { method, total, storeName, needsPin, pay, onclose }: PayDialogProps = $props();

	/**
	 * `check`: the server has not cleared the cart for payment yet.
	 * `gateway`: the customer is paying. `unclear`: paid, but no answer from the server.
	 * The dialog then stays open, because it holds the reference of that payment.
	 */
	let stage = $state<'check' | 'gateway' | 'unclear'>('check');
	let pin = $state('');
	let busy = $state(false);
	let message = $state<string>();
	let content = $state<HTMLElement | null>(null);

	/** One reference per payment attempt, as a real gateway would give. */
	let reference = newReference();
	function newReference() {
		return `DEMO-${randomId()}`;
	}

	onMount(() => {
		if (!needsPin) void check();
	});

	async function send(step: Parameters<typeof pay>[0]) {
		busy = true;
		const reply = await pay(
			step,
			{ method: method === 'card' ? 'card' : 'upi', gatewayReference: reference },
			pin
		);
		busy = false;
		message = reply.message;
		return reply;
	}

	async function check(event?: SubmitEvent) {
		event?.preventDefault();
		if (busy) return;
		const reply = await send('check');
		if (!reply.message) {
			stage = 'gateway';
			content?.focus();
		}
	}

	async function succeed() {
		if (busy) return;
		const reply = await send('complete');
		if (reply.unclear) {
			stage = 'unclear';
			message = `The ${paymentLabels[method]} payment of ${formatRupees(total)} is unconfirmed: the server did not answer. Do not take another payment. The cart is kept, so try again until the server answers.`;
		} else if (reply.message) {
			// Refused and reversed, so the next attempt is a new payment.
			reference = newReference();
			stage = 'check';
		}
	}

	async function fail(step: 'failed' | 'timed_out') {
		if (busy) return;
		const reply = await send(step);
		if (reply.message) return;
		reference = newReference();
		message = `${step === 'failed' ? 'The payment failed.' : 'The payment timed out.'} No bill was made and the cart is unchanged. Try again or close this to use another method.`;
	}
</script>

<Dialog.Root bind:open={() => true, () => busy || stage === 'unclear' || onclose()}>
	<Dialog.Content
		bind:ref={content}
		showCloseButton={stage !== 'unclear'}
		onOpenAutoFocus={(event: Event) => {
			// Focus no outcome button, so a stray Enter cannot choose one.
			if (needsPin) return;
			event.preventDefault();
			content?.focus();
		}}
	>
		<Dialog.Header>
			<Dialog.Title>
				{paymentLabels[method]} payment <Badge variant="outline">Demo gateway</Badge>
			</Dialog.Title>
			<Dialog.Description>
				{#if method === 'upi'}
					Demo only: do not confirm in a UPI app, or real money is sent.
				{:else}
					No real money moves.
				{/if}
				{#if stage === 'gateway'}Choose how the gateway should answer.{/if}
			</Dialog.Description>
		</Dialog.Header>
		{#if method === 'upi' && stage === 'gateway'}
			<UpiQr {total} {storeName} />
		{:else}
			<p class="text-center text-3xl font-semibold tabular-nums">{formatRupees(total)}</p>
		{/if}
		<FormMessage {message} />
		{#if stage === 'gateway'}
			<div class="grid grid-cols-2 gap-2">
				<Button size="lg" class="col-span-2" disabled={busy} onclick={succeed}>
					Payment succeeds
				</Button>
				<Button variant="outline" disabled={busy} onclick={() => fail('failed')}>
					Payment fails
				</Button>
				<Button variant="outline" disabled={busy} onclick={() => fail('timed_out')}>
					Payment times out
				</Button>
			</div>
		{:else if stage === 'unclear'}
			<Button size="lg" disabled={busy} onclick={succeed}>Try again</Button>
		{:else if needsPin}
			<form onsubmit={check} novalidate>
				<Field.FieldGroup>
					<PinField bind:value={pin} />
					<Button type="submit" size="lg" disabled={busy}>Approve discount and continue</Button>
				</Field.FieldGroup>
			</form>
		{:else if busy}
			<Spinner class="mx-auto" />
		{:else}
			<Button variant="outline" onclick={() => check()}>Check again</Button>
		{/if}
	</Dialog.Content>
</Dialog.Root>
