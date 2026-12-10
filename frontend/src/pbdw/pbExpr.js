/**
 * pbExpr.js – PowerBuilder DataWindow 계산식(compute expression · 속성 ~t 식) 해석기  [CCSFG 공통]
 *
 * 지원: 숫자/문자('…' "…") · + - * / ^ · = <> < > <= >= · and or not · 괄호
 *       컬럼·compute·조회 인자 이름 · 상대 행 col[-1]
 *       if · case(x when a[, b] then r … else r) · isnull · string(v[,fmt]) · number/long/dec/integer/real
 *       date · datetime · today · now · year · month · day · daynumber · relativedate · daysafter
 *       len/lena · left/right/mid · trim · upper/lower · abs · ceiling · round · truncate · mod · max/min(2개)
 *       rgb · getrow · rowcount · page · pagecount · isrownew · isrowmodified · lookupdisplay
 *       집계 sum/avg/count/max/min/first/last/percent(식 for all | group N [distinct])
 * PB 규칙: 산술·비교에 null 이 있으면 결과 null (if 의 조건이 null 이면 거짓 쪽)
 *          숫자 + 문자 → 문자 이어붙임
 * 사용: pbdw/PbReport.jsx
 */
import { pbFormat, toDate } from './pbFormat';

/* ── 토큰 ── */
const tokenize = (src) => {
  const toks = [];
  let i = 0;
  const s = src;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i += 1; continue; }
    if (s.startsWith('/*', i)) { const j = s.indexOf('*/', i + 2); i = j < 0 ? s.length : j + 2; continue; }   // PB 식 주석
    if (s.startsWith('//', i)) { const j = s.indexOf('\n', i); i = j < 0 ? s.length : j + 1; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1; let v = '';
      while (j < s.length && s[j] !== c) { if (s[j] === '~' && j + 1 < s.length) { v += s[j + 1]; j += 2; continue; } v += s[j]; j += 1; }
      toks.push({ t: 'str', v }); i = j + 1; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] || ''))) {
      const m = s.slice(i).match(/^\d*\.?\d+(?:[eE][+-]?\d+)?/);
      toks.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = s.slice(i).match(/^[A-Za-z_][\w#$%]*/);
      toks.push({ t: 'id', v: m[0] }); i += m[0].length; continue;
    }
    const two = s.slice(i, i + 2);
    if (['<>', '<=', '>='].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/^=<>(),[]'.includes(c)) { toks.push({ t: 'op', v: c }); i += 1; continue; }
    i += 1; // 모르는 문자 무시
  }
  return toks;
};

/* ── 파서 (우선순위: or, and, not, 비교, 더하기·빼기, 곱하기·나누기, 거듭제곱, 단항 순으로 강해짐) ── */
const parse = (src) => {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
  const isKw = (v) => peek() && peek().t === 'id' && peek().v.toLowerCase() === v;
  const eat = (v) => { if (v && !(isOp(v) || isKw(v))) throw new Error(`'${v}' 필요: ${src}`); return toks[p++]; };

  const expr = () => orE();
  const orE = () => { let l = andE(); while (isKw('or')) { eat(); l = { k: 'or', l, r: andE() }; } return l; };
  const andE = () => { let l = notE(); while (isKw('and')) { eat(); l = { k: 'and', l, r: notE() }; } return l; };
  const notE = () => (isKw('not') ? (eat(), { k: 'not', a: notE() }) : cmpE());
  const cmpE = () => {
    let l = addE();
    while (peek() && peek().t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().v)) {
      const op = eat().v; l = { k: 'cmp', op, l, r: addE() };
    }
    return l;
  };
  const addE = () => { let l = mulE(); while (isOp('+') || isOp('-')) { const op = eat().v; l = { k: 'bin', op, l, r: mulE() }; } return l; };
  const mulE = () => { let l = powE(); while (isOp('*') || isOp('/')) { const op = eat().v; l = { k: 'bin', op, l, r: powE() }; } return l; };
  const powE = () => { const l = unE(); if (isOp('^')) { eat(); return { k: 'bin', op: '^', l, r: powE() }; } return l; };
  const unE = () => {
    if (isOp('-')) { eat(); return { k: 'neg', a: unE() }; }
    if (isOp('+')) { eat(); return unE(); }
    return prim();
  };
  const args = () => {
    const list = [];
    if (isOp(')')) { eat(')'); return list; }
    for (;;) {
      const e = expr();
      // 집계: 식 for all | for group N | for page | for crosstab [distinct]
      if (isKw('for')) {
        eat();
        const scope = eat().v.toLowerCase();
        let level = 0;
        if (scope === 'group') level = eat().v;
        let distinct = false;
        let by = null;
        if (isKw('distinct')) {
          eat(); distinct = true;
          // [2026-12-10] distinct 뒤 식 목록: 그 값이 같은 줄은 한 번만 (카카오 세부내역 '최종 영수증 금액' = 영수증마다 한 번)
          if (!isOp(')')) { by = [expr()]; while (isOp(',')) { eat(); by.push(expr()); } }
        }
        list.push({ k: 'agg', e, scope, level: Number(level), distinct, by });
      } else list.push(e);
      if (isOp(',')) { eat(); continue; }
      eat(')');
      return list;
    }
  };
  const caseE = () => {
    // case( x when a [, b] then r … else r )
    const subject = expr();
    const whens = [];
    let other = null;
    for (;;) {
      if (isKw('when')) {
        eat();
        const vals = [expr()];
        while (isOp(',')) { eat(); vals.push(expr()); }
        eat('then');
        whens.push({ vals, r: expr() });
      } else if (isKw('else')) { eat(); other = expr(); } else break;
    }
    eat(')');
    return { k: 'case', subject, whens, other };
  };
  const prim = () => {
    const tk = peek();
    if (!tk) throw new Error(`식 끝: ${src}`);
    if (tk.t === 'num') { p += 1; return { k: 'lit', v: tk.v }; }
    if (tk.t === 'str') { p += 1; return { k: 'lit', v: tk.v }; }
    if (isOp('(')) { eat(); const e = expr(); eat(')'); return e; }
    if (tk.t === 'id') {
      p += 1;
      const name = tk.v.toLowerCase();
      if (isOp('(')) {
        eat();
        if (name === 'case') return caseE();
        return { k: 'call', name, args: args() };
      }
      if (isOp('[')) { eat(); const off = expr(); eat(']'); return { k: 'ref', name, off }; }
      return { k: 'ref', name };
    }
    throw new Error(`해석 불가 '${tk.v}': ${src}`);
  };
  if (!toks.length) return { k: 'lit', v: null };   // 주석뿐인 식 → 값 없음
  const tree = expr();
  return tree;
};

