/**
 * The attributes that mark book text, which stays English in every language. They give its
 * language, keep it left to right inside a right-to-left page, so its punctuation stays at the
 * end, and stop translation tools from changing it. Spread them onto the element that holds the
 * text.
 */
export const CONTENT_ATTRIBUTES = { lang: 'en', dir: 'ltr', translate: 'no' } as const;

/** The element that marks book text inside a translated sentence, for `<Trans>`'s `<content>` tag. */
export const CONTENT = <span {...CONTENT_ATTRIBUTES} />;
