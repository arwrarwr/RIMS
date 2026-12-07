<script lang="ts">
	import { formatDateTime } from '#lib/dates.ts';
	import { formatGst, formatPrice, formatQuantity, formatRupees } from '#lib/money.ts';
	import { paymentLabels, RETURN_DAYS } from '#lib/payments.ts';
	import type { Bill } from '#lib/server/domain/sales.ts';

	let {
		bill,
		store
	}: {
		bill: Bill;
		store: { name: string; address: string; phone: string; gstin: string };
	} = $props();

	/** Tax totals per GST rate. */
	const taxes = $derived.by(() => {
		const rates = [...new Set(bill.lines.map((l) => l.gstRate))].sort((a, b) => a - b);
		return rates.map((rate) => {
			const lines = bill.lines.filter((l) => l.gstRate === rate);
			return {
				rate,
				taxable: lines.reduce((t, l) => t + l.taxable, 0),
				cgst: lines.reduce((t, l) => t + l.cgst, 0),
				sgst: lines.reduce((t, l) => t + l.sgst, 0)
			};
		});
	});
	/** Plain rupees, to fit the narrow columns. */
	const amount = (paise: number) => (paise / 100).toFixed(2);
</script>

<!-- @component Invoice for an 80 mm thermal printer. Sets the paper size while it is on the page. -->
<svelte:head>
	<svelte:element this={'style'}>{'@page { size: 80mm 297mm; margin: 4mm; }'}</svelte:element>
</svelte:head>

<article class="receipt" aria-label="Receipt">
	<header>
		<h2>{store.name}</h2>
		{#if store.address}<p class="address">{store.address}</p>{/if}
		{#if store.phone}<p>Phone: {store.phone}</p>{/if}
		{#if store.gstin}<p>GSTIN: {store.gstin}</p>{/if}
		<p class="title">{store.gstin ? 'TAX INVOICE' : 'INVOICE'}</p>
		{#if bill.status === 'voided'}<p class="void">VOID</p>{/if}
	</header>

	<section>
		<p class="row"><span>Invoice</span><span>{bill.invoiceNumber}</span></p>
		<p class="row"><span>Date</span><span>{formatDateTime(bill.createdAt)}</span></p>
		<p class="row"><span>Cashier</span><span>{bill.cashier}</span></p>
		{#if bill.customerPhone}
			<p class="row"><span>Customer</span><span>{bill.customerPhone}</span></p>
		{/if}
	</section>

	<section>
		{#each bill.lines as line (line.id)}
			<div class="item">
				<p>{line.productName}</p>
				<p class="row">
					<span>
						{formatQuantity(line.quantity, line.unit)} × {formatPrice(line.price, line.unit)}
					</span>
					<span>{amount(line.total + line.discount)}</span>
				</p>
				{#if line.discount}
					<p class="row"><span>Discount</span><span>−{amount(line.discount)}</span></p>
				{/if}
				<p class="small">HSN {line.hsn}, GST {formatGst(line.gstRate)}</p>
			</div>
		{/each}
	</section>

	<section>
		{#if bill.discount}
			<p class="row"><span>You saved</span><span>{formatRupees(bill.discount)}</span></p>
		{/if}
		<p class="row total"><span>TOTAL</span><span>{formatRupees(bill.total)}</span></p>
		<p class="row">
			<span>Paid by {paymentLabels[bill.payment.method]}</span>
			<span>{formatRupees(bill.payment.tendered ?? bill.payment.amount)}</span>
		</p>
		{#if bill.payment.tendered !== null}
			<p class="row">
				<span>Change</span><span>{formatRupees(bill.payment.tendered - bill.total)}</span>
			</p>
		{/if}
	</section>

	<section>
		<table>
			<thead>
				<tr><th>GST</th><th>Taxable</th><th>CGST</th><th>SGST</th></tr>
			</thead>
			<tbody>
				{#each taxes as tax (tax.rate)}
					<tr>
						<td>{formatGst(tax.rate)}</td>
						<td>{amount(tax.taxable)}</td>
						<td>{amount(tax.cgst)}</td>
						<td>{amount(tax.sgst)}</td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<td>Total</td>
					<td>{amount(bill.taxable)}</td>
					<td>{amount(bill.cgst)}</td>
					<td>{amount(bill.sgst)}</td>
				</tr>
			</tfoot>
		</table>
		<p class="small">Prices include GST.</p>
	</section>

	<footer>
		<p>Returns within {RETURN_DAYS} days with this bill.</p>
		<p>Thank you. Visit again.</p>
	</footer>
</article>

<style>
	.receipt {
		width: 72mm;
		font-family: ui-monospace, Consolas, monospace;
		font-size: 12px;
		line-height: 1.4;
		color: black;
		background: white;
	}
	header,
	footer {
		text-align: center;
	}
	h2 {
		font-size: 16px;
		font-weight: 700;
	}
	.address {
		white-space: pre-line;
	}
	.title {
		margin-top: 6px;
		font-weight: 700;
	}
	.void {
		margin-top: 4px;
		border: 2px solid black;
		font-size: 18px;
		font-weight: 700;
	}
	section {
		margin-block: 6px;
		border-top: 1px dashed black;
		padding-top: 6px;
	}
	.row {
		display: flex;
		justify-content: space-between;
		gap: 8px;
	}
	.row span:last-child {
		white-space: nowrap;
	}
	.item {
		margin-bottom: 4px;
		break-inside: avoid;
	}
	.small {
		font-size: 10px;
	}
	.total {
		font-size: 16px;
		font-weight: 700;
	}
	table {
		width: 100%;
	}
	th,
	td {
		text-align: right;
		font-weight: 400;
	}
	th:first-child,
	td:first-child {
		text-align: left;
	}
	tfoot {
		border-top: 1px dashed black;
	}
	footer {
		border-top: 1px dashed black;
		padding-top: 6px;
	}
</style>
