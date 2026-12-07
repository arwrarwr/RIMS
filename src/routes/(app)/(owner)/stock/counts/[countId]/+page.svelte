<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDateTime } from '#lib/dates.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { formatQuantity } from '#lib/money.ts';
	import { batchLabel, signed } from '../../labels.ts';
	import CountStatus from '../count-status.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const count = $derived(data.count);
	const isDraft = $derived(count.status === 'draft');
	const differences = $derived(count.lines.filter((l) => l.difference !== 0).length);

	function confirmCancel(event: MouseEvent) {
		if (!confirm('Cancel this count? The counted quantities will not be used.')) {
			event.preventDefault();
		}
	}
</script>

<PageHeader
	title="Stock count {count.id}"
	description="Counted {formatDateTime(count.createdAt)} by {count.createdByName}{count.postedAt
		? `, posted ${formatDateTime(count.postedAt)}`
		: ''}"
>
	<CountStatus status={count.status} />
	{#if isDraft}
		<form method="POST" action="?/cancel" use:enhance={toastSuccess}>
			<Button type="submit" variant="outline" onclick={confirmCancel}>Cancel count</Button>
		</form>
	{/if}
</PageHeader>
<FormMessage message={form && 'message' in form ? form.message : undefined} />
{#if count.notes}<p class="text-sm">{count.notes}</p>{/if}

<form method="POST" action="?/post" use:enhance={toastSuccess}>
	<Card.Root>
		<Card.Header>
			<Card.Title>
				<h2>Batches with a difference: {differences} of {count.lines.length}</h2>
			</Card.Title>
			{#if isDraft}
				<Card.Description>
					Posting adjusts stock by each difference. Sales made since the count stay correct.
				</Card.Description>
			{/if}
		</Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Product</Table.Head>
						<Table.Head>Batch</Table.Head>
						<Table.Head class="text-right">System</Table.Head>
						<Table.Head class="text-right">Counted</Table.Head>
						<Table.Head class="text-right">Difference</Table.Head>
						<Table.Head>Reason</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each count.lines as line (line.id)}
						{@const label = batchLabel(line.batchId, line.batchNumber)}
						<Table.Row>
							<Table.Cell class="font-medium">
								<a href="/stock/{line.productId}" class="underline-offset-4 hover:underline">
									{line.productName}
								</a>
							</Table.Cell>
							<Table.Cell>{label}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(line.systemQuantity, line.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(line.countedQuantity, line.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{signed(line.difference, formatQuantity(line.difference, line.unit))}
							</Table.Cell>
							<Table.Cell class="whitespace-normal">
								{#if isDraft && line.difference !== 0}
									<Input
										name="reason-{line.batchId}"
										placeholder="Why does it differ?"
										aria-label="Reason for {line.productName}, batch {label}"
										class="min-w-48"
										required
									/>
								{:else}
									{line.reason || '–'}
								{/if}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
		{#if isDraft}
			<Card.Footer><Button type="submit">Post count</Button></Card.Footer>
		{/if}
	</Card.Root>
</form>
