<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import type { SupplierInput } from '#lib/server/domain/purchasing.ts';

	let { supplier }: { supplier?: SupplierInput } = $props();
</script>

<!-- @component Supplier details, for a new supplier or an existing one. -->
<Card.Root class="max-w-2xl">
	<Card.Content>
		<form method="POST" use:enhance>
			<Field.FieldGroup>
				<Field.Field>
					<Field.FieldLabel for="name">Name</Field.FieldLabel>
					<Input id="name" name="name" value={supplier?.name} autocomplete="off" required />
				</Field.Field>
				<div class="grid gap-5 sm:grid-cols-2">
					<Field.Field>
						<Field.FieldLabel for="contactName">Contact person</Field.FieldLabel>
						<Input
							id="contactName"
							name="contactName"
							value={supplier?.contactName}
							autocomplete="off"
						/>
					</Field.Field>
					<Field.Field>
						<Field.FieldLabel for="phone">Phone</Field.FieldLabel>
						<Input id="phone" name="phone" type="tel" value={supplier?.phone} autocomplete="off" />
					</Field.Field>
					<Field.Field>
						<Field.FieldLabel for="email">Email</Field.FieldLabel>
						<Input
							id="email"
							name="email"
							type="email"
							value={supplier?.email}
							autocomplete="off"
						/>
					</Field.Field>
					<Field.Field>
						<Field.FieldLabel for="gstin">GSTIN</Field.FieldLabel>
						<Input id="gstin" name="gstin" value={supplier?.gstin} autocomplete="off" />
					</Field.Field>
				</div>
				<Field.Field>
					<Field.FieldLabel for="address">Address</Field.FieldLabel>
					<Textarea id="address" name="address" value={supplier?.address} />
				</Field.Field>
				<Field.Field orientation="horizontal">
					<Checkbox id="active" name="active" checked={supplier?.active ?? true} />
					<Field.FieldLabel for="active">Active, can receive new orders</Field.FieldLabel>
				</Field.Field>
				<div class="flex gap-2">
					<Button type="submit">Save supplier</Button>
					<Button href="/suppliers" variant="outline">Back</Button>
				</div>
			</Field.FieldGroup>
		</form>
	</Card.Content>
</Card.Root>
