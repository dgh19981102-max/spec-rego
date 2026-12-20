// L080-units: units.parse, units.parse_bytes (DESIGN.md "Leaves").
// Exact BigInt decimal implementation matching OPA v1.23.0's topdown/units.go behavior and errors.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const SI_UNITS = {
  m: { mult: 1n, shift: -3 },
  k: { mult: 1n, shift: 3 },
  K: { mult: 1n, shift: 3 },
  M: { mult: 1n, shift: 6 },
  g: { mult: 1n, shift: 9 },
  G: { mult: 1n, shift: 9 },
  t: { mult: 1n, shift: 12 },
  T: { mult: 1n, shift: 12 },
  p: { mult: 1n, shift: 15 },
  P: { mult: 1n, shift: 15 },
  e: { mult: 1n, shift: 18 },
  E: { mult: 1n, shift: 18 },
  ki: { mult: 1024n, shift: 0 },
  Ki: { mult: 1024n, shift: 0 },
  mi: { mult: 1048576n, shift: 0 },
  Mi: { mult: 1048576n, shift: 0 },
  gi: { mult: 1073741824n, shift: 0 },
  Gi: { mult: 1073741824n, shift: 0 },
  ti: { mult: 1099511627776n, shift: 0 },
  Ti: { mult: 1099511627776n, shift: 0 },
  pi: { mult: 1125899906842624n, shift: 0 },
  Pi: { mult: 1125899906842624n, shift: 0 },
  ei: { mult: 1152921504606846976n, shift: 0 },
  Ei: { mult: 1152921504606846976n, shift: 0 },
};

const BYTE_UNITS = {
  k: { mult: 1n, shift: 3 },
  kb: { mult: 1n, shift: 3 },
  ki: { mult: 1024n, shift: 0 },
  kib: { mult: 1024n, shift: 0 },
  m: { mult: 1n, shift: 6 },
  mb: { mult: 1n, shift: 6 },
  mi: { mult: 1048576n, shift: 0 },
  mib: { mult: 1048576n, shift: 0 },
  g: { mult: 1n, shift: 9 },
  gb: { mult: 1n, shift: 9 },
  gi: { mult: 1073741824n, shift: 0 },
  gib: { mult: 1073741824n, shift: 0 },
  t: { mult: 1n, shift: 12 },
  tb: { mult: 1n, shift: 12 },
  ti: { mult: 1099511627776n, shift: 0 },
  tib: { mult: 1099511627776n, shift: 0 },
  p: { mult: 1n, shift: 15 },
  pb: { mult: 1n, shift: 15 },
  pi: { mult: 1125899906842624n, shift: 0 },
  pib: { mult: 1125899906842624n, shift: 0 },
  e: { mult: 1n, shift: 18 },
  eb: { mult: 1n, shift: 18 },
  ei: { mult: 1152921504606846976n, shift: 0 },
  eib: { mult: 1152921504606846976n, shift: 0 },
};

function stripOuterQuotes(s) {
  let out = s;
  while (out.startsWith('"')) out = out.slice(1);
  while (out.endsWith('"')) out = out.slice(0, -1);
  return out;
}

function isDigit(code) {
  return code >= 48 && code <= 57;
}

function splitAmountUnit(s) {
  let i = 0;
  if (i < s.length && (s[i] === '+' || s[i] === '-')) i += 1;
  while (i < s.length && (isDigit(s.charCodeAt(i)) || s[i] === '.')) i += 1;
  if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
    let j = i + 1;
    if (j < s.length && (s[j] === '+' || s[j] === '-')) j += 1;
    if (j < s.length && isDigit(s.charCodeAt(j))) {
      while (j < s.length && isDigit(s.charCodeAt(j))) j += 1;
      i = j;
    }
  }
  return { amount: s.slice(0, i), unit: s.slice(i) };
}

