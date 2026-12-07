<script lang="ts">
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import SupplierForm from '../supplier-form.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<PageHeader title="New supplier" />
<FormMessage message={form?.message} />
<SupplierForm />
