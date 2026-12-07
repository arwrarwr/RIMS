import type { SubmitFunction } from '$app/forms';
import { toast } from 'svelte-sonner';

/** For `use:enhance`: shows the action's `success` text as a toast. */
export const toastSuccess: SubmitFunction<{ success?: string }> = () => {
	return async ({ result, update }) => {
		await update();
		if (result.type === 'success' && result.data?.success) toast.success(result.data.success);
	};
};
