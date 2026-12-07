<script lang="ts">
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';

	let { value = $bindable('') }: { value?: string } = $props();
	const id = $props.id();
</script>

<!--
@component Owner PIN typed at the counter.
Masked with CSS instead of `type="password"`, so the browser never offers to save the PIN.
-->
<Field.Field>
	<Field.FieldLabel for={id}>Owner PIN</Field.FieldLabel>
	<Input
		{id}
		name="pin"
		inputmode="numeric"
		autocomplete="off"
		maxlength={6}
		required
		style="-webkit-text-security: disc"
		bind:value
	/>
</Field.Field>
