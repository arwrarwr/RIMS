<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.ts';

	let { message }: { message?: string } = $props();
</script>

<!-- @component The error returned by a form action, if any. -->
{#if message}
	<Alert.Root variant="destructive">
		<Alert.Description>{message}</Alert.Description>
	</Alert.Root>
{/if}
