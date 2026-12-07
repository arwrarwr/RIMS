<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.ts';

	let { status }: { status: 'draft' | 'posted' | 'cancelled' } = $props();
	const variants = { draft: 'default', posted: 'secondary', cancelled: 'outline' } as const;
</script>

<Badge variant={variants[status]} class="capitalize">{status}</Badge>
