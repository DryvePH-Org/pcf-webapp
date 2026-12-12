// The departments to choose from in a liquidation: the ones this person used, most recent first, then the ones
// everyone else used, most used first. Departments were typed by hand, so "Ops" and "OPS" are one choice (the
// spelling used most wins).
export function departmentChoices(
  rows: { department: string | null; owner_id: string }[],
  ownerId: string,
  limit = 40,
): string[] {
  const spellings = new Map<string, Map<string, number>>();
  const uses = new Map<string, number>();
  const mine: string[] = [];
  // rows come newest first
  for (const row of rows) {
    const value = (row.department ?? "").replace(/\s+/g, " ").trim();
    if (!value) continue;
    const key = value.toUpperCase();
    const forKey = spellings.get(key) ?? new Map<string, number>();
    forKey.set(value, (forKey.get(value) ?? 0) + 1);
    spellings.set(key, forKey);
    uses.set(key, (uses.get(key) ?? 0) + 1);
    if (row.owner_id === ownerId && !mine.includes(key)) mine.push(key);
  }
  const spelling = (key: string) => [...spellings.get(key)!.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const others = [...uses.keys()].filter(key => !mine.includes(key)).sort((a, b) => uses.get(b)! - uses.get(a)! || a.localeCompare(b));
  return [...mine, ...others].slice(0, limit).map(spelling);
}
