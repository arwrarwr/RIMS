/**
 * A random id for a request key. Browsers offer crypto.randomUUID() only on
 * https and localhost, but the till is also opened by its local network address.
 */
export const randomId = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
		byte.toString(16).padStart(2, '0')
	).join('');
