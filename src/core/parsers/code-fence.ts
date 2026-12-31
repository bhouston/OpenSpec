/**
 * Shared fenced-code-block detection for the Markdown parsers.
 *
 * Several parsers need to ignore Markdown structure (headers, requirement
 * blocks, scenarios, delta sections) that appears inside fenced code blocks.
 * Keeping this logic in one place avoids the drift that previously left
 * `requirement-blocks.ts` treating fenced `### Requirement:` lines as real
 * requirements during validation and archiving.
 */

interface ActiveFence {
  marker: '`' | '~';
  length: number;
}

/**
 * @ensures result === null || /^\s*(?:`{3}|~{3})/.test(line)
 * @ensures result !== null || !/^\s*(?:`{3,}[^`]*$|~{3})/.test(line)
 * @ensures result === null || result.length >= 3
 * @ensures result === null || result.length <= line.length
 * @ensures result === null || line.trimStart().startsWith(result.marker)
 */
function getFenceMarker(line: string): ActiveFence | null {
  const text = line.trimStart();
  if (!/^(?:`{3}|~{3})/.test(text)) {
    return null;
  }

  // CommonMark: a backtick fence's info string may not contain a backtick, so
  // a line like ```npm test``` is inline code, not a fence opener. Treating it
  // as one masked every following line, hiding later requirements. The info
  // string ends at a `\r`, so a CRLF ending does not matter.
  if (/^`+[^`\n\r\u2028\u2029].*`/.test(text)) {
    return null;
  }

  const marker = text.startsWith('`') ? '`' : '~';
  let length = 3;
  while (length < text.length && text[length] === marker) length++;
  return { marker, length };
}

/**
 * @requires activeFence.length >= 3
 * @ensures !result || /^\s*(?:`{3,}|~{3,})\s*$/.test(line)
 * @ensures !result || line.trim().length >= activeFence.length && line.trim().startsWith(activeFence.marker)
 */
function isClosingFence(line: string, activeFence: ActiveFence): boolean {
  const text = line.trim();
  return (
    /^(?:`{3,}|~{3,})$/.test(text) &&
    text.startsWith(activeFence.marker) &&
    text.length >= activeFence.length
  );
}

/**
 * Builds a per-line mask where `true` marks a line that is part of a fenced
 * code block (including the opening and closing fence lines themselves).
 * @ensures result.length === lines.length
 * @ensures lines.some((line) => /^\s*(?:`{3}|~{3})/.test(line)) || result.every((masked) => !masked)
 * @ensures lines.length === 0 || !result[0] || /^\s*(?:`{3}|~{3})/.test(lines[0])
 */
export function buildCodeFenceMask(lines: string[]): boolean[] {
  let marker: ActiveFence['marker'] = '`';
  let length = 0; // 0 outside a fence
  const mask = new Array<boolean>(lines.length);

  /**
   * @invariant 0 <= i && i <= lines.length
   * @invariant length === 0 || length >= 3
   * @invariant marker === '`' || marker === '~'
   * @invariant lines.some((line) => /^\s*(?:`{3}|~{3})/.test(line)) || length === 0 && forall(0, i, (k) => !mask[k])
   * @invariant i === 0 ? length === 0 : !mask[0] || /^\s*(?:`{3}|~{3})/.test(lines[0])
   */
  for (let i = 0; i < lines.length; i++) {
    const fence = getFenceMarker(lines[i]);
    mask[i] = length > 0 || fence !== null;
    if (length === 0 && fence) {
      marker = fence.marker;
      length = fence.length;
    } else if (length > 0 && isClosingFence(lines[i], { marker, length })) {
      length = 0;
    }
  }

  return mask;
}
