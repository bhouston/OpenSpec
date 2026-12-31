/**
 * Line-ending helpers.
 *
 * Every parser in this codebase normalizes CRLF to LF on the way in, so all
 * serialization logic can assume '\n'. That leaves the write side responsible
 * for restoring whatever convention the file already used: without it, editing
 * one requirement in a CRLF spec rewrites every line of the file and buries the
 * real change in the diff.
 */

export type LineEnding = '\n' | '\r\n';

/**
 * The dominant line ending in `content`, or undefined when it holds no line
 * break to judge from.
 *
 * Mixed files resolve to whichever ending is more common, with CRLF winning a
 * tie: a file that is mostly CRLF is a CRLF file that picked up a stray LF, and
 * settling the whole file on one ending is what keeps later diffs small.
 * @ensures (result === undefined) === !content.includes('\n')
 * @ensures content.includes('\r\n') || result !== '\r\n'
 */
export function detectLineEnding(content: string): LineEnding | undefined {
  const crlf = content.split('\r\n').length - 1;
  // Count LFs not preceded by CR, so CRLF is never also counted as LF.
  const lf = content.split('\n').length - 1 - crlf;

  if (crlf === 0 && lf === 0) return undefined;
  return crlf >= lf ? '\r\n' : '\n';
}

/**
 * Re-apply `ending` to LF-normalized `content`.
 *
 * Normalizes to LF first, so the result is uniform even if the caller passed
 * content that already contained CRLF.
 * @ensures content.includes('\n') || result === content
 * @ensures ending !== '\n' || result.length <= content.length
 * @ensures ending !== '\n' || content.includes('\r\n') || result === content
 * @ensures ending !== '\r\n' || !content.includes('\n') || result.includes('\r\n')
 */
export function applyLineEnding(content: string, ending: LineEnding): string {
  const normalized = content.replace(/\r\n/g, '\n');
  return ending === '\n' ? normalized : normalized.replace(/\n/g, '\r\n');
}

/**
 * Rewrite `content` to match the convention of `original`.
 *
 * When `original` has no line break to learn from, `content` is left as LF —
 * the portable default this project writes new files with.
 * @ensures original.includes('\n') || result === content
 * @ensures content.includes('\n') || result === content
 */
export function matchLineEnding(content: string, original: string): string {
  const ending = detectLineEnding(original);
  return ending === undefined ? content : applyLineEnding(content, ending);
}
