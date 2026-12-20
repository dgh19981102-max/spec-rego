// L070-base64-hex: base64.encode, .decode, .is_valid, base64url.encode, .encode_no_pad, .decode, hex.encode, .decode
// (DESIGN.md "Leaves"). Matches OPA v1.23.0 and Go encoding/base64 + encoding/hex exact behavior and error messages.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const STD_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const URL_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const HEX_CHARS = '0123456789abcdef';
const UTF8_ENC = new TextEncoder();
const UTF8_DEC = new TextDecoder('utf-8');

function buildDecodeMap(alpha) {
  const map = new Int16Array(256).fill(-1);
  for (let i = 0; i < 64; i += 1) map[alpha.charCodeAt(i)] = i;
  return map;
}

const STD_MAP = buildDecodeMap(STD_ALPHA);
const URL_MAP = buildDecodeMap(URL_ALPHA);

function encodeBase64(bytes, alpha, pad) {
  let out = '';
  let i = 0;
  while (i + 3 <= bytes.length) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += alpha[(v >> 18) & 63] + alpha[(v >> 12) & 63] + alpha[(v >> 6) & 63] + alpha[v & 63];
    i += 3;
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const v = bytes[i] << 16;
    out += alpha[(v >> 18) & 63] + alpha[(v >> 12) & 63] + (pad ? '==' : '');
  } else if (rem === 2) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += alpha[(v >> 18) & 63] + alpha[(v >> 12) & 63] + alpha[(v >> 6) & 63] + (pad ? '=' : '');
  }
  return out;
}

function decodeQuantum(src, si, map, out) {
  const dbuf = [0, 0, 0, 0];
  let dlen = 4;
  let pos = si;
  while (pos < src.length && (src[pos] === 10 || src[pos] === 13)) pos += 1;
  const firstPos = pos;
  for (let j = 0; j < 4; j += 1) {
    if (pos === src.length) {
      if (j === 0) return { next: pos, end: true, errAt: -1 };
      return { next: pos, end: true, errAt: firstPos };
    }
    const ch = src[pos];
    pos += 1;
    if (ch === 10 || ch === 13) {
      j -= 1;
      continue;
    }
    if (ch === 61) {
      if (j < 2) return { next: pos, end: true, errAt: pos - 1 };
      if (j === 2) {
        while (pos < src.length && (src[pos] === 10 || src[pos] === 13)) pos += 1;
        if (pos === src.length) return { next: pos, end: true, errAt: pos };
        if (src[pos] !== 61) return { next: pos, end: true, errAt: pos - 1 };
        pos += 1;
      }
      while (pos < src.length && (src[pos] === 10 || src[pos] === 13)) pos += 1;
      if (pos < src.length) return { next: pos, end: true, errAt: pos };
      dlen = j;
      break;
    }
    const v = map[ch];
    if (v < 0) return { next: pos, end: true, errAt: pos - 1 };
    dbuf[j] = v;
  }
  const val = (dbuf[0] << 18) | (dbuf[1] << 12) | (dbuf[2] << 6) | dbuf[3];
  if (dlen >= 2) out.push((val >> 16) & 255);
  if (dlen >= 3) out.push((val >> 8) & 255);
  if (dlen === 4) out.push(val & 255);
  return { next: pos, end: dlen < 4, errAt: -1 };
}

function decodeGoBase64(text, map) {
  const src = UTF8_ENC.encode(text);
  const out = [];
  let si = 0;
  while (si < src.length) {
    const step = decodeQuantum(src, si, map, out);
    if (step.errAt >= 0) return { bytes: null, errAt: step.errAt };
    si = step.next;
    if (step.end) break;
  }
  return { bytes: new Uint8Array(out), errAt: -1 };
}

function padBase64Url(s) {
  if (s.includes('=')) return s;
  const rem = s.length % 4;
  if (rem === 0) return s;
  if (rem === 2) return `${s}==`;
  if (rem === 3) return `${s}=`;
  return null;
}

