// L072-uri: uri.parse, uri.is_valid (Go's net/url, DESIGN.md "Leaves").

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { objectOf } from '../core/value.js';
import { parseUrl } from './uri/parse.js';

function uriParse(raw) {
  const s = operandOf('uri.parse', 1, raw, 'string');
  let u;
  try {
    u = parseUrl(s);
  } catch (err) {
    throw builtinError('uri.parse', err.message);
  }
  const pairs = [];
  if (u.scheme !== '') pairs.push(['scheme', u.scheme]);
  if (u.hostname !== '') pairs.push(['hostname', u.hostname]);
  if (u.port !== '') pairs.push(['port', u.port]);
  if (u.path !== '') pairs.push(['path', u.path]);
  const rawPath = u.rawPath !== '' ? u.rawPath : u.path;
  if (rawPath !== '') pairs.push(['raw_path', rawPath]);
  if (u.rawQuery !== '') pairs.push(['raw_query', u.rawQuery]);
  if (u.fragment !== '') pairs.push(['fragment', u.fragment]);
  return objectOf(pairs);
}

function uriIsValid(raw) {
  const s = operandOf('uri.is_valid', 1, raw, 'string');
  if (s === '') return false;
  try {
    parseUrl(s);
    return true;
  } catch {
    return false;
  }
}

defineBuiltin('uri.parse', { fn: ([raw]) => uriParse(raw) });
defineBuiltin('uri.is_valid', { fn: ([raw]) => uriIsValid(raw) });
