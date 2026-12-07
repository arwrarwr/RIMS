<script lang="ts">
	import { enhance } from '$app/forms';
	import { toast } from 'svelte-sonner';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';

	let {
		label,
		action,
		oncreated
	}: { label: string; action: string; oncreated: (id: number) => void } = $props();
	const id = $props.id();
</script>

<!-- @component Adds a category or brand without leaving the product form. -->
<form
	method="POST"
	{action}
	use:enhance={() =>
		async ({ result, update }) => {
			// The action belongs to the product list, but the user stays here.
			await update({ navigate: false });
			if (result.type === 'success') {
				oncreated(Number(result.data?.id));
				toast.success(String(result.data?.success));
			}
		}}
>
	<Field.Field>
		<Field.FieldLabel for={id}>{label}</Field.FieldLabel>
		<div class="flex gap-2">
			<Input {id} name="name" autocomplete="off" required />
			<Button type="submit" variant="outline">Add</Button>
		</div>
	</Field.Field>
</form>
