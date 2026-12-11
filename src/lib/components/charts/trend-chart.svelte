<script lang="ts">
	import { formatDate } from '#lib/dates.ts';

	interface Point {
		date: string;
		value: number;
		/** Second line of the tooltip. */
		detail: string;
		/** Marked and dated on the chart. */
		flagged?: boolean;
	}

	let {
		points,
		label,
		format,
		formatTick = format,
		reference,
		height = 240
	}: {
		points: Point[];
		label: string;
		format: (value: number) => string;
		formatTick?: (value: number) => string;
		/** A level to compare with, such as the average. */
		reference?: { value: number; label: string };
		height?: number;
	} = $props();

	/** Measured, so text keeps its size on every screen. */
	let width = $state(720);
	const PLOT = { left: 52, right: 12, top: 24, bottom: 28 };

	/** A round step that gives about four gridlines. */
	function roundStep(highest: number) {
		const rough = highest / 4;
		const power = 10 ** Math.floor(Math.log10(rough));
		return [1, 2, 5, 10].map((n) => n * power).find((step) => step >= rough - 1e-9) ?? power * 10;
	}
	const highest = $derived(Math.max(...points.map((p) => p.value), reference?.value ?? 0) || 1);
	const step = $derived(roundStep(highest));
	const ticks = $derived(
		Array.from({ length: Math.ceil(highest / step - 1e-9) + 1 }, (_, i) => i * step)
	);

	const plotWidth = $derived(width - PLOT.left - PLOT.right);
	const gap = $derived(plotWidth / Math.max(1, points.length - 1));
	const x = (i: number) => PLOT.left + gap * i;
	/** A day with more returns than sales is drawn at zero; its tooltip has the real value. */
	const y = (value: number) =>
		height -
		PLOT.bottom -
		(Math.max(0, value) / ticks[ticks.length - 1]) * (height - PLOT.top - PLOT.bottom);
	const line = $derived(points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.value)}`).join(''));
	const area = $derived(`${line}L${x(points.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`);
	const labelEvery = $derived(Math.ceil(points.length / Math.max(2, Math.floor(plotWidth / 80))));
	const shortDate = (date: string) => formatDate(date).replace(/ \d{4}$/, '');
	/** Keeps a label near the edge inside the chart. */
	const anchor = (i: number) =>
		x(i) < PLOT.left + 24 ? 'start' : x(i) > width - PLOT.right - 24 ? 'end' : 'middle';

	let active = $state<number | null>(null);
	const hovered = $derived(active === null ? undefined : points[active]);

	function follow(event: PointerEvent & { currentTarget: SVGSVGElement }) {
		const left = event.clientX - event.currentTarget.getBoundingClientRect().left;
		const nearest = Math.round((left - PLOT.left) / gap);
		active = Math.min(points.length - 1, Math.max(0, nearest));
	}
</script>

<!--
@component Line of one value per day. The page that shows it links to a table
with the same figures, for keyboard and screen reader users.
-->
<div class="well">
	<div class="relative" bind:clientWidth={width}>
		<svg
			viewBox="0 0 {width} {height}"
			role="img"
			aria-label={label}
			class="block w-full touch-pan-y text-[13px]"
			onpointermove={follow}
			onpointerdown={follow}
			onpointerleave={() => (active = null)}
		>
			{#each ticks as tick (tick)}
				<line
					x1={PLOT.left}
					x2={width - PLOT.right}
					y1={y(tick)}
					y2={y(tick)}
					class="stroke-border"
				/>
				<text
					x={PLOT.left - 8}
					y={y(tick)}
					dy="0.35em"
					text-anchor="end"
					class="fill-muted-foreground tabular-nums"
				>
					{formatTick(tick)}
				</text>
			{/each}
			{#each points as point, i (point.date)}
				{#if i % labelEvery === 0}
					<text x={x(i)} y={height - 8} text-anchor={anchor(i)} class="fill-muted-foreground">
						{shortDate(point.date)}
					</text>
				{/if}
			{/each}

			<path d={area} class="fill-chart-1" fill-opacity="0.1" />
			{#if reference}
				<line
					x1={PLOT.left}
					x2={width - PLOT.right}
					y1={y(reference.value)}
					y2={y(reference.value)}
					stroke-dasharray="6 4"
					class="stroke-foreground"
				/>
			{/if}
			<path
				d={line}
				fill="none"
				stroke-width="2"
				stroke-linejoin="round"
				stroke-linecap="round"
				class="stroke-chart-1"
			/>
			{#each points as point, i (point.date)}
				{#if point.flagged}
					<circle
						cx={x(i)}
						cy={y(point.value)}
						r="6"
						stroke-width="2"
						class="fill-destructive stroke-card"
					/>
					<text
						x={x(i)}
						y={y(point.value) - 11}
						text-anchor={anchor(i)}
						class="fill-foreground font-medium"
					>
						{shortDate(point.date)}
					</text>
				{/if}
			{/each}

			{#if hovered && active !== null}
				<line
					x1={x(active)}
					x2={x(active)}
					y1={PLOT.top}
					y2={y(0)}
					class="stroke-muted-foreground print:hidden"
				/>
				<circle
					cx={x(active)}
					cy={y(hovered.value)}
					r="5"
					stroke-width="2"
					class={[
						hovered.flagged ? 'fill-destructive' : 'fill-chart-1',
						'stroke-card print:hidden'
					]}
				/>
			{/if}
		</svg>
		{#if hovered && active !== null}
			<div
				class={[
					'tip pointer-events-none absolute top-0 px-3 py-2 text-sm whitespace-nowrap print:hidden',
					x(active) > width / 2 ? '-translate-x-[calc(100%+10px)]' : 'translate-x-2.5'
				]}
				style:left="{x(active)}px"
			>
				<p class="font-semibold">{format(hovered.value)}</p>
				<p class="text-muted-foreground">{formatDate(hovered.date)}</p>
				<p class="text-muted-foreground">{hovered.detail}</p>
			</div>
		{/if}
	</div>
</div>
{#if reference}
	<p class="flex items-center gap-2 text-muted-foreground">
		<svg viewBox="0 0 24 12" class="h-3 w-6" aria-hidden="true">
			<path d="M0 6H24" stroke-dasharray="6 3" class="stroke-foreground" />
		</svg>
		{reference.label}
	</p>
{/if}