const cache = new Map();
export const compile = (src) => {
  if (!cache.has(src)) {
    try { cache.set(src, parse(src)); } catch (e) { console.warn('[pbExpr]', e.message); cache.set(src, { k: 'lit', v: null }); }
  }
  return cache.get(src);
};

/* ── 평가 ── */
const isNull = (v) => v === null || v === undefined;
const num = (v) => (typeof v === 'number' ? v : (v === '' || isNull(v) ? v : (isNaN(Number(v)) ? v : Number(v))));
const truthy = (v) => !isNull(v) && v !== false && v !== 0 && v !== '';
const fmtDateOnly = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const AGG = new Set(['sum', 'avg', 'count', 'max', 'min', 'first', 'last', 'percent', 'cumulativesum']);

/**
 * ctx = {
 *   rows, row(인덱스), get(name, rowIdx) → 컬럼·compute·인자 값,
 *   groupRange(level, rowIdx) → [from, to], band, lookupDisplay(name, value)
 * }
 */
export const evaluate = (node, ctx, rowIdx = ctx.row) => {
  const ev = (n, r = rowIdx) => evaluate(n, ctx, r);
  switch (node.k) {
    case 'lit': return node.v;
    case 'ref': {
      const off = node.off ? Number(ev(node.off)) : 0;
      return ctx.get(node.name, rowIdx + off);
    }
    case 'neg': { const a = num(ev(node.a)); return isNull(a) ? null : -a; }
    case 'not': { const a = ev(node.a); return isNull(a) ? null : !truthy(a); }
    case 'and': { const l = ev(node.l); if (l === false || l === 0) return false; const r = ev(node.r); return truthy(l) && truthy(r); }
    case 'or': { const l = ev(node.l); if (truthy(l)) return true; return truthy(ev(node.r)); }
    case 'cmp': {
      let l = ev(node.l); let r = ev(node.r);
      if (isNull(l) || isNull(r)) return null;
      if (typeof l === 'number' || typeof r === 'number') { const nl = Number(l); const nr = Number(r); if (!isNaN(nl) && !isNaN(nr)) { l = nl; r = nr; } }
      if (typeof l === 'string' && typeof r === 'string') { l = l.replace(/\s+$/, ''); r = r.replace(/\s+$/, ''); } // char 컬럼 뒤 공백
      switch (node.op) {
        case '=': return l === r; case '<>': return l !== r;
        case '<': return l < r; case '>': return l > r; case '<=': return l <= r; default: return l >= r;
      }
    }
    case 'bin': {
      const l = ev(node.l); const r = ev(node.r);
      if (isNull(l) || isNull(r)) return null;
      if (node.op === '+' && (typeof l === 'string' || typeof r === 'string')) return `${l}${r}`; // PB: 문자열이 끼면 이어붙임
      const a = Number(l); const b = Number(r);
      switch (node.op) {
        case '+': return a + b; case '-': return a - b; case '*': return a * b;
        case '/': return b === 0 ? null : a / b; default: return a ** b;
      }
    }
    case 'case': {
      const s = ev(node.subject);
      for (const w of node.whens) {
        for (const v of w.vals) { const x = ev(v); if (!isNull(s) && !isNull(x) && (s === x || Number(s) === Number(x))) return ev(w.r); }
      }
      return node.other ? ev(node.other) : null;
    }
    case 'call': return callFn(node, ctx, rowIdx);
    default: return null;
  }
};

