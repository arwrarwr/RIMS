/** Money is integer paise. Quantities are integer pieces or grams. */

export type Unit = 'piece' | 'weight';

/** Price of a quantity; weight prices are per kilogram. */
export function lineAmount(unit: Unit, quantity: number, price: number): number {
	return unit === 'weight' ? Math.round((quantity * price) / 1000) : quantity * price;
}

/**
 * Splits a GST-inclusive amount. CGST and SGST are always equal, so an odd
 * paisa of tax goes to the taxable value.
 */
export function splitGst(amount: number, gstRate: number) {
	const tax = amount - Math.round((amount * 10_000) / (10_000 + gstRate));
	const half = Math.floor(tax / 2);
	return { taxable: amount - 2 * half, cgst: half, sgst: half };
}

/** Parses '12.50' without floating point. Null unless it is a plain non-negative number. */
function parseDecimal(value: string, decimals: number): number | null {
	const match = /^(\d{1,9})(?:\.(\d+))?$/.exec(value.trim());
	if (!match) return null;
	const fraction = match[2] ?? '';
	if (fraction.length > decimals) return null;
	return Number(match[1] + fraction.padEnd(decimals, '0'));
}

/** Rupees typed by a person to paise. */
export const parseRupees = (value: string) => parseDecimal(value, 2);

/** Typed pieces, or typed kilograms converted to grams. */
export const parseQuantity = (value: string, unit: Unit) =>
	parseDecimal(value, unit === 'weight' ? 3 : 0);

export const unitLabel = (unit: Unit) => (unit === 'weight' ? 'kg' : 'pc');

/** Grams as kilograms, so that 1 kg weighs as much in a ranking or total as 1 piece. */
export const comparableQuantity = (quantity: number, unit: Unit) =>
	unit === 'weight' ? quantity / 1000 : quantity;

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export const formatRupees = (paise: number) => rupees.format(paise / 100);

/** Plain rupees for an input field. */
export const rupeesInput = (paise: number) => (paise / 100).toFixed(2);

export const formatQuantity = (quantity: number, unit: Unit) =>
	unit === 'weight' ? `${(quantity / 1000).toFixed(3)} kg` : `${quantity} pc`;

/** Plain pieces or kilograms for an input field. */
export const quantityInput = (quantity: number, unit: Unit) =>
	String(comparableQuantity(quantity, unit));

export const formatPrice = (price: number, unit: Unit) =>
	formatRupees(price) + (unit === 'weight' ? '/kg' : '');

export const formatGst = (rate: number) => `${rate / 100}%`;
