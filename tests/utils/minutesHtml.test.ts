// @vitest-environment jsdom
// DOMPurify misbehaves under happy-dom (it drops ordinary allowed tags); jsdom matches browsers.
import { describe, expect, it } from 'vitest'
import {
  filterMinutesStyle,
  isMinutesHtmlEmpty,
  minutesPlainText,
  plainTextToMinutesHtml,
  sanitizeMinutesHtml,
} from '~/utils/minutesHtml'

describe('sanitizeMinutesHtml', () => {
  it('keeps the formatting minutes rely on', () => {
    const html =
      '<h2>Matters arising</h2><p><b>Roof</b> <i>repairs</i> <u>approved</u> <s>deferred</s></p>' +
      '<ol type="a" start="3"><li>First</li><li>Second</li></ol>' +
      '<table><tr><th>Item</th><td colspan="2">Cost</td></tr></table>'
    expect(sanitizeMinutesHtml(html)).toBe(
      '<h2>Matters arising</h2><p><b>Roof</b> <i>repairs</i> <u>approved</u> <s>deferred</s></p>' +
        '<ol type="a" start="3"><li>First</li><li>Second</li></ol>' +
        '<table><tbody><tr><th>Item</th><td colspan="2">Cost</td></tr></tbody></table>'
    )
  })

  it('removes scripts, event handlers and javascript: links', () => {
    const out = sanitizeMinutesHtml(
      '<p onclick="alert(1)">Hi<script>alert(2)</script></p>' +
        '<a href="javascript:alert(3)">x</a><img src=x onerror="alert(4)">' +
        '<iframe src="about:blank"></iframe><style>p{}</style>'
    )
    expect(out).not.toMatch(/onclick|onerror|script|javascript|iframe|style>/i)
    expect(out).toContain('<p>Hi</p>')
  })

  it('opens links in a new tab without an opener', () => {
    expect(sanitizeMinutesHtml('<a href="https://example.com">site</a>')).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">site</a>'
    )
  })

  it('drops pasted images that are not hosted', () => {
    const out = sanitizeMinutesHtml(
      '<p>a<img src="data:image/png;base64,AAAA">b<img src="file:///C:/x.png"></p>' +
        '<img src="https://res.cloudinary.com/x.png" alt="seal">'
    )
    expect(out).toBe('<p>ab</p><img src="https://res.cloudinary.com/x.png" alt="seal">')
  })

  it('strips Word markup but keeps the visible formatting', () => {
    const word =
      '<!--[if gte mso 9]><xml><o:OfficeDocumentSettings/></xml><![endif]-->' +
      '<p class="MsoNormal" style="margin:0in;text-align:center;font-family:Calibri;mso-bidi-font-weight:bold">' +
      '<b><span style="font-size:14.0pt;color:black;mso-ansi-language:EN-GB">MINUTES</span></b><o:p></o:p></p>'
    expect(sanitizeMinutesHtml(word)).toBe(
      '<p style="text-align:center"><b><span style="font-size:14pt">MINUTES</span></b></p>'
    )
  })

  it('keeps Google Docs bold and italic, which arrive as inline styles', () => {
    const gdocs =
      '<b style="font-weight:normal;" id="docs-internal-guid-1"><span style="font-weight:700;font-style:italic;font-family:Arial">Resolved</span></b>'
    expect(sanitizeMinutesHtml(gdocs)).toBe(
      '<b style="font-weight:normal"><span style="font-weight:700;font-style:italic">Resolved</span></b>'
    )
  })

  it('is stable when run twice', () => {
    const once = sanitizeMinutesHtml('<p style="margin-left:36pt;color:#c00000">Indented</p>')
    expect(sanitizeMinutesHtml(once)).toBe(once)
  })
})

describe('filterMinutesStyle', () => {
  it('drops default ink and paper colours but keeps highlights', () => {
    expect(filterMinutesStyle('color:#000000;background-color:#ffffff')).toBe('')
    expect(filterMinutesStyle('color:rgb(192, 0, 0);background:yellow')).toBe(
      'color:rgb(192, 0, 0);background-color:yellow'
    )
  })

  it('refuses values that could smuggle in a URL or expression', () => {
    expect(filterMinutesStyle('background:url(https://x.example/a.png)')).toBe('')
    expect(filterMinutesStyle('color:expression(alert(1))')).toBe('')
    expect(filterMinutesStyle('margin-left:calc(100vw)')).toBe('')
  })

  it('clamps font sizes', () => {
    expect(filterMinutesStyle('font-size:72pt')).toBe('font-size:28pt')
    expect(filterMinutesStyle('font-size:16px')).toBe('font-size:12pt')
  })
})

describe('plain text helpers', () => {
  it('turns plain text into paragraphs, escaping it', () => {
    expect(plainTextToMinutesHtml('Line one\nLine two\n\n<b>Next</b>')).toBe(
      '<p>Line one<br>Line two</p><p>&lt;b&gt;Next&lt;/b&gt;</p>'
    )
  })

  it('extracts searchable words', () => {
    expect(minutesPlainText('<h2>Roof</h2><p>Cost&nbsp;&amp; time</p>')).toBe('Roof Cost & time')
  })

  it('treats an empty editor as empty', () => {
    expect(isMinutesHtmlEmpty('<p><br></p>')).toBe(true)
    expect(isMinutesHtmlEmpty('<table><tr><td></td></tr></table>')).toBe(false)
  })
})
