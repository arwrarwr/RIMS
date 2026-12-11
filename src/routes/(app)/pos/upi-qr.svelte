<script lang="ts">
	import { encode } from 'uqr';
	import { formatRupees } from '#lib/money.ts';
	import { UPI_ID, upiLink } from '#lib/payments.ts';

	let { total, storeName }: { total: number; storeName: string } = $props();

	const amount = $derived(formatRupees(total));
	const qr = $derived(encode(upiLink(storeName, total), { ecc: 'M', border: 4 }));
	const modules = $derived(
		qr.data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
	);
</script>

<!-- @component Looks like a UPI payment stand. The till never learns whether someone really paid. -->
<div class="well flex flex-col items-center gap-2 p-3! text-center">
	<p class="text-base font-semibold text-balance">{storeName}</p>
	<!-- Scanners need dark on white with a clear margin, whatever the theme. -->
	<svg
		viewBox="0 0 {qr.size} {qr.size}"
		role="img"
		aria-label="UPI QR code for {amount}"
		shape-rendering="crispEdges"
		class="size-52 bg-white"
	>
		<path d={modules} fill="black" />
	</svg>
	<p class="text-[2.0625rem] leading-none font-bold">{amount}</p>
	<p>UPI ID: {UPI_ID}</p>
</div>
