import type { CoverDef } from '@litrpg-cyoa/engine';

export function BookCover({
  entry: { cover, title, author },
  locked = false,
  eager = false,
}: {
  entry: { cover: CoverDef; title: string; author?: string };
  locked?: boolean;
  eager?: boolean;
}) {
  if (!cover.artwork || locked) {
    return (
      <div className="cover" style={{ background: cover.color }} aria-hidden="true">
        {locked ? '🔒' : cover.emoji}
      </div>
    );
  }

  return (
    <div className="pulp-cover" style={{ backgroundColor: cover.color }} aria-hidden="true">
      <div className="pulp-cover-title">{title}</div>
      <img
        className="pulp-cover-art"
        src={`${import.meta.env.BASE_URL}covers/${cover.artwork}.webp`}
        alt=""
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
      {author && <div className="pulp-cover-author">{author}</div>}
    </div>
  );
}
