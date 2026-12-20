import assert from 'node:assert/strict';
import test from 'node:test';
import { base64UrlDecode } from '../src/builtins/base64-hex.js';
import { rego, RegoError } from '../src/index.js';

function evalVal(query) {
  return JSON.parse(rego({ query }))[0].expressions[0].value;
}

test('L070-base64-hex encodes and decodes base64, base64url, and hex', () => {
  assert.equal(evalVal('base64.encode("hello")'), 'aGVsbG8=');
  assert.equal(evalVal('base64.decode("aGVs\\r\\nbG8=")'), 'hello');
  assert.equal(evalVal('base64.is_valid("aGVsbG8=")'), true);
  assert.equal(evalVal('base64.is_valid("aGVsbG8")'), false);
  assert.equal(evalVal('base64url.encode("subjects?_d=1")'), 'c3ViamVjdHM_X2Q9MQ==');
  assert.equal(evalVal('base64url.encode_no_pad("subjects?_d=1")'), 'c3ViamVjdHM_X2Q9MQ');
  assert.equal(evalVal('base64url.decode("c3ViamVjdHM_X2Q9MQ")'), 'subjects?_d=1');
  assert.equal(evalVal('hex.encode("hello")'), '68656c6c6f');
  assert.equal(evalVal('hex.decode("68656C6C6F")'), 'hello');
  assert.deepEqual([...base64UrlDecode('aGVsbG8')], [104, 101, 108, 108, 111]);
});

test('L070-base64-hex reports exact Go and OPA errors in strict mode', () => {
  assert.throws(
    () => rego({ query: 'base64url.decode("a")', strict: true }),
    (err) => err instanceof RegoError && err.message.includes('illegal base64url string: a'),
  );
  assert.throws(
    () => rego({ query: 'hex.decode("abc")', strict: true }),
    (err) => err instanceof RegoError && err.message.includes('odd length hex string'),
  );
  assert.throws(
    () => rego({ query: 'hex.decode("zz")', strict: true }),
    (err) => err instanceof RegoError && err.message.includes("invalid byte: U+007A 'z'"),
  );
});
