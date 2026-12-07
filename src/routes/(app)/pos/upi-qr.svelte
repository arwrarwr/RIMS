<script lang="ts">
	import { encode } from 'uqr';
	import { formatRupees } from '#lib/money.ts';

	let { total, storeName }: { total: number; storeName: string } = $props();

	const amount = $derived(formatRupees(total));
	/** Plain text and no UPI address, so that scanning it can never send real money. */
	const qr = $derived(
		encode(`DEMO ONLY, no payment is made.\n${storeName}\nAmount: ${amount}`, {
			ecc: 'M',
			border: 4
		})
	);
	const modules = $derived(
		qr.data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
	);
</script>

<!-- @component Looks like a UPI payment stand. The QR code only holds a demo message. -->
<div class="flex flex-col items-center gap-3 shelf-tag p-4 text-center">
	<p class="text-base font-semibold text-balance">{storeName}</p>
	<!-- Scanners need dark on white with a clear margin, whatever the theme. -->
	<svg
		viewBox="0 0 {qr.size} {qr.size}"
		role="img"
		aria-label="Demo QR code for {amount}"
		shape-rendering="crispEdges"
		class="size-52 rounded-[3px] bg-white"
	>
		<path d={modules} fill="black" />
	</svg>
	<p class="text-4xl tag-figure tabular-nums">{amount}</p>
	<p>Scan to pay by UPI (demo code)</p>
</div>
