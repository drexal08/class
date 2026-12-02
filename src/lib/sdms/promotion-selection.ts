/** A person selected more than once still moves only once. */
export function uniquePromotionMemberIds(ids: string[]): string[] {
  return [...new Set(ids.filter((id) => id.length > 0))];
}
