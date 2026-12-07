import type { stockMovementTypes } from '#lib/server/db/schema.ts';

export const movementLabels: Record<(typeof stockMovementTypes)[number], string> = {
	opening: 'Opening stock',
	receipt: 'Goods receipt',
	sale: 'Sale',
	void: 'Void',
	return: 'Return',
	write_off: 'Write-off',
	count_adjustment: 'Count adjustment'
};

export const batchLabel = (batchId: number, batchNumber: string) => batchNumber || `#${batchId}`;

/** A formatted quantity with an explicit plus sign when it is positive. */
export const signed = (quantity: number, formatted: string) =>
	quantity > 0 ? `+${formatted}` : formatted;

/** A record id or page number from the URL. Null when it is not a number. */
export const numberFromUrl = (value: string | null) =>
	value !== null && /^\d{1,15}$/.test(value) ? Number(value) : null;
