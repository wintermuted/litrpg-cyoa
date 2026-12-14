/** The scrolling region between the fixed header and footer. */
export const CONTENT_ID = 'app-content';

export function scrollContentToTop(behavior: ScrollBehavior) {
  document.getElementById(CONTENT_ID)?.scrollTo({ top: 0, behavior });
}
