<script lang="ts">
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const message = $derived(form && 'message' in form ? form.message : undefined);
</script>

<PageHeader title="Settings" description="Store details printed on invoices" />
<FormMessage {message} />

<Card.Root class="max-w-xl">
	<Card.Content>
		<form method="POST" use:enhance={toastSuccess}>
			<Field.FieldGroup>
				<Field.Field>
					<Field.FieldLabel for="name">Store name</Field.FieldLabel>
					<Input id="name" name="name" value={data.store.name} required />
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="address">Address</Field.FieldLabel>
					<Textarea id="address" name="address" value={data.store.address} required />
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="phone">Phone</Field.FieldLabel>
					<Input id="phone" name="phone" type="tel" value={data.store.phone} />
				</Field.Field>
				<Field.Field>
					<Field.FieldLabel for="gstin">GSTIN</Field.FieldLabel>
					<Input id="gstin" name="gstin" value={data.store.gstin} />
				</Field.Field>
				<Button type="submit">Save</Button>
			</Field.FieldGroup>
		</form>
	</Card.Content>
</Card.Root>
