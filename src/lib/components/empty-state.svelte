<script lang="ts">
	import * as Empty from '#lib/components/ui/empty/index.ts';

	let { text }: { text: string } = $props();
</script>

<!-- @component Says why a card or table has nothing to show. -->
<Empty.Root>
	<Empty.Header><Empty.Description>{text}</Empty.Description></Empty.Header>
</Empty.Root>
