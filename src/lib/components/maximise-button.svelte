<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import SquareIcon from '@lucide/svelte/icons/square';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { useSidebar } from '#lib/components/ui/sidebar/index.ts';

	const menu = useSidebar();
</script>

<!-- @component Gives the window the full width by closing the Start menu beside it. -->
<Button
	variant="outline"
	size="icon-xs"
	class="ml-auto max-md:hidden"
	aria-label={menu.open ? 'Maximise' : 'Restore'}
	title={menu.open ? 'Maximise' : 'Restore'}
	onclick={() => menu.toggle()}
>
	{#if menu.open}<SquareIcon />{:else}<CopyIcon />{/if}
</Button>
