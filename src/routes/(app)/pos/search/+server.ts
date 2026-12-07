import { json } from '@sveltejs/kit';
import { findForTill } from '#lib/server/domain/sales.ts';
import { contextFrom } from '#lib/server/request.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) =>
	json(await findForTill(contextFrom(event), event.url.searchParams.get('q') ?? ''));
