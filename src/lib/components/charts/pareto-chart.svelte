<script lang="ts">
	import { formatPercent } from '#lib/quality.ts';

	interface Bar {
		label: string;
		count: number;
		share: number;
		cumulative: number;
		vital: boolean;
		href: string;
	}

	let { bars, label }: { bars: Bar[]; label: string } = $props();

	const WIDTH = 800;
	const HEIGHT = 380;
	const PLOT = { left: 56, right: 60, top: 28, bottom: 44 };
	const BAR_WIDTH = 48;

	const slot = $derived((WIDTH - PLOT.left - PLOT.right) / bars.length);
	const x = (i: number) => PLOT.left + slot * (i + 0.5);
	const y = (percent: number) =>
		HEIGHT - PLOT.bottom - (percent / 100) * (HEIGHT - PLOT.top - PLOT.bottom);
	const line = $derived(bars.map((b, i) => `${x(i)},${y(b.cumulative)}`).join(' '));
</script>

<!--
@component Pareto chart. Bars and the cumulative line share one scale, the
percentage of all issues. Keyboard and screen reader users follow the same links
in the data table that the page shows below it.
-->
<div class="well overflow-x-auto">
	<svg
		viewBox="0 0 {WIDTH} {HEIGHT}"
		role="img"
		aria-label={label}
		class="mx-auto block w-full max-w-4xl min-w-160 text-[13px] print:min-w-0"
	>
		{#each [0, 20, 40, 60, 80, 100] as tick (tick)}
			<line
				x1={PLOT.left}
				x2={WIDTH - PLOT.right}
				y1={y(tick)}
				y2={y(tick)}
				class={tick === 80 ? 'stroke-foreground' : 'stroke-border'}
				stroke-dasharray={tick === 80 ? '6 4' : undefined}
			/>
			<text
				x={PLOT.left - 8}
				y={y(tick)}
				dy="0.35em"
				text-anchor="end"
				class="fill-muted-foreground tabular-nums"
			>
				{tick}%
			</text>
		{/each}
		<text x={WIDTH - PLOT.right + 6} y={y(80)} dy="0.35em" class="fill-foreground">80% line</text>

		{#each bars as bar, i (bar.label)}
			<a href={bar.href} tabindex="-1">
				<title>{bar.label}: {bar.count} issues, {formatPercent(bar.share)}. Open the issues.</title>
				<rect
					x={x(i) - slot / 2}
					y={PLOT.top}
					width={slot}
					height={HEIGHT - PLOT.top}
					fill="transparent"
				/>
				<rect
					x={x(i) - BAR_WIDTH / 2}
					y={y(bar.share)}
					width={BAR_WIDTH}
					height={y(0) - y(bar.share)}
					class="fill-primary hover:opacity-80"
					fill-opacity={bar.vital ? 1 : 0.4}
				/>
				<text x={x(i)} y={HEIGHT - PLOT.bottom + 20} text-anchor="middle" class="fill-foreground">
					{bar.label}
				</text>
				<text
					x={x(i)}
					y={HEIGHT - PLOT.bottom + 37}
					text-anchor="middle"
					class="fill-muted-foreground"
				>
					{bar.count}
				</text>
			</a>
		{/each}

		<g class="pointer-events-none">
			<polyline
				points={line}
				fill="none"
				stroke-width="2"
				stroke-linejoin="round"
				class="stroke-foreground"
			/>
			{#each bars as bar, i (bar.label)}
				<circle
					cx={x(i)}
					cy={y(bar.cumulative)}
					r="5"
					stroke-width="2"
					class="fill-foreground stroke-card"
				/>
				<!-- The line leaves the first point steeply, so its label goes to the left. -->
				<text
					x={i ? x(i) : x(i) - 8}
					y={y(bar.cumulative) - 11}
					text-anchor={i ? 'middle' : 'end'}
					class="fill-foreground"
				>
					{formatPercent(bar.cumulative, 0)}
				</text>
			{/each}
		</g>
	</svg>
</div>
<ul class="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
	<li class="flex items-center gap-2">
		<svg viewBox="0 0 12 12" class="size-3" aria-hidden="true">
			<rect width="12" height="12" class="fill-primary" />
		</svg>
		Vital few (needed to reach 80%)
	</li>
	<li class="flex items-center gap-2">
		<svg viewBox="0 0 12 12" class="size-3" aria-hidden="true">
			<rect width="12" height="12" class="fill-primary" fill-opacity="0.4" />
		</svg>
		Other categories
	</li>
	<li class="flex items-center gap-2">
		<svg viewBox="0 0 24 12" class="h-3 w-6" aria-hidden="true">
			<path d="M0 6H24" stroke-width="2" class="stroke-foreground" />
			<circle cx="12" cy="6" r="4" class="fill-foreground" />
		</svg>
		Cumulative share
	</li>
</ul>
