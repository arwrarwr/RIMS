<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Empty from '#lib/components/ui/empty/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<PageHeader title="Suppliers" description="Whom the store buys from">
	<Button href="/suppliers/new">New supplier</Button>
</PageHeader>

{#if data.suppliers.length}
	<Card.Root>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Name</Table.Head>
						<Table.Head>Contact</Table.Head>
						<Table.Head>Phone</Table.Head>
						<Table.Head>GSTIN</Table.Head>
						<Table.Head>Status</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.suppliers as supplier (supplier.id)}
						<Table.Row>
							<Table.Cell class="font-medium">
								<a class="underline-offset-4 hover:underline" href="/suppliers/{supplier.id}">
									{supplier.name}
								</a>
							</Table.Cell>
							<Table.Cell>{supplier.contactName}</Table.Cell>
							<Table.Cell>{supplier.phone}</Table.Cell>
							<Table.Cell>{supplier.gstin}</Table.Cell>
							<Table.Cell>
								<Badge variant={supplier.active ? 'secondary' : 'outline'}>
									{supplier.active ? 'Active' : 'Inactive'}
								</Badge>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
{:else}
	<Empty.Root>
		<Empty.Header>
			<Empty.Title>No suppliers yet</Empty.Title>
			<Empty.Description>Add a supplier to start ordering.</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/if}
