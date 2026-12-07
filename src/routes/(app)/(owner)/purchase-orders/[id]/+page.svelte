<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { formatPrice, formatQuantity, formatRupees } from '#lib/money.ts';
	import Status from '../status.svelte';
	import PrintedOrder from './printed-order.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const order = $derived(data.order);
	const message = $derived(form && 'message' in form ? form.message : undefined);
	const open = $derived(order.status === 'sent' || order.status === 'partially_received');
</script>

<PageHeader
	title={order.poNumber}
	description="{order.supplier.name}, ordered {formatDate(order.orderDate)}, expected {formatDate(
		order.expectedDate
	)}"
>
	<Status status={order.status} late={order.late} />
	<Button variant="outline" onclick={() => window.print()}>Print</Button>
	{#if order.status === 'draft'}
		<Button href="/purchase-orders/{order.id}/edit" variant="outline">Edit</Button>
		<form method="POST" action="?/send" use:enhance={toastSuccess}>
			<Button type="submit">Mark as sent</Button>
		</form>
	{:else if open}
		<Button href="/purchase-orders/{order.id}/receive">Receive goods</Button>
	{/if}
</PageHeader>

<PrintedOrder {order} store={data.store} />

<div class="flex flex-col gap-6 print:hidden">
	<FormMessage {message} />

	<Card.Root>
		<Card.Header><Card.Title><h2>Products</h2></Card.Title></Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Product</Table.Head>
						<Table.Head class="text-right">Cost</Table.Head>
						<Table.Head class="text-right">Amount</Table.Head>
						<Table.Head class="text-right">Ordered</Table.Head>
						<Table.Head class="text-right">Accepted</Table.Head>
						<Table.Head class="text-right">Rejected</Table.Head>
						<Table.Head>Against order</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each order.lines as line (line.id)}
						<Table.Row>
							<Table.Cell class="font-medium">{line.name}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatPrice(line.cost, line.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{formatRupees(line.amount)}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(line.quantity, line.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(line.accepted, line.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(line.rejected, line.unit)}
							</Table.Cell>
							<Table.Cell>
								{#if order.receipts.length === 0}
									<span class="text-muted-foreground">Not delivered</span>
								{:else if line.outstanding}
									<Badge variant="destructive">
										Short {formatQuantity(line.outstanding, line.unit)}
									</Badge>
								{:else if line.accepted > line.quantity}
									<Badge variant="destructive">
										Excess {formatQuantity(line.accepted - line.quantity, line.unit)}
									</Badge>
								{:else}
									<Badge variant="secondary">Complete</Badge>
								{/if}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
				<Table.Footer>
					<Table.Row>
						<Table.Cell colspan={2}>Total before GST</Table.Cell>
						<Table.Cell class="text-right tabular-nums">{formatRupees(order.total)}</Table.Cell>
						<Table.Cell colspan={4}></Table.Cell>
					</Table.Row>
				</Table.Footer>
			</Table.Root>
			{#if order.notes}<p class="mt-4 text-sm whitespace-pre-line">Notes: {order.notes}</p>{/if}
		</Card.Content>
	</Card.Root>

	{#each order.receipts as receipt (receipt.id)}
		<Card.Root>
			<Card.Header>
				<Card.Title><h2>Goods receipt {receipt.grnNumber}</h2></Card.Title>
				<Card.Description>
					Received {formatDate(receipt.receivedDate)}{receipt.notes && `. ${receipt.notes}`}
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>Product</Table.Head>
							<Table.Head class="text-right">Accepted</Table.Head>
							<Table.Head>Batch</Table.Head>
							<Table.Head>Expiry</Table.Head>
							<Table.Head class="text-right">Rejected</Table.Head>
							<Table.Head>Reason</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each receipt.lines as line (line.id)}
							<Table.Row>
								<Table.Cell class="font-medium">{line.name}</Table.Cell>
								<Table.Cell class="text-right tabular-nums">
									{formatQuantity(line.accepted, line.unit)}
								</Table.Cell>
								<Table.Cell>{line.batchNumber}</Table.Cell>
								<Table.Cell>
									{#if line.expiryDate}
										{formatDate(line.expiryDate)}
									{:else if line.accepted}
										No expiry
									{/if}
								</Table.Cell>
								<Table.Cell class="text-right tabular-nums">
									{formatQuantity(line.rejected, line.unit)}
								</Table.Cell>
								<Table.Cell>{line.rejectReason}</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</Card.Content>
		</Card.Root>
	{/each}

	{#if order.status === 'draft' || open}
		{@const closing = order.status === 'partially_received'}
		<Card.Root class="max-w-xl">
			<Card.Header>
				<Card.Title><h2>{closing ? 'Close short' : 'Cancel order'}</h2></Card.Title>
				<Card.Description>
					{closing
						? 'Stop waiting for the missing goods. The order then counts as received.'
						: 'The order stays on record as cancelled.'}
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<form
					method="POST"
					action={closing ? '?/close' : '?/cancel'}
					class="flex items-end gap-2"
					use:enhance={toastSuccess}
				>
					<Field.Field>
						<Field.FieldLabel for="reason">Reason</Field.FieldLabel>
						<Input id="reason" name="reason" autocomplete="off" required />
					</Field.Field>
					<Button type="submit" variant="destructive">
						{closing ? 'Close order' : 'Cancel order'}
					</Button>
				</form>
			</Card.Content>
		</Card.Root>
	{/if}
</div>
