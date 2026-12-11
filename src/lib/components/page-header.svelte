<script lang="ts">
	import type { Snippet } from 'svelte';
	import MaximiseButton from './maximise-button.svelte';

	let {
		title,
		description,
		children
	}: { title: string; description?: string; children?: Snippet } = $props();
</script>

<!-- @component Title bar of the window, also used as the tab title, with optional actions on the right. -->
<svelte:head><title>{title}</title></svelte:head>

<header class="flex flex-col gap-4 print:hidden">
	<div class="title-bar -mx-(--window-padding) -mt-(--window-padding)">
		<h1 class="truncate">{title}</h1>
		<MaximiseButton />
	</div>
	{#if description || children}
		<div class="flex flex-wrap items-center justify-between gap-4">
			{#if description}<p class="text-sm text-muted-foreground">{description}</p>{/if}
			{#if children}<div class="flex flex-wrap items-center gap-2">{@render children()}</div>{/if}
		</div>
	{/if}
</header>
