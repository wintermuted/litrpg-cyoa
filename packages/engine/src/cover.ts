export function compileCoverArtwork(
  value: unknown,
  error: (message: string) => void,
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) return value;
  error("'cover.artwork' must be a lowercase artwork ID separated by hyphens");
}
