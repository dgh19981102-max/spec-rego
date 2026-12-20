import assert from 'node:assert/strict';
import test from 'node:test';
import { rego, RegoError } from '../src/index.js';

function evalVal(query) {
  return JSON.parse(rego({ query }))[0].expressions[0].value;
}

test('L079-glob matches wildcards, superglobs, ranges, braces, and delimiters', () => {
  assert.equal(evalVal('glob.match("*.github.com", ["."], "api.github.com")'), true);
  assert.equal(evalVal('glob.match("*.github.com", ["."], "a.b.github.com")'), false);
  assert.equal(evalVal('glob.match("*.github.com", null, "a.b.github.com")'), true);
  assert.equal(evalVal('glob.match("*.github.com", [], "a.b.github.com")'), false);
  assert.equal(evalVal('glob.match("api.**.com", ["."], "api.cdn.github.com")'), true);
  assert.equal(evalVal('glob.match("a{b,{c,d}}e", [], "ade")'), true);
  assert.equal(evalVal('glob.match("a[!b-d]e", ["."], "a.e")'), true);
  assert.equal(evalVal('glob.quote_meta("a*b?c[d]e{f,g}h\\\\i")'), 'a\\*b\\?c\\[d\\]e\\{f,g\\}h\\\\i');
});

test('L079-glob reports exact syntax and operand errors in strict mode', () => {
  assert.throws(
    () => rego({ query: 'glob.match("a{b,c", [], "ab")', strict: true }),
    (err) => err instanceof RegoError && err.message.includes('unclosed `{`'),
  );
  assert.throws(
    () => rego({ query: 'glob.match("a*", ["ab"], "ax")', strict: true }),
    (err) => err instanceof RegoError && err.code === 'eval_type_error',
  );
});
