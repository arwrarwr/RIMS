<script lang="ts">
	import ShoppingBasketIcon from '@lucide/svelte/icons/shopping-basket';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { useSidebar } from '#lib/components/ui/sidebar/index.ts';

	let { page, user }: { page?: string; user: { name: string; role: string } } = $props();

	const menu = useSidebar();
	const menuOpen = $derived(menu.isMobile ? menu.openMobile : menu.open);

	const clock = new Intl.DateTimeFormat('en-IN', {
		timeZone: 'Asia/Kolkata',
		hour: 'numeric',
		minute: '2-digit'
	});
	/** Empty on the server, whose clock may show another minute. */
	let time = $state('');
	onMount(() => {
		const show = () => (time = clock.format(new Date()).toUpperCase());
		show();
		const timer = setInterval(show, 1000);
		return () => clearInterval(timer);
	});
</script>

<!-- @component The bar at the bottom of the screen. Start opens and closes the menu. -->
<div
	class="taskbar fixed inset-x-0 bottom-0 z-20 flex items-center gap-1.5 bg-background px-1.5 pt-0.5 print:hidden"
>
	<Button
		variant="outline"
		class="h-8 font-bold"
		aria-pressed={menuOpen}
		onclick={() => menu.toggle()}
	>
		<ShoppingBasketIcon data-icon="inline-start" />
		Start
	</Button>
	{#if page}
		<p
			class="flex h-8 max-w-52 min-w-0 flex-1 items-center bg-[#dfdfdf] px-3 font-bold shadow-(--pressed)"
		>
			<span class="truncate">{page}</span>
		</p>
	{/if}
	<p
		class="ml-auto flex h-8 items-center gap-4 px-3 text-sm whitespace-nowrap shadow-(--thin-pressed)"
	>
		<span class="max-sm:hidden">{user.name} (<span class="capitalize">{user.role}</span>)</span>
		<span class="min-w-16 text-right">{time}</span>
	</p>
</div>
