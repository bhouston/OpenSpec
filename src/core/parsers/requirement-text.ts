/**
 * Shared, fence-aware requirement-reading helpers.
 *
 * The requirement reader used to be implemented twice — once for main specs
 * (`MarkdownParser.parseRequirements`) and once for change deltas
 * (`Validator.extractRequirementText` / `countScenarios`) — and the two drifted
 * apart. These helpers are the single source of truth for requirement-body
 * extraction, scenario counting, and `SHALL`/`MUST` detection in
 * `validate <change>`, `validate <spec>`, and `archive`.
 */

// Re-exported so existing importers keep working; the single implementation
// lives in code-fence.ts.
export { buildCodeFenceMask } from './code-fence.js';
import { buildCodeFenceMask } from './code-fence.js';

/** Lines that look like `**ID**: ...` / `**Priority**: ...` metadata. */
const METADATA_LINE = /^\*\*[^*]+\*\*:/;

/** Any markdown header line — the boundary where a requirement body ends. */
const HEADER_LINE = /^#{1,6}\s/;

/**
 * A level-4 header. Deliberately matches ANY `####` header, not only
 * `#### Scenario:` — the spec path treats every level-4 child of a requirement
 * as a scenario, so the delta counter must too (parity). The delta/loss path
 * reuses this exact constant via `scenarioHeaderAt` in requirement-blocks.ts;
 * keep both paths on it rather than reintroducing a separate `Scenario:` regex.
 * A header alone is not yet a scenario on either path: see hasScenarioBody.
 */
