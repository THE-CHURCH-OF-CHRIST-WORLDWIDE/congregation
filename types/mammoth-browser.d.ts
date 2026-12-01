/**
 * mammoth's prebuilt browser bundle. The package's own entry point pulls in Node modules, so the
 * app loads this self-contained build instead; it has the same API as the main entry.
 */
declare module 'mammoth/mammoth.browser.js' {
  const mammoth: typeof import('mammoth')
  export default mammoth
}
