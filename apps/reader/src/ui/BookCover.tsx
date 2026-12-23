import type { CoverDef } from '@litrpg-cyoa/engine';
import { CONTENT_ATTRIBUTES } from './content';

/** The padlock shown on the tile of a locked entry. */
const LOCK_ICON = '🔒';

/**
 * Shows a book or campaign cover: the pulp artwork with its title and author, or a colored tile
 * with the cover emoji when there is no artwork or the entry is locked. The cover is decorative
 * and hidden from assistive technology.
 */
export function BookCover({
  entry: { cover, title, author },
  locked = false,
  eager = false,
}: {
  /** The book or campaign whose cover to show. The author line is left out when unset. */
  entry: { cover: CoverDef; title: string; author?: string };
  /** Whether to show a padlock tile instead of the cover. Defaults to `false`. */
  locked?: boolean;
  /**
   * Whether to load the artwork right away rather than lazily, for covers that are on screen
   * at first paint. Defaults to `false`.
   */
  eager?: boolean;
}) {
  if (!cover.artwork || locked) {
    return (
      <div className="cover" style={{ background: cover.color }} aria-hidden="true">
        {locked ? LOCK_ICON : cover.emoji}
      </div>
    );
  }

  return (
    <div className="pulp-cover" style={{ backgroundColor: cover.color }} aria-hidden="true">
      <div className="pulp-cover-title" {...CONTENT_ATTRIBUTES}>
        {title}
      </div>
      <img
        className="pulp-cover-art"
        src={`${import.meta.env.BASE_URL}covers/${cover.artwork}.webp`}
        alt=""
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
      {author && (
        <div className="pulp-cover-author" {...CONTENT_ATTRIBUTES}>
          {author}
        </div>
      )}
    </div>
  );
}
