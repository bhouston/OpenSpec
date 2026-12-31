/**
 * Key segments that would reach the prototype chain instead of the config object.
 * Never valid as configuration keys, so rejecting them costs nothing.
 */
const UNSAFE_KEY_SEGMENTS = ['__proto__', 'constructor', 'prototype'];

/**
 * @ensures result === undefined || keys.includes(result)
 * @ensures result === undefined || result === "__proto__" || result === "constructor" || result === "prototype"
 * @ensures !keys.includes("__proto__") || result !== undefined
 * @ensures !keys.includes("constructor") || result !== undefined
 * @ensures !keys.includes("prototype") || result !== undefined
 * @ensures result === undefined || !keys.includes("__proto__") || keys.indexOf(result) <= keys.indexOf("__proto__")
 * @ensures result === undefined || !keys.includes("constructor") || keys.indexOf(result) <= keys.indexOf("constructor")
 * @ensures result === undefined || !keys.includes("prototype") || keys.indexOf(result) <= keys.indexOf("prototype")
 */
export function findUnsafeKeySegment(keys: string[]): string | undefined {
  return keys.find((key) => UNSAFE_KEY_SEGMENTS.includes(key));
}

/**
 * True when a dot-notation key path contains a prototype-reaching segment.
 * Callers that bypass key validation (e.g. --allow-unknown) still must not bypass this.
 * @ensures !result || path.includes("__proto__") || path.includes("constructor") || path.includes("prototype")
 * @ensures path !== "__proto__" || result
 * @ensures path !== "constructor" || result
 * @ensures path !== "prototype" || result
 */
export function hasUnsafeKeySegment(path: string): boolean {
  const keys = path.split('.');
  return findUnsafeKeySegment(keys) !== undefined;
}

/**
 * Get a nested value from an object using dot notation.
 *
 * @param obj - The object to access
 * @param path - Dot-separated path (e.g., "featureFlags.someFlag")
 * @returns The value at the path, or undefined if not found
 */
export function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const keys = path.split('.');
  if (findUnsafeKeySegment(keys) !== undefined) {
    return undefined;
  }
  let current: unknown = obj;

  for (const key of keys) {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }

  return current;
}

/**
 * Format a value for YAML-like display.
 *
 * @param value - The value to format
 * @param indent - Current indentation level
 * @returns Formatted string
 */
export function formatValueYaml(value: unknown, indent: number = 0): string {
  const indentStr = '  '.repeat(indent);

  if (value === null || value === undefined) {
    return 'null';
  }

  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }

  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '[]';
    }
    return value.map((item) => `${indentStr}- ${formatValueYaml(item, indent + 1)}`).join('\n');
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) {
      return '{}';
    }
    return entries
      .map(([key, val]) => {
        const formattedVal = formatValueYaml(val, indent + 1);
        if (typeof val === 'object' && val !== null && Object.keys(val).length > 0) {
          return `${indentStr}${key}:\n${formattedVal}`;
        }
        return `${indentStr}${key}: ${formattedVal}`;
      })
      .join('\n');
  }

  return String(value);
}
