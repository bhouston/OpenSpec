import { findUnsafeKeySegment, hasUnsafeKeySegment } from './dist/core/config-values.js';
import { isDoNotTrackSet, isTelemetryDisabledByEnv, isTelemetryOptedOutByEnv } from './dist/telemetry/opt-out.js';
import { findPurposePlaceholderIssue } from './dist/core/validation/purpose-placeholder.js';
import { buildNextSteps, resolveNextStep } from './dist/core/change-status-policy.js';
import { findMissingTaskCheckboxIssues } from './dist/core/validation/task-checkboxes.js';
import { isAvailableMember } from './dist/core/working-set.js';
import { findTaskNumberingIssues } from './dist/core/validation/task-numbering.js';
import { formatLocalDate } from './dist/utils/date.js';
import { escapeYamlValue, formatTagsArray } from './dist/core/command-generation/yaml.js';
import { escapeTomlBasicString, escapeTomlMultilineBasicString } from './dist/core/command-generation/toml.js';
import { shellSingleQuote } from './dist/core/completions/installers/shell-quote.js';
import { findCounterexample } from '@verifyscript/core';
import {
  hasScenarioBody, containsShallOrMust, countScenarios, countEmptyScenarios, extractRequirementBody, extractRequirementText, scenarioStepCoverage,
} from './dist/core/parsers/requirement-text.js';
import { stripFencedCodeBlocksPreservingLines } from './dist/core/parsers/spec-structure.js';
import { buildCodeFenceMask } from './dist/core/parsers/code-fence.js';
import {
  findFrontmatterEnd, extractRequirementsSection, stripClosingSequence, normalizeRequirementName, foldRequirementName, isUnrecognizedDeltaSection,
  parseDeltaSpec, diffScenarioNames, findMissingCurrentScenarios, describeScenarioBalance, scenarioNameFromHeaderText, isScenarioLabeledHeader, parseScenarioBlocks,
} from './dist/core/parsers/requirement-blocks.js';
import { buildRenameMap, diffRequirementBlock } from './dist/utils/requirement-diff.js';
import { applyLineEnding, detectLineEnding, matchLineEnding } from './dist/utils/line-endings.js';
import { levenshtein, nearestMatches } from './dist/utils/match.js';
import { countTasksFromContent, formatTaskStatus } from './dist/utils/task-progress.js';
import { isExtensionMetadataKey } from './dist/utils/change-metadata.js';
import { toKebabCase, isKebabId, folderStyleNameProblem } from './dist/core/id.js';
import { usesNaturalLanguageSkillReferences, transformCommandInvocations } from './dist/utils/command-references.js';
import { formatCommandInvocation, needsInvocationRewrite } from './dist/core/command-generation/invocation.js';
import { FileSystemUtils } from './dist/utils/file-system.js';
import { MarkdownParser } from './dist/core/parsers/markdown-parser.js';
import { describeNestedChange } from './dist/utils/nested-change.js';
import { validateChangeName } from './dist/utils/change-utils.js';
import { isCiEnvironment } from './dist/utils/ci.js';

