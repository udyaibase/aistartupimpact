import sanitizeHtmlLib from 'sanitize-html';
import { isOwnMediaUrl } from './own-media';

export { isOwnMediaUrl };

/**
 * Sanitizes editorial HTML (articles, stories, opinions) from the database before rendering.
 * Strips XSS vectors while preserving safe article markup: images, figures, tables and class names.
 */
/** A caption left as the editor's placeholder, or left empty, is not a caption. */
const EMPTY_CAPTION = /<figcaption>(?:\s|&nbsp;|<br\s*\/?>)*(?:Add a caption(?:…|\.\.\.|&hellip;))?(?:\s|&nbsp;|<br\s*\/?>)*<\/figcaption>/gi;

export function sanitizeHtml(dirty: string): string {
  return sanitizeHtmlRaw(dirty).replace(EMPTY_CAPTION, '');
}

function sanitizeHtmlRaw(dirty: string): string {
  return sanitizeHtmlLib(dirty, {
    allowedTags: [
      'p', 'br', 'b', 'i', 'em', 'strong', 'u', 's', 'del',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
      'a', 'img', 'figure', 'figcaption',
      'table', 'thead', 'tbody', 'tr', 'th', 'td',
      'hr', 'span', 'div', 'section',
    ],
    allowedAttributes: {
      'a': ['href', 'title', 'target', 'rel'],
      'img': ['src', 'alt', 'title', 'width', 'height'],
      '*': ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
  });
}

/**
 * Stricter profile for HTML written by outside users (e.g. event hosts' descriptions):
 * text formatting and links only, no images, tables or classes. Links open in a new tab
 * with rel="noopener nofollow ugc".
 */
/** A tag made with "@": /founders/<handle>, /startups/<slug> or /tools/<slug>, and nothing else in the address. */
const INTERNAL_TAG = /^\/(founders|startups|tools)\/[a-z0-9-]{1,80}$/;

const USER_HTML_OPTIONS: sanitizeHtmlLib.IOptions = {
  allowedTags: [
    'p', 'br', 'b', 'i', 'em', 'strong', 'u', 's', 'del',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
    'a', 'hr', 'span',
  ],
  allowedAttributes: {
    // rel and target are set by the transform below (whatever was sent is replaced). They must be listed here or
    // the filter removes them again, and links went out without "nofollow".
    'a': ['href', 'title', 'rel', 'target'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  transformTags: {
    // Every link a user writes opens in a new tab and isn't vouched for (nofollow ugc), except a tag: a link to a
    // founder, startup or tool page on our own site, by path only, which is an ordinary internal link.
    'a': (tagName, attribs) => {
      const { rel: _rel, target: _target, ...rest } = attribs;
      if (INTERNAL_TAG.test(attribs.href ?? '')) return { tagName, attribs: rest };
      return { tagName, attribs: { ...rest, rel: 'noopener nofollow ugc', target: '_blank' } };
    },
  },
};

export function sanitizeUserHtml(dirty: string): string {
  return sanitizeHtmlLib(dirty, USER_HTML_OPTIONS);
}

/**
 * Founder stories: the outside-user profile plus pictures, as long as they're our own uploads (see isOwnMediaUrl).
 * A picture keeps only its address and its description (alt).
 */
export function sanitizeStoryHtml(dirty: string): string {
  return sanitizeHtmlLib(dirty, {
    ...USER_HTML_OPTIONS,
    allowedTags: [...(USER_HTML_OPTIONS.allowedTags as string[]), 'img'],
    allowedAttributes: { ...(USER_HTML_OPTIONS.allowedAttributes as Record<string, string[]>), img: ['src', 'alt'] },
    allowedSchemesByTag: { img: ['https'] },
    exclusiveFilter: (frame) => frame.tag === 'img' && !isOwnMediaUrl(frame.attribs.src),
  });
}

export function htmlToPlainText(html: string): string {
  return sanitizeHtmlLib(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim();
}
