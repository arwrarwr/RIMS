/** A link to the same page with some query parameters changed. Null removes one. */
export function withParams(
	current: { searchParams: Iterable<[string, string]> },
	changes: Record<string, string | null>
): string {
	const params = new URLSearchParams([...current.searchParams]);
	for (const [name, value] of Object.entries(changes)) {
		if (value === null) params.delete(name);
		else params.set(name, value);
	}
	return `?${params}`;
}