const chars = ['a', 'Z', '0', ' ', '\t', '\n', '\r', '\u00a0', '\ufeff', '\u0000', '`', '~', '#'];
const generate = integer => {
  const random = Array.from({ length: integer(0, 30) }, () => chars[integer(0, chars.length - 1)]).join('');
  const samples = [random, 'MUST', 'SHALL', 'MUSTARD', 'SHALL NOT', ''];
  return { body: samples[integer(0, samples.length - 1)] };
};
const properties = [
  ['detectLineEnding', ({ body }) => {
    const crlf = body.split('\r\n').length - 1;
    const lf = body.split('\n').length - 1 - crlf;
    const expected = crlf + lf === 0 ? undefined : crlf >= lf ? '\r\n' : '\n';
    return detectLineEnding(body) === expected;
  }],
  ['diffRequirementBlock', ({ body }) => diffRequirementBlock(body, body, 'spec') === ''],
  ['hasScenarioBody', ({ body }) => {
    const result = hasScenarioBody(body);
    return (!/^\s*$/.test(body) || !result) && (!/\S/.test(body) || result);
  }],
  ['containsShallOrMust', ({ body }) => body !== 'MUST' || containsShallOrMust(body)],
  ['buildCodeFenceMask', ({ body }) => { const lines = body.split('\n'); return buildCodeFenceMask(lines).length === lines.length; }],
  ['findFrontmatterEnd', ({ body }) => { const lines = body.split('\n'); const result = findFrontmatterEnd(lines); return result >= 0 && result <= lines.length; }],
  ['stripFencedCodeBlocksPreservingLines', ({ body }) => stripFencedCodeBlocksPreservingLines(body).split('\n').length === body.split('\n').length],
];
for (const [name, property] of properties) {
  const failure = findCounterexample(generate, property, { numRuns: 5000 });
  if (failure) {
    console.error(name, failure);
    process.exitCode = 1;
  } else {
    console.log(`${name}: 5000 generated inputs passed`);
  }
}

const normalizedFailure = findCounterexample(
  integer => ({ body: Array.from({ length: integer(0, 15) }, () => ['A', '\r', '\n', ' '][integer(0, 3)]).join('') }),
  ({ body }) => extractRequirementsSection('## Requirements\r\n' + body).headerLine === '## Requirements',
  { numRuns: 5000 },
);
if (normalizedFailure) { console.error('extractRequirementsSection', normalizedFailure); process.exitCode = 1; }
else console.log('extractRequirementsSection: 5000 generated inputs passed');

const lineEndingFailure = findCounterexample(
  integer => ({ content: Array.from({ length: integer(0, 20) }, () => ['a', '\r', '\n'][integer(0, 2)]).join(''), ending: ['\n', '\r\n'][integer(0, 1)] }),
  ({ content, ending }) => { const result = applyLineEnding(content, ending); return (content.includes('\n') || result === content) && (ending !== '\n' || result.length <= content.length) && (ending !== '\r\n' || !content.includes('\n') || result.includes('\r\n')); },
  { numRuns: 5000 },
);
if (lineEndingFailure) { console.error('applyLineEnding', lineEndingFailure); process.exitCode = 1; }
else console.log('applyLineEnding: 5000 generated inputs passed');

const distanceFailure = findCounterexample(
  integer => { const make = () => Array.from({ length: integer(0, 12) }, () => ['a', 'b', ' ', '\n'][integer(0, 3)]).join(''); return { a: make(), b: make() }; },
  ({ a, b }) => levenshtein(a, b) >= 0 && levenshtein(a, a) === 0 && levenshtein(a, b) === levenshtein(b, a) && levenshtein(a, b) >= Math.abs(a.length - b.length),
  { numRuns: 5000 },
);
if (distanceFailure) { console.error('levenshtein', distanceFailure); process.exitCode = 1; }
else console.log('levenshtein: 5000 generated inputs passed');

const taskFailure = findCounterexample(
  integer => ({ lines: Array.from({ length: integer(0, 12) }, () => ['- [ ] todo', '- [x] done', 'continuation', '', '# heading'][integer(0, 4)]) }),
  ({ lines }) => { const content = lines.join('\n'); const result = countTasksFromContent(content); return result.total === lines.filter(line => line.startsWith('- [')).length && result.completed === lines.filter(line => line === '- [x] done').length && result.completed <= result.total; },
  { numRuns: 5000 },
);
if (taskFailure) { console.error('countTasksFromContent', taskFailure); process.exitCode = 1; }
else console.log('countTasksFromContent: 5000 generated inputs passed');

const extensionFailure = findCounterexample(
  integer => { const chars = ['a', 'B', '0', '-', ' ', '\n']; const suffix = Array.from({ length: integer(0, 10) }, () => chars[integer(0, chars.length - 1)]).join(''); return { key: ['x-', 'X-', 'y-', ''][integer(0, 3)] + suffix }; },
  ({ key }) => { const result = isExtensionMetadataKey(key); return !result || (key.startsWith('x-') && key.length > 2 && !/\s/.test(key)); },
  { numRuns: 5000 },
);
if (extensionFailure) { console.error('isExtensionMetadataKey', extensionFailure); process.exitCode = 1; }
else console.log('isExtensionMetadataKey: 5000 generated inputs passed');

