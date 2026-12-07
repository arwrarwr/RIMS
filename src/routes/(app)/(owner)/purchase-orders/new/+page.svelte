<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import OrderForm from '../order-form.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<PageHeader title="New purchase order" />
<OrderForm choices={data.choices} back="/purchase-orders" {form} />
