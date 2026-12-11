export type PaymentMethod = 'cash' | 'upi' | 'card';

export const paymentLabels: Record<PaymentMethod, string> = {
	cash: 'Cash',
	upi: 'UPI',
	card: 'Card'
};

/** A real address: whoever scans the till's QR code and confirms sends real money to it. */
export const UPI_ID = 'arayana788@okhdfcbank';

/** The link inside a UPI QR code. `amount` is in paise. */
export const upiLink = (payee: string, amount: number) =>
	`upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent(payee)}&am=${(amount / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent('Demo, do not pay')}`;

/**
 * Refund for `quantity` more of a bill line when `returned` already came back.
 * Follows the running total, so partial returns add up to exactly what was paid.
 */
export function refundFor(
	line: { total: number; quantity: number },
	returned: number,
	quantity: number
): number {
	const upTo = (amount: number) => Math.round((line.total * amount) / line.quantity);
	return upTo(returned + quantity) - upTo(returned);
}

/** Day 7 after the sale is still allowed. */
export const RETURN_DAYS = 7;
