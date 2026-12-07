<script lang="ts">
	import { formatDate } from '#lib/dates.ts';
	import { formatPrice, formatQuantity, formatRupees } from '#lib/money.ts';
	import type { PageData } from './$types';

	let { order, store }: Pick<PageData, 'order' | 'store'> = $props();
</script>

{#snippet party(p: { name: string; address: string; phone: string; gstin: string })}
	<p class="font-semibold">{p.name}</p>
	<p class="whitespace-pre-line">{p.address}</p>
	{#if p.phone}<p>Phone: {p.phone}</p>{/if}
	{#if p.gstin}<p>GSTIN: {p.gstin}</p>{/if}
{/snippet}

<!-- @component The purchase order as sent to the supplier. Shown only on paper. -->
<article class="hidden flex-col gap-6 text-sm print:flex">
	<header class="flex justify-between gap-8">
		<div>{@render party(store)}</div>
		<div class="text-right">
			<p class="text-xl font-semibold">Purchase order</p>
			<p>{order.poNumber}</p>
			<p>Date: {formatDate(order.orderDate)}</p>
			<p>Deliver by: {formatDate(order.expectedDate)}</p>
			{#if order.status === 'draft' || order.status === 'cancelled'}
				<p class="font-semibold uppercase">{order.status}</p>
			{/if}
		</div>
	</header>
	<section>
		<p class="text-muted-foreground">To</p>
		{@render party(order.supplier)}
	</section>
	<table class="w-full [&_td]:border-b [&_td]:py-1.5 [&_th]:border-b [&_th]:py-1.5">
		<thead>
			<tr>
				<th class="text-left">#</th>
				<th class="text-left">Product</th>
				<th class="text-right">Quantity</th>
				<th class="text-right">Rate</th>
				<th class="text-right">Amount</th>
			</tr>
		</thead>
		<tbody>
			{#each order.lines as line, index (line.id)}
				<tr>
					<td>{index + 1}</td>
					<td>{line.name}</td>
					<td class="text-right">{formatQuantity(line.quantity, line.unit)}</td>
					<td class="text-right">{formatPrice(line.cost, line.unit)}</td>
					<td class="text-right">{formatRupees(line.amount)}</td>
				</tr>
			{/each}
			<tr class="font-semibold">
				<td colspan="4">Total before GST</td>
				<td class="text-right">{formatRupees(order.total)}</td>
			</tr>
		</tbody>
	</table>
	{#if order.notes}<p class="whitespace-pre-line">{order.notes}</p>{/if}
	<p class="pt-12 text-right">Authorised signature</p>
</article>

<style>
	/* On wide paper the sidebar's spacer and any open toast would print too. */
	@media print {
		:global([data-slot='sidebar-gap'], [data-sonner-toaster]) {
			display: none;
		}
	}
</style>
