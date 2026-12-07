<script lang="ts">
	import { enhance } from '$app/forms';
	import EmptyState from '#lib/components/empty-state.svelte';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDateTime } from '#lib/dates.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<PageHeader title="Fishbone" description="Find the root causes of a problem" />
<FormMessage {form} />

<Card.Root class="max-w-xl">
	<Card.Header><Card.Title><h2>New fishbone</h2></Card.Title></Card.Header>
	<Card.Content>
		<form method="POST" use:enhance>
			<Field.FieldGroup>
				<Field.Field>
					<Field.FieldLabel for="problem">Problem</Field.FieldLabel>
					<Input
						id="problem"
						name="problem"
						placeholder="Too many voided bills on Saturdays"
						required
					/>
				</Field.Field>
				<Button type="submit">Start fishbone</Button>
			</Field.FieldGroup>
		</form>
	</Card.Content>
</Card.Root>

<Card.Root>
	<Card.Header><Card.Title><h2>Problems studied</h2></Card.Title></Card.Header>
	<Card.Content>
		{#if data.fishbones.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Problem</Table.Head>
						<Table.Head class="text-right">Causes</Table.Head>
						<Table.Head class="text-right">Corrective actions</Table.Head>
						<Table.Head>Created</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.fishbones as fishbone (fishbone.id)}
						<Table.Row>
							<Table.Cell class="min-w-64 whitespace-normal">
								<a
									href="/quality/fishbone/{fishbone.id}"
									class="font-medium underline underline-offset-4"
								>
									{fishbone.problem}
								</a>
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{fishbone.causes}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{fishbone.actions}</Table.Cell>
							<Table.Cell>{formatDateTime(fishbone.createdAt)}</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		{:else}
			<EmptyState text="No fishbones yet." />
		{/if}
	</Card.Content>
</Card.Root>
