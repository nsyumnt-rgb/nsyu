/** Product photos in display order: cover first, then the owner's order, then upload order. */
export function sortProductImages<T extends { id?: number; is_primary?: boolean; isPrimary?: boolean; sort_order?: number }>(
  images: T[] | null | undefined
): T[] {
  return [...(images || [])].sort(
    (a, b) =>
      Number(!!(b.is_primary ?? b.isPrimary)) - Number(!!(a.is_primary ?? a.isPrimary)) ||
      (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
      (a.id ?? 0) - (b.id ?? 0)
  );
}
