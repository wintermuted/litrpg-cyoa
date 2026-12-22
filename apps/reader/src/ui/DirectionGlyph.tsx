/** A right arrow, the glyph {@link DirectionGlyph} shows unless told otherwise. */
const ARROW = '→';

/**
 * Shows a decorative glyph that points along the reading direction, such as an arrow from one
 * thing to the next. It faces as given in left-to-right languages and is mirrored in
 * right-to-left ones. Assistive technology skips it, and reads `label` instead when there is one.
 */
export function DirectionGlyph({
  glyph = ARROW,
  label,
}: {
  /** The glyph, facing as it should in left-to-right text. Defaults to {@link ARROW}. */
  glyph?: string;
  /** Text read in its place by assistive technology. Nothing is read when unset. */
  label?: string;
}) {
  return (
    <>
      <span className="direction-glyph" aria-hidden="true">
        {glyph}
      </span>
      {label && <span className="visually-hidden">{label}</span>}
    </>
  );
}
