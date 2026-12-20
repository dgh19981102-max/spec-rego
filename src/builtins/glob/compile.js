// L079-glob: gobwas/glob pattern parser and linear-time memoized matcher for OPA v1.23.0.

function syntaxErr(pos, msg) {
  return new Error(`glob: syntax error at ${pos}: ${msg}`);
}

function readBracketChar(cps, i) {
  if (i >= cps.length) throw syntaxErr(cps.length, 'unexpected end of input');
  if (cps[i] === 0x5c) {
    if (i + 1 >= cps.length) throw syntaxErr(i + 1, 'trailing backslash');
    return { cp: cps[i + 1], next: i + 2, escaped: true };
  }
  return { cp: cps[i], next: i + 1, escaped: false };
}

function parseRange(cps, start) {
  let i = start + 1;
  let negate = false;
  if (i < cps.length && cps[i] === 0x21) {
    negate = true;
    i += 1;
  }
  if (i >= cps.length) throw syntaxErr(cps.length, 'unexpected end of input');
  if (cps[i] === 0x5d) throw syntaxErr(i + 1, 'could not parse range');
  const first = readBracketChar(cps, i);
  i = first.next;
  if (i < cps.length && cps[i] === 0x2d) {
    // gobwas/glob range mode: [lo-hi] reads literal hi and must close immediately with ']'
    if (i + 1 >= cps.length) throw syntaxErr(cps.length, 'unexpected end of input');
    const hiCp = cps[i + 1];
    const closeIdx = i + 2;
    if (closeIdx >= cps.length) throw syntaxErr(cps.length, 'unexpected end of input');
    if (cps[closeIdx] !== 0x5d) throw syntaxErr(closeIdx + 1, 'expected close range character');
    if (hiCp < first.cp) throw syntaxErr(closeIdx + 1, 'range hi character is less than lo');
    return { node: { kind: 'class', negate, ranges: [[first.cp, hiCp]] }, next: closeIdx + 1 };
  }
  const ranges = [[first.cp, first.cp]];
  while (i < cps.length) {
    if (cps[i] === 0x5d) return { node: { kind: 'class', negate, ranges }, next: i + 1 };
    const ch = readBracketChar(cps, i);
    ranges.push([ch.cp, ch.cp]);
    i = ch.next;
  }
  throw syntaxErr(cps.length, 'unexpected end of input');
}

function parseSeq(cps, start, inBrace) {
  const seq = [];
  let i = start;
  while (i < cps.length) {
    const c = cps[i];
    if (inBrace && (c === 0x2c || c === 0x7d)) break;
    if (c === 0x5c) {
      if (i + 1 >= cps.length) throw syntaxErr(i + 1, 'trailing backslash');
      seq.push({ kind: 'lit', cp: cps[i + 1] });
      i += 2;
    } else if (c === 0x2a) {
      if (i + 1 < cps.length && cps[i + 1] === 0x2a) {
        while (i < cps.length && cps[i] === 0x2a) i += 1;
        seq.push({ kind: 'super' });
      } else {
        seq.push({ kind: 'any' });
        i += 1;
      }
    } else if (c === 0x3f) {
      seq.push({ kind: 'single' });
      i += 1;
    } else if (c === 0x5b) {
      const r = parseRange(cps, i);
      seq.push(r.node);
      i = r.next;
    } else if (c === 0x7b) {
      const alts = [];
      i += 1;
      for (;;) {
        const part = parseSeq(cps, i, true);
        alts.push(part.seq);
        i = part.next;
        if (i >= cps.length) throw syntaxErr(cps.length, 'unclosed `{`');
        if (cps[i] === 0x7d) {
          i += 1;
          break;
        }
        i += 1; // ','
      }
      seq.push({ kind: 'alt', alts });
    } else {
      seq.push({ kind: 'lit', cp: c });
      i += 1;
    }
  }
  return { seq, next: i };
}

function matchClass(node, cp) {
  let hit = false;
  for (let k = 0; k < node.ranges.length; k += 1) {
    const [lo, hi] = node.ranges[k];
    if (cp >= lo && cp <= hi) {
      hit = true;
      break;
    }
  }
  return node.negate ? !hit : hit;
}

// Compile AST into a compact NFA state graph for guaranteed polynomial-time matching.
function buildNfa(rootSeq) {
  const states = [];
  const addState = (s) => {
    states.push(s);
    return states.length - 1;
  };
  const emitSeq = (seq, nextId) => {
    let cur = nextId;
    for (let i = seq.length - 1; i >= 0; i -= 1) {
      const node = seq[i];
      if (node.kind === 'alt') {
        const branches = node.alts.map((alt) => emitSeq(alt, cur));
        cur = addState({ kind: 'split', targets: branches });
      } else if (node.kind === 'any' || node.kind === 'super') {
        const loopId = addState({ kind: 'split', targets: [] });
        const stepId = addState({ kind: node.kind === 'any' ? 'notSep' : 'anyChar', next: loopId });
        states[loopId].targets = [cur, stepId];
        cur = loopId;
      } else {
        cur = addState({ ...node, next: cur });
      }
    }
    return cur;
  };
  const accept = addState({ kind: 'accept' });
  const start = emitSeq(rootSeq, accept);
  return { states, start, accept };
}

function addClosure(states, id, set) {
  const stack = [id];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (set.has(cur)) continue;
    set.add(cur);
    const st = states[cur];
    if (st.kind === 'split') {
      for (let i = 0; i < st.targets.length; i += 1) stack.push(st.targets[i]);
    }
  }
}

function stepState(st, cp, seps) {
  if (st.kind === 'lit') return cp === st.cp;
  if (st.kind === 'single' || st.kind === 'notSep') return !seps.has(cp);
  if (st.kind === 'anyChar') return true;
  if (st.kind === 'class') return matchClass(st, cp);
  return false;
}

/** Compiles `pattern` into a matcher function `(text, seps) => boolean`. */
export function compileGlob(pattern) {
  const cps = [...pattern].map((ch) => ch.codePointAt(0));
  const { seq } = parseSeq(cps, 0, false);
  const { states, start, accept } = buildNfa(seq);
  return (text, seps) => {
    let active = new Set();
    addClosure(states, start, active);
    for (const ch of text) {
      if (active.size === 0) return false;
      const cp = ch.codePointAt(0);
      const next = new Set();
      for (const id of active) {
        const st = states[id];
        if (stepState(st, cp, seps)) addClosure(states, st.next, next);
      }
      active = next;
    }
    return active.has(accept);
  };
}
