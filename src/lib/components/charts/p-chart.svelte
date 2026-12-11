<script lang="ts">
	import { formatDate } from '#lib/dates.ts';
	import { formatPercent } from '#lib/quality.ts';

	interface Point {
		date: string;
		bills: number;
		errors: number;
		rate: number;
		upper: number;
		lower: number;
		outOfControl: boolean;
		href: string;
	}

	let {
		points,
		centre,
		selected,
		label
	}: {
		points: Point[];
		centre: number;
		/** Date of the day whose bills are shown. */
		selected?: string;
		label: string;
	} = $props();

	const WIDTH = 900;
	const HEIGHT = 380;
	const PLOT = { left: 52, right: 84, top: 24, bottom: 36 };

	const highest = $derived(Math.max(0.01, ...points.map((p) => Math.max(p.rate, p.upper))));
	const step = $derived([0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2].find((s) => highest / s <= 6)!);
	const tickCount = $derived(Math.ceil(highest / step - 1e-9));
	const top = $derived(tickCount * step);
	const ticks = $derived(Array.from({ length: tickCount + 1 }, (_, i) => i * step));

	/** Width of one day. Days follow each other evenly because days without bills are left out. */
	const slot = $derived((WIDTH - PLOT.left - PLOT.right) / points.length);
	const x = (i: number) => PLOT.left + slot * (i + 0.5);
	const y = (rate: number) =>
		HEIGHT - PLOT.bottom - (rate / top) * (HEIGHT - PLOT.top - PLOT.bottom);
	const labelEvery = $derived(Math.ceil(points.length / 9));
	const last = $derived(points[points.length - 1]);

	/** A limit as steps, because it changes with each day's bill count. */
	const limitPath = (limit: 'upper' | 'lower') =>
		points.map((p, i) => `${i ? 'L' : 'M'}${PLOT.left + slot * i} ${y(p[limit])}h${slot}`).join('');
	const ratePath = $derived(points.map((p, i) => `${x(i)},${y(p.rate)}`).join(' '));

	const shortDate = (date: string) => formatDate(date).replace(/ \d{4}$/, '');
	const diamond = (cx: number, cy: number, r: number) =>
		`M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;

	let active = $state<number | null>(null);
	const hovered = $derived(active === null ? undefined : points[active]);
</script>

<!--
@component p-chart of the bill error rate. Keyboard and screen reader users
follow the same links in the data table that the page shows below it.
-->
<div class="well overflow-x-auto">
	<svg
		viewBox="0 0 {WIDTH} {HEIGHT}"
		role="img"
		aria-label={label}
		class="mx-auto block w-full max-w-5xl min-w-180 text-[13px] print:min-w-0"
		onpointerleave={() => (active = null)}
	>
		{#each ticks as tick (tick)}
			<line
				x1={PLOT.left}
				x2={WIDTH - PLOT.right}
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
				{formatPercent(tick * 100, step < 0.01 ? 1 : 0)}
			</text>
		{/each}
		{#each points as point, i (point.date)}
			{#if i % labelEvery === 0}
				<text x={x(i)} y={HEIGHT - 14} text-anchor="middle" class="fill-muted-foreground">
					{shortDate(point.date)}
				</text>
			{/if}
		{/each}

		<line
			x1={PLOT.left}
			x2={WIDTH - PLOT.right}
			y1={y(centre)}
			y2={y(centre)}
			class="stroke-foreground"
		/>
		{#each ['upper', 'lower'] as const as limit (limit)}
			<path d={limitPath(limit)} fill="none" stroke-dasharray="6 4" class="stroke-foreground" />
		{/each}
		<g class="fill-foreground">
			<text x={WIDTH - PLOT.right + 6} y={y(last.upper)} dy="0.35em">UCL</text>
			<text x={WIDTH - PLOT.right + 6} y={y(centre)} dy="0.35em">
				p̄ {formatPercent(centre * 100)}
			</text>
			{#if y(last.lower) - y(centre) > 14}
				<text x={WIDTH - PLOT.right + 6} y={y(last.lower)} dy="0.35em">LCL</text>
			{/if}
		</g>

		<polyline
			points={ratePath}
			fill="none"
			stroke-width="2"
			stroke-linejoin="round"
			class="stroke-primary"
		/>
		{#each points as point, i (point.date)}
			{#if point.date === selected}
				<circle
					cx={x(i)}
					cy={y(point.rate)}
					r="12"
					fill="none"
					stroke-width="2"
					class="stroke-foreground"
				/>
			{/if}
			{#if point.outOfControl}
				<path
					d={diamond(x(i), y(point.rate), 8)}
					stroke-width="2"
					class="fill-destructive stroke-card"
				/>
				<text
					x={x(i)}
					y={y(point.rate) < PLOT.top + 16 ? y(point.rate) + 24 : y(point.rate) - 14}
					text-anchor="middle"
					class="fill-foreground font-medium"
				>
					{shortDate(point.date)}
				</text>
			{:else}
				<circle
					cx={x(i)}
					cy={y(point.rate)}
					r={Math.min(4, Math.max(2.5, slot / 2.5))}
					class="fill-primary"
				/>
			{/if}
		{/each}

		{#each points as point, i (point.date)}
			<a
				href={point.href}
				tabindex="-1"
				data-sveltekit-noscroll
				aria-label={formatDate(point.date)}
				onpointerenter={() => (active = i)}
			>
				<rect
					x={x(i) - slot / 2}
					y={PLOT.top}
					width={slot}
					height={HEIGHT - PLOT.top - PLOT.bottom}
					fill="transparent"
				/>
			</a>
		{/each}

		{#if hovered && active !== null}
			{@const boxX = Math.min(Math.max(x(active) - 100, PLOT.left), WIDTH - PLOT.right - 200)}
			<g class="pointer-events-none print:hidden">
				<line
					x1={x(active)}
					x2={x(active)}
					y1={PLOT.top}
					y2={HEIGHT - PLOT.bottom}
					class="stroke-muted-foreground"
				/>
				<rect x={boxX} y={2} width="200" height="62" class="fill-[#fefbcc] stroke-foreground" />
				<text x={boxX + 10} y={20} class="fill-foreground font-medium">
					{formatDate(hovered.date)}: {formatPercent(hovered.rate * 100)}
				</text>
				<text x={boxX + 10} y={38} class="fill-muted-foreground">
					{hovered.errors} of {hovered.bills} bills
				</text>
				<text x={boxX + 10} y={55} class="fill-muted-foreground">
					Limits {formatPercent(hovered.lower * 100)} to {formatPercent(hovered.upper * 100)}
				</text>
			</g>
		{/if}
	</svg>
</div>
<ul class="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
	<li class="flex items-center gap-2">
		<svg viewBox="0 0 24 12" class="h-3 w-6" aria-hidden="true">
			<path d="M0 6H24" stroke-width="2" class="stroke-primary" />
			<circle cx="12" cy="6" r="4" class="fill-primary" />
		</svg>
		Daily error rate
	</li>
	<li class="flex items-center gap-2">
		<svg viewBox="0 0 24 12" class="h-3 w-6" aria-hidden="true">
			<path d="M0 6H24" class="stroke-foreground" />
		</svg>
		Centre line (p̄)
	</li>
	<li class="flex items-center gap-2">
		<svg viewBox="0 0 24 12" class="h-3 w-6" aria-hidden="true">
			<path d="M0 6H24" stroke-dasharray="6 3" class="stroke-foreground" />
		</svg>
		Control limits (UCL, LCL)
	</li>
	<li class="flex items-center gap-2">
		<svg viewBox="0 0 12 12" class="size-3" aria-hidden="true">
			<path d={diamond(6, 6, 6)} class="fill-destructive" />
		</svg>
		Out of control
	</li>
</ul>
