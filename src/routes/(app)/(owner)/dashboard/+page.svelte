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
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { formatDate } from '#lib/dates.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { formatRupees, rupeesInput } from '#lib/money.ts';
	import { formatPercent, rangeQuery } from '#lib/quality.ts';
	import type { KpiUnit } from '#lib/server/domain/kpis.ts';
	import type { PageProps } from './$types';
	import Graphs from './graphs.svelte';

	let { data, form }: PageProps = $props();

	const measured = $derived(data.kpis.filter((k) => k.onTrack !== null));
	const offTrack = $derived(measured.filter((k) => !k.onTrack));

	const onTimeTarget = $derived(
		data.kpis.find((k) => k.key === 'on_time_delivery_rate')?.target ?? 0
	);

	/** Where to look when a KPI is off track. */
	const details = $derived.by((): Record<(typeof data.kpis)[number]['key'], string> => {
		const range = rangeQuery(data.range);
		return {
			bill_error_rate: `/quality/control-chart?${range}`,
			return_rate: `/quality/issues?category=customer_return&${range}`,
			exception_rate: `/quality/audit?${range}`,
			payment_success_rate: '/day-closing',
			complaint_rate: `/quality/issues?category=customer_complaint&${range}`,
			inventory_accuracy: '/stock/counts',
			stockout_rate: '/stock/alerts',
			slow_moving_stock: `/reports?${range}`,
			expiry_write_off: '/stock/alerts',
			supplier_rejection_rate: `/quality/suppliers?${range}`,
			on_time_delivery_rate: `/quality/suppliers?${range}`,
			procurement_lead_time: '/purchase-orders?status=received',
			cash_variance: `/quality/issues?category=cash_variance&${range}`,
			failed_pin_attempts: `/quality/audit?action=user.pin_failed&${range}`,
			action_closure_rate: '/quality/actions'
		};
	});

	const formats: Record<KpiUnit, (value: number) => string> = {
		percent: formatPercent,
		money: formatRupees,
		days: (value) => `${value.toFixed(1)} days`,
		number: (value) => value.toFixed(1)
	};
	const inputUnits: Record<KpiUnit, string> = {
		percent: '%',
		money: 'rupees',
		days: 'days',
		number: ''
	};
</script>

<PageHeader title="Dashboard" description="Sales, quality and KPIs against their targets" />
<FormMessage {form} />
<PeriodFilter range={data.range} />

<Graphs graphs={data.graphs} range={data.range} {onTimeTarget} />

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
							<p class="text-3xl font-semibold">{formats[kpi.unit](kpi.value)}</p>
							<p>{kpi.detail}</p>
						{/if}
						<p class="text-muted-foreground">{kpi.definition}</p>
						<details class="mt-auto">
							<summary class="cursor-pointer">
								Target: {kpi.better === 'higher' ? 'at least' : 'at most'}
								{formats[kpi.unit](kpi.target)}
								<span class="text-muted-foreground underline underline-offset-4 print:hidden">
									Change
								</span>
							</summary>
							<!-- A new target needs a new input: resetting the form would show the old value. -->
							{#key kpi.target}
								<form
									method="POST"
									action="?/setTarget&{rangeQuery(data.range)}"
									class="pt-2"
									use:enhance={toastSuccess}
								>
									<input type="hidden" name="key" value={kpi.key} />
									<Field.Field orientation="horizontal">
										<Field.FieldLabel for="target-{kpi.key}" class="sr-only">
											{kpi.label} target
										</Field.FieldLabel>
										<Input
											id="target-{kpi.key}"
											name="target"
											inputmode="decimal"
											class="w-28"
											value={kpi.unit === 'money' ? rupeesInput(kpi.target) : String(kpi.target)}
											required
										/>
										<span>{inputUnits[kpi.unit]}</span>
										<Button type="submit" variant="secondary" size="sm">Save</Button>
									</Field.Field>
								</form>
							{/key}
						</details>
					</Card.Content>
				</Card.Root>
			</li>
		{/each}
	</ul>
</section>
