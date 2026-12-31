import { findCounterexample } from '@verifyscript/core';
import { hasScenarioBody, containsShallOrMust } from './dist/core/parsers/requirement-text.js';
import { stripFencedCodeBlocksPreservingLines } from './dist/core/parsers/spec-structure.js';
import { buildCodeFenceMask } from './dist/core/parsers/code-fence.js';
import { findFrontmatterEnd, extractRequirementsSection } from './dist/core/parsers/requirement-blocks.js';
import { diffRequirementBlock } from './dist/utils/requirement-diff.js';

const chars = ['a', 'Z', '0', ' ', '\t', '\n', '\r', '\u00a0', '\ufeff', '\u0000', '`', '~', '#'];
const generate = integer => {
  const random = Array.from({ length: integer(0, 30) }, () => chars[integer(0, chars.length - 1)]).join('');
  const samples = [random, 'MUST', 'SHALL', 'MUSTARD', 'SHALL NOT', ''];
  return { body: samples[integer(0, samples.length - 1)] };
};
const properties = [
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
