/** Canonical name tokens used only to stage a possible account merge. */
function nameTokens(value: string | null | undefined): string[] {
  if (!value) return [];
  const normalized = value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return [...new Set(normalized.split(/\s+/).filter((token) => token.length > 1))];
}

/**
 * Requires at least two matching name parts. One shared given or family name
 * is too common to stage an identity merge safely.
 */
export function namesStronglyMatch(left: string | null | undefined, right: string | null | undefined): boolean {
  const leftTokens = nameTokens(left);
  const rightTokens = nameTokens(right);
  if (leftTokens.length < 2 || rightTokens.length < 2) return false;

  const rightSet = new Set(rightTokens);
  const shared = leftTokens.filter((token) => rightSet.has(token)).length;
  return shared >= 2 && shared / Math.min(leftTokens.length, rightTokens.length) >= 2 / 3;
}
