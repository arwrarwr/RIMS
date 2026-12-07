<script lang="ts">
	import EmptyState from '#lib/components/empty-state.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDateTime } from '#lib/dates.ts';
	import { formatRupees } from '#lib/money.ts';
	import { paymentLabels } from '#lib/payments.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<PageHeader title="Bills & returns" description="Open a bill to reprint, void or return it" />

<form class="flex flex-wrap items-end gap-4">
	<Field.Field class="w-64">
		<Field.FieldLabel for="q">Invoice number or phone</Field.FieldLabel>
		<Input id="q" name="q" type="search" autocomplete="off" autofocus value={data.text} />
	</Field.Field>
	<Field.Field class="w-44">
		<Field.FieldLabel for="date">Date</Field.FieldLabel>
		<Input id="date" name="date" type="date" value={data.date} />
	</Field.Field>
	<Button type="submit">Search</Button>
	{#if data.text || data.date}<Button variant="ghost" href="/bills">Clear</Button>{/if}
</form>

<Card.Root>
	<Card.Content>
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head>Invoice</Table.Head>
					<Table.Head>Time</Table.Head>
					<Table.Head>Phone</Table.Head>
					<Table.Head>Cashier</Table.Head>
					<Table.Head>Paid by</Table.Head>
					<Table.Head class="text-right">Total</Table.Head>
					<Table.Head>Status</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each data.bills as bill (bill.id)}
					<Table.Row>
						<Table.Cell class="font-medium">
							<a class="underline underline-offset-4" href="/bills/{bill.id}">
								{bill.invoiceNumber}
							</a>
						</Table.Cell>
						<Table.Cell>{formatDateTime(bill.createdAt)}</Table.Cell>
						<Table.Cell>{bill.customerPhone}</Table.Cell>
						<Table.Cell>{bill.cashier}</Table.Cell>
						<Table.Cell>{paymentLabels[bill.method]}</Table.Cell>
						<Table.Cell class="text-right tabular-nums">{formatRupees(bill.total)}</Table.Cell>
						<Table.Cell>
							<Badge variant={bill.status === 'voided' ? 'destructive' : 'secondary'}>
								{bill.status === 'voided' ? 'Voided' : 'Completed'}
							</Badge>
						</Table.Cell>
					</Table.Row>
				{:else}
					<Table.Row>
						<Table.Cell colspan={7} class="whitespace-normal">
							<EmptyState text="No bills found." />
						</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
		{#if data.bills.length === 50}
			<p class="pt-4 text-sm text-muted-foreground">Showing the 50 newest matches.</p>
		{/if}
	</Card.Content>
</Card.Root>
