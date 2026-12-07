<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { withParams } from '#lib/url.ts';

	let { current, pages }: { current: number; pages: number } = $props();

	const pageHref = (number: number) => withParams(page.url, { page: String(number) });
</script>

<!-- @component Previous and next links for a list paged by `?page=`. -->
{#if pages > 1}
	<nav aria-label="Pages" class="flex items-center gap-3 print:hidden">
		{#if current > 1}
			<Button href={pageHref(current - 1)} variant="outline" size="sm">Previous</Button>
		{/if}
		<span class="text-sm text-muted-foreground">Page {current} of {pages}</span>
		{#if current < pages}
			<Button href={pageHref(current + 1)} variant="outline" size="sm">Next</Button>
		{/if}
	</nav>
{/if}