/** Decodes a padded or unpadded base64url string into Uint8Array bytes, or null if invalid. */
export function base64UrlDecode(text) {
  if (typeof text !== 'string') return null;
  const padded = padBase64Url(text);
  if (padded === null) return null;
  const res = decodeGoBase64(padded, URL_MAP);
  return res.errAt < 0 ? res.bytes : null;
}

function formatGoByte(b) {
  const code = b.toString(16).toUpperCase().padStart(4, '0');
  if (b >= 0x20 && b <= 0x7e) {
    const ch = b === 39 ? "\\'" : b === 92 ? '\\\\' : String.fromCharCode(b);
    return `U+${code} '${ch}'`;
  }
  return `U+${code}`;
}

function hexVal(b) {
  if (b >= 48 && b <= 57) return b - 48;
  if (b >= 65 && b <= 70) return b - 55;
  if (b >= 97 && b <= 102) return b - 87;
  return -1;
}

function decodeHex(name, text) {
  const src = UTF8_ENC.encode(text);
  const out = [];
  let i = 0;
  while (i + 1 < src.length) {
    const a = hexVal(src[i]);
    if (a < 0) throw builtinError(name, `encoding/hex: invalid byte: ${formatGoByte(src[i])}`);
    const b = hexVal(src[i + 1]);
    if (b < 0) throw builtinError(name, `encoding/hex: invalid byte: ${formatGoByte(src[i + 1])}`);
    out.push((a << 4) | b);
    i += 2;
  }
  if (src.length % 2 === 1) {
    if (hexVal(src[src.length - 1]) < 0) {
      throw builtinError(name, `encoding/hex: invalid byte: ${formatGoByte(src[src.length - 1])}`);
    }
    throw builtinError(name, 'encoding/hex: odd length hex string');
  }
  return UTF8_DEC.decode(new Uint8Array(out));
}

function encodeHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += HEX_CHARS[bytes[i] >> 4] + HEX_CHARS[bytes[i] & 15];
  }
  return out;
}

defineBuiltin('base64.encode', {
  fn: ([x]) => encodeBase64(UTF8_ENC.encode(operandOf('base64.encode', 1, x, 'string')), STD_ALPHA, true),
});

defineBuiltin('base64.decode', {
  fn: ([x]) => {
    const s = operandOf('base64.decode', 1, x, 'string');
    const res = decodeGoBase64(s, STD_MAP);
    if (res.errAt >= 0) throw builtinError('base64.decode', `illegal base64 data at input byte ${res.errAt}`);
    return UTF8_DEC.decode(res.bytes);
  },
});

defineBuiltin('base64.is_valid', {
  fn: ([x]) => {
    const s = operandOf('base64.is_valid', 1, x, 'string');
    return decodeGoBase64(s, STD_MAP).errAt < 0;
  },
});

defineBuiltin('base64url.encode', {
  fn: ([x]) => encodeBase64(UTF8_ENC.encode(operandOf('base64url.encode', 1, x, 'string')), URL_ALPHA, true),
});

defineBuiltin('base64url.encode_no_pad', {
  fn: ([x]) => encodeBase64(UTF8_ENC.encode(operandOf('base64url.encode_no_pad', 1, x, 'string')), URL_ALPHA, false),
});

defineBuiltin('base64url.decode', {
  fn: ([x]) => {
    const s = operandOf('base64url.decode', 1, x, 'string');
    const padded = padBase64Url(s);
    if (padded === null) throw builtinError('base64url.decode', `illegal base64url string: ${s}`);
    const res = decodeGoBase64(padded, URL_MAP);
    if (res.errAt >= 0) throw builtinError('base64url.decode', `illegal base64 data at input byte ${res.errAt}`);
    return UTF8_DEC.decode(res.bytes);
  },
});

defineBuiltin('hex.encode', {
  fn: ([x]) => encodeHex(UTF8_ENC.encode(operandOf('hex.encode', 1, x, 'string'))),
});

defineBuiltin('hex.decode', {
  fn: ([x]) => decodeHex('hex.decode', operandOf('hex.decode', 1, x, 'string')),
});
