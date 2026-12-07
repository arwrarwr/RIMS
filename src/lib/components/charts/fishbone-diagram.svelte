<script lang="ts">
	let {
		problem,
		headings
	}: {
		problem: string;
		headings: { heading: string; causes: { id: number; cause: string }[] }[];
	} = $props();

	const COLUMN = 260;
	const SLANT = 60;
	const LINE = 17;
	const HEADING = 30;
	const HEAD_WIDTH = 190;

	/** SVG text does not wrap, so this breaks it into lines. Very long words are cut. */
	function wrap(text: string, width: number): string[] {
		const lines: string[] = [];
		let line = '';
		for (const word of text
			.split(/\s+/)
			.flatMap((w) => w.match(new RegExp(`.{1,${width}}`, 'gu')) ?? [])) {
			if (line && line.length + word.length + 1 > width) {
				lines.push(line);
				line = word;
			} else {
				line = line ? `${line} ${word}` : word;
			}
		}
		return line ? [...lines, line] : lines;
	}

	/** Places the causes of one side, measured from the top of that side. */
	function layOut(side: typeof headings) {
		const bones = side.map(({ heading, causes }) => {
			let offset = 8;
			const placed = causes.map(({ id, cause }) => {
				const lines = wrap(cause, 28);
				const start = offset;
				offset += lines.length * LINE + 12;
				return { id, lines, start, twig: offset - 8 };
			});
			return { heading, causes: placed, height: offset + 8 };
		});
		return { bones, height: Math.max(110, ...bones.map((b) => b.height)) };
	}

	const columns = $derived(Math.ceil(headings.length / 2));
	const upper = $derived(layOut(headings.slice(0, columns)));
	const lower = $derived(layOut(headings.slice(columns)));
	const problemLines = $derived(wrap(problem, 22));
	const headHeight = $derived(problemLines.length * LINE + 24);
	const spine = $derived(Math.max(HEADING + upper.height, headHeight / 2) + 4);
	const height = $derived(spine + Math.max(lower.height + HEADING, headHeight / 2) + 4);
	const spineEnd = $derived(columns * COLUMN + 30);
	const width = $derived(spineEnd + HEAD_WIDTH + 4);

	/** Where a bone meets the spine. */
	const joint = (i: number) => (i + 1) * COLUMN + 10;
</script>

<!-- @component Fishbone (cause and effect) diagram. The page lists the same causes as text. -->
<div class="overflow-x-auto">
	<svg
		viewBox="0 0 {width} {height}"
		role="img"
		aria-label="Fishbone diagram for: {problem}"
		class="mx-auto block w-full max-w-6xl min-w-220 text-[13px] print:min-w-0"
	>
		<line x1="10" x2={spineEnd} y1={spine} y2={spine} stroke-width="3" class="stroke-foreground" />
		<rect
			x={spineEnd}
			y={spine - headHeight / 2}
			width={HEAD_WIDTH}
			height={headHeight}
			rx="6"
			stroke-width="2"
			class="fill-card stroke-foreground"
		/>
		{#each problemLines as line, i (i)}
			<text
				x={spineEnd + HEAD_WIDTH / 2}
				y={spine - headHeight / 2 + 25 + i * LINE}
				text-anchor="middle"
				class="fill-foreground font-semibold"
			>
				{line}
			</text>
		{/each}

		{#each [upper, lower] as side, s (s)}
			{@const below = s === 1}
			{@const top = below ? spine : HEADING + 4}
			{@const span = below ? side.height : spine - top}
			{#each side.bones as bone, i (bone.heading)}
				{@const end = joint(i)}
				<line
					x1={end}
					y1={spine}
					x2={end - SLANT}
					y2={below ? top + span : top}
					stroke-width="2"
					class="stroke-primary"
				/>
				<rect
					x={end - SLANT - 60}
					y={below ? top + span : top - HEADING}
					width="120"
					height={HEADING}
					rx="6"
					class="fill-primary"
				/>
				<text
					x={end - SLANT}
					y={(below ? top + span : top - HEADING) + HEADING / 2}
					dy="0.35em"
					text-anchor="middle"
					class="fill-primary-foreground font-medium"
				>
					{bone.heading}
				</text>
				{#each bone.causes as cause (cause.id)}
					{@const share = cause.twig / span}
					{@const tip = end - SLANT * (below ? share : 1 - share)}
					<line
						x1={tip - COLUMN + SLANT + 10}
						x2={tip}
						y1={top + cause.twig}
						y2={top + cause.twig}
						class="stroke-muted-foreground"
					/>
					{#each cause.lines as line, l (l)}
						<text
							x={tip - COLUMN + SLANT + 10}
							y={top + cause.start + 13 + l * LINE}
							class="fill-foreground"
						>
							{line}
						</text>
					{/each}
				{/each}
			{/each}
		{/each}
	</svg>
</div>
