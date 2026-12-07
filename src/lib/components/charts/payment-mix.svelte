<script lang="ts">
	import { type PaymentMethod, paymentLabels } from '#lib/payments.ts';
	import { formatPercent } from '#lib/quality.ts';

	let { methods }: { methods: { method: PaymentMethod; bills: number }[] } = $props();

	const total = $derived(methods.reduce((sum, m) => sum + m.bills, 0));
	const colours: Record<PaymentMethod, string> = {
		upi: 'bg-chart-1',
		cash: 'bg-chart-2',
		card: 'bg-chart-3'
	};
</script>

<!-- @component Share of bills per payment method. The list holds every figure as text. -->
<div class="flex flex-col gap-4">
	<div class="flex h-7 gap-0.5 print:[print-color-adjust:exact]" aria-hidden="true">
		{#each methods as { method, bills } (method)}
			{#if bills}
				<div class={['min-w-1 rounded-[4px]', colours[method]]} style:flex="{bills} 0 0"></div>
			{/if}
		{/each}
	</div>
	<ul class="flex flex-col gap-2">
		{#each methods as { method, bills } (method)}
			<li class="flex items-center gap-2">
				<span
					class={['size-3 rounded-[3px] print:[print-color-adjust:exact]', colours[method]]}
					aria-hidden="true"
				></span>
				{paymentLabels[method]}
				<span class="ml-auto text-muted-foreground tabular-nums">
					{bills.toLocaleString('en-IN')} bills
				</span>
				<span class="w-12 text-right font-medium tabular-nums">
					{formatPercent((bills * 100) / total, 0)}
				</span>
			</li>
		{/each}
	</ul>
</div>
