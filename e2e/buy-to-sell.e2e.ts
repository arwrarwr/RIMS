import { expect, test } from '@playwright/test';
import { addDays, dateInIndia } from '../src/lib/dates.ts';
import { signIn } from './sign-in.ts';

test('goods are ordered, received, sold and printed on a bill', async ({ page }) => {
	const today = dateInIndia(new Date());
	await signIn(page, 'owner');

	await page.goto('/products/new', { waitUntil: 'networkidle' });
	await page.getByLabel('New category').fill('Bakery');
	await page
		.locator('form')
		.filter({ has: page.getByLabel('New category') })
		.getByRole('button', { name: 'Add' })
		.click();
	await expect(page.locator('#categoryId option', { hasText: 'Bakery' })).toBeAttached();
	await page.locator('#categoryId').selectOption({ label: 'Bakery' });
	await page.locator('#name').fill('Fruit Cake');
	await page.locator('#sku').fill('CAKE-1');
	await page.locator('#barcode').fill('2000000000015');
	await page.locator('#hsn').fill('1905');
	await page.locator('#gstRate').selectOption({ label: '5%' });
	await page.locator('#price').fill('105');
	await page.locator('#reorderLevel').fill('2');
	await page.getByRole('button', { name: 'Save product' }).click();
	await page.waitForURL((url) => url.pathname !== '/products/new');

	await page.goto('/suppliers/new', { waitUntil: 'networkidle' });
	await page.locator('#name').fill('Cake Supplier');
	await page.getByRole('button', { name: 'Save supplier' }).click();
	await page.waitForURL((url) => url.pathname !== '/suppliers/new');

	await page.goto('/purchase-orders/new', { waitUntil: 'networkidle' });
	await page.locator('#supplierId').selectOption({ label: 'Cake Supplier' });
	await page.locator('#expectedDate').fill(today);
	const product = page.getByLabel('Product 1', { exact: true });
	const option = product.locator('option', { hasText: 'Fruit Cake' });
	await product.selectOption(await option.getAttribute('value'));
	await page.getByLabel('Quantity 1').fill('10');
	await page.getByLabel('Cost 1').fill('80');
	await page.getByRole('button', { name: 'Save draft' }).click();
	await page.getByRole('button', { name: 'Mark as sent' }).click();

	// Two of the ten are damaged, so only eight may reach the shelf.
	await page.getByRole('link', { name: 'Receive goods' }).click();
	await page.waitForLoadState('networkidle');
	await page.getByLabel(/^Accepted/).fill('8');
	await page.getByLabel(/^Rejected/).fill('2');
	await page.getByLabel('Reason for rejecting').fill('Crushed boxes');
	await page.getByLabel('Expiry date').fill(addDays(today, 10));
	await page.getByRole('button', { name: 'Save goods receipt' }).click();
	await page.waitForURL((url) => !url.pathname.endsWith('/receive'));
	await page.goto('/quality/issues');
	await expect(page.getByText('Crushed boxes').first()).toBeVisible();

	await page.context().clearCookies();
	await signIn(page, 'cashier');
	await page.waitForLoadState('networkidle');
	await page.locator('#scan').fill('2000000000015');
	await page.locator('#scan').press('Enter');
	await expect(page.getByLabel('Quantity of Fruit Cake')).toHaveValue('1');
	await page.keyboard.press('F2');
	await page.getByLabel('Cash received in ₹').fill('200');
	await page.getByRole('button', { name: 'Complete sale' }).click();

	await page.getByRole('link', { name: 'Open bill' }).click();
	await page.waitForURL(/\/bills\/\d+$/);
	await page.emulateMedia({ media: 'print' });
	const printed = page.locator('body');
	await expect(printed).toContainText(/\d\d-\d\d\/000001/);
	await expect(printed).toContainText('27ABCDE1234F1Z5');
	await expect(printed).toContainText('₹105.00');
	await expect(printed).toContainText('CGST');
	await page.emulateMedia({ media: 'screen' });

	await page.goto('/lookup?q=CAKE-1');
	await expect(page.getByText('7 pc')).toBeVisible();
});
