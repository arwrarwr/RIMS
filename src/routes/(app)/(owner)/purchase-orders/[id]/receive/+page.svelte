<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { formatQuantity, parseQuantity, unitLabel } from '#lib/money.ts';
	import { randomId } from '#lib/random-id.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let nextKey = 0;
	const emptyRow = (lineId: number) => ({
		key: nextKey++,
		lineId,
		accepted: '',
		rejected: '',
		noExpiry: false
	});
	/** One row per batch. Each product starts with one. */
	let rows = $state(untrack(() => data.order.lines).map((line) => emptyRow(line.id)));
	let saving = $state(false);
	const requestKey = randomId();

	const lines = $derived(
		data.order.lines.map((line) => {
			const batches = rows.filter((row) => row.lineId === line.id);
			const delivered = batches
				.flatMap((row) => [row.accepted, row.rejected])
				.reduce((sum, typed) => sum + (parseQuantity(typed, line.unit) ?? 0), 0);
			const difference = delivered - line.outstanding;
			const size = formatQuantity(Math.abs(difference), line.unit);
			return {
				...line,
				batches,
				delivered,
				mismatch: difference > 0 ? `Excess ${size}` : difference < 0 ? `Short ${size}` : ''
			};
		})
	);
	const mismatches = $derived(lines.filter((line) => line.mismatch));
	const started = $derived(lines.some((line) => line.delivered));
</script>

<PageHeader
	title="Receive {data.order.poNumber}"
	description="Count what {data.order.supplier
		.name} delivered. Leave a product empty if it did not come."
/>

<form
	method="POST"
	class="flex flex-col gap-6"
	use:enhance={() => {
		saving = true;
		return async ({ update }) => {
			await update();
			saving = false;
		};
	}}
>
	<input type="hidden" name="requestKey" value={requestKey} />
	{#each lines as line (line.id)}
		<Card.Root>
			<Card.Header>
				<Card.Title>
					<h2 class="flex flex-wrap items-center gap-2">
						{line.name}
						{#if line.delivered}
							<Badge variant={line.mismatch ? 'destructive' : 'secondary'}>
								{line.mismatch || 'As ordered'}
							</Badge>
						{/if}
					</h2>
				</Card.Title>
				<Card.Description>
					Ordered {formatQuantity(line.quantity, line.unit)}, still due {formatQuantity(
						line.outstanding,
						line.unit
					)}
				</Card.Description>
			</Card.Header>
			<Card.Content class="flex flex-col gap-4">
				{#each line.batches as row, index (row.key)}
					{@const unit = unitLabel(line.unit)}
					<fieldset class="grid grid-cols-2 items-start gap-4 lg:grid-cols-5">
						<legend class="sr-only">{line.name}, batch {index + 1}</legend>
						<input type="hidden" name="row" value={row.key} />
						<input type="hidden" name="line-{row.key}" value={line.id} />
						<Field.Field>
							<Field.FieldLabel for="accepted-{row.key}">Accepted ({unit})</Field.FieldLabel>
							<Input
								id="accepted-{row.key}"
								name="accepted-{row.key}"
								bind:value={row.accepted}
								inputmode="decimal"
								autocomplete="off"
							/>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="batch-{row.key}">Batch number</Field.FieldLabel>
							<Input id="batch-{row.key}" name="batch-{row.key}" autocomplete="off" />
						</Field.Field>
						<div class="flex flex-col gap-2">
							<Field.Field>
								<Field.FieldLabel for="expiry-{row.key}">Expiry date</Field.FieldLabel>
								<Input
									id="expiry-{row.key}"
									name="expiry-{row.key}"
									type="date"
									min={data.today}
									disabled={row.noExpiry}
									required={Number(row.accepted) > 0}
								/>
							</Field.Field>
							<Field.Field orientation="horizontal">
								<Checkbox
									id="no-expiry-{row.key}"
									name="no-expiry-{row.key}"
									bind:checked={row.noExpiry}
								/>
								<Field.FieldLabel for="no-expiry-{row.key}">No expiry</Field.FieldLabel>
							</Field.Field>
						</div>
						<Field.Field>
							<Field.FieldLabel for="rejected-{row.key}">Rejected ({unit})</Field.FieldLabel>
							<Input
								id="rejected-{row.key}"
								name="rejected-{row.key}"
								bind:value={row.rejected}
								inputmode="decimal"
								autocomplete="off"
							/>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="reason-{row.key}">Reason for rejecting</Field.FieldLabel>
							<Input
								id="reason-{row.key}"
								name="reason-{row.key}"
								list="reject-reasons"
								autocomplete="off"
								required={Number(row.rejected) > 0}
							/>
						</Field.Field>
					</fieldset>
				{/each}
				<div>
					<Button
						variant="outline"
						size="sm"
						aria-label="Add another batch of {line.name}"
						onclick={() => rows.push(emptyRow(line.id))}
					>
						Add another batch
					</Button>
				</div>
			</Card.Content>
		</Card.Root>
	{/each}
	<datalist id="reject-reasons">
		{#each ['Damaged', 'Expired', 'Near expiry', 'Poor quality', 'Wrong item'] as reason (reason)}
			<option value={reason}></option>
		{/each}
	</datalist>

	<Field.Field>
		<Field.FieldLabel for="notes">Notes</Field.FieldLabel>
		<Input id="notes" name="notes" autocomplete="off" />
	</Field.Field>

	{#if started && mismatches.length}
		<Alert.Root variant="destructive">
			<Alert.Title>The delivery does not match the order</Alert.Title>
			<Alert.Description>
				<ul>
					{#each mismatches as line (line.id)}
						<li>{line.name}: {line.mismatch}</li>
					{/each}
				</ul>
			</Alert.Description>
		</Alert.Root>
	{/if}
	<FormMessage {form} />
	<div class="flex gap-2">
		<Button type="submit" disabled={saving}>Save goods receipt</Button>
		<Button href="/purchase-orders/{data.order.id}" variant="outline">Back</Button>
	</div>
</form>