function parseDecimal(text) {
  const m = /^([+-]?)(?:([0-9]+)(?:\.([0-9]*))?|\.([0-9]+))(?:[eE]([+-]?[0-9]+))?$/.exec(text);
  if (!m) return null;
  const sign = m[1] === '-' ? -1n : 1n;
  const intPart = m[2] ?? '';
  const fracPart = m[3] ?? m[4] ?? '';
  const exp = m[5] !== undefined ? Number(m[5]) : 0;
  if (!Number.isSafeInteger(exp)) return null;
  const digits = (intPart + fracPart).replace(/^0+/, '');
  if (digits === '') return { sign: 1n, coeff: 0n, exp: 0 };
  return { sign, coeff: BigInt(digits), exp: exp - fracPart.length };
}

function formatFloat10(sign, coeff, exp) {
  if (coeff === 0n) return '0';
  const neg = sign < 0n ? '-' : '';
  if (exp >= 0) return `${neg}${coeff * 10n ** BigInt(exp)}`;
  const scale = -exp;
  const pow = 10n ** BigInt(scale);
  if (coeff % pow === 0n) return `${neg}${coeff / pow}`;
  let scaled;
  if (scale <= 10) {
    scaled = coeff * 10n ** BigInt(10 - scale);
  } else {
    const drop = 10n ** BigInt(scale - 10);
    const q = coeff / drop;
    const r = coeff % drop;
    scaled = r * 2n >= drop ? q + 1n : q;
  }
  const str = scaled.toString().padStart(11, '0');
  const intStr = str.slice(0, -10);
  const fracStr = str.slice(-10);
  return `${neg}${intStr}.${fracStr}`;
}

function formatTruncInt(sign, coeff, exp) {
  if (coeff === 0n) return '0';
  let val;
  if (exp >= 0) {
    val = coeff * 10n ** BigInt(exp);
  } else {
    val = coeff / 10n ** BigInt(-exp);
  }
  if (val === 0n) return '0';
  return sign < 0n ? `-${val}` : `${val}`;
}

const MAX_BIT_EXP = 100000;
const LOG2_10 = Math.log2(10);

function exceedsMaxExponent(dec) {
  if (dec.coeff === 0n) return false;
  const digitsLen = dec.coeff.toString().length;
  const sciExp = dec.exp + digitsLen - 1;
  if (Math.abs(sciExp) > 30105) return true;
  const bitExp = (dec.coeff.toString(2).length - 1) + dec.exp * LOG2_10;
  return bitExp >= MAX_BIT_EXP || bitExp <= -MAX_BIT_EXP;
}

function parseCore(name, raw, isBytes) {
  const s = stripOuterQuotes(operandOf(name, 1, raw, 'string'));
  if (s.includes(' ')) throw builtinError(name, `${name}: spaces not allowed in resource strings`);
  const { amount, unit } = splitAmountUnit(s);
  if (amount === '' || amount === '+' || amount === '-') {
    throw builtinError(name, `${name}: no ${isBytes ? 'byte ' : ''}amount provided`);
  }
  const dec = parseDecimal(amount);
  if (dec === null) {
    throw builtinError(name, `${name}: could not parse ${isBytes ? 'byte ' : ''}amount to a number`);
  }
  if (exceedsMaxExponent(dec)) {
    throw builtinError(name, `${name}: exponent too large`);
  }
  let mult = 1n;
  let shift = 0;
  if (unit !== '') {
    const normUnit = isBytes ? unit.toLowerCase() : unit[0] + unit.slice(1).toLowerCase();
    const spec = isBytes ? BYTE_UNITS[normUnit] : SI_UNITS[normUnit];
    if (!spec) {
      throw builtinError(name, `${name}: ${isBytes ? 'byte ' : ''}unit ${normUnit} not recognized`);
    }
    mult = spec.mult;
    shift = spec.shift;
  }
  const coeff = dec.coeff * mult;
  const exp = dec.exp + shift;
  const text = isBytes ? formatTruncInt(dec.sign, coeff, exp) : formatFloat10(dec.sign, coeff, exp);
  return num(text);
}

defineBuiltin('units.parse', { fn: ([x]) => parseCore('units.parse', x, false) });
defineBuiltin('units.parse_bytes', { fn: ([x]) => parseCore('units.parse_bytes', x, true) });
