import { findCounterexample } from '@verifyscript/core';
import { hasScenarioBody } from './dist/core/parsers/requirement-text.js';

const chars = ['a', 'Z', '0', ' ', '\t', '\n', '\r', '\u00a0', '\ufeff', '\u0000'];
const failure = findCounterexample(
  integer => ({ body: Array.from({ length: integer(0, 30) }, () => chars[integer(0, chars.length - 1)]).join('') }),
  ({ body }) => {
    const result = hasScenarioBody(body);
    return (!/^\s*$/.test(body) || !result) && (!/\S/.test(body) || result);
  },
  { numRuns: 5000 },
);
if (failure) {
  console.error(failure);
  process.exitCode = 1;
} else {
  console.log('hasScenarioBody: 5000 generated inputs passed');
}
