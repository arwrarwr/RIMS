<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import PeriodFilter from '#lib/components/period-filter.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { formatRupees, rupeesInput } from '#lib/money.ts';
	import { formatPercent, rangeQuery } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const message = $derived(form && 'message' in form ? form.message : undefined);

	const measured = $derived(data.kpis.filter((k) => k.onTrack !== null));
	const offTrack = $derived(measured.filter((k) => !k.onTrack));

	/** Where to look when a KPI is off track. */
	const details = $derived.by((): Record<(typeof data.kpis)[number]['key'], string> => {
		const range = rangeQuery(data.range);
		return {
			bill_error_rate: `/quality/control-chart?${range}`,
			return_rate: `/quality/issues?category=customer_return&${range}`,
			complaint_rate: `/quality/issues?category=customer_complaint&${range}`,
			inventory_accuracy: '/stock/counts',
			stockout_rate: '/stock/alerts',
			expiry_write_off: '/stock/alerts',
			supplier_rejection_rate: `/quality/suppliers?${range}`,
			on_time_delivery_rate: `/quality/suppliers?${range}`,
			cash_variance: `/quality/issues?category=cash_variance&${range}`,
			action_closure_rate: '/quality/actions'
		};
	});

	const format = (unit: 'percent' | 'money', value: number) =>
		unit === 'money' ? formatRupees(value) : formatPercent(value);
</script>

<PageHeader title="Dashboard" description="Quality KPIs against their targets" />
<FormMessage {message} />
<PeriodFilter range={data.range} />

<section class="flex flex-col gap-4">
	<h2 class="text-lg font-medium">
		{#if measured.length === 0}
			No data yet
		{:else if offTrack.length === 0}
			All {measured.length} measured KPIs are on track
		{:else}
			{offTrack.length} of {measured.length} measured KPIs {offTrack.length === 1 ? 'is' : 'are'} off
			track
		{/if}
		<span class="text-sm font-normal text-muted-foreground">
			{formatDate(data.range.from)} to {formatDate(data.range.to)}
		</span>
	</h2>

	<ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
		{#each data.kpis as kpi (kpi.key)}
			<li class="flex">
				<Card.Root class="w-full break-inside-avoid">
					<Card.Header>
						<Card.Title>
							<h3>
								<a href={details[kpi.key]} class="underline-offset-4 hover:underline">
									{kpi.label}
								</a>
							</h3>
						</Card.Title>
						<Card.Action>
							{#if kpi.onTrack === null}
								<Badge variant="outline">No data</Badge>
							{:else if kpi.onTrack}
								<Badge variant="secondary"><CheckIcon data-icon="inline-start" />On track</Badge>
							{:else}
								<Badge variant="destructive">
									<TriangleAlertIcon data-icon="inline-start" />Off track
								</Badge>
							{/if}
						</Card.Action>
					</Card.Header>
					<Card.Content class="flex flex-1 flex-col gap-2">
						{#if kpi.value === null}
							<p class="text-3xl font-semibold text-muted-foreground">No data</p>
							<p class="text-muted-foreground">Nothing to measure in this period</p>
						{:else}
							<p class="text-3xl font-semibold">{format(kpi.unit, kpi.value)}</p>
							<p>{kpi.detail}</p>
						{/if}
						<p class="text-muted-foreground">{kpi.definition}</p>
						<details class="mt-auto">
							<summary class="cursor-pointer">
								Target: {kpi.better === 'higher' ? 'at least' : 'at most'}
								{format(kpi.unit, kpi.target)}
								<span class="text-muted-foreground underline underline-offset-4 print:hidden">
									Change
								</span>
							</summary>
							<!-- A new target needs a new input: resetting the form would show the old value. -->
							{#key kpi.target}
								<form
									method="POST"
									action="?/setTarget&{rangeQuery(data.range)}"
									class="flex items-center gap-2 pt-2"
									use:enhance={toastSuccess}
								>
									<input type="hidden" name="key" value={kpi.key} />
									<input type="hidden" name="unit" value={kpi.unit} />
									<Label for="target-{kpi.key}" class="sr-only">{kpi.label} target</Label>
									<Input
										id="target-{kpi.key}"
										name="target"
										inputmode="decimal"
										class="w-28"
										value={kpi.unit === 'money' ? rupeesInput(kpi.target) : String(kpi.target)}
										required
									/>
									<span>{kpi.unit === 'money' ? 'rupees' : '%'}</span>
									<Button type="submit" variant="secondary" size="sm">Save</Button>
								</form>
							{/key}
						</details>
					</Card.Content>
				</Card.Root>
			</li>
		{/each}
	</ul>
</section>
