import type { RequestEvent } from '@sveltejs/kit';
import type { SupplierInput } from '#lib/server/domain/purchasing.ts';
import { readForm } from '#lib/server/request.ts';

/** Reads a submitted supplier-form.svelte. */
export async function readSupplier(event: RequestEvent): Promise<SupplierInput> {
	const form = await readForm(event);
	return {
		name: form.text('name'),
		contactName: form.text('contactName'),
		phone: form.text('phone'),
		email: form.text('email'),
		address: form.text('address'),
		gstin: form.text('gstin'),
		active: form.data.has('active')
	};
}
