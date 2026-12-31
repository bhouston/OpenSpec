/**
 * Shared YAML frontmatter helpers for command adapters.
 *
 * Several tool adapters emit YAML frontmatter and need to escape
 * user-facing strings (name, description, category, tags) so the
 * generated file stays valid YAML. This module centralizes that logic
 * so the behavior is identical across adapters and fixed in one place.
 */

const HEX_DIGITS = '0123456789abcdef';

/**
 * Two lower-case hex digits for a character up to U+00FF.
 * @requires char.length === 1
 * @ensures !result.includes('\n') && !result.includes('\r')
 */
export function hexByte(char: string): string {
  const code = char.charCodeAt(0);
  return HEX_DIGITS.charAt(code >> 4) + HEX_DIGITS.charAt(code & 15);
}

/**
 * Writes the non-printable characters that have no dedicated escape as \xHH.
 * @requires !value.includes('\n') && !value.includes('\r')
 * @ensures !result.includes('\n') && !result.includes('\r')
 */
function escapeControlCharacters(value: string): string {
  let escaped = '';
  /** @invariant 0 <= i && i <= value.length && !escaped.includes('\n') && !escaped.includes('\r') */
  for (let i = 0; i < value.length; i++) {
    const char = value.charAt(i);
    escaped += /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(char) ? `\\x${hexByte(char)}` : char;
  }
  return escaped;
}

/**
 * Escapes a string value for safe YAML output.
 *
 * Always emits a double-quoted scalar. Quoting unconditionally keeps the
 * value a string no matter what it holds: an unquoted `true`, `null` or
 * `123` would round-trip as a boolean, null or number, and an unquoted
 * value opening with a block indicator (`|`, `>`) or containing `: `
 * is not valid YAML at all.
 *
 * Inside the quotes it escapes everything that cannot appear verbatim in a
 * double-quoted scalar: backslash, double quote, line feed, carriage
 * return, and the non-printable characters YAML's `c-printable` production
 * excludes (C0 controls, DEL and C1 controls). Lenient parsers accept a raw
 * control byte, but strict ones reject the document outright, so escaping
 * them here keeps the generated file portable across every tool's parser.
 *
 * @param value - The raw string to embed in YAML frontmatter.
 * @returns The value as an escaped, double-quoted YAML scalar.
 * @ensures result.length >= 2 && result.startsWith('"') && result.endsWith('"')
 * @ensures !result.includes('\n') && !result.includes('\r')
 */
export function escapeYamlValue(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return `"${escapeControlCharacters(escaped)}"`;
}

/**
 * Formats a tags array as a YAML array with proper escaping.
 *
 * @param tags - Array of tag strings.
 * @returns Formatted YAML array string, e.g. '[tag1, tag2]'.
 * @ensures result.startsWith('[') && result.endsWith(']')
 * @ensures !result.includes('\n') && !result.includes('\r')
 */
export function formatTagsArray(tags: readonly string[]): string {
  let escapedTags = '';
  /** @invariant 0 <= i && i <= tags.length && !escapedTags.includes('\n') && !escapedTags.includes('\r') */
  for (let i = 0; i < tags.length; i++) {
    escapedTags += (i === 0 ? '' : ', ') + escapeYamlValue(tags[i]);
  }
  return `[${escapedTags}]`;
}
