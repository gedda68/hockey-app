// lib/tournaments/idList.ts — the tournament form keeps its list of associations as comma separated ids; these helpers
// let a picker add and remove ids without ever producing duplicates or stray commas.
export const parseIds = (text: string): string[] => [...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))];
export const joinIds = (ids: string[]): string => ids.join(", ");
export const addId = (text: string, id: string): string => joinIds(parseIds(`${text},${id}`));
export const removeId = (text: string, id: string): string => joinIds(parseIds(text).filter((x) => x !== id));
