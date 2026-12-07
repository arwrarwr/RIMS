<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import type { PurchaseOrderStatus } from '#lib/server/domain/purchasing.ts';

	let { status, late }: { status: PurchaseOrderStatus; late: boolean } = $props();

	const looks = {
		draft: ['Draft', 'outline'],
		sent: ['Sent', 'secondary'],
		partially_received: ['Partially received', 'secondary'],
		received: ['Received', 'default'],
		cancelled: ['Cancelled', 'outline']
	} as const;
</script>

<!-- @component Purchase order status, with a warning when the delivery is late. -->
<span class="inline-flex gap-1">
	<Badge variant={looks[status][1]}>{looks[status][0]}</Badge>
	{#if late}<Badge variant="destructive">Late</Badge>{/if}
</span>
