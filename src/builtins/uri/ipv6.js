// L072-uri: Go net/netip.ParseAddr validation for bracketed IPv6 host literals.

import { quote } from '../../core/text.js';

function addrErr(inStr, msg, at) {
  const base = `invalid host: ParseAddr(${quote(inStr)}): ${msg}`;
  return new Error(at !== undefined ? `${base} (at ${quote(at)})` : base);
}

function isHex(c) {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
}

function isDigit(c) {
  return c >= 48 && c <= 57;
}

function parseIPv4(inStr, s) {
  let pos = 0;
  for (let i = 0; i < 4; i += 1) {
    if (pos >= s.length) throw addrErr(inStr, 'IPv4 address too short');
    if (i > 0) {
      if (s[pos] !== '.') throw addrErr(inStr, 'unexpected character', s.slice(pos));
      pos += 1;
    }
    const start = pos;
    let acc = 0;
    let digits = 0;
    while (pos < s.length && isDigit(s.charCodeAt(pos))) {
      acc = acc * 10 + (s.charCodeAt(pos) - 48);
      digits += 1;
      pos += 1;
      if (digits > 3) throw addrErr(inStr, 'IPv4 field has value >255');
    }
    if (digits === 0) throw addrErr(inStr, 'IPv4 field must have at least one digit', s.slice(start));
    if (digits > 1 && s[start] === '0') throw addrErr(inStr, 'IPv4 field has octet with leading zero');
    if (acc > 255) throw addrErr(inStr, 'IPv4 field has value >255');
  }
  if (pos < s.length) throw addrErr(inStr, 'unexpected character', s.slice(pos));
}

function checkEmbeddedV4(inStr, rest, groups) {
  if (groups > 6) throw addrErr(inStr, 'too many hex fields to fit an embedded IPv4 at the end of the address', rest);
  parseIPv4(inStr, rest);
  return 2;
}

function readHexGroup(inStr, s, pos) {
  let end = pos;
  while (end < s.length && isHex(s.charCodeAt(end))) end += 1;
  const count = end - pos;
  if (count === 0) throw addrErr(inStr, 'each colon-separated field must have at least one digit', s.slice(pos));
  if (count > 4) throw addrErr(inStr, 'each group must have 4 or less digits', s.slice(pos));
  return end;
}

function validateIPv6Body(inStr, s) {
  let pos = 0;
  let ellipsis = -1;
  let groups = 0;
  if (s.length >= 2 && s[0] === ':' && s[1] === ':') {
    ellipsis = 0;
    pos = 2;
    if (pos === s.length) return;
  }
  while (pos < s.length) {
    if (groups === 8) throw addrErr(inStr, 'trailing garbage after address', s.slice(pos));
    const end = readHexGroup(inStr, s, pos);
    if (end < s.length && s[end] === '.') {
      groups += checkEmbeddedV4(inStr, s.slice(pos), groups);
      pos = s.length;
      break;
    }
    groups += 1;
    pos = end;
    if (pos === s.length) break;
    if (s[pos] !== ':') throw addrErr(inStr, 'unexpected character', s.slice(pos));
    pos += 1;
    if (pos === s.length) throw addrErr(inStr, 'colon must be followed by more characters', ':');
    if (s[pos] === ':') {
      if (ellipsis >= 0) throw addrErr(inStr, 'multiple :: in address', s.slice(pos));
      ellipsis = groups;
      pos += 1;
      if (pos === s.length) break;
    }
  }
  if (groups < 8 && ellipsis < 0) throw addrErr(inStr, 'address string too short');
  if (groups === 8 && ellipsis >= 0) throw addrErr(inStr, 'the :: must expand to at least one field of zeros');
}

/** Validates the unescaped content inside `[...]` as a Go netip IPv6 address (with optional `%zone`). */
export function validateBracketAddr(inStr) {
  if (inStr === '') throw addrErr(inStr, 'unable to parse IP');
  let body = inStr;
  const pct = inStr.indexOf('%');
  if (pct >= 0) {
    if (pct + 1 === inStr.length) throw addrErr(inStr, 'zone must be a non-empty string');
    body = inStr.slice(0, pct);
  }
  let hasDot = false;
  let hasColon = false;
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === '.') hasDot = true;
    else if (body[i] === ':') hasColon = true;
  }
  if (hasDot && !hasColon) {
    if (pct >= 0) throw addrErr(inStr, 'unexpected character', inStr.slice(pct));
    parseIPv4(inStr, body);
    throw new Error('invalid IP-literal');
  }
  if (!hasColon) throw addrErr(inStr, 'unable to parse IP');
  validateIPv6Body(inStr, body);
}
