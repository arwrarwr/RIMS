import type { Role } from '#lib/server/domain/context.ts';

declare global {
	namespace App {
		interface Locals {
			user?: { id: string; name: string; role: Role };
		}
	}
}

export {};
