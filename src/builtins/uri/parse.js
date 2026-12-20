// L072-uri: Go net/url.Parse port for OPA v1.23.0's uri.parse and uri.is_valid.

import { quote } from '../../core/text.js';
import { validateBracketAddr } from './ipv6.js';

const ENC_PATH = 1;
const ENC_HOST = 2;
const ENC_ZONE = 3;
const ENC_USER = 4;
const ENC_FRAG = 5;

const UTF8_DECODER = new TextDecoder('utf-8');
const UTF8_ENCODER = new TextEncoder();

function hexVal(code) {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}

function isAlpha(c) {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function isDigit(c) {
  return c >= 48 && c <= 57;
}

function isAlnum(c) {
  return isAlpha(c) || isDigit(c);
}

function hasCTLByte(s) {
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return true;
  }
  return false;
}

function shouldEscape(c, mode) {
  if (isAlnum(c)) return false;
  if (mode === ENC_HOST || mode === ENC_ZONE) {
    if ('!$&\'()*+,;=:[]<>\"'.includes(String.fromCharCode(c))) return false;
  }
  if (c === 45 || c === 95 || c === 46 || c === 126) return false; // - _ . ~
  if (c === 36 || c === 38 || c === 43 || c === 44 || c === 47 || c === 58 || c === 59 || c === 61 || c === 63 || c === 64) {
    if (mode === ENC_PATH) return c === 63; // '?'
    if (mode === ENC_USER) return c === 64 || c === 47 || c === 63 || c === 58;
    if (mode === ENC_FRAG) return false;
  }
  return true;
}

function escapePath(s) {
  const bytes = UTF8_ENCODER.encode(s);
  const HEX = '0123456789ABCDEF';
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (shouldEscape(b, ENC_PATH)) {
      out += `%${HEX[b >> 4]}${HEX[b & 15]}`;
    } else {
      out += String.fromCharCode(b);
    }
  }
  return out;
}

function validEncodedPath(s) {
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c === 37) continue; // '%'
    if (c < 128 && shouldEscape(c, ENC_PATH)) {
      const ch = s[i];
      if (!'!$&\'()*+,;=:@'.includes(ch)) return false;
    }
  }
  return true;
}

function unescape(s, mode) {
  const rawBytes = UTF8_ENCODER.encode(s);
  const out = [];
  for (let i = 0; i < rawBytes.length; i += 1) {
    const b = rawBytes[i];
    if (b === 37) {
      if (i + 2 >= rawBytes.length || hexVal(rawBytes[i + 1]) < 0 || hexVal(rawBytes[i + 2]) < 0) {
        const bad = UTF8_DECODER.decode(rawBytes.slice(i, Math.min(i + 3, rawBytes.length)));
        throw new Error(`invalid URL escape ${quote(bad)}`);
      }
      const decoded = (hexVal(rawBytes[i + 1]) << 4) | hexVal(rawBytes[i + 2]);
      if (mode === ENC_HOST && decoded < 0x80 && !shouldEscape(decoded, ENC_HOST)) {
        const bad = UTF8_DECODER.decode(rawBytes.slice(i, i + 3));
        throw new Error(`invalid URL escape ${quote(bad)}`);
      }
      if (mode === ENC_HOST && decoded < 0x80) {
        const bad = UTF8_DECODER.decode(rawBytes.slice(i, i + 3));
        throw new Error(`invalid URL escape ${quote(bad)}`);
      }
      out.push(decoded);
      i += 2;
    } else {
      if ((mode === ENC_HOST || mode === ENC_ZONE) && b < 0x80 && shouldEscape(b, mode)) {
        throw new Error(`invalid character ${quote(String.fromCharCode(b))} in host name`);
      }
      out.push(b);
    }
  }
  return UTF8_DECODER.decode(new Uint8Array(out));
}

function getScheme(raw) {
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw.charCodeAt(i);
    if (isAlpha(c)) continue;
    if (isDigit(c) || c === 43 || c === 45 || c === 46) {
      if (i === 0) return { scheme: '', rest: raw };
    } else if (c === 58) {
      if (i === 0) throw new Error('missing protocol scheme');
      return { scheme: raw.slice(0, i).toLowerCase(), rest: raw.slice(i + 1) };
    } else {
      return { scheme: '', rest: raw };
    }
  }
  return { scheme: '', rest: raw };
}

function validOptionalPort(port) {
  if (port === '') return true;
  if (port[0] !== ':') return false;
  for (let i = 1; i < port.length; i += 1) {
    if (!isDigit(port.charCodeAt(i))) return false;
  }
  return true;
}

