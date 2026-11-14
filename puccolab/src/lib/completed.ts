/** Disciplina já cursada e o período em que foi cursada (null: não informado). */
export type CompletedSubject = { code: string; period: number | null };

/**
 * Agrupa as cursadas por período, do 1º em diante, com "sem período" por último.
 * Dentro de cada período, por código.
 */
export function groupByPeriod(list: CompletedSubject[]) {
  const map = new Map<number | null, string[]>();
  for (const c of list) {
    const codes = map.get(c.period) ?? [];
    codes.push(c.code);
    map.set(c.period, codes);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a ?? 99) - (b ?? 99))
    .map(([period, codes]) => ({ period, codes: codes.sort() }));
}
