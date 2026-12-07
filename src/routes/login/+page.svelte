<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const demoRoles = [
		{ role: 'owner', title: 'Owner', text: 'Sales, stock and quality' },
		{ role: 'cashier', title: 'Cashier', text: 'Billing at the till' }
	];
</script>

<svelte:head><title>Sign in</title></svelte:head>

<main class="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-10 px-4 py-10">
	<div class="flex flex-col gap-6">
		<header class="flex flex-col gap-1">
			<h1 class="text-4xl font-bold tracking-tight">Sign in</h1>
			<p class="text-muted-foreground">Supermarket billing, stock and quality</p>
		</header>
		<form method="POST" action="?/signIn" use:enhance>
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
	</div>

	{#if data.demo}
		<section class="flex flex-col gap-3" aria-labelledby="demo-title">
			<h2 id="demo-title" class="font-medium">Or try it with sample data</h2>
			<!-- Two price labels on a shelf edge. -->
			<form
				method="POST"
				action="?/demo"
				class="grid grid-cols-2 gap-3 rounded-[3px] bg-primary px-3 py-2.5"
				use:enhance
			>
				{#each demoRoles as { role, title, text } (role)}
					<button
						name="role"
						value={role}
						aria-label="Open as {title}"
						aria-describedby="demo-{role}"
						class="flex cursor-pointer flex-col gap-1.5 shelf-tag px-3 pt-3 pb-2 text-left outline-offset-2 hover:brightness-105 focus-visible:outline-3 focus-visible:outline-white active:translate-y-px"
					>
						<span class="text-3xl tag-figure">{title}</span>
						<span id="demo-{role}" class="text-sm leading-tight">{text}</span>
					</button>
				{/each}
			</form>
		</section>
	{/if}
</main>
