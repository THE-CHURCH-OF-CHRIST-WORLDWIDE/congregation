/**
 * Formatted minutes text: what a Secretary pastes from Word or Google Docs, or what a `.docx`
 * upload is converted into.
 *
 * The goal is to keep the formatting that carries meaning in minutes — headings, bold, italics,
 * underline, lists, tables, alignment, indentation, highlights — and drop everything else: Office
 * markup, fonts, classes, scripts, event handlers, and embedded images (which would blow through
 * Firestore's 1 MiB document limit; the uploaded file keeps those).
 *
 * The same sanitiser runs on paste, on save, and again on every render. Minutes are written by
 * several roles and read by every staff member, so the stored HTML is never trusted as-is.
 */

import DOMPurify, { type DOMPurify as DOMPurifyInstance } from 'dompurify'

/** Firestore caps a document at 1 MiB; leave room for the rest of the meeting. */
export const MINUTES_HTML_MAX_BYTES = 900_000

const ALLOWED_TAGS = [
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'del',
  'ins',
  'sub',
  'sup',
  'mark',
  'span',
  'div',
  'blockquote',
  'pre',
  'code',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'caption',
  'colgroup',
  'col',
  'hr',
  'a',
  'img',
]

const ALLOWED_ATTR = [
  'style',
  'href',
  'colspan',
  'rowspan',
  'span',
  'start',
  'reversed',
  'type',
  'src',
  'alt',
  'title',
]

const LENGTH = /^-?\d*\.?\d+(pt|px|em|rem|in|cm|mm|%)?$/
const LIST_STYLES = new Set([
  'disc',
  'circle',
  'square',
  'decimal',
  'decimal-leading-zero',
  'lower-alpha',
  'upper-alpha',
  'lower-latin',
  'upper-latin',
  'lower-roman',
  'upper-roman',
  'none',
])

/** Colours that only restate the default ink or paper. Kept, they would fight the app's theme. */
const DEFAULT_INK = new Set(['black', 'windowtext', 'auto', 'inherit', 'initial', 'currentcolor'])
const DEFAULT_PAPER = new Set(['white', 'window', 'transparent', 'inherit', 'initial', 'auto'])

/** [r, g, b] from `#rgb`, `#rrggbb` or `rgb()/rgba()`; null for anything else. */
function rgbOf(value: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)
  if (hex) {
    const h = hex[1]!
    const full =
      h.length === 3
        ? h
            .split('')
            .map((c) => c + c)
            .join('')
        : h
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number]
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(value)
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null
}

/** A colour value is accepted only in these shapes, so nothing like `url(...)` can slip through. */
const COLOUR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i

function keepColour(value: string, kind: 'ink' | 'paper'): boolean {
  if (!COLOUR.test(value)) return false
  const lower = value.toLowerCase()
  if ((kind === 'ink' ? DEFAULT_INK : DEFAULT_PAPER).has(lower)) return false
  const rgb = rgbOf(lower)
  if (!rgb) return true
  if (/^rgba\(.*,\s*0(\.0+)?\s*\)$/.test(lower)) return false // fully transparent
  return kind === 'ink' ? rgb.some((c) => c > 48) : rgb.some((c) => c < 235)
}

/**
 * Keeps only the CSS declarations that carry formatting, each value checked against a narrow
 * pattern. Everything Word adds (`mso-*`, fonts, line heights, page geometry) is dropped.
 */
