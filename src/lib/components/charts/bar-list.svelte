<script lang="ts">
	interface Bar {
		label: string;
		value: number;
		/** The value as text. */
		text: string;
		href?: string;
		/** Needs attention. Say why in the text around the chart too. */
		flagged?: boolean;
	}

	let {
		bars,
		max,
		target
	}: {
		bars: Bar[];
		/** Value of a full bar. Defaults to the largest value. */
		max?: number;
		/** Marked on every bar. */
		target?: number;
	} = $props();

	const full = $derived(max ?? Math.max(...bars.map((b) => b.value)));
	const share = (value: number) => `${full > 0 ? (value / full) * 100 : 0}%`;
</script>

<!-- @component Horizontal bars with their names and values as text, so no table is needed. -->
<ul class="flex flex-col gap-3">
	{#each bars as bar (bar.label)}
		<li class="flex flex-col gap-1">
			<div class="flex justify-between gap-4">
				{#if bar.href}
					<a href={bar.href} class="underline-offset-4 hover:underline">{bar.label}</a>
				{:else}
					<span>{bar.label}</span>
				{/if}
				<span class="font-medium tabular-nums">{bar.text}</span>
			</div>
			<div
				class="relative h-3.5 bg-white shadow-(--thin-pressed) print:[print-color-adjust:exact]"
				aria-hidden="true"
			>
				<div
					class={['h-full', bar.flagged ? 'bg-destructive' : 'bg-chart-1']}
					style:width={share(bar.value)}
				></div>
				{#if target !== undefined}
					<div
						class="absolute -inset-y-0.5 w-0.5 bg-foreground ring-1 ring-white"
						style:left={share(target)}
					></div>
				{/if}
			</div>
		</li>
	{/each}
</ul>
