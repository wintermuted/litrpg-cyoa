import type { ReactNode } from 'react';

/**
 * A footer button that opens a large native popover. The browser keeps one open at a time,
 * closes it on Escape or an outside click, and returns focus to the button.
 */
export function FooterPopover({
  id,
  title,
  status,
  label,
  className,
  children,
}: {
  id: string;
  title: string;
  /** Short state shown next to the title on the footer button. */
  status?: ReactNode;
  /** Accessible name for the popover, when it differs from the title. */
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <>
      <button type="button" className="footer-trigger" popovertarget={id}>
        <span className="footer-trigger-title">{title}</span>
        {status && <span className="footer-trigger-status">{status}</span>}
        <span className="footer-trigger-icon" aria-hidden="true">
          ▴
        </span>
      </button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        className={`footer-popover${className ? ` ${className}` : ''}`}
        aria-label={label}
        aria-labelledby={label ? undefined : headingId}
      >
        <header className="footer-popover-header">
          <h2 id={headingId}>{title}</h2>
          <button type="button" className="ghost" popovertarget={id} popovertargetaction="hide">
            Close
          </button>
        </header>
        <div className="settings-controls">{children}</div>
      </div>
    </>
  );
}
