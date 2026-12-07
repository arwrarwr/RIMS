import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4173);
const origin = `http://localhost:${port}`;

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	workers: 1,
	// Edge ships with Windows, so no browser download is needed.
	use: { baseURL: origin, channel: 'msedge' },
	webServer: {
		command: `bun e2e/setup.ts && bun run build && bun run preview --port ${port} --strictPort`,
		port,
		timeout: 180_000,
		env: {
			DATABASE_URL: 'file:e2e.db',
			DATABASE_AUTH_TOKEN: '',
			DEMO_PASSWORD: 'password123',
			ORIGIN: origin,
			BETTER_AUTH_SECRET: 'only-for-end-to-end-tests-0123456789'
		}
	}
});
