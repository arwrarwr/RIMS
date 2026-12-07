<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const message = $derived(form && 'message' in form ? form.message : undefined);
</script>

<PageHeader title="Users" description="Cashier accounts and your approval PIN" />
<FormMessage {message} />

<Card.Root>
	<Card.Content>
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head>Name</Table.Head>
					<Table.Head>Email</Table.Head>
					<Table.Head>Role</Table.Head>
					<Table.Head>Status</Table.Head>
					<Table.Head><span class="sr-only">Actions</span></Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each data.users as user (user.id)}
					<Table.Row>
						<Table.Cell class="font-medium">{user.name}</Table.Cell>
						<Table.Cell>{user.email}</Table.Cell>
						<Table.Cell class="capitalize">{user.role}</Table.Cell>
						<Table.Cell>
							<Badge variant={user.active ? 'secondary' : 'outline'}>
								{user.active ? 'Active' : 'Deactivated'}
							</Badge>
						</Table.Cell>
						<Table.Cell class="text-right">
							{#if user.role === 'cashier'}
								<form method="POST" action="?/setActive" use:enhance={toastSuccess}>
									<input type="hidden" name="userId" value={user.id} />
									<input type="hidden" name="active" value={String(!user.active)} />
									<Button type="submit" variant="outline" size="sm">
										{user.active ? 'Deactivate' : 'Activate'}
									</Button>
								</form>
							{/if}
						</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</Card.Content>
</Card.Root>

<div class="grid items-start gap-6 lg:grid-cols-2">
	<Card.Root>
		<Card.Header><Card.Title><h2>New Cashier</h2></Card.Title></Card.Header>
		<Card.Content>
			<form method="POST" action="?/create" use:enhance={toastSuccess}>
				<Field.FieldGroup>
					<Field.Field>
						<Field.FieldLabel for="name">Name</Field.FieldLabel>
						<Input id="name" name="name" autocomplete="off" required />
					</Field.Field>
					<Field.Field>
						<Field.FieldLabel for="email">Email</Field.FieldLabel>
						<Input id="email" name="email" type="email" autocomplete="off" required />
					</Field.Field>
					<Field.Field>
						<Field.FieldLabel for="password">Password</Field.FieldLabel>
						<Input
							id="password"
							name="password"
							type="password"
							autocomplete="new-password"
							minlength={8}
							required
						/>
					</Field.Field>
					<Button type="submit">Create Cashier</Button>
				</Field.FieldGroup>
			</form>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title><h2>Your PIN</h2></Card.Title>
			<Card.Description>
				{data.hasPin ? 'Your PIN is set.' : 'You have not set a PIN yet.'} It approves discounts, voids
				and returns at the counter.
			</Card.Description>
		</Card.Header>
		<Card.Content>
			<form method="POST" action="?/setPin" use:enhance={toastSuccess}>
				<Field.FieldGroup>
					<Field.Field>
						<Field.FieldLabel for="pin">New PIN (4 to 6 digits)</Field.FieldLabel>
						<Input
							id="pin"
							name="pin"
							type="password"
							inputmode="numeric"
							pattern={'\\d{4,6}'}
							autocomplete="off"
							required
						/>
					</Field.Field>
					<Button type="submit">Save PIN</Button>
				</Field.FieldGroup>
			</form>
		</Card.Content>
	</Card.Root>
</div>
