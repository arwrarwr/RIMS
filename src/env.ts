import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	DATABASE_URL: { description: 'The database connection string.' },
	DATABASE_AUTH_TOKEN: {
		description: 'Turso auth token. Leave empty for a local database file.',
		schema: (value) => value ?? ''
	},
	ORIGIN: { description: 'The app origin, e.g. `http://localhost:5173`.' },
	BETTER_AUTH_SECRET: { description: 'Secret used to sign sessions. At least 32 characters.' }
});
