<script lang="ts">
	import ChartColumnIcon from '@lucide/svelte/icons/chart-column';
	import ScanBarcodeIcon from '@lucide/svelte/icons/scan-barcode';
	import ShoppingBasketIcon from '@lucide/svelte/icons/shopping-basket';
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const demoRoles = [
		{ role: 'owner', title: 'Owner', text: 'Sales, stock and quality', Icon: ChartColumnIcon },
		{ role: 'cashier', title: 'Cashier', text: 'Billing at the till', Icon: ScanBarcodeIcon }
	];
</script>

<svelte:head><title>Sign in</title></svelte:head>

<main class="flex min-h-svh items-center justify-center p-3">
	<div class="window flex w-full max-w-md flex-col gap-5 p-[3px] pb-5">
		<h1 class="title-bar">Sign in</h1>
		<div class="flex items-center gap-4 px-5">
			<ShoppingBasketIcon class="size-11 shrink-0 text-primary" aria-hidden="true" />
			<p>Type your email and password to open billing, stock and quality.</p>
		</div>
		<form method="POST" action="?/signIn" class="px-5" use:enhance>
			<Field.FieldGroup>
				<FormMessage {form} />
				<Field.Field>
					<Field.FieldLabel for="email">Email</Field.FieldLabel>
					<Input
						id="email"
						name="email"
						type="email"
						autocomplete="username"
						spellcheck="false"
						value={form && 'email' in form ? form.email : undefined}
						required
					/>
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="password">Password</Field.FieldLabel>
					<Input
						id="password"
						name="password"
						type="password"
						autocomplete="current-password"
						required
					/>
				</Field.Field>
				<Button type="submit" size="lg">Sign in</Button>
			</Field.FieldGroup>
		</form>

		{#if data.demo}
			<form method="POST" action="?/demo" class="px-5" use:enhance>
				<fieldset class="p-4 pt-2 shadow-(--etched)">
					<legend class="ml-2 translate-y-2 bg-background px-2">Try it with sample data</legend>
					<div class="grid grid-cols-2 gap-3 pt-3">
						{#each demoRoles as { role, title, text, Icon } (role)}
							<Button
								type="submit"
								variant="outline"
								class="h-auto flex-col gap-1 px-2 py-3 whitespace-normal"
								name="role"
								value={role}
								aria-label="Open as {title}"
								aria-describedby="demo-{role}"
							>
								<Icon class="size-8 text-primary" />
								<span class="font-bold">{title}</span>
								<span id="demo-{role}" class="text-xs">{text}</span>
							</Button>
						{/each}
					</div>
				</fieldset>
			</form>
		{/if}
	</div>
</main>
