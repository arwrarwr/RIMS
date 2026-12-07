<script lang="ts">
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import SupplierForm from '../supplier-form.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<PageHeader title={data.supplier.name} />
<FormMessage {form} />
<SupplierForm supplier={data.supplier} />