const aggRange = (a, ctx, rowIdx) => {
  if (a.k === 'agg' && a.scope === 'group') return ctx.groupRange(a.level, rowIdx);
  if (a.k !== 'agg') {
    const m = /^trailer\.(\d+)|^header\.(\d+)/.exec(ctx.band || '');
    if (m) return ctx.groupRange(Number(m[1] || m[2]), rowIdx);
  }
  return [0, ctx.rows.length - 1];
};

const callFn = (node, ctx, rowIdx) => {
  const { name } = node;
  const A = node.args;
  const ev = (n, r = rowIdx) => evaluate(n, ctx, r);
  if (AGG.has(name) && (A.length === 1 || A[0]?.k === 'agg')) {
    const a = A[0];
    const inner = a.k === 'agg' ? a.e : a;
    const [from, to] = aggRange(a, ctx, rowIdx);
    let vals = [];
    const seen = a.by ? new Set() : null;
    for (let r = from; r <= to; r += 1) {
      if (seen) { const k = a.by.map((x) => String(ev(x, r) ?? '')).join('\u0001'); if (seen.has(k)) continue; seen.add(k); }
      vals.push(ev(inner, r));
    }
    if (a.distinct && !a.by) vals = [...new Set(vals.map((v) => (isNull(v) ? '\u0000' : v)))].map((v) => (v === '\u0000' ? null : v));
    const nn = vals.filter((v) => !isNull(v)).map(Number);
    switch (name) {
      case 'sum': return nn.reduce((s, v) => s + v, 0);
      case 'avg': return nn.length ? nn.reduce((s, v) => s + v, 0) / nn.length : null;
      case 'count': return vals.filter((v) => !isNull(v)).length;
      case 'max': return nn.length ? Math.max(...nn) : null;
      case 'min': return nn.length ? Math.min(...nn) : null;
      case 'first': return vals[0] ?? null;
      case 'last': return vals[vals.length - 1] ?? null;
      case 'cumulativesum': { let s = 0; for (let r = from; r <= rowIdx; r += 1) { const v = ev(inner, r); if (!isNull(v)) s += Number(v); } return s; }
      case 'percent': {
        const tot = nn.reduce((s, v) => s + v, 0);
        const cur = ev(inner, rowIdx);
        return isNull(cur) || tot === 0 ? null : Number(cur) / tot;
      }
      default: return null;
    }
  }
  const v = (i) => (A[i] ? ev(A[i]) : undefined);
  switch (name) {
    case 'if': { const c = v(0); return truthy(c) ? v(1) : v(2); }
    case 'isnull': return isNull(v(0));
    case 'string': {
      const x = v(0);
      if (isNull(x)) return null;
      return A.length > 1 ? pbFormat(x, v(1), typeof x === 'number' ? 'number' : (toDate(x) && /[-:]/.test(String(x)) ? 'datetime' : '')) : (typeof x === 'number' ? String(x) : String(x));
    }
    case 'number': case 'dec': case 'real': case 'double': { const x = v(0); if (isNull(x)) return null; const n = Number(String(x).replace(/,/g, '')); return isNaN(n) ? 0 : n; }
    case 'long': case 'integer': case 'int': { const x = v(0); if (isNull(x)) return null; const n = Number(String(x).replace(/,/g, '')); return isNaN(n) ? 0 : Math.trunc(n); }
    case 'date': {
      if (A.length >= 3) return fmtDateOnly(new Date(Number(v(0)), Number(v(1)) - 1, Number(v(2))));
      const d = toDate(v(0)); return d ? fmtDateOnly(d) : null;
    }
    case 'datetime': { const d = toDate(v(0)); return d ? d.toISOString() : null; }
    case 'today': return fmtDateOnly(new Date());
    case 'now': { const d = new Date(); return `${fmtDateOnly(d)}T${d.toTimeString().slice(0, 8)}`; }
    case 'year': { const d = toDate(v(0)); return d ? d.getFullYear() : null; }
    case 'month': { const d = toDate(v(0)); return d ? d.getMonth() + 1 : null; }
    case 'day': { const d = toDate(v(0)); return d ? d.getDate() : null; }
    case 'daynumber': { const d = toDate(v(0)); return d ? d.getDay() + 1 : null; } // PB: 일=1 … 토=7
    case 'relativedate': { const d = toDate(v(0)); const n = Number(v(1)); if (!d || isNull(n)) return null; d.setDate(d.getDate() + n); return fmtDateOnly(d); }
    case 'daysafter': { const a = toDate(v(0)); const b = toDate(v(1)); return a && b ? Math.round((b - a) / 86400000) : null; }
    case 'len': case 'lena': { const x = v(0); return isNull(x) ? null : String(x).replace(/\s+$/, '').length; }
    case 'left': { const x = v(0); return isNull(x) ? null : String(x).slice(0, Number(v(1))); }
    case 'right': { const x = v(0); return isNull(x) ? null : String(x).slice(-Number(v(1))); }
    case 'mid': { const x = v(0); if (isNull(x)) return null; const st = Number(v(1)) - 1; return A.length > 2 ? String(x).substr(st, Number(v(2))) : String(x).slice(st); }
    case 'trim': { const x = v(0); return isNull(x) ? null : String(x).trim(); }
    case 'upper': { const x = v(0); return isNull(x) ? null : String(x).toUpperCase(); }
    case 'lower': { const x = v(0); return isNull(x) ? null : String(x).toLowerCase(); }
    case 'abs': { const x = v(0); return isNull(x) ? null : Math.abs(Number(x)); }
    case 'ceiling': { const x = v(0); return isNull(x) ? null : Math.ceil(Number(x)); }
    case 'round': { const x = v(0); if (isNull(x)) return null; const f = 10 ** Number(v(1) || 0); return Math.sign(x) * Math.round(Math.abs(Number(x)) * f) / f; }
    case 'truncate': { const x = v(0); if (isNull(x)) return null; const f = 10 ** Number(v(1) || 0); return Math.trunc(Number(x) * f) / f; }
    case 'mod': { const a = v(0); const b = v(1); return isNull(a) || isNull(b) ? null : Number(a) % Number(b); }
    case 'max': return Math.max(Number(v(0)), Number(v(1)));
    case 'min': return Math.min(Number(v(0)), Number(v(1)));
    case 'rgb': return Number(v(0)) + Number(v(1)) * 256 + Number(v(2)) * 65536;
    case 'getrow': return rowIdx + 1;
    case 'currentrow': return (ctx.currentRow ?? 0) + 1;
    case 'rowcount': return ctx.rows.length;
    case 'page': return 1;
    case 'pagecount': return 1;
    case 'isrownew': return false;
    case 'isselected': return false;   // 웹 그리드에는 PB 줄 선택(SelectRow)이 없음
    case 'isrowmodified': return Boolean(ctx.rows[rowIdx]?._dirty);
    case 'lookupdisplay': { const ref = A[0]; return ctx.lookupDisplay ? ctx.lookupDisplay(ref?.name, ev(ref)) : ev(ref); }
    default:
      console.warn('[pbExpr] 지원 안 함:', name);
      return null;
  }
};

/** 식 문자열 하나를 평가 */
export const evalExpr = (src, ctx, rowIdx) => evaluate(compile(src), ctx, rowIdx ?? ctx.row);
