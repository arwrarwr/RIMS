import { lineAmount } from '#lib/money.ts';
import type { PaymentMethod } from '#lib/payments.ts';
import type { Bill, CheckoutInput, TillProduct } from '#lib/server/domain/sales.ts';

export interface TillLine {
	key: number;
	product: TillProduct;
	quantity: number;
	discount: number;
	discountReason: string;
}

/** Before discount. */
export const grossAmount = ({ product, quantity }: TillLine) =>
	lineAmount(product.unit, quantity, product.price);

export interface CheckoutReply {
	bill?: Bill;
	/** The cart had been billed before; nothing was billed or charged again. */
	alreadyCompleted?: boolean;
	/** The bill made from this cart before it changed. The cart needs a new checkout key. */
	billedAs?: { saleId: number; invoiceNumber: string };
	/** Why the request was refused. */
	message?: string;
	/** No clear answer, so the same request must be sent again. */
	unclear?: boolean;
}

export type Pay = (
	step: 'check' | 'complete' | 'failed' | 'timed_out',
	payment: CheckoutInput['payment'],
	ownerPin: string
) => Promise<CheckoutReply>;

export interface PayDialogProps {
	method: PaymentMethod;
	total: number;
	storeName: string;
	/** The cart has a discount, which the Owner approves with a PIN. */
	needsPin: boolean;
	pay: Pay;
	onclose: () => void;
}

export async function postCheckout(body: unknown): Promise<CheckoutReply> {
	try {
		const response = await fetch('/pos/checkout', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		if (response.ok || response.status === 400) {
			const reply = (await response.json()) as CheckoutReply;
			if (reply.bill) reply.bill.createdAt = new Date(reply.bill.createdAt);
			return reply;
		}
	} catch {
		// Handled below: the request may or may not have reached the server.
	}
	return {
		unclear: true,
		message: 'No clear answer from the server. Try again: the cart cannot be billed twice.'
	};
}
