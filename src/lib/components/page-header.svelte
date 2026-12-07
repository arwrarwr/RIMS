<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		children
	}: { title: string; description?: string; children?: Snippet } = $props();
</script>

<!-- @component Page title, also used as the tab title, with optional actions on the right. -->
<svelte:head><title>{title}</title></svelte:head>

<header class="flex flex-wrap items-end justify-between gap-4 print:hidden">
	<div class="flex flex-col gap-1">
		<h1 class="text-2xl font-semibold tracking-tight">{title}</h1>
		{#if description}<p class="text-sm text-muted-foreground">{description}</p>{/if}
	</div>
	{#if children}<div class="flex flex-wrap items-center gap-2">{@render children()}</div>{/if}
</header>
