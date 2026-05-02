export const translateFields = (
	data: Record<string, unknown>,
	lang: string,
	fields: { id: number; name: string; translations: Record<string, string> }[],
) => {
	return Object.keys(data).reduce(
		(acc, key) => {
			const field = fields.find((field) => field.name === key);
			const translatedKey = String(
				field?.translations[lang] ?? field?.name ?? key,
			);
			acc[translatedKey] = data[key];
			return acc;
		},
		{} as Record<string, unknown>,
	);
};
