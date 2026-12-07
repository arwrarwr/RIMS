import { expect, test } from '@playwright/test';
import { signIn } from './sign-in.ts';

test('pages are protected by role', async ({ page }) => {
	await page.goto('/users');
	await expect(page).toHaveURL('/login');

	await signIn(page, 'cashier');
	const refused = await page.goto('/users');
	expect(refused?.status()).toBe(403);
	const action = await page.request.post('/users?/setPin', {
		form: { pin: '9999' },
		headers: { origin: new URL(page.url()).origin }
	});
	expect(action.status()).toBe(403);
	await page.goto('/login');
	await page.context().clearCookies();

	await page.goto('/login', { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Open as Owner' }).click();
	await page.waitForURL('/dashboard');
	await page.goto('/users');
	await expect(page.getByRole('cell', { name: 'cashier@demo.local' })).toBeVisible();
});