export function filterMinutesStyle(style: string): string {
  const out: string[] = []
  for (const decl of style.split(';')) {
    const i = decl.indexOf(':')
    if (i < 0) continue
    const prop = decl.slice(0, i).trim().toLowerCase()
    const value = decl
      .slice(i + 1)
      .replace(/!important/i, '')
      .trim()
    const lower = value.toLowerCase()
    if (!value) continue

    switch (prop) {
      case 'text-align':
        if (['left', 'center', 'right', 'justify'].includes(lower)) out.push(`${prop}:${lower}`)
        break
      case 'font-weight':
        if (/^(bold|bolder|normal|lighter|[1-9]00)$/.test(lower)) out.push(`${prop}:${lower}`)
        break
      case 'font-style':
        if (['italic', 'normal', 'oblique'].includes(lower)) out.push(`${prop}:${lower}`)
        break
      case 'text-decoration':
      case 'text-decoration-line': {
        const lines = lower.split(/\s+/).filter((t) => ['underline', 'line-through'].includes(t))
        if (lines.length) out.push(`text-decoration-line:${lines.join(' ')}`)
        else if (lower === 'none') out.push('text-decoration-line:none')
        break
      }
      case 'vertical-align':
        if (['super', 'sub'].includes(lower)) out.push(`${prop}:${lower}`)
        break
      case 'font-size': {
        // Kept so a title made "big and bold" by hand still reads as a title, but clamped so a
        // stray 72pt cannot swamp the page.
        const m = /^(\d*\.?\d+)(pt|px)$/.exec(lower)
        if (!m) break
        const pt = m[2] === 'px' ? Number(m[1]) * 0.75 : Number(m[1])
        out.push(`font-size:${Math.min(28, Math.max(8, pt))}pt`)
        break
      }
      case 'color':
        if (keepColour(lower, 'ink')) out.push(`color:${lower}`)
        break
      case 'background':
      case 'background-color':
        if (keepColour(lower, 'paper')) out.push(`background-color:${lower}`)
        break
      case 'margin-left':
      case 'padding-left':
      case 'text-indent':
        if (LENGTH.test(lower) && parseFloat(lower) !== 0) out.push(`${prop}:${lower}`)
        break
      case 'list-style-type':
        if (LIST_STYLES.has(lower)) out.push(`${prop}:${lower}`)
        break
    }
  }
  return out.join(';')
}

let purifier: DOMPurifyInstance | null = null

/** One private DOMPurify instance, so these hooks never leak into anything else using it. */
function getPurifier(): DOMPurifyInstance {
  if (purifier) return purifier
  const p = DOMPurify(window)

  p.addHook('uponSanitizeAttribute', (_node, data) => {
    if (data.attrName !== 'style') return
    const kept = filterMinutesStyle(data.attrValue)
    if (kept) data.attrValue = kept
    else data.keepAttr = false
  })

  p.addHook('afterSanitizeAttributes', (node) => {
    const el = node as Element
    if (el.tagName === 'A') {
      // Links open beside the minutes, not in place of them, and give the target no handle back.
      el.setAttribute('target', '_blank')
      el.setAttribute('rel', 'noopener noreferrer')
    }
    if (el.tagName === 'IMG') {
      // Only hosted images survive. Pasted images arrive as `file://` paths or huge `data:` URLs.
      const src = el.getAttribute('src') ?? ''
      if (!/^https:\/\//i.test(src)) el.remove()
    }
    if (el.tagName === 'OL' || el.tagName === 'UL') {
      const type = el.getAttribute('type')
      if (type && !/^[1aAiI]$|^(disc|circle|square)$/.test(type)) el.removeAttribute('type')
    }
  })

  purifier = p
  return p
}

/**
 * Removes the scaffolding Word and Google Docs wrap around copied content before DOMPurify sees
 * it: conditional comments, XML islands and Office namespace tags like `<o:p>`.
 */
function stripOfficeMarkup(html: string): string {
  return html
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<xml[\s\S]*?<\/xml>/gi, '')
    .replace(/<\/?[a-z]+:[^>]*>/gi, '')
}

/** Cleans formatted minutes for storage or display. Safe to run more than once. */
export function sanitizeMinutesHtml(html: string): string {
  if (!html) return ''
  const clean = getPurifier().sanitize(stripOfficeMarkup(html), {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|#)/i,
    // DOMPurify checks every attribute it does not know to be URI-safe against the URI pattern
    // above, which would throw away `colspan="2"`. These hold numbers or list markers, never URLs.
    ADD_URI_SAFE_ATTR: ['colspan', 'rowspan', 'span', 'start', 'reversed', 'type'],
  }) as string
  return clean.trim()
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Plain text (from a `.txt` file, or a clipboard with no HTML) as paragraphs: a blank line starts
 * a new paragraph, a single newline is a line break.
 */
export function plainTextToMinutesHtml(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
}

/** The words in formatted minutes, for search. Cheap enough to run on every keystroke. */
export function minutesPlainText(html: string): string {
  if (!html) return ''
  return html
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e] ?? e)
    .replace(/\s+/g, ' ')
    .trim()
}

/** True when the formatted minutes have no words in them (an empty editor leaves `<p><br></p>`). */
export function isMinutesHtmlEmpty(html: string): boolean {
  return !minutesPlainText(html) && !/<(img|table|hr)\b/i.test(html)
}

export function minutesHtmlBytes(html: string): number {
  return new TextEncoder().encode(html).length
}
