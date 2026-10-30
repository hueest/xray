/**
 * Neutralize HTML raw-text terminators (`</style`, comments, CDATA) before interpolating untrusted
 * plate CSS into a `<style>` HTML string (ADR 0023).
 *
 * Inserts empty CSS comments (`/**\/`) that CSS parsers ignore while preventing the HTML tokenizer
 * from breaking out of `<style>`. Kept dependency-free so browser render paths do not pull in Node
 * validators.
 */
export function escapeStyleText(css: string): string {
  return css
    .replace(/<(\/style)/gi, '</**/$1')
    .replace(/<!--/g, '<!/**/--')
    .replace(/-->/g, '--/**/>')
    .replace(/<!\[CDATA\[/g, '<![/**/CDATA[')
}
