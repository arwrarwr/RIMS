import type { pdcaStages, qualityCategories } from './server/db/schema.ts';

export type QualityCategory = (typeof qualityCategories)[number];
export type PdcaStage = (typeof pdcaStages)[number];

export const categoryLabels: Record<QualityCategory, string> = {
	billing_void: 'Voided bills',
	customer_return: 'Customer returns',
	goods_rejected: 'Rejected goods',
	stock_variance: 'Stock differences',
	cash_variance: 'Cash differences',
	customer_complaint: 'Complaints'
};

export const isQualityCategory = (value: string): value is QualityCategory =>
	Object.hasOwn(categoryLabels, value);

export const stageLabels: Record<PdcaStage, string> = {
	plan: 'Plan',
	do: 'Do',
	check: 'Check',
	act: 'Act',
	closed: 'Closed'
};

/** Carries a date range from one page to another. */
export const rangeQuery = (range: { from: string; to: string }) =>
	`from=${range.from}&to=${range.to}`;

/** Null when there is nothing to measure. */
export const percent = (part: number, whole: number) => (whole > 0 ? (part * 100) / whole : null);

export const formatPercent = (percent: number, decimals = 1) => `${percent.toFixed(decimals)}%`;
