/**
 * Validates a `cover.artwork` value: a lowercase id with hyphens between words.
 *
 * @param value - The raw value. `undefined` when the field is missing.
 * @param error - Called with a message if the value is invalid.
 * @returns The artwork id, or `undefined` if the value is missing or invalid.
 */
export function compileCoverArtwork(
  value: unknown,
  error: (message: string) => void,
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) return value;
  error("'cover.artwork' must be a lowercase artwork ID separated by hyphens");
}
