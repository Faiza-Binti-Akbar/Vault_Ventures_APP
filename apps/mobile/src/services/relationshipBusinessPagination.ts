export function appendUniqueBusinesses<T extends { id: string }>(current: T[], page: T[]): T[] {
  const seen = new Set<string>();
  return [...current, ...page].filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}
