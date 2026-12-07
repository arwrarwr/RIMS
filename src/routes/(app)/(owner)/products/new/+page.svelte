<script lang="ts">
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import ProductForm from '../product-form.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<PageHeader title="New product" />
<FormMessage message={form?.message} />
<ProductForm categories={data.categories} brands={data.brands} gstRates={data.gstRates} />
