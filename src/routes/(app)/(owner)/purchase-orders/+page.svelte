<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Empty from '#lib/components/ui/empty/index.ts';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { formatRupees } from '#lib/money.ts';
	import Status from './status.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<PageHeader title="Purchase orders" description="Orders to suppliers and their deliveries">
	<Button href="/purchase-orders/new">New purchase order</Button>
</PageHeader>

<search>
	<form class="flex gap-2">
		<NativeSelect name="status" aria-label="Status" value={data.status ?? ''}>
			<NativeSelectOption value="">All statuses</NativeSelectOption>
			<NativeSelectOption value="draft">Draft</NativeSelectOption>
			<NativeSelectOption value="sent">Sent</NativeSelectOption>
			<NativeSelectOption value="partially_received">Partially received</NativeSelectOption>
			<NativeSelectOption value="received">Received</NativeSelectOption>
			<NativeSelectOption value="cancelled">Cancelled</NativeSelectOption>
		</NativeSelect>
		<Button type="submit" variant="outline">Filter</Button>
	</form>
</search>

{#if data.orders.length}
	<Card.Root>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Number</Table.Head>
						<Table.Head>Supplier</Table.Head>
						<Table.Head>Ordered</Table.Head>
						<Table.Head>Expected</Table.Head>
						<Table.Head class="text-right">Total before GST</Table.Head>
						<Table.Head>Status</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.orders as order (order.id)}
						<Table.Row>
							<Table.Cell class="font-medium">
								<a class="underline-offset-4 hover:underline" href="/purchase-orders/{order.id}">
									{order.poNumber}
								</a>
							</Table.Cell>
							<Table.Cell>{order.supplier}</Table.Cell>
							<Table.Cell>{formatDate(order.orderDate)}</Table.Cell>
							<Table.Cell>{formatDate(order.expectedDate)}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{formatRupees(order.total)}</Table.Cell>
							<Table.Cell><Status status={order.status} late={order.late} /></Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
{:else}
	<Empty.Root>
		<Empty.Header>
			<Empty.Title>No purchase orders</Empty.Title>
			<Empty.Description>Create an order or change the filter.</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/if}