function validUserinfo(s) {
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (isAlnum(c)) continue;
    if (!'-._:~!$&\'()*+,;=%'.includes(s[i])) return false;
  }
  return true;
}

function parseBracketHost(host) {
  const close = host.lastIndexOf(']');
  if (close < 0) throw new Error("missing ']' in host");
  const colonPort = host.slice(close + 1);
  if (!validOptionalPort(colonPort)) throw new Error(`invalid port ${quote(colonPort)} after host`);
  const inner = host.slice(1, close);
  const pct = inner.indexOf('%');
  const unescaped = pct >= 0
    ? `${unescape(inner.slice(0, pct), ENC_HOST)}${unescape(inner.slice(pct), ENC_ZONE)}`
    : unescape(inner, ENC_HOST);
  validateBracketAddr(unescaped);
  return `[${unescaped}]${colonPort}`;
}

function parseHost(host) {
  if (host.startsWith('[')) return parseBracketHost(host);
  const colon = host.lastIndexOf(':');
  if (colon !== -1) {
    const colonPort = host.slice(colon);
    if (!validOptionalPort(colonPort)) throw new Error(`invalid port ${quote(colonPort)} after host`);
  }
  return unescape(host, ENC_HOST);
}

function parseAuthority(authority) {
  const at = authority.lastIndexOf('@');
  if (at === -1) return parseHost(authority);
  const userinfo = authority.slice(0, at);
  if (!validUserinfo(userinfo)) throw new Error('net/url: invalid userinfo');
  const colon = userinfo.indexOf(':');
  if (colon === -1) {
    unescape(userinfo, ENC_USER);
  } else {
    unescape(userinfo.slice(0, colon), ENC_USER);
    unescape(userinfo.slice(colon + 1), ENC_USER);
  }
  return parseHost(authority.slice(at + 1));
}

function splitHostPort(host) {
  if (host.startsWith('[')) {
    const close = host.indexOf(']');
    const hostname = host.slice(1, close);
    const after = host.slice(close + 1);
    return { hostname, port: after.startsWith(':') ? after.slice(1) : '' };
  }
  const colon = host.lastIndexOf(':');
  if (colon === -1) return { hostname: host, port: '' };
  return { hostname: host.slice(0, colon), port: host.slice(colon + 1) };
}

function parseBody(raw) {
  if (hasCTLByte(raw)) throw new Error('net/url: invalid control character in URL');
  const hash = raw.indexOf('#');
  const beforeHash = hash >= 0 ? raw.slice(0, hash) : raw;
  const fragment = hash >= 0 ? unescape(raw.slice(hash + 1), ENC_FRAG) : '';
  const { scheme, rest: afterScheme } = getScheme(beforeHash);
  const qIdx = afterScheme.indexOf('?');
  let rest = qIdx >= 0 ? afterScheme.slice(0, qIdx) : afterScheme;
  const rawQuery = qIdx >= 0 ? afterScheme.slice(qIdx + 1) : '';
  let host = '';
  if (rest !== '' && !rest.startsWith('/') && scheme !== '') {
    return { scheme, hostname: '', port: '', path: '', rawPath: '', rawQuery, fragment };
  }
  if ((scheme !== '' || !rest.startsWith('///')) && rest.startsWith('//')) {
    const afterSlashes = rest.slice(2);
    const slash = afterSlashes.indexOf('/');
    const authority = slash >= 0 ? afterSlashes.slice(0, slash) : afterSlashes;
    rest = slash >= 0 ? afterSlashes.slice(slash) : '';
    host = parseAuthority(authority);
  } else if (scheme === '') {
    const slash = rest.indexOf('/');
    const firstSeg = slash >= 0 ? rest.slice(0, slash) : rest;
    if (firstSeg.includes(':')) throw new Error('first path segment in URL cannot contain colon');
  }
  const path = unescape(rest, ENC_PATH);
  const rawPath = rest !== escapePath(path) && validEncodedPath(rest) ? rest : '';
  const { hostname, port } = splitHostPort(host);
  return { scheme, hostname, port, path, rawPath, rawQuery, fragment };
}

/** Parses `raw` as Go's net/url.Parse and returns normalized URI fields, or throws an Error with Go's message. */
export function parseUrl(raw) {
  try {
    return parseBody(raw);
  } catch (err) {
    throw new Error(`parse ${quote(raw)}: ${err.message}`);
  }
}
