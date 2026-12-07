import { json } from '@sveltejs/kit';
import { DomainError } from '#lib/server/domain/context.ts';
import {
	CartChangedError,
	checkCheckout,
	type CheckoutInput,
	completeSale,
	getBill,
	recordFailedPayment
} from '#lib/server/domain/sales.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { CheckoutReply } from '../till.ts';
import type { RequestHandler } from './$types';

/**
 * One step of a checkout. `check` runs before the demo gateway opens; the other
 * steps report what the gateway answered, or complete a cash sale.
 */
export const POST: RequestHandler = async (event) => {
	const ctx = contextFrom(event);
	try {
		const { step, input } = readCheckout(await event.request.json());
		const reply = async (saleId: number, alreadyCompleted: boolean) =>
			json({ bill: await getBill(ctx, saleId), alreadyCompleted } satisfies CheckoutReply);

		if (step === 'check') {
			const { saleId } = await checkCheckout(ctx, input);
			return saleId ? await reply(saleId, true) : json({} satisfies CheckoutReply);
		}
		if (step === 'complete') {
			const { saleId, alreadyCompleted } = await completeSale(ctx, input);
			return await reply(saleId, alreadyCompleted);
		}
		if ((step === 'failed' || step === 'timed_out') && input.payment.method !== 'cash') {
			await recordFailedPayment(ctx, {
				...input.payment,
				checkoutKey: input.checkoutKey,
				status: step,
				amount: input.shownTotal
			});
			return json({} satisfies CheckoutReply);
		}
		throw new DomainError('The checkout request is not valid.');
	} catch (e) {
		if (!(e instanceof DomainError)) throw e;
		// A technical failure behind a reversed payment.
		if (e.cause && !(e.cause instanceof DomainError)) console.error(e.cause);
		const changed =
			e instanceof CartChangedError
				? { saleId: e.saleId, invoiceNumber: e.invoiceNumber }
				: undefined;
		return json({ message: e.message, billedAs: changed } satisfies CheckoutReply, {
			status: 400
		});
	}
};

/** Gives untrusted JSON the right types. The domain layer checks the values. */
function readCheckout(body: unknown): { step: string; input: CheckoutInput } {
	const record = (value: unknown) => Object(value) as Record<string, unknown>;
	const text = (value: unknown) => (typeof value === 'string' ? value : '');
	const number = (value: unknown) => (typeof value === 'number' ? value : NaN);
	const data = record(body);
	const paid = record(data.payment);
	return {
		step: text(data.step),
		input: {
			checkoutKey: text(data.checkoutKey),
			lines: (Array.isArray(data.lines) ? data.lines : []).map(record).map((line) => ({
				productId: number(line.productId),
				quantity: number(line.quantity),
				discount: number(line.discount),
				discountReason: text(line.discountReason)
			})),
			shownTotal: number(data.shownTotal),
			customerPhone: text(data.customerPhone),
			ownerPin: text(data.ownerPin),
			payment:
				paid.method === 'upi' || paid.method === 'card'
					? { method: paid.method, gatewayReference: text(paid.gatewayReference) }
					: { method: 'cash', tendered: number(paid.tendered) }
		}
	};
}
