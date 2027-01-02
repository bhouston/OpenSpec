/**
 * Shared TOML string escaping for command adapters.
 */

import { hexByte } from './yaml.js';

/**
 * Control characters (C0 except tab/newline/carriage return, plus DEL) are
 * invalid inside TOML strings and must be written as escapes.
 * @requires !value.includes('\r')
 * @ensures !result.includes('\r')
 * @ensures value.includes('\n') || !result.includes('\n')
 */
function escapeControlCharacters(value: string): string {
  let escaped = '';
  /**
   * @invariant 0 <= i && i <= value.length && !escaped.includes('\r')
   * @invariant value.includes('\n') || !escaped.includes('\n')
   */
  for (let i = 0; i < value.length; i++) {
    const char = value.charAt(i);
    escaped += /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(char) ? `\\u00${hexByte(char)}` : char;
  }
  return escaped;
}

/**
 * TOML basic strings are escape-active: a backslash or double quote in the
 * value breaks the file if written raw. Newlines cannot appear in a
 * single-line basic string at all, so they are escaped too.
 * @ensures !result.includes('\n')
 * @ensures !result.includes('\r')
 */
export function escapeTomlBasicString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\t/g, '\\t')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return escapeControlCharacters(escaped);
}

/**
 * Multiline basic strings keep raw newlines and tabs, but backslashes are
 * still escape-active, any run of three quotes would end the string, and the
 * same control characters are invalid as in single-line basic strings — a
 * lone carriage return included (only LF and CRLF may appear raw; CRLF is
 * normalized away so the emitted file is single-convention). Escapes are
 * introduced after backslash-doubling so they are not re-doubled.
 * @ensures !result.includes('\r')
 */
export function escapeTomlMultilineBasicString(value: string): string {
  const escaped = value
    .replace(/\r\n/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/"""/g, '""\\"')
    .replace(/\r/g, '\\r');
  return escapeControlCharacters(escaped);
}
