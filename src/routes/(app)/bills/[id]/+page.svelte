<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { enhance, type SubmitFunction } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import PinField from '#lib/components/pin-field.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate, formatDateTime } from '#lib/dates.ts';
	import { formatQuantity, formatRupees, parseQuantity, unitLabel } from '#lib/money.ts';
	import { randomId } from '#lib/random-id.ts';
	import { paymentLabels, refundFor, RETURN_DAYS } from '#lib/payments.ts';
	import Receipt from '../receipt.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let submitting = $state(false);
	/** One key per return, so a repeated request refunds once. */
	let requestKey = $state(randomId());
	const submit: SubmitFunction<{ success?: string }> = () => {
		submitting = true;
		return async ({ result, update }) => {
			await update();
			submitting = false;
			if (result.type !== 'success') return;
			requestKey = randomId();
			if (result.data?.success) toast.success(result.data.success);
		};
	};

	const bill = $derived(data.bill);
	const open = $derived(bill.lines.filter((l) => l.returnedQuantity < l.quantity));

	/** Typed quantities by field name, for the refund preview. */
	let typed = $state<Record<string, string>>({});
	const refund = $derived(
		open.reduce((total, line) => {
			const quantity = ['resellable', 'damaged']
				.map((condition) => parseQuantity(typed[`${condition}-${line.id}`] ?? '', line.unit) ?? 0)
				.reduce((a, b) => a + b);
			const left = line.quantity - line.returnedQuantity;
			return total + refundFor(line, line.returnedQuantity, Math.min(quantity, left));
		}, 0)
	);
	const soldLine = (saleLineId: number) => bill.lines.find((l) => l.id === saleLineId)!;
</script>

<PageHeader
	title="Bill {bill.invoiceNumber}"
	description="{formatDateTime(bill.createdAt)}, {formatRupees(bill.total)} by {paymentLabels[
		bill.payment.method
	]}"
>
	<Button variant="outline" href="/bills">All bills</Button>
	<Button onclick={() => window.print()}>Print receipt</Button>
</PageHeader>
<div class="print:hidden"><FormMessage {form} /></div>

