/**
 * Validate a plate name against path-segment rules.
 *
 * Banning `--` and edge hyphens keeps the `/` to `--` class-prefix encoding in `classify.ts`
 * injective, which preserves stitched plate isolation (ADR 0007).
 *
 * @internal
 */
export function isValidPlateName(name: string): boolean {
  return /^\w+(?:-\w+)*(?:\/\w+(?:-\w+)*)*$/.test(name)
}
