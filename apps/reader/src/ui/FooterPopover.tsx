import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** The decorative arrow on a footer button, showing that it opens upward. */
const OPEN_ICON = '▴';

/**
 * Shows a footer button that opens a large native popover. The browser keeps one open at a time,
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
  /** The popover element's id, unique on the page. Also the prefix of its heading's id. */
  id: string;
  /** The title shown on the footer button and as the popover's heading. */
  title: string;
  /** Short state shown next to the title on the footer button. Nothing is shown when unset. */
  status?: ReactNode;
  /** Accessible name for the popover, when it differs from the title. Defaults to the heading. */
  label?: string;
  /** An extra class name for the popover element. */
  className?: string;
  /** The popover's content, shown under its header. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const headingId = `${id}-heading`;
  return (
    <>
      <button type="button" className="footer-trigger" popovertarget={id}>
        <span className="footer-trigger-title">{title}</span>
        {status && <span className="footer-trigger-status">{status}</span>}
        <span className="footer-trigger-icon" aria-hidden="true">
          {OPEN_ICON}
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
            {t('app.popover.close')}
          </button>
        </header>
        <div className="settings-controls">{children}</div>
      </div>
    </>
  );
}
