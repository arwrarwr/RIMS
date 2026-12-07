import type { Page } from '@playwright/test';

/** Signs in with an account created by setup.ts. */
export async function signIn(page: Page, who: 'owner' | 'cashier') {
	await page.goto('/login', { waitUntil: 'networkidle' });
	await page.getByLabel('Email').fill(`${who}@example.com`);
	await page.getByLabel('Password').fill('password123');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((url) => url.pathname !== '/login');
}