const kebabFailure = findCounterexample(
  integer => ({ input: Array.from({ length: integer(0, 20) }, () => ['a', 'A', 'Z', '9', '-', ' ', '_', 'é'][integer(0, 7)]).join('') }),
  ({ input }) => { const result = toKebabCase(input); const parts = input.split('-'); const valid = parts.every(part => part.length > 0 && Array.from(part).every(ch => (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9'))); return isKebabId(input) === valid && (result === '' || isKebabId(result)); },
  { numRuns: 5000 },
);
if (kebabFailure) { console.error('toKebabCase', kebabFailure); process.exitCode = 1; }
else console.log('isKebabId and toKebabCase: 5000 generated inputs passed');

const statusFailure = findCounterexample(
  integer => ({ progress: { total: integer(0, 100), completed: integer(0, 100) } }),
  ({ progress }) => { const result = formatTaskStatus(progress); return (progress.total !== 0 || result === 'No tasks') && (progress.total === 0 || progress.completed !== progress.total || result === '✓ Complete'); },
  { numRuns: 5000 },
);
if (statusFailure) { console.error('formatTaskStatus', statusFailure); process.exitCode = 1; }
else console.log('formatTaskStatus: 5000 generated inputs passed');

const toolFailure = findCounterexample(
  integer => ({ toolId: ['gsd', 'rovodev', 'codeassistant', 'codex', '', 'GSD'][integer(0, 5)] }),
  ({ toolId }) => usesNaturalLanguageSkillReferences(toolId) === (toolId === 'gsd' || toolId === 'rovodev' || toolId === 'codeassistant'),
  { numRuns: 5000 },
);
if (toolFailure) { console.error('usesNaturalLanguageSkillReferences', toolFailure); process.exitCode = 1; }
else console.log('usesNaturalLanguageSkillReferences: 5000 generated inputs passed');

const invocationFailure = findCounterexample(
  integer => ({ invocation: { style: ['flat', 'namespaced'][integer(0, 1)], prefix: ['/', '@', '', '$'][integer(0, 3)] }, commandId: ['apply', '', 'new', 'a:b'][integer(0, 3)] }),
  ({ invocation, commandId }) => { const result = formatCommandInvocation(invocation, commandId); return needsInvocationRewrite(invocation) === (invocation.style !== 'namespaced' || invocation.prefix !== '/') && result.startsWith(invocation.prefix) && result.endsWith(commandId) && (invocation.style !== 'namespaced' || result === invocation.prefix + 'opsx:' + commandId) && (invocation.style !== 'flat' || result === invocation.prefix + 'opsx-' + commandId); },
  { numRuns: 5000 },
);
if (invocationFailure) { console.error('formatCommandInvocation', invocationFailure); process.exitCode = 1; }
else console.log('formatCommandInvocation and needsInvocationRewrite: 5000 generated inputs passed');

const posixFailure = findCounterexample(
  integer => ({ p: Array.from({ length: integer(0, 20) }, () => ['a', '/', '\\', ':', ' '][integer(0, 4)]).join('') }),
  ({ p }) => { const result = FileSystemUtils.toPosixPath(p); return !result.includes('\\') && (p.includes('\\') || result === p) && result.length === p.length; },
  { numRuns: 5000 },
);
if (posixFailure) { console.error('toPosixPath', posixFailure); process.exitCode = 1; }
else console.log('toPosixPath: 5000 generated inputs passed');

const folderFailure = findCounterexample(
  integer => ({ value: Array.from({ length: integer(0, 12) }, () => ['a', '.', '/', '\\', 'é', '\ud800'][integer(0, 5)]).join(''), label: ['folder', '', 'label'][integer(0, 2)] }),
  ({ value, label }) => { const result = folderStyleNameProblem(value, label); return (result === null) === (value.length > 0 && value !== '.' && value !== '..' && !value.includes('/') && !value.includes('\\')) && (result === null || (result.startsWith(label) && result.length > label.length)); },
  { numRuns: 5000 },
);
if (folderFailure) { console.error('folderStyleNameProblem', folderFailure); process.exitCode = 1; }
else console.log('folderStyleNameProblem: 5000 generated inputs passed');

const parserFailure = findCounterexample(
  integer => ({ name: Array.from({ length: integer(0, 15) }, () => ['a', 'B', '0', ' '][integer(0, 3)]).join('') }),
  ({ name }) => new MarkdownParser('## Purpose\nA purpose.\n\n## Requirements\n').parseSpec(name).name === name && new MarkdownParser('## Why\nA reason.\n\n## What Changes\n- **sample:** Add something\n').parseChange(name).name === name,
  { numRuns: 5000 },
);
if (parserFailure) { console.error('MarkdownParser.parseSpec', parserFailure); process.exitCode = 1; }
else console.log('MarkdownParser.parseSpec and parseChange: 5000 generated inputs passed');

const nestedFailure = findCounterexample(
  integer => ({ id: Array.from({ length: integer(0, 20) }, () => ['a', '/', '-', 'é', '\ud800'][integer(0, 4)]).join('') }),
  ({ id }) => describeNestedChange({ name: 'root', nested: [id] }).endsWith(`(for example \"${id.split('/').join('-')}\").`),
  { numRuns: 5000 },
);
if (nestedFailure) { console.error('describeNestedChange', nestedFailure); process.exitCode = 1; }
else console.log('describeNestedChange: 5000 generated inputs passed');

const commandFailure = findCounterexample(
  integer => ({ text: Array.from({ length: integer(0, 15) }, () => ['abc', ' /opsx:new ', '/opsx:unknown', ':', ''][integer(0, 4)]).join(''), invocation: { style: ['flat', 'namespaced'][integer(0, 1)], prefix: ['/', '@'][integer(0, 1)] } }),
  ({ text, invocation }) => { const result = transformCommandInvocations(text, invocation); return (text.includes('/opsx:') || result === text) && (text !== '/opsx:new' || result === formatCommandInvocation(invocation, 'new')); },
  { numRuns: 5000 },
);
if (commandFailure) { console.error('transformCommandInvocations', commandFailure); process.exitCode = 1; }
else console.log('transformCommandInvocations: 5000 generated inputs passed');

const changeNameFailure = findCounterexample(
  integer => { const random = Array.from({ length: integer(0, 220) }, () => ['a', 'B', '0', '-', '_', ' '][integer(0, 5)]).join(''); return { name: [random, 'valid-change', '100-add', '', 'bad--name'][integer(0, 4)] }; },
  ({ name }) => { const result = validateChangeName(name); return !result.valid || (name.length > 0 && name.length <= 200 && isKebabId(name)); },
  { numRuns: 5000 },
);
if (changeNameFailure) { console.error('validateChangeName', changeNameFailure); process.exitCode = 1; }
else console.log('validateChangeName: 5000 generated inputs passed');

const matchEndingFailure = findCounterexample(
  integer => ({ content: Array.from({ length: integer(0, 30) }, () => ['a', '\r', '\n'][integer(0, 2)]).join(''), original: Array.from({ length: integer(0, 20) }, () => ['a', '\r'][integer(0, 1)]).join('') }),
  ({ content, original }) => matchLineEnding(content, original) === content,
  { numRuns: 5000 },
);
if (matchEndingFailure) { console.error('matchLineEnding', matchEndingFailure); process.exitCode = 1; }
else console.log('matchLineEnding: 5000 generated inputs passed');

const ciFailure = findCounterexample(
  integer => ({ value: [undefined, '', 'false', '0', 'no', 'off', ' true ', 'YES', 'unknown'][integer(0, 8)] }),
  ({ value }) => isCiEnvironment({ CI: value }) === (value !== undefined && !['', 'false', '0', 'no', 'off'].includes(value.trim().toLowerCase())),
  { numRuns: 5000 },
);
if (ciFailure) { console.error('isCiEnvironment', ciFailure); process.exitCode = 1; }
else console.log('isCiEnvironment: 5000 generated inputs passed');

const nearestFailure = findCounterexample(
  integer => ({ input: ['a', '', 'xy'][integer(0, 2)], candidates: Array.from({ length: integer(0, 8) }, () => ['a', 'b', '', 'xy'][integer(0, 3)]), max: integer(0, 8) }),
  ({ input, candidates, max }) => { const result = nearestMatches(input, candidates, max); return result.length <= candidates.length && result.length <= max && result.every(value => candidates.includes(value)); },
  { numRuns: 5000 },
);
if (nearestFailure) { console.error('nearestMatches', nearestFailure); process.exitCode = 1; }
else console.log('nearestMatches: 5000 generated inputs passed');

const quoteFailure = findCounterexample(
  integer => ({ value: Array.from({ length: integer(0, 30) }, () => ['a', "'", ' ', '$', '\\', '\n'][integer(0, 5)]).join('') }),
  ({ value }) => { const result = shellSingleQuote(value); return result.startsWith("'") && result.endsWith("'") && (value !== '' || result === "''") && (value.includes("'") || result === "'" + value + "'"); },
  { numRuns: 5000 },
);
if (quoteFailure) { console.error('shellSingleQuote', quoteFailure); process.exitCode = 1; }
else console.log('shellSingleQuote: 5000 generated inputs passed');

const tomlFailure = findCounterexample(
  integer => ({ value: Array.from({ length: integer(0, 30) }, () => ['a', '"', '\\', '\n', '\r', '\t', '\0'][integer(0, 6)]).join('') }),
  ({ value }) => { const single = escapeTomlBasicString(value); const multi = escapeTomlMultilineBasicString(value); return !single.includes('\n') && !single.includes('\r') && !single.includes('\t') && !single.includes('\0') && !multi.includes('\r') && !multi.includes('\0') && (value !== '' || (single === '' && multi === '')); },
  { numRuns: 5000 },
);
if (tomlFailure) { console.error('TOML escaping', tomlFailure); process.exitCode = 1; }
else console.log('TOML escaping: 5000 generated inputs passed');

const yamlFailure = findCounterexample(
  integer => ({ value: Array.from({ length: integer(0, 30) }, () => ['a', '"', '\\', '\n', '\r', '\t', '\0'][integer(0, 6)]).join('') }),
  ({ value }) => { const result = escapeYamlValue(value); return result.startsWith('"') && result.endsWith('"') && !result.includes('\n') && !result.includes('\r') && !result.includes('\0') && formatTagsArray([value]) === '[' + result + ']'; },
  { numRuns: 5000 },
);
if (yamlFailure) { console.error('YAML escaping', yamlFailure); process.exitCode = 1; }
else console.log('YAML escaping: 5000 generated inputs passed');

const dateFailure = findCounterexample(
  integer => ({ year: integer(2000, 2100), month: integer(0, 11), day: integer(1, 28) }),
  ({ year, month, day }) => formatLocalDate(new Date(year, month, day)) === String(year) + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
  { numRuns: 5000 },
);
if (dateFailure) { console.error('formatLocalDate', dateFailure); process.exitCode = 1; }
else console.log('formatLocalDate: 5000 generated inputs passed');

const numberingFailure = findCounterexample(
  integer => ({ documents: Array.from({ length: integer(0, 6) }, () => ({ path: 'tasks.md', content: ['prose', '## unnumbered', '- [ ] plain task', ''][integer(0, 3)] })) }),
  ({ documents }) => findTaskNumberingIssues(documents).length === 0,
  { numRuns: 5000 },
);
if (numberingFailure) { console.error('findTaskNumberingIssues', numberingFailure); process.exitCode = 1; }
else console.log('findTaskNumberingIssues: 5000 generated inputs passed');

const availabilityFailure = findCounterexample(
  integer => ({ hasPath: integer(0, 1) === 1, hasStatus: integer(0, 1) === 1 }),
  ({ hasPath, hasStatus }) => isAvailableMember({ role: 'referenced_store', id: 'sample', path: hasPath ? '/x' : undefined, status: hasStatus ? [{ severity: 'error', code: 'sample', message: 'sample' }] : [] }) === (hasPath && !hasStatus),
  { numRuns: 5000 },
);
if (availabilityFailure) { console.error('isAvailableMember', availabilityFailure); process.exitCode = 1; }
else console.log('isAvailableMember: 5000 generated inputs passed');

const checkboxFailure = findCounterexample(
  integer => ({ documents: Array.from({ length: integer(1, 8) }, (_, i) => ({ path: 'task-' + i, content: ['- [ ] task', '- [x] task', '- item', 'prose', ''][integer(0, 4)] })) }),
  ({ documents }) => { const result = findMissingTaskCheckboxIssues(documents); return !documents.some(doc => doc.content === '- [ ] task' || doc.content === '- [x] task') || result.length === 0; },
  { numRuns: 5000 },
);
if (checkboxFailure) { console.error('findMissingTaskCheckboxIssues', checkboxFailure); process.exitCode = 1; }
else console.log('findMissingTaskCheckboxIssues: 5000 generated inputs passed');

const nextStepsFailure = findCounterexample(
  integer => ({ artifactStatuses: Array.from({ length: integer(0, 8) }, (_, i) => ({ id: 'a' + i, status: ['done', 'skipped', 'ready', 'blocked'][integer(0, 3)] })), allArtifactsComplete: integer(0, 1) === 1 }),
  input => { const full = { ...input, changeName: 'demo' }; const step = resolveNextStep(full); const ready = input.artifactStatuses.find(artifact => artifact.status === 'ready'); return buildNextSteps(full).length <= 1 && (step === undefined || (step.command.startsWith('openspec instructions ') && step.command.endsWith(' --json') && step.sentence.includes(step.command))) && (!input.allArtifactsComplete || step !== undefined) && (input.artifactStatuses.length !== 0 || input.allArtifactsComplete || step === undefined) && (input.artifactStatuses.length !== 0 || !input.allArtifactsComplete || (step !== undefined && step.command.startsWith('openspec instructions apply '))) && (ready ? step?.command === 'openspec instructions ' + ready.id + ' --change \"demo\" --json' : input.allArtifactsComplete ? step?.command === 'openspec instructions apply --change \"demo\" --json' : step === undefined); },
  { numRuns: 5000 },
);
if (nextStepsFailure) { console.error('buildNextSteps', nextStepsFailure); process.exitCode = 1; }
else console.log('buildNextSteps: 5000 generated inputs passed');

const purposeFailure = findCounterexample(
  integer => ({ overview: ['A useful purpose. ', 'The budget is TBD pending tests. ', 'Written text. '][integer(0, 2)] + Array.from({ length: integer(0, 30) }, () => ['a', 'b', ' ', '.', '0'][integer(0, 4)]).join('') }),
  ({ overview }) => findPurposePlaceholderIssue(overview) === null && findPurposePlaceholderIssue('TODO: ' + overview) !== null && findPurposePlaceholderIssue('TBD - ' + overview) !== null,
  { numRuns: 5000 },
);
if (purposeFailure) { console.error('findPurposePlaceholderIssue', purposeFailure); process.exitCode = 1; }
else console.log('findPurposePlaceholderIssue: 5000 generated inputs passed');

const telemetryFailure = findCounterexample(
  integer => { const decorate = value => value === undefined ? value : (integer(0, 1) ? ' ' : '') + (integer(0, 1) ? value.toUpperCase() : value) + (integer(0, 1) ? '\t' : ''); return { dnt: decorate([undefined, '', '0', 'false', 'no', 'off', '1', 'true', 'unknown'][integer(0, 8)]), telem: decorate([undefined, '', '0', 'false', 'off', '1', 'true', 'yes', 'on', 'unknown'][integer(0, 9)]) }; },
  ({ dnt, telem }) => { const env = { DO_NOT_TRACK: dnt, OPENSPEC_TELEMETRY: telem }; const dntExpected = dnt !== undefined && !['', '0', 'false', 'no', 'off'].includes(dnt.trim().toLowerCase()); const disabledExpected = telem !== undefined && !['1', 'true', 'yes', 'on'].includes(telem.trim().toLowerCase()); return isDoNotTrackSet(env) === dntExpected && isTelemetryDisabledByEnv(env) === disabledExpected && isTelemetryOptedOutByEnv(env) === (dntExpected || disabledExpected); },
  { numRuns: 5000 },
);
if (telemetryFailure) { console.error('telemetry opt-out', telemetryFailure); process.exitCode = 1; }
else console.log('telemetry opt-out: 5000 generated inputs passed');

const unsafeKeyFailure = findCounterexample(
  integer => ({ keys: Array.from({ length: integer(0, 15) }, () => ['safe', '', '__proto__', 'constructor', 'prototype', 'other'][integer(0, 5)]) }),
  ({ keys }) => { const result = findUnsafeKeySegment(keys); return (result === undefined || keys.includes(result)) && (result === undefined || result === '__proto__' || result === 'constructor' || result === 'prototype') && (!keys.includes('__proto__') || result !== undefined) && (!keys.includes('constructor') || result !== undefined) && (!keys.includes('prototype') || result !== undefined) && (result === undefined || !keys.includes('__proto__') || keys.indexOf(result) <= keys.indexOf('__proto__')) && (result === undefined || !keys.includes('constructor') || keys.indexOf(result) <= keys.indexOf('constructor')) && (result === undefined || !keys.includes('prototype') || keys.indexOf(result) <= keys.indexOf('prototype')); },
  { numRuns: 5000 },
);
if (unsafeKeyFailure) { console.error('findUnsafeKeySegment', unsafeKeyFailure); process.exitCode = 1; }
else console.log('findUnsafeKeySegment: 5000 generated inputs passed');

const unsafePathFailure = findCounterexample(
  integer => ({ path: Array.from({ length: integer(0, 10) }, () => ['safe', '', '__proto__', 'constructor', 'prototype', 'other'][integer(0, 5)]).join('.') }),
  ({ path }) => { const result = hasUnsafeKeySegment(path); return (!result || path.includes('__proto__') || path.includes('constructor') || path.includes('prototype')) && (path !== '__proto__' || result) && (path !== 'constructor' || result) && (path !== 'prototype' || result) && result === path.split('.').some(key => ['__proto__', 'constructor', 'prototype'].includes(key)); },
  { numRuns: 5000 },
);
if (unsafePathFailure) { console.error('hasUnsafeKeySegment', unsafePathFailure); process.exitCode = 1; }
else console.log('hasUnsafeKeySegment: 5000 generated inputs passed');

// The Markdown readers, with lines that mix headers, fences, bullets and text.
const markdownLines = [
  'text', '', ' ', '```', '~~~~', '```ts', '## ADDED Requirements', '## Purpose', '### Requirement: A', '### Requirement: B ##',
  '### Other', '#### Scenario: s', '#### Scenario: t #', '##### Note', '- a step', '- **WHEN** x', '**THEN** y', 'The system SHALL work', '# Title',
];
const lineList = integer => Array.from({ length: integer(0, 12) }, () => markdownLines[integer(0, markdownLines.length - 1)]);
const textOf = integer => lineList(integer).join(['\n', '\r\n', '\r'][integer(0, 2)]);
const word = integer => Array.from({ length: integer(0, 12) }, () => [' ', '\t', '#', 'a', 'C', ':', '`', 'Scenario:', '\u00a0'][integer(0, 8)]).join('');
const block = raw => ({ headerLine: '### Requirement: A', name: 'A', raw });
const heading = lines => lines.some((line) => /^####\s/.test(line));
const readers = [
  ['buildCodeFenceMask', integer => ({ lines: lineList(integer) }), ({ lines }) => {
    const result = buildCodeFenceMask(lines);
    return result.length === lines.length && (lines.some((line) => /^\s*(?:`{3}|~{3})/.test(line)) || result.every((masked) => !masked));
  }],
  ['stripClosingSequence', integer => ({ title: word(integer) }), ({ title }) => {
    const result = stripClosingSequence(title);
    return (/[ \t]#+[ \t]*$/.test(title) || result === title.trim()) && result.length <= title.length && !/^\s|\s$/.test(result);
  }],
  ['normalizeRequirementName and foldRequirementName', integer => ({ name: word(integer) }), ({ name }) =>
    (name.includes('#') || normalizeRequirementName(name) === name.trim()) && (!/^[a-z]*$/.test(name) || foldRequirementName(name) === name)],
  ['extractRequirementText', integer => ({ title: word(integer), lines: lineList(integer) }), ({ title, lines }) => {
    const text = extractRequirementText(title, lines);
    const none = lines.length === 0 || /^#{1,6}\s/.test(lines[0]);
    return (!none || (extractRequirementBody(lines) === '' && text === title.trim())) && (text !== '' || title.trim() === '');
  }],
  ['countScenarios and countEmptyScenarios', integer => ({ lines: lineList(integer) }), ({ lines }) =>
    [countScenarios(lines), countEmptyScenarios(lines)].every((n) => 0 <= n && n <= lines.length && (heading(lines) || n === 0))],
  ['scenarioNameFromHeaderText', integer => ({ text: word(integer) }), ({ text }) => {
    const result = scenarioNameFromHeaderText(text);
    return result.length <= text.length && !/^\s|\s$/.test(result) && (/[#:]/.test(text) || result === text.trim());
  }],
  ['isScenarioLabeledHeader', integer => ({ line: '#### ' + word(integer) }), ({ line }) => {
    const result = isScenarioLabeledHeader(line);
    return (!result || /Scenario:/i.test(line)) && (result || !/^#### Scenario:/.test(line));
  }],
  ['parseScenarioBlocks and scenarioStepCoverage', integer => ({ raw: textOf(integer) }), ({ raw }) => {
    const steps = scenarioStepCoverage(raw);
    return /[\r\n]/.test(raw) || (parseScenarioBlocks(raw).length <= 1 && !steps.hasTrigger && !steps.hasOutcome);
  }],
  ['diffScenarioNames and describeScenarioBalance', integer => ({ a: textOf(integer), b: textOf(integer) }), ({ a, b }) => {
    const result = diffScenarioNames(block(a), block(b));
    const text = describeScenarioBalance(result);
    return result.missing.length <= result.currentCount && result.added.length <= result.incomingCount &&
      text.startsWith('The modified block has ') && text.endsWith('.') && (result.added.length > 0 || text.endsWith(' It adds none.')) &&
      findMissingCurrentScenarios(block(a), block(a)).length === 0;
  }],
  ['isUnrecognizedDeltaSection', integer => ({ section: [null, 'ADDED Requirements', 'Requirements', 'Add Requirements', 'Purpose', 'Requirement'][integer(0, 5)] }), ({ section }) => {
    const result = isUnrecognizedDeltaSection(section);
    return (!result || (section !== null && /requirements?$/i.test(section))) && (section !== 'ADDED Requirements' || !result) &&
      ((section !== 'Requirements' && section !== 'Add Requirements') || result);
  }],
  ['parseDeltaSpec', integer => ({ text: textOf(integer) }), ({ text }) => {
    const size = text.split(/\r\n?|\n/).length;
    const plan = parseDeltaSpec(text);
    return plan.added.length <= size && plan.skippedHeaders.every((header) => 1 <= header.line && header.line <= size);
  }],
  ['buildRenameMap', integer => ({ renames: lineList(integer).map((from) => ({ from, to: 'x' })) }), ({ renames }) => buildRenameMap(renames).size <= renames.length],
];
for (const [name, generateInput, property] of readers) {
  const failure = findCounterexample(generateInput, property, { numRuns: 5000 });
  if (failure) { console.error(name, failure); process.exitCode = 1; }
  else console.log(`${name}: 5000 generated inputs passed`);
}
