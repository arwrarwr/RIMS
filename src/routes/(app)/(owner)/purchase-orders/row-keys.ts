/** Keys of the repeated rows in a form. Each row posts its key as `row` and its fields as `<name>-<key>`. */
export const rowKeys = (data: FormData) =>
	data.getAll('row').filter((key) => typeof key === 'string');
