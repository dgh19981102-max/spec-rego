// L079-glob: glob.match with delimiters (gobwas/glob semantics), glob.quote_meta (DESIGN.md "Leaves").

import { builtinError, operandElementError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isString } from '../core/value.js';
import { compileGlob } from './glob/compile.js';

const DEFAULT_SEPS = new Set([0x2e]); // '.'
const META_CHARS = new Set(['*', '?', '[', ']', '{', '}', '\\']);

function readDelimiters(delims) {
  if (delims === null) return new Set();
  const arr = operandOf('glob.match', 2, delims, 'array');
  if (arr.length === 0) return DEFAULT_SEPS;
  const seps = new Set();
  for (let i = 0; i < arr.length; i += 1) {
    const item = arr[i];
    if (!isString(item)) throw operandElementError('glob.match', 2, arr, item, 'rune');
    const runes = [...item];
    if (runes.length !== 1) throw operandElementError('glob.match', 2, arr, item, 'rune');
    seps.add(runes[0].codePointAt(0));
  }
  return seps;
}

function globMatch(patternRaw, delimsRaw, matchRaw) {
  const pattern = operandOf('glob.match', 1, patternRaw, 'string');
  const seps = readDelimiters(delimsRaw);
  const text = operandOf('glob.match', 3, matchRaw, 'string');
  let matcher;
  try {
    matcher = compileGlob(pattern);
  } catch (err) {
    throw builtinError('glob.match', err.message);
  }
  return matcher(text, seps);
}

function globQuoteMeta(raw) {
  const s = operandOf('glob.quote_meta', 1, raw, 'string');
  let out = '';
  for (const ch of s) {
    out += META_CHARS.has(ch) ? `\\${ch}` : ch;
  }
  return out;
}

defineBuiltin('glob.match', { fn: ([p, d, m]) => globMatch(p, d, m) });
defineBuiltin('glob.quote_meta', { fn: ([p]) => globQuoteMeta(p) });