<div class="grid items-start gap-6 xl:grid-cols-[auto_1fr] print:block">
	<div class="w-fit rounded-lg border bg-white p-4 print:border-0 print:p-0">
		<Receipt {bill} store={data.store} />
	</div>

	<div class="flex min-w-0 flex-col gap-6 print:hidden">
		{#if bill.status === 'voided' && bill.voidedAt}
			<Card.Root>
				<Card.Header>
					<Card.Title><h2>Voided</h2></Card.Title>
					<Card.Description>{formatDateTime(bill.voidedAt)}: {bill.voidReason}</Card.Description>
				</Card.Header>
				<Card.Content>
					{#each bill.refunds as refund (refund.id)}
						<p>{formatRupees(refund.amount)} refunded by {paymentLabels[refund.method]}.</p>
					{/each}
				</Card.Content>
			</Card.Root>
		{:else}
			{#if bill.returnedLines.length > 0}
				<Card.Root>
					<Card.Header><Card.Title><h2>Returned items</h2></Card.Title></Card.Header>
					<Card.Content>
						<Table.Root>
							<Table.Header>
								<Table.Row>
									<Table.Head>Return</Table.Head>
									<Table.Head>Item</Table.Head>
									<Table.Head>Quantity</Table.Head>
									<Table.Head>Condition</Table.Head>
									<Table.Head>Reason</Table.Head>
									<Table.Head class="text-right">Refund</Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each bill.returnedLines as line (line.id)}
									{@const sold = soldLine(line.saleLineId)}
									<Table.Row>
										<Table.Cell>{line.returnNumber}</Table.Cell>
										<Table.Cell class="whitespace-normal">{sold.productName}</Table.Cell>
										<Table.Cell>{formatQuantity(line.quantity, sold.unit)}</Table.Cell>
										<Table.Cell class="capitalize">{line.condition}</Table.Cell>
										<Table.Cell class="whitespace-normal">{line.reason}</Table.Cell>
										<Table.Cell class="text-right tabular-nums">
											{formatRupees(line.refund)}
										</Table.Cell>
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>
						{#each bill.refunds as refund (refund.id)}
							<p class="pt-2 text-sm text-muted-foreground">
								{formatRupees(refund.amount)} refunded by {paymentLabels[refund.method]} on
								{formatDate(refund.businessDate)}
							</p>
						{/each}
					</Card.Content>
				</Card.Root>
			{/if}

			<Card.Root>
				<Card.Header>
					<Card.Title><h2>Return items</h2></Card.Title>
					<Card.Description>
						{#if open.length === 0}
							Everything on this bill has been returned.
						{:else}
							{data.returnProblem ??
								`Within ${RETURN_DAYS} days of the sale. Resellable items go back into stock; damaged items do not.`}
						{/if}
					</Card.Description>
				</Card.Header>
				{#if !data.returnProblem && open.length > 0}
					<Card.Content>
						<form method="POST" action="?/return" use:enhance={submit}>
							<input type="hidden" name="requestKey" value={requestKey} />
							<Field.FieldGroup>
								<Table.Root>
									<Table.Header>
										<Table.Row>
											<Table.Head>Item</Table.Head>
											<Table.Head>Can return</Table.Head>
											<Table.Head>Resellable</Table.Head>
											<Table.Head>Damaged</Table.Head>
											<Table.Head>Reason</Table.Head>
										</Table.Row>
									</Table.Header>
									<Table.Body>
										{#each open as line (line.id)}
											<Table.Row>
												<Table.Cell class="whitespace-normal">{line.productName}</Table.Cell>
												<Table.Cell>
													{formatQuantity(line.quantity - line.returnedQuantity, line.unit)}
												</Table.Cell>
												{#each ['resellable', 'damaged'] as condition (condition)}
													<Table.Cell>
														<Input
															class="w-20"
															name="{condition}-{line.id}"
															inputmode="decimal"
															autocomplete="off"
															placeholder={unitLabel(line.unit)}
															aria-label="{line.productName}, {condition} quantity"
															bind:value={typed[`${condition}-${line.id}`]}
														/>
													</Table.Cell>
												{/each}
												<Table.Cell>
													<Input
														class="min-w-32"
														name="reason-{line.id}"
														autocomplete="off"
														aria-label="{line.productName}, reason"
													/>
												</Table.Cell>
											</Table.Row>
										{/each}
									</Table.Body>
								</Table.Root>
								<div class="grid items-start gap-4 sm:grid-cols-2">
									<Field.Field>
										<Field.FieldLabel for="refundMethod">Refund by</Field.FieldLabel>
										<NativeSelect.Root id="refundMethod" name="refundMethod" class="w-full">
											<NativeSelect.Option value="cash">Cash</NativeSelect.Option>
											{#if bill.payment.method !== 'cash'}
												<NativeSelect.Option value={bill.payment.method}>
													{paymentLabels[bill.payment.method]} (original method)
												</NativeSelect.Option>
											{/if}
										</NativeSelect.Root>
									</Field.Field>
									<PinField />
								</div>
								<Button type="submit" disabled={submitting || (refund === 0 && bill.total > 0)}>
									Refund {formatRupees(refund)}
								</Button>
							</Field.FieldGroup>
						</form>
					</Card.Content>
				{/if}
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<Card.Title><h2>Void bill</h2></Card.Title>
					<Card.Description>
						{data.voidProblem ??
							`Cancels the whole bill, puts the items back into stock and refunds ${formatRupees(bill.total)} by ${paymentLabels[bill.payment.method]}.`}
					</Card.Description>
				</Card.Header>
				{#if !data.voidProblem}
					<Card.Content>
						<form method="POST" action="?/void" use:enhance={submit}>
							<Field.FieldGroup>
								<div class="grid items-start gap-4 sm:grid-cols-2">
									<Field.Field>
										<Field.FieldLabel for="void-reason">Reason</Field.FieldLabel>
										<Input id="void-reason" name="reason" autocomplete="off" required />
									</Field.Field>
									<PinField />
								</div>
								<Button type="submit" variant="destructive" disabled={submitting}>Void bill</Button>
							</Field.FieldGroup>
						</form>
					</Card.Content>
				{/if}
			</Card.Root>
		{/if}
	</div>
</div>
