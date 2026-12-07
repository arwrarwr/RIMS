<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Empty from '#lib/components/ui/empty/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import CountStatus from './count-status.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<PageHeader title="Stock counts" description="Compare the shelf with the system">
	<Button href="/stock/counts/new">New count</Button>
</PageHeader>

<Card.Root>
	<Card.Content>
		{#if data.counts.length === 0}
			<Empty.Root>
				<Empty.Header>
					<Empty.Title>No stock counts yet</Empty.Title>
					<Empty.Description>Start with one category and count it completely.</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{:else}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Count</Table.Head>
						<Table.Head>Date</Table.Head>
						<Table.Head>Status</Table.Head>
						<Table.Head class="text-right">Batches</Table.Head>
						<Table.Head class="text-right">Differences</Table.Head>
						<Table.Head>Notes</Table.Head>
						<Table.Head>Entered by</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.counts as count (count.id)}
						<Table.Row>
							<Table.Cell class="font-medium">
								<a href="/stock/counts/{count.id}" class="underline-offset-4 hover:underline">
									Count {count.id}
								</a>
							</Table.Cell>
							<Table.Cell>{formatDate(count.countDate)}</Table.Cell>
							<Table.Cell><CountStatus status={count.status} /></Table.Cell>
							<Table.Cell class="text-right tabular-nums">{count.lineCount}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{count.differenceCount}</Table.Cell>
							<Table.Cell class="whitespace-normal">{count.notes || '–'}</Table.Cell>
							<Table.Cell>{count.createdByName}</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		{/if}
	</Card.Content>
</Card.Root>
