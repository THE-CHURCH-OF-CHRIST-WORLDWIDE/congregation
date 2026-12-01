/**
 * Turns an uploaded Word document (`.docx`) into formatted minutes HTML, in the browser.
 *
 * Headings, bold, italics, underline, strikethrough, lists and tables carry over. Images are left
 * out — embedded as data URLs they would exceed Firestore's document limit — and stay viewable in
 * the uploaded file itself. mammoth (~600 KB) is loaded only when a `.docx` is actually dropped.
 */

import { sanitizeMinutesHtml } from '~/utils/minutesHtml'

export interface DocxConversion {
  html: string
  /** mammoth's notes about anything it could not carry over, for the console. */
  warnings: string[]
}

/** Accepts a picked `File` or a `Blob` fetched from an uploaded attachment. */
export async function docxToMinutesHtml(file: Blob): Promise<DocxConversion> {
  const { default: mammoth } = await import('mammoth/mammoth.browser.js')
  const result = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    {
      // mammoth ignores underline and strikethrough by default; in minutes both carry meaning
      // (amendments are often struck through).
      styleMap: ['u => u', 'strike => s'],
      convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: '' })),
    }
  )
  return {
    html: sanitizeMinutesHtml(result.value),
    warnings: result.messages.map((m) => m.message),
  }
}

/** Word documents mammoth can read. Legacy `.doc` (binary) cannot be converted, only attached. */
export function isConvertibleDocx(name: string): boolean {
  return /\.docx$/i.test(name)
}
