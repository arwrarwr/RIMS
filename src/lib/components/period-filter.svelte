<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { addDays, dateInIndia } from '#lib/dates.ts';
	import { withParams } from '#lib/url.ts';

	let {
		range,
		children
	}: {
		range: { from: string; to: string };
		/** More filter fields. */
		children?: Snippet;
	} = $props();

	/** Keeps the other filters, but not the page number or a selected day. */
	function lastDays(days: number) {
		const to = dateInIndia(new Date());
		return withParams(page.url, { from: addDays(to, 1 - days), to, page: null, day: null });
	}
</script>

<!-- @component Date range filter kept in the URL as `from` and `to`. -->
<form class="flex flex-wrap items-end gap-3 print:hidden">
	<Field.Field class="w-auto">
		<Field.FieldLabel for="from">From</Field.FieldLabel>
		<Input id="from" name="from" type="date" value={range.from} required />
	</Field.Field>
	<Field.Field class="w-auto">
		<Field.FieldLabel for="to">To</Field.FieldLabel>
		<Input id="to" name="to" type="date" value={range.to} required />
	</Field.Field>
	{@render children?.()}
	<Button type="submit" variant="secondary">Apply</Button>
	{#each [30, 90, 365] as days (days)}
		<Button href={lastDays(days)} variant="ghost">{days} days</Button>
	{/each}
</form>
