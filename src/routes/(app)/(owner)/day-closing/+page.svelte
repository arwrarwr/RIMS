<script lang="ts">
	import { enhance } from '$app/forms';
	import EmptyState from '#lib/components/empty-state.svelte';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { formatRupees, parseRupees } from '#lib/money.ts';
	import { paymentLabels } from '#lib/payments.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let openingCash = $state('');
	let countedCash = $state('');
	const opening = $derived(parseRupees(openingCash));
	const counted = $derived(parseRupees(countedCash));
	const expected = $derived(opening === null ? null : opening + data.totals.cash.net);
</script>

{#snippet variance(amount: number)}
	{#if amount === 0}
		<Badge variant="secondary">Matches</Badge>
	{:else}
		<Badge variant="destructive">
			{formatRupees(Math.abs(amount))}
			{amount < 0 ? 'short' : 'over'}
		</Badge>
	{/if}
{/snippet}

<PageHeader title="Day closing" description="Compare the cash drawer with the day's bills">
	<form class="flex items-end gap-2">
		<Input
			name="date"
			type="date"
			aria-label="Day"
			max={data.today}
			value={data.date}
			required
			class="w-44"
		/>
		<Button type="submit" variant="outline">Show day</Button>
	</form>
</PageHeader>
<FormMessage {form} />

{#if data.unclosed.length > 0}
	<div class="flex flex-wrap items-center gap-2 text-sm">
		<span>Earlier days not closed:</span>
		{#each data.unclosed as date (date)}
			<Button variant="outline" size="sm" href="/day-closing?date={date}">
				{formatDate(date)}
			</Button>
		{/each}
	</div>
{/if}

<div class="grid items-start gap-6 lg:grid-cols-2">
	<Card.Root>
		<Card.Header>
			<Card.Title><h2>Totals for {formatDate(data.date)}</h2></Card.Title>
			<Card.Description>
				{data.totals.bills} bills, {data.totals.voided} voided
			</Card.Description>
		</Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Method</Table.Head>
						<Table.Head class="text-right">Received</Table.Head>
						<Table.Head class="text-right">Refunded</Table.Head>
						<Table.Head class="text-right">Net</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each ['cash', 'upi', 'card'] as const as method (method)}
						{@const total = data.totals[method]}
						<Table.Row>
							<Table.Cell>{paymentLabels[method]}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{formatRupees(total.in)}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{formatRupees(total.out)}</Table.Cell>
							<Table.Cell class="text-right font-medium tabular-nums">
								{formatRupees(total.net)}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		{#if data.closing}
			<Card.Header>
				<Card.Title><h2>Closed</h2></Card.Title>
				<Card.Description>
					Expected {formatRupees(data.closing.expectedCash)}, counted
					{formatRupees(data.closing.countedCash)}
				</Card.Description>
			</Card.Header>
			<Card.Content class="flex flex-col items-start gap-2">
				{@render variance(data.closing.variance)}
				{#if data.closing.notes}<p>{data.closing.notes}</p>{/if}
			</Card.Content>
		{:else}
			<Card.Header>
				<Card.Title><h2>Close {formatDate(data.date)}</h2></Card.Title>
				<Card.Description>
					This cannot be undone. No sale, void or return is possible on this day afterwards.
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<form method="POST" use:enhance={toastSuccess}>
					<input type="hidden" name="businessDate" value={data.date} />
					<Field.FieldGroup>
						<Field.Field>
							<Field.FieldLabel for="openingCash">Opening cash in ₹</Field.FieldLabel>
							<Input
								id="openingCash"
								name="openingCash"
								inputmode="decimal"
								autocomplete="off"
								required
								bind:value={openingCash}
							/>
						</Field.Field>
						<Field.Field>
							<Field.FieldLabel for="countedCash">Counted cash in ₹</Field.FieldLabel>
							<Input
								id="countedCash"
								name="countedCash"
								inputmode="decimal"
								autocomplete="off"
								required
								bind:value={countedCash}
							/>
						</Field.Field>
						<p class="flex flex-wrap items-center gap-2" aria-live="polite">
							Expected {expected === null ? '–' : formatRupees(expected)}
							{#if expected !== null && counted !== null}
								{@render variance(counted - expected)}
							{/if}
						</p>
						<Field.Field>
							<Field.FieldLabel for="notes">Notes (optional)</Field.FieldLabel>
							<Textarea id="notes" name="notes" />
						</Field.Field>
						{#if data.date === data.today}
							<Field.Field orientation="horizontal">
								<Checkbox id="confirmToday" name="confirmToday" required />
								<Field.FieldLabel for="confirmToday">
									Close today. This stops all sales, voids and returns for the rest of the day, and
									the day cannot be reopened.
								</Field.FieldLabel>
							</Field.Field>
						{/if}
						<Button type="submit">Close day</Button>
					</Field.FieldGroup>
				</form>
			</Card.Content>
		{/if}
	</Card.Root>
</div>

<Card.Root>
	<Card.Header><Card.Title><h2>Past closings</h2></Card.Title></Card.Header>
	<Card.Content>
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head>Day</Table.Head>
					<Table.Head class="text-right">Opening</Table.Head>
					<Table.Head class="text-right">Expected</Table.Head>
					<Table.Head class="text-right">Counted</Table.Head>
					<Table.Head>Difference</Table.Head>
					<Table.Head class="text-right">UPI</Table.Head>
					<Table.Head class="text-right">Card</Table.Head>
					<Table.Head>Closed by</Table.Head>
					<Table.Head>Notes</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each data.closings as closing (closing.id)}
					<Table.Row>
						<Table.Cell class="font-medium">{formatDate(closing.businessDate)}</Table.Cell>
						{#each [closing.openingCash, closing.expectedCash, closing.countedCash] as amount, i (i)}
							<Table.Cell class="text-right tabular-nums">{formatRupees(amount)}</Table.Cell>
						{/each}
						<Table.Cell>{@render variance(closing.variance)}</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{formatRupees(closing.upiTotal)}
						</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{formatRupees(closing.cardTotal)}
						</Table.Cell>
						<Table.Cell>{closing.closedBy}</Table.Cell>
						<Table.Cell class="whitespace-normal">{closing.notes}</Table.Cell>
					</Table.Row>
				{:else}
					<Table.Row>
						<Table.Cell colspan={9} class="whitespace-normal">
							<EmptyState text="No day has been closed yet." />
						</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</Card.Content>
</Card.Root>
