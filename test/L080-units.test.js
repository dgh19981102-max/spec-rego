import assert from 'node:assert/strict';
import test from 'node:test';
import { rego, RegoError } from '../src/index.js';

function evalVal(query) {
  return JSON.parse(rego({ query }))[0].expressions[0].value;
}

test('L080-units parses SI and IEC values accurately', () => {
  assert.equal(evalVal('units.parse("500m") == 0.5'), true);
  assert.equal(evalVal('units.parse("0.0005K") == 0.5'), true);
  assert.equal(evalVal('units.parse("1Ki")'), 1024);
  assert.equal(evalVal('units.parse("1M")'), 1000000);
  assert.equal(evalVal('units.parse_bytes("1KB")'), 1000);
  assert.equal(evalVal('units.parse_bytes("1KiB")'), 1024);
  assert.equal(evalVal('units.parse_bytes("1m")'), 1000000);
  assert.equal(evalVal('units.parse_bytes("1.9")'), 1);
  assert.equal(evalVal('units.parse_bytes("-1.9")'), -1);
});

test('L080-units reports exact OPA error messages in strict mode', () => {
  assert.throws(
    () => rego({ query: 'units.parse("")', strict: true }),
    (err) => err instanceof RegoError && err.message === 'units.parse: units.parse: no amount provided',
  );
  assert.throws(
    () => rego({ query: 'units.parse_bytes("1B")', strict: true }),
    (err) => err instanceof RegoError && err.message === 'units.parse_bytes: units.parse_bytes: byte unit b not recognized',
  );
  assert.throws(
    () => rego({ query: 'units.parse("10 k")', strict: true }),
    (err) => err instanceof RegoError && err.message === 'units.parse: units.parse: spaces not allowed in resource strings',
  );
});
