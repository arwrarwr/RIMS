<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { formatDate, formatDateTime } from '#lib/dates.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { formatPrice, formatQuantity, quantityInput } from '#lib/money.ts';
	import { batchLabel, movementLabels, signed } from '../labels.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const product = $derived(data.product);
	const ledger = $derived(data.ledger);
	const isExpired = (batch: { expiryDate: string | null }) =>
		batch.expiryDate !== null && batch.expiryDate < data.today;

	let batchId = $derived(
		product.batches.some((b) => String(b.id) === data.batchToWriteOff) ? data.batchToWriteOff : ''
	);
	/** An expired batch is normally written off whole, so its quantity and reason are filled in. */
	const expiredChoice = $derived(
		product.batches.find((b) => String(b.id) === batchId && isExpired(b))
	);
	let quantity = $derived(expiredChoice ? quantityInput(expiredChoice.quantity, product.unit) : '');
	let reason = $derived(expiredChoice ? 'Expired' : '');
</script>

<PageHeader
	title={product.name}
	description={[
		product.sku,
		`${formatQuantity(product.saleable, product.unit)} saleable`,
		`${formatQuantity(product.expired, product.unit)} expired`
	].join(' · ')}
>
	{#if product.active}
		<Button href="/stock/opening?product={product.id}" variant="outline">Add opening stock</Button>
	{:else}
		<Badge variant="outline">Inactive</Badge>
	{/if}
</PageHeader>
<FormMessage message={form && 'message' in form ? form.message : undefined} />

<div class="grid items-start gap-6 lg:grid-cols-3">
	<Card.Root class="lg:col-span-2">
		<Card.Header>
			<Card.Title><h2>Batches</h2></Card.Title>
			<Card.Description>In the order they are sold. Expired batches are not sold.</Card.Description>
		</Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Batch</Table.Head>
						<Table.Head>Expiry</Table.Head>
						<Table.Head>Received</Table.Head>
						<Table.Head class="text-right">Cost</Table.Head>
						<Table.Head class="text-right">Quantity</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each product.batches as batch (batch.id)}
						<Table.Row>
							<Table.Cell class="font-medium">{batchLabel(batch.id, batch.batchNumber)}</Table.Cell>
							<Table.Cell>
								{batch.expiryDate ? formatDate(batch.expiryDate) : 'No expiry'}
								{#if isExpired(batch)}<Badge variant="destructive">Expired</Badge>{/if}
							</Table.Cell>
							<Table.Cell>{formatDateTime(batch.receivedAt)}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatPrice(batch.cost, product.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(batch.quantity, product.unit)}
							</Table.Cell>
						</Table.Row>
					{:else}
						<Table.Row>
							<Table.Cell colspan={5} class="text-muted-foreground">No stock.</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>

	{#if product.batches.length > 0}
		<Card.Root>
			<Card.Header>
				<Card.Title><h2>Write off</h2></Card.Title>
				<Card.Description>Remove expired or damaged goods.</Card.Description>
			</Card.Header>
			<Card.Content>
				<form method="POST" use:enhance={toastSuccess}>
					<Field.FieldGroup>
						<Field.Field>
							<Field.FieldLabel for="batchId">Batch</Field.FieldLabel>
							<NativeSelect.Root
								id="batchId"
								name="batchId"
								class="w-full"
								bind:value={batchId}
								required
							>
								<NativeSelect.Option value="">Choose a batch</NativeSelect.Option>
								{#each product.batches as batch (batch.id)}
									<NativeSelect.Option value={String(batch.id)}>
										{batchLabel(batch.id, batch.batchNumber)} ·
										{formatQuantity(batch.quantity, product.unit)}
										{isExpired(batch) ? '· expired' : ''}
									</NativeSelect.Option>
								{/each}
							</NativeSelect.Root>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="quantity">
								Quantity ({product.unit === 'weight' ? 'kg' : 'pieces'})
							</Field.FieldLabel>
							<Input
								id="quantity"
								name="quantity"
								inputmode="decimal"
								autocomplete="off"
								bind:value={quantity}
								required
							/>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="reason">Reason</Field.FieldLabel>
							<Input id="reason" name="reason" bind:value={reason} required />
						</Field.Field>
						<Button type="submit" variant="destructive">Write off</Button>
					</Field.FieldGroup>
				</form>
			</Card.Content>
		</Card.Root>
	{/if}
</div>

<Card.Root>
	<Card.Header>
		<Card.Title><h2>Stock ledger</h2></Card.Title>
		<Card.Description>Every movement, newest first.</Card.Description>
	</Card.Header>
	<Card.Content>
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head>Time</Table.Head>
					<Table.Head>Movement</Table.Head>
					<Table.Head>Batch</Table.Head>
					<Table.Head class="text-right">Quantity</Table.Head>
					<Table.Head>Reason</Table.Head>
					<Table.Head>User</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each ledger.movements as movement (movement.id)}
					<Table.Row>
						<Table.Cell>{formatDateTime(movement.createdAt)}</Table.Cell>
						<Table.Cell>
							{movementLabels[movement.type]}
							{#if movement.type === 'count_adjustment'}
								<a href="/stock/counts/{movement.sourceId}" class="underline underline-offset-4">
									Count {movement.sourceId}
								</a>
							{:else if movement.document}
								<span class="text-muted-foreground">{movement.document}</span>
							{/if}
						</Table.Cell>
						<Table.Cell>{batchLabel(movement.batchId, movement.batchNumber)}</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{signed(movement.quantity, formatQuantity(movement.quantity, product.unit))}
						</Table.Cell>
						<Table.Cell class="whitespace-normal">{movement.reason || '–'}</Table.Cell>
						<Table.Cell>{movement.userName}</Table.Cell>
					</Table.Row>
				{:else}
					<Table.Row>
						<Table.Cell colspan={6} class="text-muted-foreground">No movements yet.</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</Card.Content>
	{#if ledger.pages > 1}
		<Card.Footer>
			<nav aria-label="Ledger pages" class="flex items-center gap-4">
				{#if ledger.page > 1}
					<Button href="?page={ledger.page - 1}" variant="outline" size="sm">Newer</Button>
				{/if}
				<span class="text-sm">Page {ledger.page} of {ledger.pages}</span>
				{#if ledger.page < ledger.pages}
					<Button href="?page={ledger.page + 1}" variant="outline" size="sm">Older</Button>
				{/if}
			</nav>
		</Card.Footer>
	{/if}
</Card.Root>
