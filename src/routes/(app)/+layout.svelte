<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Sidebar from '#lib/components/ui/sidebar/index.ts';
	import { navigation } from '#lib/navigation.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const groups = $derived(navigation.filter((g) => !g.ownerOnly || data.user.role === 'owner'));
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
		<Sidebar.Header>
			<p class="truncate px-2 pt-2 font-semibold">{data.store.name}</p>
		</Sidebar.Header>
		<Sidebar.Content>
			{#each groups as group (group.title)}
				<Sidebar.Group>
					<Sidebar.GroupLabel>{group.title}</Sidebar.GroupLabel>
					<Sidebar.GroupContent>
						<Sidebar.Menu>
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
			<form method="POST" action="/logout" class="flex items-center justify-between gap-2 px-2">
				<span class="truncate text-sm">
					{data.user.name}
					<span class="text-muted-foreground capitalize">({data.user.role})</span>
				</span>
				<Button type="submit" variant="outline" size="sm">Sign out</Button>
			</form>
		</Sidebar.Footer>
	</Sidebar.Root>
	<Sidebar.Inset class="min-w-0">
		<div class="p-2 md:hidden print:hidden"><Sidebar.Trigger /></div>
		<div class="flex flex-col gap-6 p-4 md:p-6 print:p-0">
			{@render children()}
		</div>
	</Sidebar.Inset>
</Sidebar.Provider>
