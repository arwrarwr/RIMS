<script lang="ts">
	import { page } from '$app/state';
	import Taskbar from '#lib/components/taskbar.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Sidebar from '#lib/components/ui/sidebar/index.ts';
	import { navigation } from '#lib/navigation.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const groups = $derived(navigation.filter((g) => !g.ownerOnly || data.user.role === 'owner'));
	const currentTitle = $derived(
		groups.flatMap((g) => g.links).find((l) => l.href === current)?.title
	);
	/** The longest matching link, so /stock/alerts does not also highlight /stock. */
	const current = $derived(
		groups
			.flatMap((g) => g.links.map((l) => l.href))
			.filter((href) => page.url.pathname === href || page.url.pathname.startsWith(`${href}/`))
			.sort((a, b) => b.length - a.length)[0]
	);
</script>

<Sidebar.Provider>
	<Sidebar.Root class="print:hidden">
		<div class="flex min-h-0 flex-1">
			<p
				class="flex w-8 shrink-0 rotate-180 items-center overflow-hidden bg-[#606060] px-3 text-xl font-bold whitespace-nowrap text-white [writing-mode:vertical-rl]"
			>
				{data.store.name}
			</p>
			<div class="flex min-w-0 flex-1 flex-col">
				<Sidebar.Content class="gap-0">
					{#each groups as group (group.title)}
						<Sidebar.Group class="py-1">
							<Sidebar.GroupLabel class="h-7">{group.title}</Sidebar.GroupLabel>
							<Sidebar.GroupContent>
								<Sidebar.Menu class="gap-0">
									{#each group.links as link (link.href)}
										<Sidebar.MenuItem>
											<Sidebar.MenuButton isActive={link.href === current}>
												{#snippet child({ props })}
													<a
														href={link.href}
														aria-current={link.href === current ? 'page' : undefined}
														{...props}
													>
														{link.title}
													</a>
												{/snippet}
											</Sidebar.MenuButton>
										</Sidebar.MenuItem>
									{/each}
								</Sidebar.Menu>
							</Sidebar.GroupContent>
						</Sidebar.Group>
					{/each}
				</Sidebar.Content>
				<Sidebar.Footer>
					<form method="POST" action="/logout" class="flex flex-col">
						<Button type="submit" variant="outline">Sign out</Button>
					</form>
				</Sidebar.Footer>
			</div>
		</div>
	</Sidebar.Root>
	<Sidebar.Inset
		class="min-w-0 bg-transparent p-1.5 pb-[calc(var(--taskbar)+0.375rem)] md:p-3 md:pb-[calc(var(--taskbar)+0.75rem)] print:p-0"
	>
		<div
			class="window flex flex-1 flex-col gap-6 p-[calc(var(--window-padding)+3px)] [--window-padding:--spacing(3)] md:[--window-padding:--spacing(5)] print:p-0"
		>
			{@render children()}
		</div>
	</Sidebar.Inset>
	<Taskbar page={currentTitle} user={data.user} />
</Sidebar.Provider>