export const SCENARIO_HEADER = Object.freeze(/^####\s+/);

/** A header at scenario level or above (`#` to `####`): where a scenario body ends. */
const SCENARIO_BODY_END = /^#{1,4}\s/;

/**
 * Whether a scenario's body has content. The spec path
 * (`MarkdownParser.parseScenarios`) drops a scenario whose body is empty, so
 * the delta counter must too (parity): otherwise `validate` accepts a
 * requirement whose only scenario is a bare header, and archive rejects it when
 * it validates the rebuilt spec.
 * @ensures !/^\s*$/.test(body) || !result
 * @ensures !/\S/.test(body) || result
 */
export function hasScenarioBody(body: string): boolean {
  return body.trim().length > 0;
}

/**
 * The one predicate for normative-keyword detection. Matches `SHALL` or `MUST`
 * as whole words so the change-delta reader and the schema-based reader accept
 * and reject identical text.
 * @ensures !result || text.includes('SHALL') || text.includes('MUST')
 * @ensures !/^\w*$/.test(text) || result === (text === 'SHALL' || text === 'MUST')
 * @ensures !/(?:^| )(?:SHALL|MUST)(?: |$)/.test(text) || result
 */
export function containsShallOrMust(text: string): boolean {
  return /(?:^|\W)(?:SHALL|MUST)(?:\W|$)/.test(text);
}

/**
 * Extract the full requirement body from the lines that follow a
 * `### Requirement:` header (the lines may include scenarios and fenced code).
 *
 * Captures every body line from the start up to the first header found on a
 * non-fenced line — usually the first `#### Scenario:`, but also a stray `###`
 * divider the delta reader absorbed into the block — skipping blank lines and
 * any line inside a fenced code block. `**metadata**:` lines are skipped only
 * when other body text remains: a requirement written entirely as
 * `**Constraint**: The system MUST ...` keeps that line as its body. Captured
 * lines are trimmed and joined with newlines so a requirement whose text wraps
 * across lines — or whose `SHALL`/`MUST` lands on a later line — is read in
 * full.
 * @ensures bodyLines.length > 0 && !/^#{1,6}\s/.test(bodyLines[0]) || result === ''
 */
export function extractRequirementBody(bodyLines: string[]): string {
  const mask = buildCodeFenceMask(bodyLines);
  const captured: string[] = [];
  const metadata: string[] = [];

  /**
   * @invariant 0 <= i && i <= bodyLines.length && captured.length <= i && metadata.length <= i
   * @invariant i === 0 || mask[0] || !/^#{1,6}\s/.test(bodyLines[0])
   */
  for (let i = 0; i < bodyLines.length; i++) {
    if (mask[i]) continue; // inside a fenced code block
    const line = bodyLines[i];
    if (HEADER_LINE.test(line)) break; // first scenario or stray divider
    const trimmed = line.trim();
    if (trimmed.length === 0) continue; // blank
    if (METADATA_LINE.test(trimmed)) {
      metadata.push(trimmed); // **ID**: / **Priority**: ...
      continue;
    }
    captured.push(trimmed);
  }

  if (captured.length > 0) return captured.join('\n');
  return metadata.join('\n'); // metadata-only body: the metadata IS the body
}

/**
 * Parser/display fallback for a requirement block with no body text. This is
 * what lets a bare `### The system SHALL ...` header remain readable on the
 * spec path (the title is the requirement). Validator body-keyword checks for
 * canonical `### Requirement:` blocks use `extractRequirementBody` directly so
 * a keyword that appears only in the header still receives the #1156/#1280
 * body-keyword hint.
 * @ensures bodyLines.length > 0 && !/^#{1,6}\s/.test(bodyLines[0]) || result === headerTitle.trim()
 * @ensures result !== '' || headerTitle.trim() === ''
 */
export function extractRequirementText(headerTitle: string, bodyLines: string[]): string {
  return extractRequirementBody(bodyLines) || headerTitle.trim();
}

/**
 * Count the real scenarios in a requirement block: `#### ` headers on non-fenced
 * lines whose body has content. A `#### Scenario:` that lives inside a fenced
 * example is not a real scenario and is not counted.
 * @ensures 0 <= result && result <= bodyLines.length
 * @ensures bodyLines.some((line) => /^####\s/.test(line)) || result === 0
 */
export function countScenarios(bodyLines: string[]): number {
  const mask = buildCodeFenceMask(bodyLines);
  const bodies = readScenarioBodies(bodyLines, mask);
  let count = 0;
  for (const body of bodies) if (hasScenarioBody(body)) count++;
  return count;
}

/**
 * A step keyword as it is actually written: bolded in any case, with or
 * without a colon inside the bold (`**WHEN**`, `**Given:**`), or bare and
 * uppercase (`WHEN`). Bold carries the step-ness, so its case can be liberal;
 * a bare word must be uppercase to count — lowercase `when`/`then` are
 * ordinary English prose, and the missing-SHALL/MUST check is uppercase-only
 * for the same reason. Bold is `**` or `__`; the bare pattern cannot catch
 * `__WHEN__`, because `_` is a word character and `\b` never fires beside it.
 */
const BOLD_TRIGGER_STEP = /(?:\*\*|__)(?:WHEN|GIVEN):?(?:\*\*|__)/i;
const BARE_TRIGGER_STEP = /(?:^|\W)(?:WHEN|GIVEN)(?:\W|$)/;
const BOLD_OUTCOME_STEP = /(?:\*\*|__)THEN:?(?:\*\*|__)/i;
const BARE_OUTCOME_STEP = /(?:^|\W)THEN(?:\W|$)/;

/** The two halves of a scenario, as carried by its non-fenced body lines. */
export interface ScenarioStepCoverage {
  hasTrigger: boolean;
  hasOutcome: boolean;
}

/**
 * Whether a scenario block (header line included, as `parseScenarioBlocks`
 * returns it) carries a trigger step (**WHEN** or **GIVEN**) and an outcome
 * step (**THEN**) outside fenced examples. `AND` only continues a step that is
 * already there, so neither half can be carried by an `AND` line; a keyword
 * inside a fenced block is documentation, not a step — the same masking
 * `extractRequirementBody` applies to requirement text.
 * @ensures scenarioRaw.includes('\n') || scenarioRaw.includes('\r') || !result.hasTrigger && !result.hasOutcome
 */
export function scenarioStepCoverage(scenarioRaw: string): ScenarioStepCoverage {
  const lines = scenarioRaw.replace(/\r\n?/g, '\n').split('\n');
  const mask = buildCodeFenceMask(lines);
  let hasTrigger = false;
  let hasOutcome = false;
  // Line 0 is the scenario's own header: a keyword in the title
  // (`#### Scenario: What happens THEN`) is a name, not a step.
  /**
   * @invariant i >= 1
   * @invariant lines.length > 1 || !hasTrigger && !hasOutcome
   */
  for (let i = 1; i < lines.length; i++) {
    if (mask[i]) continue;
    const line = lines[i];
    if (BOLD_TRIGGER_STEP.test(line) || BARE_TRIGGER_STEP.test(line)) hasTrigger = true;
    if (BOLD_OUTCOME_STEP.test(line) || BARE_OUTCOME_STEP.test(line)) hasOutcome = true;
  }
  return { hasTrigger, hasOutcome };
}

/**
 * Count the `#### ` headers in a requirement block that have no body under them.
 * @ensures 0 <= result && result <= bodyLines.length
 * @ensures bodyLines.some((line) => /^####\s/.test(line)) || result === 0
 */
export function countEmptyScenarios(bodyLines: string[]): number {
  const mask = buildCodeFenceMask(bodyLines);
  const bodies = readScenarioBodies(bodyLines, mask);
  let count = 0;
  for (const body of bodies) if (!hasScenarioBody(body)) count++;
  return count;
}

/**
 * The body of each scenario in a requirement block. A body runs to the next
 * non-fenced header of level 4 or above, the boundary the spec path uses, so a
 * fenced block or a deeper `#####` header is part of it.
 * @requires mask.length === bodyLines.length
 * @ensures result.length <= bodyLines.length
 * @ensures bodyLines.some((line) => /^####\s/.test(line)) || result.length === 0
 */
function readScenarioBodies(bodyLines: string[], mask: boolean[]): string[] {
  const bodies: string[] = [];
  /**
   * @invariant 0 <= i && i <= bodyLines.length && bodies.length <= i
   * @invariant bodies.length === 0 || bodyLines.some((line) => /^####\s/.test(line))
   */
  for (let i = 0; i < bodyLines.length; i++) {
    if (mask[i] || !SCENARIO_HEADER.test(bodyLines[i])) continue;
    const end = bodyLines.findIndex((line, k) => k > i && !mask[k] && SCENARIO_BODY_END.test(line));
    bodies.push(bodyLines.slice(i + 1, end === -1 ? bodyLines.length : end).join('\n'));
  }
  return bodies;
}
