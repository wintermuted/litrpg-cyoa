/** The scrolling region between the fixed header and footer. */
export const CONTENT_ID = 'app-content';

/** Scrolls the main content region back to the top. */
export function scrollContentToTop(behavior: ScrollBehavior) {
  document.getElementById(CONTENT_ID)?.scrollTo({ top: 0, behavior });
}
