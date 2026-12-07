<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head><title>Sign in</title></svelte:head>

<main class="flex min-h-svh items-center justify-center bg-muted p-4">
	<Card.Root class="w-full max-w-sm">
		<Card.Header>
			<Card.Title><h1>Sign in</h1></Card.Title>
			<Card.Description>Supermarket billing, stock and quality</Card.Description>
		</Card.Header>
		<Card.Content>
			<form method="POST" use:enhance>
				<Field.FieldGroup>
					<FormMessage message={form?.message} />
					<Field.Field>
						<Field.FieldLabel for="email">Email</Field.FieldLabel>
						<Input
							id="email"
							name="email"
							type="email"
							autocomplete="username"
							value={form?.email}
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
					<Button type="submit">Sign in</Button>
				</Field.FieldGroup>
			</form>
		</Card.Content>
	</Card.Root>
</main>
