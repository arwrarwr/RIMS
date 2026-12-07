<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.ts';

	let {
		form,
		message
	}: {
		/** The `form` prop of a page, whose actions may return a `message`. */
		form?: object | null;
		message?: string;
	} = $props();

	const text = $derived(form && 'message' in form ? (form.message as string | undefined) : message);
</script>

<!-- @component The error returned by a form action, or another message, if any. -->
{#if text}
	<Alert.Root variant="destructive">
		<Alert.Description>{text}</Alert.Description>
	</Alert.Root>
{/if}
