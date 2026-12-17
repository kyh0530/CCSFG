/**
 * PbReport.jsx – PB DataWindow 양식을 PB 와 같은 배치로 그리는 공통 렌더러  [CCSFG 공통]
 *
 * 입력
 *   specs : { dw이름(소문자): 사양 }  ← GET /api/pbdw/specs (backend/pbdw/srd_parser.py)
 *   data  : { dw, args, rows, nested: { 객체이름: data } } ← 화면 API (backend/pbdw/pbdw_db.build_report)
 * 그리는 규칙 (PB 와 같게)
 *   - 단위: PB unit → px (가로 ÷4.571, 세로 ÷4 — 96dpi 기준)
 *   - 밴드 순서: header → (행마다 group header·detail·group trailer) → summary → footer, foreground 는 맨 위 겹침
 *   - sort(조회 후 PB 정렬) · sparse(같은 값 반복 숨김) · group(by 컬럼 값이 바뀌면 header/trailer)
 *   - 하위 양식(report): height.autosize 면 실제 높이로 늘고, 그 아래 객체는 늘어난 만큼 내려간다(slideup 이면 줄어든 만큼 올라감)
 *   - 속성의 조건식(기본값~t식) · compute 식 · 표시 형식(format)은 pbExpr / pbFormat
 *   - processing=1(그리드형)은 칸 테두리를 그린다
 *   - graph 객체는 PbGraph(SVG) — 그 양식의 모든 행으로 그림. 계열 기호는 data.graphSymbols[객체] (PB SetSeriesStyle)
 * 클릭: onObjectClick(객체이름, 행번호, dw이름, 줄 자료) — 영업일보의 세부 내역 팝업·메모 입력용, 취소 양식 취소 상세사유(2026-11-26)
 * 사용: BsnFreeform.jsx (영업일보)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compile, evaluate } from './pbExpr';
import { pbFormat, pbEditMask } from './pbFormat';
import { isNonSumCol, isNonSumExpr } from '../sumRule';
import PbGraph from './PbGraph';
import { printReport, reportToExcel, htmlTableToExcel } from './pbPrint';
import { maskRowsForExport } from '../excelMask';
import { sqlViewOn, openSqlView, openManualShot } from '../sqlView';
import { openScreenHelp } from '../screenHelp';   // [2026-12-03] 오른쪽 버튼 [❓ 이 화면 설명]
import AlertDialog from '../AlertDialog';
import ConfirmDialog from '../ConfirmDialog';
import useGridConfig from '../useGridConfig';
import GridHeaderMenu from '../GridHeaderMenu';
import { useScreen } from '../screenContext';
import { autoExcelName } from '../excelName';
import { limitBytes, limitText } from '../inputLimit';

export const PX_X = (v) => Number(v || 0) / 4.571;
export const PX_Y = (v) => Number(v || 0) / 4;

/* Windows 10/11 기본 시스템 색 (COLOR_SCROLLBAR=0 … COLOR_MENUBAR=30) */
const SYS_COLOR = {
  0: '#c8c8c8', 1: '#000000', 2: '#99b4d1', 3: '#bfcddb', 4: '#f0f0f0', 5: '#ffffff', 6: '#646464', 7: '#000000',
  8: '#000000', 9: '#000000', 10: '#b4b4b4', 11: '#f4f7fc', 12: '#ababab', 13: '#0078d7', 14: '#ffffff', 15: '#f0f0f0',
  16: '#a0a0a0', 17: '#6d6d6d', 18: '#000000', 19: '#000000', 20: '#ffffff', 21: '#696969', 22: '#e3e3e3', 23: '#000000',
  24: '#ffffe1', 26: '#0066cc', 27: '#b9d1ea', 28: '#d7e4f2', 29: '#3399ff', 30: '#f0f0f0',
};

/** PB 색(BGR long + 시스템 색) → CSS. null = 투명 */
export const pbColor = (raw, fallback = null) => {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const v = Number(raw);
  if (isNaN(v)) return fallback;
  if (v === 1073741824) return '#ffffff';            // Window Background
  if (v === 33554432) return '#000000';              // Window Text
  if (v === 67108864) return '#f0f0f0';              // Button Face
  if (v === 268435456) return '#ababab';             // Application Workspace
  if (v & 0x20000000) return null;                   // Transparent 계열 (536870912, 553648127 …)
  if ((v >>> 24) === 0x08) return SYS_COLOR[v & 0xff] || fallback;   // 0x080000NN = Windows 시스템 색 NN (GetSysColor)
  const c = v & 0xffffff;
  const r = c & 0xff; const g = (c >> 8) & 0xff; const b = (c >> 16) & 0xff;
  return `rgb(${r},${g},${b})`;
};

const FONT = (face) => {
  const f = String(face || '').replace(/"/g, '');
  if (/맑은 고딕/.test(f)) return "'Malgun Gothic','맑은 고딕',sans-serif";
  if (/굴림/.test(f)) return "Gulim,'굴림',sans-serif";
  if (/돋움/.test(f)) return "Dotum,'돋움',sans-serif";
  if (/tahoma/i.test(f)) return 'Tahoma,sans-serif';
  return f ? `'${f}',sans-serif` : 'sans-serif';
};

const BORDER = {
  1: { boxShadow: '2px 2px 0 #808080', border: '1px solid #000' },
  2: { border: '1px solid #000' },
  3: { border: '1px solid #808080' },
  4: { borderBottom: '1px solid #000' },
  5: { border: '1px solid', borderColor: '#808080 #fff #fff #808080' },
  6: { border: '1px solid', borderColor: '#fff #808080 #808080 #fff' },
};

/** 'a A b D' → [[a,1],[b,-1]] */
const parseSort = (s) => {
  const t = String(s || '').trim().split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < t.length; i += 2) out.push([t[i].toLowerCase(), (t[i + 1] || 'A').toUpperCase() === 'D' ? -1 : 1]);
  return out;
};

const cmpVal = (a, b) => {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : 1;
};

/** 'values' 코드표 "표시\t값/표시\t값/" → { 값: 표시 } */
const codeTable = (values) => {
  if (!values) return null;
  const m = {};
  String(values).split('/').forEach((p) => {
    if (!p) return;
    const [d, v] = p.split('\t');
    m[v ?? d] = d;
  });
  return m;
};

/* ───────── 한 DataWindow 의 계산 컨텍스트 ───────── */
const makeModel = (spec, data, specs) => {
  const colTypes = Object.fromEntries((spec.columns || []).map((c) => [c.name, c.type]));
  const colValues = Object.fromEntries((spec.columns || []).filter((c) => c.values).map((c) => [c.name, codeTable(c.values)]));
  const computes = {};
  (spec.objects || []).forEach((o) => { if (o.type === 'compute' && o.name && o.expression) computes[o.name] = o; });
  const args = Object.fromEntries(Object.entries(data?.args || {}).map(([k, v]) => [k.toLowerCase(), v]));

  let rows = (data?.rows || []).slice();
  const sort = parseSort(spec.sort);
  if (sort.length) {
    // [2026-11-26] 정렬 키가 계산 칸(compute)이면 정렬 전 행으로 그 값을 먼저 계산한다 — PB 는 계산 칸으로도 정렬한다.
    //   전에는 행에 없는 이름이라 정렬이 안 돼, 상품 ABC 분석(sort = cal_real_amt D → 누적 % 로 A·B·C)이 PB 와 달랐다(신화푸드 회신)
    const base = rows;
    const cKeys = sort.map(([k]) => k).filter((k) => !(k in colTypes) && computes[k]);
    let sv = null;
    if (cKeys.length) {
      const tmemo = new Map();
      const tget = (name, r) => {
        const n = String(name).toLowerCase();
        if (n in colTypes) return r >= 0 && r < base.length ? (base[r][n] ?? null) : null;
        if (computes[n]) {
          const key = `${n}|${r}`;
          if (tmemo.has(key)) return tmemo.get(key);
          tmemo.set(key, null);
          const o = computes[n];
          const v = evaluate(compile(o.expression), { rows: base, band: o.band, groupRange: () => [0, base.length - 1], get: tget, lookupDisplay: (_n, x) => x, row: r }, r);
          tmemo.set(key, v);
          return v;
        }
        return n in args ? args[n] : null;
      };
      sv = Object.fromEntries(cKeys.map((k) => [k, base.map((_, i) => tget(k, i))]));
    }
    const keyVal = (row, i, k) => (sv && sv[k] ? sv[k][i] : row[k]);
    rows = rows.map((r, i) => [r, i]).sort((x, y) => {
      for (const [k, d] of sort) { const c = cmpVal(keyVal(x[0], x[1], k), keyVal(y[0], y[1], k)); if (c) return c * d; }
      return x[1] - y[1];
    }).map((x) => x[0]);
  }
  const groups = (spec.groups || []).slice().sort((a, b) => a.level - b.level);
  const gkey = (level, i) => {
    const g = groups.find((x) => x.level === level);
    return g && rows[i] ? g.by.map((c) => String(rows[i][c] ?? '')).join('\u0001') : '';
  };
  const groupRange = (level, i) => {
    let f = i; let t = i;
    const k = gkey(level, i);
    while (f > 0 && gkey(level, f - 1) === k) f -= 1;
    while (t < rows.length - 1 && gkey(level, t + 1) === k) t += 1;
    return [f, t];
  };

  const memo = new Map();
  const ctxFor = (band) => ({ rows, band, groupRange, get, lookupDisplay });
  const dddw = data?.dddw || {};   // { 컬럼: { 값: 표시 } } — 화면 API 가 드롭다운 목록을 같이 보냄
  function lookupDisplay(name, v) {
    const m = colValues[name] || dddw[name];
    return m && v != null ? (m[String(v).trim()] ?? m[v] ?? v) : v;
  }
  function get(name, r) {
    const n = String(name).toLowerCase();
    if (n in colTypes) return r >= 0 && r < rows.length ? (rows[r][n] ?? null) : null;
    if (computes[n]) {
      const key = `${n}|${r}`;
      if (memo.has(key)) return memo.get(key);
      memo.set(key, null); // 순환 방지
      const o = computes[n];
      const val = evaluate(compile(o.expression), { ...ctxFor(o.band), row: r }, r);
      memo.set(key, val);
      return val;
    }
    if (n in args) return args[n];
    // 하위 양식 객체 이름 등 — 값 없음
    return null;
  }

  /** 속성 값 (기본값~t식 이면 식 평가) */
  const attr = (o, key, r) => {
    const v = o[key];
    if (v && typeof v === 'object' && 'e' in v) {
      const x = evaluate(compile(v.e), { ...ctxFor(o.band), row: r }, r);
      return x === null || x === undefined ? v.v : x;
    }
    return v;
  };

  // [2026-12-10] N-Up: detail 한 칸에 여러 줄(row_in_detail=1,2,…) — 오른쪽 단은 다음 줄 값. 계산식은 PB 가 [0]·[1] 로 적어 둔다
  const nup = Math.max(1, ...(spec.objects || []).filter((o) => o.band === 'detail').map((o) => Number(o.row_in_detail) || 1));
  return { spec, data, specs, rows, groups, gkey, get, attr, ctxFor, colTypes, colValues, dddw, lookupDisplay, nup };
};

/** 밴드 목록 펼치기 → [{band, row, height}] */
const bandList = (m) => {
  const { spec, rows, groups, gkey } = m;
  const H = (name) => spec.bands?.[name]?.height || 0;
  const out = [];
  if (H('header')) out.push({ band: 'header', row: 0 });
  rows.forEach((_, i) => {
    groups.forEach((g) => {
      if (g.header && (i === 0 || gkey(g.level, i) !== gkey(g.level, i - 1))) out.push({ band: `header.${g.level}`, row: i, h: g.header });
    });
    if (H('detail') && i % m.nup === 0) out.push({ band: 'detail', row: i });
    groups.slice().reverse().forEach((g) => {
      if (g.trailer && (i === rows.length - 1 || gkey(g.level, i) !== gkey(g.level, i + 1))) out.push({ band: `trailer.${g.level}`, row: i, h: g.trailer });
    });
  });
  if (H('summary')) out.push({ band: 'summary', row: Math.max(rows.length - 1, 0) });
  if (H('footer')) out.push({ band: 'footer', row: Math.max(rows.length - 1, 0) });
  return out.map((b) => ({ ...b, h: b.h ?? H(b.band) }));
};

const visibleObj = (m, o, r) => {
  const v = m.attr(o, 'visible', r);
  return !(v === '0' || v === 0 || v === false);
};

/** 하위 양식 사양 이름 — 화면 API 가 nested[객체].dw 로 바꿔 보낼 수 있다
 *  (PB 스크립트의 dw.Object.dw_1.DataObject = '…' — 예: 영업 목표 분석 인건비는 d_bsn_target_bm_grid2) */
const subName = (m, o) => String(m.data?.nested?.[o.name]?.dw || o.dataobject || '').toLowerCase();

/** 하위 양식 실제 높이(PBU) */
const reportHeightPBU = (spec, data, specs) => {
  if (!spec) return 0;
  const m = makeModel(spec, data, specs);
  return bandList(m).reduce((s, b) => s + layoutBand(m, b).height, 0);
};

/** 글자 칸에 내용이 다 들어가는 높이(PBU) — 줄바꿈을 글자 폭으로 계산 (그리기의 lineHeight 1.25 와 같게) */
function textHeightPBU(m, o, r) {
  const txt = String(cellText(m, o, r) ?? '');
  if (!txt) return 0;
  const fh = Number(m.attr(o, 'font.height', r) || -9);
  const px = fh < 0 ? (-fh * 4) / 3 : fh / 4;
  const font = `${Number(m.attr(o, 'font.weight', r) || 400) >= 700 ? 700 : 400} ${px}px ${FONT(o['font.face'])}`;
  const avail = Math.max(20, PX_X(o.width) - 8);
  const lines = txt.split(/\r?\n/).reduce((n, l) => n + Math.max(1, Math.ceil((textWidth(l, font) * 1.04) / avail)), 0);
  return Math.ceil((lines * px * 1.25 + 6) * 4);
}

/** 밴드 안 객체 배치 → { height, items:[{o, y, h, shift}] }
 *  - autosize 하위 양식이 늘면(줄면) 그 아래 객체를 밀고(slideup 이면 당김), 밀린 하위 양식이 또 늘면 누적
 *  - 그리는 순서: 도형(사각형·타원)을 먼저 깔고 글자·값·하위 양식·선을 위에 (SH 일보의 노란 클릭 칸처럼
 *    값 위에 놓인 강조 사각형이 값을 가리지 않게 — 운영 PB 화면에서 값이 보이는 것과 같게)
 */
function layoutBand(m, b) {
  const objs = (m.spec.objects || []).filter((o) => o.band === b.band && visibleObj(m, o, b.row));
  const top = (o) => Number(o.type === 'line' ? Math.min(o.y1, o.y2) : o.y) || 0;
  const declH = (o) => (o.type === 'line' ? Math.abs(Number(o.y2) - Number(o.y1)) : Number(o.height) || 0);
  const span = (o) => (o.type === 'line' ? [Math.min(Number(o.x1), Number(o.x2)), Math.max(Number(o.x1), Number(o.x2))]
    : [Number(o.x) || 0, (Number(o.x) || 0) + (Number(o.width) || 0)]);
  const beside = (o, g) => { const [a, b2] = span(o); const [c, d] = span(g); return b2 <= c + 4 || a >= d - 4; };   // 가로로 겹치지 않음
  // [2026-12-10] 좌우 두 단 양식: 늘어난 표와 가로로 겹치지 않는 옆 단은 밀지 않는다. 두 단을 가로지르는 표(전체 너비)와 그 제목·아래만 같이 민다
  //   (DR 일보 '전년대비' 줄만 아래로 밀려나 상자가 깨지고, BJ 일보 '매출 집계 내역' 표가 갈라지던 것 — 신화푸드 회신)
  const grows = objs.filter((o) => o['height.autosize'] === 'yes' && (o.type === 'report' || (o.type === 'column' && Number(o.height) > 100))).map((o) => {
    // [2026-12-10] 글자 칸(height.autosize, 예: DR 일보 특이사항)도 내용만큼 늘린다 — 전에는 칸 높이에서 잘림. 줄어들지는 않음
    const real = o.type === 'report' ? reportHeightPBU(m.specs[subName(m, o)], m.data?.nested?.[o.name], m.specs)
      : Math.max(declH(o), textHeightPBU(m, o, b.row));
    const bottom = top(o) + declH(o);
    return { o, top: top(o), bottom, delta: real - declH(o), real, shift: 0 };
  }).sort((a, b2) => a.top - b2.top);
  const shiftOf = (o, y) => {
    let s = 0;
    grows.forEach((g) => {
      if (g.o === o || y < g.bottom - 4) return;
      if (beside(o, g.o) && !objs.some((x) => x !== o && x !== g.o && x.type !== 'text' && top(x) >= g.bottom - 4 && top(x) <= y + 120 && !beside(x, g.o) && !beside(x, o))) return;
      const total = g.shift + g.delta;
      if (total > 0) s = Math.max(s, total);
      else if (o.slideup) s = Math.min(s, total);
    });
    return s;
  };
  grows.forEach((g) => { g.shift = shiftOf(g.o, g.top); });   // 위에서부터 누적
  let maxBottom = 0; let declBottom = 0;
  const items = objs.map((o, idx) => {
    const y = top(o); const h = declH(o);
    const own = grows.find((g) => g.o === o);
    const shift = own ? own.shift : shiftOf(o, y);
    const hh = own ? own.real : h;
    maxBottom = Math.max(maxBottom, y + shift + hh);
    declBottom = Math.max(declBottom, y + h);
    return { o, y: y + shift, h: hh, shift, idx };   // idx = SRD 순서 (클릭 판정용)
  });
  const SHAPE = new Set(['rectangle', 'roundrectangle', 'ellipse']);
  items.sort((a, b2) => (SHAPE.has(b2.o.type) ? 1 : 0) - (SHAPE.has(a.o.type) ? 1 : 0));   // 안정 정렬: 도형 먼저
  const extra = Math.max(0, maxBottom - Math.max(declBottom, b.h));
  const shrink = grows.length && grows.every((g) => g.delta < 0) ? Math.min(0, maxBottom - declBottom) : 0;
  return { height: Math.max(0, b.h + extra + shrink), items };
}

/* ───────── 그리기 ───────── */
const cellText = (m, o, r) => {
  if (o.type === 'text') {
    const t = m.attr(o, 'text', r);
    return t == null ? '' : String(t);
  }
  if (o.type === 'column') {
    const name = o.column || o.name;
    const v = m.get(name, r);
    // [CCSFG] PB 체크박스 편집 스타일 (checkbox.on/off) — 코드표 표시값이 빈칸이라 ☑/☐ 로 (예: 고객 메일·문자 수신)
    if (o['checkbox.on'] !== undefined && o['checkbox.on'] !== null) {
      return String(v ?? '').trim() === String(o['checkbox.on']).trim() ? '☑' : '☐';
    }
    const map = m.colValues[name] || m.dddw[name];
    if (map && v != null) { const d = map[String(v).trim()] ?? map[v]; if (d !== undefined) return d; }
    // [CCSFG 2026-11-12] 글자 칸 편집 마스크 (PB editmask.mask — 예: '090000' → '09:00:00'). 숫자·날짜 칸은 format 을 따른다
    if (o['editmask.mask'] && /^(char|varchar|string)/i.test(String(m.colTypes[name] || ''))) return pbEditMask(v, o['editmask.mask']);
    return pbFormat(v, m.attr(o, 'format', r), m.colTypes[name]);
  }
  if (o.type === 'compute') {
    const v = m.get(o.name, r);
    const t = typeof v === 'number' ? 'number' : '';
    return pbFormat(v, m.attr(o, 'format', r), t);
  }
  return '';
};

const ObjView = ({ m, it, r, grid, onObjectClick, clickable, sparseHide, bandH }) => {
  const { o } = it;
  const x = PX_X(o.x); const y = PX_Y(it.y); const w = PX_X(o.width); const h = PX_Y(it.h);
  if (o.type === 'line') {
    // [2026-10-21] 선은 밴드 높이 안으로 자른다 — PB 는 밴드 밖을 그리지 않는다(SRD 에 밴드보다 긴 세로선이 흔함: 매장별 실적보고 footer).
    //   글자 칸은 자르지 않는다(CLAUDE.md §24). bandH 가 없으면(전경 등) 그대로.
    const clampY = (v) => (bandH == null ? v : Math.min(Math.max(v, 0), bandH));
    const ry1 = PX_Y(o.y1) + PX_Y(it.shift); const ry2 = PX_Y(o.y2) + PX_Y(it.shift);
    // 가로선이 밴드 밖에 있으면 PB 처럼 안 그림(경계로 끌어오면 없던 선이 생김), 세로·사선은 밴드 안으로 자름
    if (bandH != null && Math.abs(ry1 - ry2) < 0.5 && (ry1 > bandH + 0.5 || ry1 < -0.5)) return null;
    const x1 = PX_X(o.x1); const x2 = PX_X(o.x2); const y1 = clampY(ry1); const y2 = clampY(ry2);
    if (bandH != null && Math.abs(ry1 - ry2) >= 0.5 && Math.abs(y1 - y2) < 0.5) return null;   // 세로선이 통째로 밴드 밖
    const pw = Math.max(1, Math.round(Number(o['pen.width'] || 5) / 4.5));
    const col = pbColor(m.attr(o, 'pen.color', r), '#000');
    if (!col) return null;
    if (Math.abs(y1 - y2) < 0.5) return <div style={{ position: 'absolute', left: Math.min(x1, x2), top: y1, width: Math.abs(x2 - x1), height: pw, background: col }} />;
    if (Math.abs(x1 - x2) < 0.5) return <div style={{ position: 'absolute', left: x1, top: Math.min(y1, y2), width: pw, height: Math.abs(y2 - y1), background: col }} />;
    return (
      <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }} width="1" height="1">
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth={pw} />
      </svg>
    );
  }
  if (o.type === 'rectangle' || o.type === 'roundrectangle' || o.type === 'ellipse') {
    // brush.hatch: 0 가로줄 1 / 대각 2 세로줄 3 격자 4 \ 대각 5 대각격자 6 단색 7 투명 8 배경(background.color) — PB DataWindow Reference
    const hatch = String(m.attr(o, 'brush.hatch', r) ?? '6');
    const brush = pbColor(m.attr(o, 'brush.color', r));
    const back = pbColor(m.attr(o, 'background.color', r));
    const HATCH = {
      0: `repeating-linear-gradient(0deg, ${brush} 0 1px, transparent 1px 6px)`,
      1: `repeating-linear-gradient(-45deg, ${brush} 0 1px, transparent 1px 6px)`,
      2: `repeating-linear-gradient(90deg, ${brush} 0 1px, transparent 1px 6px)`,
      3: `repeating-linear-gradient(0deg, ${brush} 0 1px, transparent 1px 6px), repeating-linear-gradient(90deg, ${brush} 0 1px, transparent 1px 6px)`,
      4: `repeating-linear-gradient(45deg, ${brush} 0 1px, transparent 1px 6px)`,
      5: `repeating-linear-gradient(45deg, ${brush} 0 1px, transparent 1px 6px), repeating-linear-gradient(-45deg, ${brush} 0 1px, transparent 1px 6px)`,
    };
    let bgCss = 'transparent';
    if (hatch === '6') bgCss = brush || 'transparent';
    else if (hatch === '8') bgCss = back || 'transparent';
    else if (HATCH[hatch] && brush) bgCss = `${HATCH[hatch]}${back ? `, ${back}` : ''}`;
    const penNone = String(o['pen.style'] ?? '0') === '5';
    const pen = penNone ? null : pbColor(m.attr(o, 'pen.color', r), '#000');
    return (
      <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, background: bgCss, cursor: clickable?.has(o.name) ? 'pointer' : 'inherit',
        border: pen ? `${Math.max(1, Math.round(Number(o['pen.width'] || 5) / 4.5))}px solid ${pen}` : 'none',
        borderRadius: o.type === 'ellipse' ? '50%' : (o.type === 'roundrectangle' ? 6 : 0), boxSizing: 'border-box' }} />
    );
  }
  if (o.type === 'graph') {
    return (
      <div style={{ position: 'absolute', left: x, top: y, width: w, height: h }}>
        <PbGraph o={o} rows={m.rows} width={w} height={h} symbols={m.data?.graphSymbols?.[o.name]} />
      </div>
    );
  }
  if (o.type === 'report') {
    const sub = m.specs[subName(m, o)];
    if (!sub) return null;
    return (
      <div style={{ position: 'absolute', left: x, top: y, width: w }}>
        {/* PB: 하위 양식 안을 클릭하면 부모의 dwo.name 은 report 객체 이름 → 하위에는 클릭 판정을 주지 않는다 */}
        <PbDw spec={sub} data={m.data?.nested?.[o.name]} specs={m.specs} />
      </div>
    );
  }
  const txt = sparseHide ? '' : cellText(m, o, o.type === 'column' && o.row_in_detail ? r + Number(o.row_in_detail) - 1 : r);   // N-Up 오른쪽 단 = 다음 줄
  const align = { 0: 'left', 1: 'right', 2: 'center', 3: 'justify' }[String(m.attr(o, 'alignment', r) ?? '0')] || 'left';
  const bgMode = String(m.attr(o, 'background.mode', r) ?? '1');
  const bg = bgMode === '1' ? null : pbColor(m.attr(o, 'background.color', r));
  const border = BORDER[String(m.attr(o, 'border', r) ?? '0')] || {};
  const fh = Number(m.attr(o, 'font.height', r) || -9);
  const isClick = clickable?.has(o.name);
  const multiLine = o.type === 'column' && Number(o.height) > 100;
  const style = {
    position: 'absolute', left: x, top: y, width: w, height: h, boxSizing: 'border-box',
    fontFamily: FONT(o['font.face']), fontSize: fh < 0 ? (-fh * 4) / 3 : fh / 4,
    fontWeight: Number(m.attr(o, 'font.weight', r) || 400) >= 700 ? 700 : 400,
    textDecoration: String(o['font.underline']) === '1' ? 'underline' : 'none',
    fontStyle: String(o['font.italic']) === '1' ? 'italic' : 'normal',
    color: pbColor(m.attr(o, 'color', r), '#000') || '#000', background: bg || 'transparent',
    textAlign: align, whiteSpace: multiLine ? 'pre-wrap' : 'pre',
    // PB 원본 칸 높이가 글자 줄 높이보다 낮은 경우가 많다(예: 10pt 글자에 14px 칸 — 전체 양식 378개).
    // 세로까지 자르면 글자 위·아래와 밑줄이 잘려 인쇄 때 깨져 보이므로 가로만 자르고 세로는 넘쳐도 보이게 한다.
    // (여러 줄 칸은 PB 처럼 칸 안에서 자름)
    ...(multiLine ? { overflow: 'hidden', lineHeight: 1.25 } : { overflow: 'visible', clipPath: 'inset(-100% 0 -100% 0)', lineHeight: 1.15 }),
    padding: '0 1px', ...border,
    ...(grid ? { borderRight: '1px solid #c8c8c8', borderBottom: '1px solid #c8c8c8' } : {}),
    cursor: isClick ? 'pointer' : 'inherit',
  };
  // [2026-11-16 화면 점검] 한 줄 칸에 글자가 다 안 들어가면 가로로 잘려 금액 끝자리가 사라졌다(12,345,678 → 12,345,67).
  // 칸에 맞게 글자를 가로로만 줄인다(최대 60%까지). 그래도 넘치면 잘리되 마우스를 올리면 전체(title).
  if (!multiLine && txt) {
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`;
    const bw = (border.border || border.borderLeft ? 1 : 0) + (border.border || border.borderRight ? 1 : 0) + (grid ? 1 : 0);
    const avail = w - 2 - bw;
    const tw = textWidth(String(txt), font);
    if (avail > 4 && tw > avail + 0.5) {
      const k = Math.max(0.6, avail / tw);
      return (
        <div style={style} title={tw * 0.6 > avail ? String(txt) : undefined}>
          <span style={{ display: 'inline-block', transform: `scaleX(${k})`, transformOrigin: '0 50%' }}>{txt}</span>
        </div>
      );
    }
  }
  return <div style={style}>{txt}</div>;
};

/* 글자 폭 (캔버스로 계산·캐시) — 위 칸 맞춤에서 씀. DOM 을 읽지 않아 큰 양식에서도 가볍다 */
let _cv = null;
const _tw = new Map();
const textWidth = (txt, font) => {
  const key = `${font}|${txt}`;
  let v = _tw.get(key);
  if (v === undefined) {
    if (!_cv) _cv = document.createElement('canvas').getContext('2d');
    _cv.font = font;
    v = _cv.measureText(txt).width;
    if (_tw.size > 20000) _tw.clear();
    _tw.set(key, v);
  }
  return v;
};

/* ───────── 표 바깥 테두리 보정 (2026-10-23) ─────────
 * PB 는 footer 밴드를 페이지 맨 아래에 따로 그려 표와 떨어져 보이지만, 웹은 마지막 줄 바로 아래에 이어 그린다.
 * 그래서 PB 원본 footer·trailer 에 바깥 세로선·아래 가로선이 빠져 있으면 표가 깨져 보인다(예: 매장별 실적보고 '총 N 매장').
 * detail 밴드에서 높이 대부분을 잇는 세로선의 왼쪽·오른쪽 끝을 '표 테두리'로 보고,
 *  ① 세로선이 있는 그 밖의 밴드(그룹 머리·꼬리·summary·footer)에 테두리 세로선이 없으면 채우고
 *  ② 맨 마지막 밴드에 아래 가로선이 없으면 긋고
 *  ③ 그 밴드들의 배경색은 테두리 안쪽만 칠한다(표 밖으로 색이 삐져나오지 않게). */
const isVLine = (o) => o.type === 'line' && Math.abs(Number(o.x1) - Number(o.x2)) < 1;
const isHLine = (o) => o.type === 'line' && Math.abs(Number(o.y1) - Number(o.y2)) < 1;
const tableFrame = (spec) => {
  const H = spec.bands?.detail?.height || 0;
  if (!H) return null;
  const v = (spec.objects || []).filter((o) => o.band === 'detail' && isVLine(o)
    && Math.min(H, Math.max(Number(o.y1), Number(o.y2))) - Math.max(0, Math.min(Number(o.y1), Number(o.y2))) >= H * 0.8);
  if (v.length < 2) return null;
  const left = v.reduce((a, o) => (Number(o.x1) < Number(a.x1) ? o : a));
  const right = v.reduce((a, o) => (Number(o.x1) > Number(a.x1) ? o : a));
  if (Number(right.x1) - Number(left.x1) < 200) return null;
  return { left, right };
};
const frameItems = (frame, band, items, hPBU, isLast) => {
  const vx = items.filter((it) => isVLine(it.o)).map((it) => Number(it.o.x1));
  const extra = [];
  const mid = (Number(frame.left.x1) + Number(frame.right.x1)) / 2;
  if (band !== 'detail' && band !== 'header' && vx.length) {
    // 그 밴드의 세로선이 그쪽 절반까지 와 있을 때만 그쪽 테두리를 채운다
    // (두 단짜리 표의 왼쪽 단에만 합계가 있는 양식 — 영업일보 상품 내역 등 — 은 오른쪽을 비워 둔 것이 PB 모양)
    [[frame.left, vx.some((x) => x < mid)], [frame.right, vx.some((x) => x > mid)]].forEach(([f, reach]) => {
      if (reach && !vx.some((x) => Math.abs(x - Number(f.x1)) <= 6)) {
        extra.push({ o: { ...f, band, name: `_frame_${f.name}`, y1: 0, y2: hPBU }, y: 0, h: hPBU, shift: 0, idx: -1 });
      }
    });
  }
  const allX = [...vx, ...extra.map((it) => Number(it.o.x1))];
  if (isLast && allX.length >= 2
    && !items.some((it) => isHLine(it.o) && Number(it.o.y1) + (it.shift || 0) >= hPBU - 16)) {
    const pen = frame.left['pen.width'] || 5;
    const y = hPBU - Math.max(4, Math.round(Number(pen) / 4.5) * 4);
    extra.push({ o: { type: 'line', band, name: '_frame_bottom', x1: Math.min(...allX), x2: Math.max(...allX), y1: y, y2: y,
      'pen.width': pen, 'pen.color': frame.left['pen.color'] }, y, h: 0, shift: 0, idx: -1 });
  }
  return extra;
};

/** 하나의 DataWindow (재귀로 하위 양식 포함) */
export const PbDw = ({ spec, data, specs, onObjectClick, clickable }) => {
  const m = useMemo(() => makeModel(spec, data, specs), [spec, data, specs]);
  const bands = useMemo(() => bandList(m), [m]);
  const grid = Number(spec.processing) === 1;
  const sparse = new Set(spec.sparse || []);
  const width = useMemo(() => {
    let mx = 0;
    (spec.objects || []).forEach((o) => {
      if ((o.band === 'foreground' && o.type !== 'graph') || o.band === 'background') return;   // 전경 그래프는 폭에 넣음(수도광열비 범례)
      const r = o.type === 'line' ? Math.max(Number(o.x1), Number(o.x2)) : Number(o.x) + Number(o.width || 0);
      if (visibleObj(m, o, 0)) mx = Math.max(mx, r || 0);
    });
    return PX_X(mx) + 2;
  }, [spec, m]);
  const frame = useMemo(() => tableFrame(spec), [spec]);
  const blocks = bands.map((b, i) => {
    const lay = layoutBand(m, b);
    const extra = frame ? frameItems(frame, b.band, lay.items, lay.height, i === bands.length - 1) : [];
    return { b, lay: extra.length ? { ...lay, items: [...lay.items, ...extra] } : lay, framed: extra.length > 0, key: `${b.band}_${b.row}_${i}` };
  });
  const totalH = blocks.reduce((s, x) => s + PX_Y(x.lay.height), 0);
  const fg = (spec.objects || []).filter((o) => o.band === 'foreground' && visibleObj(m, o, 0));
  return (
    <div className="pbdw" style={{ position: 'relative', width, height: totalH, background: pbColor(spec.color) || 'transparent' }}>
      {blocks.map(({ b, lay, key, framed }) => (
        <div key={key} style={{ position: 'relative', height: PX_Y(lay.height),
          background: framed ? 'transparent' : (pbColor(spec.bands?.[b.band]?.color) || 'transparent') }}
          onClick={clickable && onObjectClick ? (e) => {
            // PB clicked 이벤트의 dwo.name 처럼: 클릭 지점의 가장 위(SRD 에서 나중) 객체
            const box = e.currentTarget.getBoundingClientRect();
            const px = e.clientX - box.left; const py = e.clientY - box.top;
            const hits = lay.items.slice().sort((a, c) => c.idx - a.idx);   // PB: SRD 에서 나중 객체가 위
            for (let k = 0; k < hits.length; k += 1) {
              const { o, y, h } = hits[k];
              if (o.type === 'line') continue;
              const ox = PX_X(o.x); const oy = PX_Y(y);
              if (px >= ox && px <= ox + PX_X(o.width) && py >= oy && py <= oy + PX_Y(h)) {
                if (clickable.has(o.name)) { e.stopPropagation(); onObjectClick(o.name, b.row, spec.name, m.rows[b.row]); }   // [2026-11-26] 4번째 = 그 줄(정렬 뒤) 자료
                return;
              }
            }
          } : undefined}>
          {framed && pbColor(spec.bands?.[b.band]?.color) ? (   // 테두리 보정한 밴드: 배경색은 표 테두리 안쪽만
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: PX_X(frame.left.x1), width: PX_X(Number(frame.right.x1) - Number(frame.left.x1)),
              background: pbColor(spec.bands?.[b.band]?.color) }} />
          ) : null}
          {lay.items.map((it, j) => {
            const hide = b.band === 'detail' && it.o.type === 'column' && sparse.has(it.o.column || it.o.name) && b.row > 0
              && m.get(it.o.column || it.o.name, b.row) === m.get(it.o.column || it.o.name, b.row - 1);
            return <ObjView key={j} m={m} it={it} r={b.row} grid={grid && ['header', 'detail', 'summary'].includes(b.band) && it.o.type !== 'line'}
              onObjectClick={onObjectClick} clickable={clickable} sparseHide={hide} bandH={PX_Y(lay.height)} />;
          })}
        </div>
      ))}
      {fg.map((o, j) => <ObjView key={`fg${j}`} m={m} it={{ o, y: Number(o.y || 0), h: Number(o.height || 0), shift: 0 }} r={0} onObjectClick={onObjectClick} clickable={clickable} />)}
    </div>
  );
};

/**
 * PbGrid – 그리드형(processing=1) DataWindow 를 표로 그림 (PB 그리드처럼 숨긴 컬럼은 칸이 당겨짐)
 *  - 칸: detail 밴드의 보이는 column·compute (x 순서), 제목: header 밴드 글자 중 x 가 겹치는 것
 *  - 맨 아래: summary 밴드 compute (x 가 겹치는 칸)
 *  - hide: 숨길 객체 이름 목록 (PB dw.modify("이름.visible = False"))
 *  - 그룹 머리줄(header.N 밴드)은 그룹이 바뀌는 줄 앞에, 꼬리줄(trailer.N, 소계)은 그룹 마지막 줄 뒤에 한 줄로 (detail 의 흰 글자 칸은 빈칸 — PB 가 그룹 줄에만 보이게 한 값)
 *  - filter: 줄 거르기 함수(PB SetFilter) / noSum: 자동 합계에서 뺄 detail 객체 이름 (§26, 단위가 섞인 수량·반복 값 등)
 *  - rowAction: { label, onClick(row) } — PB detail 밴드의 버튼(예: [내역보기])을 맨 오른쪽 칸 버튼으로 (사용: CustomerShopTickRtv)
 *  - edit: { cols: { 칸이름: { num?, maxBytes?, options?[{value,label}], check?(true 또는 {on, off}), date?, time?, datetime?(일시 — 2026-12-17 SuwRtvDay), when?(row), password?(가려 입력 — PB edit.password, 2026-11-13 직원 권한설정) } }, onChange(row, 칸이름, 값) } — PB 에서 입력 가능한(tabsequence) 칸을 입력 칸으로.
 *          화면이 data.rows 를 새 값으로 바꾸면 PB 계산식(이익·이익률 등)이 다시 계산된다 (2026-10-23, 사용: BsnGdPcostCret)
 *          onDblClick(row, 칸이름): 목록·체크·날짜·시각 칸 더블클릭 (글자 칸은 cols 에 dbl: true 인 칸만 — 2026-11-06 DepartmentEntryCret) — PB doubleclicked '이 줄부터 끝까지 같은 값' (2026-10-27, 사용: SuserSalaryAnalysis)
 *  - onRowClick(row) · selected(row) → 줄 고르기·강조 (PB GetRow) — 엑셀로 내보낼 때는 edit·선택 모두 빠짐
 *  - onCellClick(row, 칸이름) → PB clicked 의 dwo.name 처럼 누른 칸 (2026-10-27, 사용: SuwCret 월별 근태 코드 찍기)
 *  - onCellDblClick(row, 칸이름) → 입력 칸이 아닌 칸 더블클릭 (PB doubleclicked dwo.name, 2026-11-10 사용: DepartmentFixedPickDialog '+'·'-')
 *  - layout: useGridConfig 결과 — 사용자가 옮긴 순서·숨긴 칸·너비 (2026-12-10, PbGrid 가 넘김). 엑셀도 같은 모양
 *  - sparse(PB Suppress Repeating Values): 윗줄과 같은 값은 빈칸 — 앞에 적힌 sparse 칸도 모두 같을 때만. 엑셀은 값을 채워 내보냄 (2026-12-10)
 *  - 글자 없는 그룹 꼬리(trailer 높이·색만) = 그룹 사이 색 띠 · 제목이 위아래 두 줄이면(날짜/요일) 두 줄로, 줄마다 PB 글자색
 *  - headMerge: [{ cols: [칸, 칸], text }] — PB 가 foreground 에 둔 묶음 제목. 두 칸이 붙어 있을 때 합쳐 그림 (사용: SuserSalaryRtv '구 분')
 *  - 줄이 많으면 1,000줄씩 이어 그린다(아래로 내리면 저절로). 합계·엑셀은 항상 전체 줄
 *  - 칸 배경·글자색이 PB 계산식(background.color / color 식)이면 줄마다 그 색으로 그린다(고정 색 칸은 전처럼) — 근태 코드 색 등
 */
const PbGridTable = ({ spec, data, hide = [], filter, noSum = [], rowAction: rowActionIn, forExport, edit: editIn, onRowClick, selected, onCellClick, onCellDblClick, layout, headMerge }) => {
  const rowAction = forExport ? undefined : rowActionIn;   // 엑셀로 내보낼 때는 줄 버튼 칸 없음
  const edit = forExport ? undefined : editIn;
  const m = useMemo(() => makeModel(spec, data, {}), [spec, data]);
  const hidden = new Set(hide.map((x) => String(x).toLowerCase()));
  const rowIdx = useMemo(() => m.rows.map((r, i) => i).filter((i) => !filter || filter(m.rows[i])), [m, filter]);
  const cols = (spec.objects || [])
    .filter((o) => o.band === 'detail' && (o.type === 'column' || o.type === 'compute') && !hidden.has(o.name) && visibleObj(m, o, 0))
    .sort((a, b) => Number(a.x) - Number(b.x));
  const userW = {};   // 사용자가 정한 칸 너비(PB 너비와 다를 때만)
  if (layout) {
    const pos = new Map(layout.visibleColumns.map((c, i) => [c.key, i]));
    for (let i = cols.length - 1; i >= 0; i -= 1) if (layout.hiddenCols.has(cols[i].name)) cols.splice(i, 1);
    cols.sort((a, b) => (pos.get(a.name) ?? 9999) - (pos.get(b.name) ?? 9999));
    layout.defaultColumns.forEach((c) => { const w = layout.colWidths[c.key]; if (w && Math.abs(w - c.width) > 1) userW[c.key] = w; });
  }
  // [2026-12-11] 감싼 스크롤 칸에 위·아래 안쪽 여백(padding)이 있으면 고정 머리줄·합계 줄이 그 여백 안쪽에 붙어
  //   틈이 생기고 그 사이로 데이터가 비쳤다(일 매출 현황 등 'overflow:auto + padding:8' 로 감싼 화면 39곳).
  //   붙는 위치를 당기면 맨 위·맨 아래에서 8px 흔들리므로, 스크롤 칸의 위·아래 여백만 0 으로 한다(좌우는 그대로, 화면을 닫으면 되돌림)
  const tableRef = useRef(null);
  useEffect(() => {
    if (forExport) return undefined;
    for (let el = tableRef.current?.parentElement; el && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY)) {
        if (!parseFloat(cs.paddingTop) && !parseFloat(cs.paddingBottom)) return undefined;
        const prev = [el.style.paddingTop, el.style.paddingBottom];
        el.style.paddingTop = '0px'; el.style.paddingBottom = '0px';
        return () => { el.style.paddingTop = prev[0]; el.style.paddingBottom = prev[1]; };
      }
    }
    return undefined;
  }, [forExport]);
  const PAGE = 1000;
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [data]);
  const moreRef = useRef(null);
  const shownIdx = forExport || rowIdx.length <= limit ? rowIdx : rowIdx.slice(0, limit);
  const hasMore = shownIdx.length < rowIdx.length;
  useEffect(() => {
    if (!hasMore || !moreRef.current) return undefined;
    const ob = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLimit((n) => n + PAGE); }, { rootMargin: '600px' });
    ob.observe(moreRef.current);
    return () => ob.disconnect();
  }, [hasMore, limit]);
  const overlap = (o, c) => Math.max(0, Math.min(Number(o.x) + Number(o.width), Number(c.x) + Number(c.width)) - Math.max(Number(o.x), Number(c.x)));
  // 밴드 높이 밖(y ≥ 높이)에 둔 객체는 PB 에서 안 보임 → 고르지 않음 (예: footer 의 '선택 줄 수' 계산 칸)
  const bandH = (band) => {
    const gm = /^(header|trailer)\.(\d+)$/.exec(band);
    if (gm) return (m.groups || []).find((g) => g.level === Number(gm[2]))?.[gm[1]] ?? Infinity;
    return spec.bands?.[band]?.height ?? Infinity;
  };
  const noSumSet = new Set(noSum.map((x) => String(x).toLowerCase()));
  const pick = (band, c) => {
    let best = null; let bw = 0;
    const bh = bandH(band);
    (spec.objects || []).forEach((o) => {
      if (o.band !== band || !['text', 'compute', 'column'].includes(o.type) || !visibleObj(m, o, 0)) return;
      if (Number(o.y) >= bh) return;
      const w = overlap(o, c);
      if (w > bw && w >= Math.min(Number(c.width), Number(o.width)) * 0.5) { best = o; bw = w; }
    });
    return best;
  };
  const last = rowIdx.length ? rowIdx[rowIdx.length - 1] : 0;
  const th = { position: 'sticky', top: 0, background: '#eef2f7', borderRight: '1px solid #d0d7e2', borderBottom: '1px solid #c3ccd8', padding: '4px 6px', fontWeight: 600, whiteSpace: 'pre', zIndex: 1 };
  const td = { borderRight: '1px solid #e6e9ef', borderBottom: '1px solid #eef0f4', padding: '3px 6px', whiteSpace: 'pre' };
  const alignOf = (o) => ({ 0: 'left', 1: 'right', 2: 'center' }[String(o.alignment ?? '0')] || 'left');
  // [CCSFG §24] PB 칸 너비는 최소값 — 글자가 넘치면 칸을 넓힘(일시 '2026-10-02 오전 10:05:00' 등). 긴 메모는 상한에서 … + 마우스 올리면 전체
  const maxW = (c) => userW[c.name] || Math.max(PX_X(c.width) * 2, 240);
  const minW = (c) => userW[c.name] || PX_X(c.width);
  // 화면 그리드는 거른 행만 — 합계식도 거른 행 기준 (PB Filter 후 sum 과 같음)
  const fm = useMemo(() => (filter ? makeModel(spec, { ...data, rows: rowIdx.map((i) => m.rows[i]), dddw: data?.dddw }, {}) : m), [filter, spec, data, rowIdx, m]);
  // [CCSFG 2026-10-16] PB 가 상품명·판매액 등을 detail 에도 두되 흰 글자(바탕과 같은 색)로 숨기고 그룹 머리줄에만 보이게 한 경우 → 빈칸
  const WHITE = 'rgb(255,255,255)';
  const norm = (x) => (x == null || x === '#ffffff' ? WHITE : x);
  const detailBg = norm(pbColor(spec.bands?.detail?.color));
  const inkHidden = (c, r) => norm(pbColor(fm.attr(c, 'color', r))) === detailBg && detailBg === WHITE && c.color !== undefined;
  // 그룹 머리줄 (header.N 밴드에 보이는 글자가 있는 그룹만) — 그룹이 바뀌는 줄 앞에 한 줄
  const gLevels = (m.groups || []).filter((g) => g.header && (spec.objects || []).some((o) => o.band === `header.${g.level}`
    && ['text', 'compute', 'column'].includes(o.type) && visibleObj(m, o, 0))).map((g) => g.level);
  const groupStarts = (k) => gLevels.filter((lv) => k === 0 || fm.gkey(lv, k) !== fm.gkey(lv, k - 1));
  // 그룹 꼬리줄 (trailer.N — 그룹 소계) — 그룹의 마지막 줄 뒤에 한 줄, 안쪽 그룹부터
  const tLevels = (m.groups || []).filter((g) => g.trailer && (spec.objects || []).some((o) => o.band === `trailer.${g.level}`
    && ['text', 'compute', 'column'].includes(o.type) && visibleObj(m, o, 0))).map((g) => g.level).sort((a, b) => b - a);
  // 글자 없는 꼬리 = 색 띠 (높이·색만 있는 trailer)
  const bars = (m.groups || []).filter((g) => g.trailer && !tLevels.includes(g.level) && pbColor(g.trailerColor));
  const barOf = (k) => {
    const g = bars.find((x) => k === rowIdx.length - 1 || fm.gkey(x.level, k) !== fm.gkey(x.level, k + 1));
    return g ? { borderBottom: `${Math.max(2, Math.round(PX_Y(g.trailer)))}px solid ${pbColor(g.trailerColor)}` } : null;
  };
  // sparse: 윗줄과 같은 값 숨김 (그룹 머리줄이 끼면 다시 보임)
  const sparseCols = forExport ? [] : (spec.sparse || []);
  const sparseHidden = (c, k) => {
    const at = sparseCols.indexOf(c.type === 'column' ? (c.column || c.name) : c.name);
    if (at < 0 || k === 0 || groupStarts(k).length) return false;
    return sparseCols.slice(0, at + 1).every((n) => fm.get(n, k) === fm.get(n, k - 1));
  };
  // 제목: 같은 자리(x·너비)에 위아래로 놓인 글자는 모두
  const headLines = (c) => {
    const first = pick('header', c);
    if (!first) return [];
    const near = (o) => Math.abs(Number(o.x) - Number(c.x)) <= 30 && Math.abs(Number(o.width) - Number(c.width)) <= 40;
    const more = near(first) ? (spec.objects || []).filter((o) => o !== first && o.band === 'header' && (o.type === 'text' || o.type === 'compute') && near(o)
      && Number(o.y) < bandH('header') && Math.abs(Number(o.y) - Number(first.y)) >= 40 && visibleObj(m, o, 0)) : [];
    return [first, ...more].sort((a, b) => Number(a.y) - Number(b.y));
  };
  const groupEnds = (k) => tLevels.filter((lv) => k === rowIdx.length - 1 || fm.gkey(lv, k) !== fm.gkey(lv, k + 1));
  return (
    <table ref={tableRef} style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: 12, fontFamily: FONT('맑은 고딕') }}>
      <thead><tr>{cols.map((c, i) => {
        const mg = (headMerge || []).find((x) => x.cols.includes(c.name));
        const joined = mg && cols[i - mg.cols.indexOf(c.name)]?.name === mg.cols[0] && mg.cols.every((n, j) => cols[i - mg.cols.indexOf(c.name) + j]?.name === n);
        if (joined && c.name !== mg.cols[0]) return null;   // 합친 제목의 둘째 칸
        const hs = headLines(c);
        const inkOf = (h) => {   // PB 제목 글자색 (카카오 정산: 파랑 = PAYS, 인건비: 토 파랑·일 빨강). 흰 글자(어두운 바탕용)·검정은 기본색
          const x = h.type === 'text' ? pbColor(fm.attr(h, 'color', 0)) : null;
          return x && !['#000000', 'rgb(0,0,0)', '#ffffff', 'rgb(255,255,255)'].includes(x) ? x : undefined;
        };
        const hp = layout && !forExport ? layout.getHeaderProps({ key: c.name }) : null;
        return (
          <th key={hp ? c.name : i} colSpan={joined ? mg.cols.length : undefined} {...hp} className={hp ? 'pbg-th' : undefined}
            style={{ ...th, ...(joined ? {} : { minWidth: minW(c), maxWidth: maxW(c) }), ...(userW[c.name] && !joined ? { width: userW[c.name], overflow: 'hidden', textOverflow: 'ellipsis' } : {}) }}>
            {mg && c.name === mg.cols[0] ? mg.text
              : hs.map((h, j) => <span key={j} style={inkOf(h) ? { color: inkOf(h) } : undefined}>{j ? '\n' : ''}{cellText(m, h, 0)}</span>)}
            {hp && <span className="pbg-resize" onMouseDown={(e) => layout.onResizeStart(e, c.name, e.currentTarget.parentElement.offsetWidth)} onClick={(e) => e.stopPropagation()} />}
          </th>
        );
      })}{rowAction && <th style={th} />}</tr></thead>
      <tbody>
        {shownIdx.map((ri, k) => (
          <React.Fragment key={k}>
            {groupStarts(k).map((lv) => (
              <tr key={`g${lv}`}>{cols.map((c, i) => {
                const g = pick(`header.${lv}`, c);
                const t = g ? cellText(fm, g, k) : '';
                return <td key={i} title={typeof t === 'string' && t.length > 12 ? t : undefined}
                  style={{ ...td, background: '#eef4ff', fontWeight: 700, textAlign: g ? alignOf(g) : 'left', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: minW(c), maxWidth: maxW(c) }}>{t}</td>;
              })}{rowAction && <td style={{ ...td, background: '#f7f8fa' }} />}</tr>
            ))}
            <tr onClick={onRowClick && !forExport ? () => onRowClick(fm.rows[k]) : undefined}
              style={!forExport && (typeof selected === 'function' ? selected(fm.rows[k]) : selected != null && selected === fm.rows[k]) ? { background: '#fff7d6' } : undefined}>{cols.map((c, i) => {
              const ek = c.type === 'column' ? String(c.column || c.name).toLowerCase() : null;
              const ec0 = ek && edit?.cols?.[ek];
              const ec = ec0 && (!ec0.when || ec0.when(fm.rows[k])) ? ec0 : null;   // when(row): 그 줄만 입력 (예: 새 줄)
              if (ec) {
                const row = fm.rows[k];
                const v = row?.[ek];
                const commit = (e) => {
                  let nv = e.target.value;
                  if (ec.maxBytes) nv = limitBytes(nv, ec.maxBytes);
                  if (String(nv) !== String(v ?? '')) edit.onChange(row, ek, nv);
                };
                const box = { width: '100%', boxSizing: 'border-box', height: 22, fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 2, padding: '0 4px' };
                const wrap = (child) => (
                  <td key={i} style={{ ...td, padding: '1px 2px', minWidth: minW(c), maxWidth: maxW(c), background: '#fffdf2', textAlign: 'center' }}
                    onClick={(e) => e.stopPropagation()} onDoubleClick={edit.onDblClick ? () => edit.onDblClick(row, ek) : undefined}>{child}</td>
                );
                // 목록 고르기 · 체크 · 날짜 · 시각 (2026-10-26, 사용: SuaCret)
                if (ec.options) {
                  // 가장 긴 항목 이름이 잘리지 않게 최소 너비 (§24, 2026-11-04 — 한글 약 12px·영숫자 7px + 화살표 28px, 칸 상한 maxW)
                  const lw = Math.max(0, ...ec.options.map((o) => [...String(o.label ?? '')].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 12 : 7), 0)));
                  return wrap(
                    <select value={v ?? ''} onFocus={() => onRowClick?.(row)} onChange={(e) => edit.onChange(row, ek, e.target.value)}
                      style={{ ...box, minWidth: Math.min(lw + 28, maxW(c)) }}>
                      {!ec.options.some((o) => o.value === '') && <option value="" />}
                      {ec.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>,
                  );
                }
                if (ec.check) {
                  // check: true → 'Y'/'N' · { on, off } → PB checkbox.on/off 값 (2026-11-05, 예: 근태 마감 '마감해제' on 'M' · off 'Y')
                  const on = ec.check.on ?? 'Y';
                  const off = ec.check.off ?? 'N';
                  return wrap(<input type="checkbox" checked={v === on} onFocus={() => onRowClick?.(row)}
                    onChange={(e) => edit.onChange(row, ek, e.target.checked ? on : off)} />);
                }
                if (ec.date || ec.time) {
                  const sv = String(v ?? '');
                  const val = ec.date ? sv.slice(0, 10) : (/(\d{2}:\d{2})/.exec(sv.length > 8 ? sv.slice(11) : sv)?.[1] || '');
                  return wrap(<input type={ec.date ? 'date' : 'time'} key={`${k}:${val}`} defaultValue={val} onFocus={() => onRowClick?.(row)}
                    onBlur={(e) => { if (e.target.value !== val) edit.onChange(row, ek, e.target.value); }} style={box} />);
                }
                if (ec.datetime) {
                  const val = String(v ?? '').slice(0, 16);
                  return wrap(<input type="datetime-local" key={`${k}:${val}`} defaultValue={val} onFocus={() => onRowClick?.(row)}
                    onBlur={(e) => {
                      if (e.target.validity?.badInput) { e.target.value = ''; e.target.value = val; return; }   // 날짜·시각을 덜 넣은 채 나가면 원래 값으로(빈 값으로 저장되지 않게)
                      if (e.target.value !== val) edit.onChange(row, ek, e.target.value ? `${e.target.value}:00` : null);
                    }} style={{ ...box, minWidth: 168 }} />);
                }
                // 글자 칸 더블클릭은 dbl: true 인 칸만 (2026-11-06, 기안 관리 결제방식·기안문서번호 — 다른 화면 글자 칸은 그대로)
                return (
                  <td key={i} style={{ ...td, padding: '1px 2px', minWidth: minW(c), maxWidth: maxW(c), background: '#fffdf2' }}
                    onDoubleClick={ec.dbl && edit.onDblClick ? () => edit.onDblClick(row, ek) : undefined}>
                    <input key={`${k}:${v ?? ''}`} defaultValue={v ?? ''} inputMode={ec.num ? 'decimal' : 'text'} type={ec.password ? 'password' : 'text'} autoComplete={ec.password ? 'new-password' : undefined}
                      title={ec.maxBytes ? `${limitText(ec.maxBytes)} 입력할 수 있습니다` : undefined}
                      onClick={(e) => e.stopPropagation()} onFocus={() => onRowClick?.(row)} onBlur={commit}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      style={{ width: '100%', boxSizing: 'border-box', height: 22, fontSize: 12, textAlign: ec.num ? 'right' : alignOf(c),
                        border: '1px solid #cbd5e1', borderRadius: 2, padding: '0 4px' }} />
                  </td>
                );
              }
              const isExpr = (v) => v && typeof v === 'object' && v.e;
              const bg = isExpr(c['background.color']) ? pbColor(fm.attr(c, 'background.color', k)) : null;
              const hid = inkHidden(c, k) && !bg;                                 // 칸 배경색이 있으면 흰 글자도 보이는 글자
              const t = hid || sparseHidden(c, k) ? '' : cellText(fm, c, k);
              const fg = !hid && isExpr(c.color) ? pbColor(fm.attr(c, 'color', k)) : null;
              const ckey = c.type === 'column' ? String(c.column || c.name).toLowerCase() : c.name;
              return <td key={i} title={typeof t === 'string' && t.length > 12 ? t : undefined}
                onClick={onCellClick && !forExport ? () => onCellClick(fm.rows[k], ckey) : undefined}
                onDoubleClick={onCellDblClick && !forExport ? () => onCellDblClick(fm.rows[k], ckey) : undefined}
                style={{ ...td, ...barOf(k), textAlign: alignOf(c), overflow: 'hidden', textOverflow: 'ellipsis', minWidth: minW(c), maxWidth: maxW(c),
                  ...(bg ? { background: bg } : {}), ...(fg ? { color: fg } : {}),
                  cursor: (onRowClick || onCellClick) && !forExport ? 'pointer' : undefined }}>{t}</td>;
            })}{rowAction && (
              <td style={{ ...td, padding: '1px 6px' }}>
                <button type="button" className="tbtn" style={{ height: 22, padding: '0 8px', fontSize: 11 }} onClick={() => rowAction.onClick(fm.rows[k])}>{rowAction.label}</button>
              </td>
            )}</tr>
            {groupEnds(k).map((lv) => (
              <tr key={`t${lv}`}>{cols.map((c, i) => {
                const g = pick(`trailer.${lv}`, c);
                const t = g ? cellText(fm, g, k) : '';
                return <td key={i} title={typeof t === 'string' && t.length > 12 ? t : undefined}
                  style={{ ...td, background: '#f5f7fb', fontWeight: 700, textAlign: g ? alignOf(g) : 'left', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: minW(c), maxWidth: maxW(c) }}>{t}</td>;
              })}{rowAction && <td style={{ ...td, background: '#f7f8fa' }} />}</tr>
            ))}
          </React.Fragment>
        ))}
        {hasMore && <tr ref={moreRef}><td colSpan={cols.length || 1} style={{ ...td, color: '#6b7280', textAlign: 'center' }}>{`${shownIdx.length.toLocaleString()} / ${rowIdx.length.toLocaleString()}줄 — 아래로 내리면 이어서 나옵니다`}</td></tr>}
        {!rowIdx.length && <tr><td colSpan={cols.length || 1} style={{ ...td, color: '#9ca3af', textAlign: 'center', padding: 16 }}>조회 결과가 없습니다.</td></tr>}
      </tbody>
      {/* 맨 아래 합계: summary·footer 밴드 중 높이가 있는 것 (PB 그리드는 footer 에 합계를 두는 경우가 많다) */}
      {(() => {
        const bands = ['summary', 'footer'].filter((bn) => spec.bands?.[bn]?.height > 0
          && (spec.objects || []).some((o) => o.band === bn && ['compute', 'text', 'column'].includes(o.type) && visibleObj(m, o, 0)));
        // [CCSFG 2026-10-15 사용자 지시 · CLAUDE.md §26] PB 원본 합계가 없는 숫자 칸도 하단에 합계 — 비율·나누기·번호 칸 제외
        const autoSum = cols.map((c) => {
          if (bands.some((bn) => pick(bn, c))) return null;                       // PB 가 이미 그 칸에 합계를 둠
          if (noSumSet.has(String(c.name).toLowerCase())) return null;           // 화면 지정 제외(단위가 섞인 수량, 반복된 값 등 — §26)
          const head = pick('header', c);
          const label = head ? cellText(m, head, 0) : '';
          const name = c.type === 'column' ? (c.column || c.name) : c.name;
          if (c.type === 'column' && !/^(number|decimal|long|real|int|ulong|double)/i.test(m.colTypes[name] || '')) return null;
          if (c.type === 'compute' && isNonSumExpr(c.expression)) return null;
          if (isNonSumCol({ key: name, label })) return null;
          const num = (v) => typeof v === 'number' || (v !== null && v !== '' && !isNaN(Number(v)));
          let s = 0; let any = false;
          // 그룹 머리줄 값이 있는 칸 → 그룹마다 한 번씩 (재료 줄마다 반복된 판매액을 더하지 않게)
          const g = gLevels.length ? pick(`header.${gLevels[0]}`, c) : null;
          if (g && g.type !== 'text') {
            const gname = g.type === 'column' ? (g.column || g.name) : g.name;
            if (g.type === 'compute' && isNonSumExpr(g.expression)) return null;
            for (let r = 0; r < fm.rows.length; r += 1) {
              if (r > 0 && fm.gkey(gLevels[0], r) === fm.gkey(gLevels[0], r - 1)) continue;
              const v = fm.get(gname, r);
              if (num(v)) { s += Number(v); any = true; }
            }
            return any ? pbFormat(s, m.attr(g, 'format', 0), 'number') : null;
          }
          if (fm.rows.length && inkHidden(c, 0)) return null;                    // 숨긴(흰 글자) 칸
          for (let r = 0; r < fm.rows.length; r += 1) {
            const v = fm.get(name, r);
            if (num(v)) { s += Number(v); any = true; }
          }
          return any ? pbFormat(s, m.attr(c, 'format', 0), 'number') : null;
        });
        const hasAuto = autoSum.some((v) => v !== null);
        if (!bands.length && !hasAuto) return null;
        const rowsOut = bands.length ? bands : ['_auto'];
        const firstSumIdx = autoSum.findIndex((v) => v !== null);
        return (
          <tfoot>
            {rowsOut.map((bn, bi) => {
              const last = bi === rowsOut.length - 1;
              return (
                <tr key={bn}>{cols.map((c, i) => {
                  const s = bn === '_auto' ? null : pick(bn, c);
                  let content = s ? cellText(fm, { ...s, band: bn }, Math.max(rowIdx.length - 1, 0)) : '';
                  if (!s && last && autoSum[i] !== null) content = autoSum[i];
                  if (bn === '_auto' && i === 0 && firstSumIdx !== 0) content = `합계 (${rowIdx.length}건)`;
                  return (
                    <td key={i} style={{ ...td, background: '#f7f8fa', fontWeight: 700,
                      textAlign: s ? alignOf(s) : (autoSum[i] !== null && last ? 'right' : (i === 0 ? 'center' : 'left')),
                      ...(last ? { position: 'sticky', bottom: 0 } : {}) }}>
                      {content}
                    </td>
                  );
                })}{rowAction && <td style={{ ...td, background: '#f7f8fa' }} />}</tr>
              );
            })}
          </tfoot>
        );
      })()}
    </table>
  );
};

/* ───────── 오른쪽 버튼 메뉴 (2026-10-23 사용자 지시: 모든 리포트 화면에서 일 매출 현황처럼 [엑셀 전환]) ─────────
 * PbGrid: [엑셀 전환] — 화면에 보이는 표 모양 그대로(묶음 줄·합계 줄 포함, 거르기 반영, 줄 버튼 칸 제외)
 * PbReport: [엑셀 전환] — 양식·하위 양식 자료를 시트별로(pbPrint.reportToExcel) · [인쇄] — 양식만 새 창
 * excelMask(고객관리 화면): 원본 보기 중이어도 엑셀에는 개인정보 '*' (excelMask.js → 서버 mask_utils)
 * CC 계정은 [SQL 보기] 도 같이 (Mdi 공통 메뉴는 이 메뉴가 열리면 뜨지 않음 — preventDefault) */
const useCtxMenu = () => {
  const [menu, setMenu] = useState(null);
  const [msg, setMsg] = useState('');
  const onContextMenu = (e) => {
    if (String(window.getSelection?.() || '')) return;   // 글자 선택 중이면 브라우저 메뉴(복사)
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY });
  };
  return { menu, setMenu, msg, setMsg, onContextMenu };
};
const CtxMenu = ({ ctx, items }) => (
  <>
    {ctx.menu && (
      <>
        <div className="context-menu-overlay" onClick={() => ctx.setMenu(null)} onContextMenu={(e) => { e.preventDefault(); ctx.setMenu(null); }} />
        <div className="context-menu" style={{ left: ctx.menu.x, top: ctx.menu.y }}>
          {items.map((it) => (
            <div key={it.label} className="context-menu-item" onClick={() => { ctx.setMenu(null); it.onClick(); }}>{it.label}</div>
          ))}
          <div className="context-menu-divider" />
          <div className="context-menu-item" onClick={() => { ctx.setMenu(null); openScreenHelp(); }}>❓ 이 화면 설명</div>
          {sqlViewOn() && (
            <>
              <div className="context-menu-divider" />
              <div className="context-menu-item" onClick={() => { ctx.setMenu(null); openSqlView(); }}>🧾 SQL 보기</div>
              <div className="context-menu-item" onClick={() => { ctx.setMenu(null); openManualShot(); }}>🖼 안내서 그림 저장</div>
            </>
          )}
        </div>
      </>
    )}
    <AlertDialog show={!!ctx.msg} message={ctx.msg} type="warning" onClose={() => ctx.setMsg('')} />
  </>
);
// 화면이 이름을 주지 않으면 '메뉴 이름-서브 탭 날짜' (excelName.js, 2026-10-23 사용자 지시)
const fileNameOf = (name, el) => String(name || autoExcelName(el)).replace(/[\\/:*?"<>|]/g, '_');

/** 칸 배치 저장용 칸 목록 — detail 밴드 칸(이름·제목·PB 너비), 항상 숨긴 칸은 뺌 */
const layoutCols = (spec) => {
  const objs = spec?.objects || [];
  const heads = objs.filter((o) => o.band === 'header' && o.type === 'text');
  const seen = new Set();
  return objs.filter((o) => o.band === 'detail' && (o.type === 'column' || o.type === 'compute') && o.name && o.visible !== '0' && !seen.has(o.name) && seen.add(o.name))
    .sort((a, b) => Number(a.x) - Number(b.x))
    .map((c) => {
      const mid = Number(c.x) + Number(c.width) / 2;
      const h = heads.find((t) => Number(t.x) <= mid && Number(t.x) + Number(t.width) >= mid);
      const label = h ? (typeof h.text === 'object' ? h.text?.v : h.text) : '';
      return { key: c.name, label: label || 'No', width: Math.round(PX_X(c.width)) };
    });
};

/** PB 그리드 (표) + 오른쪽 버튼 [엑셀 전환] · [화면 구성 저장]·[화면 구성 초기화] (PB m_dw_menu)
 *  [2026-12-10] 머리줄 끌기 = 칸 순서, 머리줄 오른쪽 끝 끌기 = 너비, 머리줄 오른쪽 버튼 = 칸 숨기기. 저장은 계정·화면·양식마다(SYS_USER_GRID, DataGrid 와 같은 API) */
export const PbGrid = (props) => {
  const { spec, data, excelMask, excelName } = props;
  const ctx = useCtxMenu();
  const { screen } = useScreen();
  const [ask, setAsk] = useState(null);
  const [note, setNote] = useState({ msg: '', type: 'info' });
  const onAlert = useCallback((msg, type = 'info') => setNote({ msg, type }), []);
  const onConfirm = useCallback((msg, onOk) => setAsk({ msg, onOk }), []);
  const lcols = useMemo(() => layoutCols(spec), [spec]);
  const grid = useGridConfig(screen, `pb_${spec?.name || ''}`.slice(0, 50), lcols, { onAlert, onConfirm });
  const wrapRef = useRef(null);
  const doExcel = async () => {
    if (!spec || !data?.rows?.length) { ctx.setMsg('엑셀로 바꿀 자료가 없습니다. 먼저 조회하세요.'); return; }
    let rows = data.rows;
    if (excelMask) {
      try { rows = await maskRowsForExport(rows, excelMask); } catch (e) { ctx.setMsg(e?.message || '개인정보 가리기에 실패했습니다.'); return; }
    }
    const html = renderToStaticMarkup(<PbGridTable {...props} data={{ ...data, rows }} layout={grid} forExport />);
    htmlTableToExcel(html, fileNameOf(excelName, wrapRef.current));
  };
  return (
    <div ref={wrapRef} style={{ display: 'contents' }} onContextMenu={ctx.onContextMenu}>
      <PbGridTable {...props} layout={grid} />
      <CtxMenu ctx={ctx} items={[{ label: '📄 엑셀 전환', onClick: doExcel },
        ...(screen ? [{ label: '💾 화면 구성 저장', onClick: grid.saveConfig }, { label: '↺ 화면 구성 초기화', onClick: grid.resetConfig }] : [])]} />
      <GridHeaderMenu grid={grid} columns={lcols} noFreeze />
      <AlertDialog show={!!note.msg} message={note.msg} type={note.type} onClose={() => setNote({ msg: '', type: 'info' })} />
      <ConfirmDialog show={!!ask} message={ask?.msg} onConfirm={() => { const f = ask?.onOk; setAsk(null); f?.(); }} onCancel={() => setAsk(null)} />
    </div>
  );
};

/** 양식(하위 양식 포함)의 행을 모두 가림 — 고객관리 화면 엑셀용 */
const maskReportData = async (d, excelMask) => {
  if (!d) return d;
  const rows = await maskRowsForExport(d.rows || [], excelMask);
  const nested = {};
  for (const [k, v] of Object.entries(d.nested || {})) nested[k] = await maskReportData(v, excelMask);
  return { ...d, rows, nested };
};

/** 화면용: 사양·자료가 없으면 빈 상태 · 오른쪽 버튼 [엑셀 전환]·[인쇄] */
const PbReport = ({ specs, data, onObjectClick, clickable, emptyText = '', excelMask, excelName, printTitle }) => {
  const spec = data ? specs?.[String(data.dw || '').toLowerCase()] : null;
  const ctx = useCtxMenu();
  const ref = useRef(null);
  if (!spec || !data) return <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{emptyText}</div>;
  const doExcel = async () => {
    let d = data;
    if (excelMask) {
      try { d = await maskReportData(data, excelMask); } catch (e) { ctx.setMsg(e?.message || '개인정보 가리기에 실패했습니다.'); return; }
    }
    if (!reportToExcel(d, specs, fileNameOf(excelName, ref.current))) ctx.setMsg('엑셀로 바꿀 자료가 없습니다.');
  };
  const doPrint = () => { if (!printReport(ref.current, printTitle || excelName || autoExcelName(ref.current))) ctx.setMsg('인쇄 창을 열지 못했습니다. 브라우저 팝업 차단을 확인하세요.'); };
  return (
    <div ref={ref} onContextMenu={ctx.onContextMenu}>
      <PbDw spec={spec} data={data} specs={specs} onObjectClick={onObjectClick} clickable={clickable} />
      <CtxMenu ctx={ctx} items={[{ label: '📄 엑셀 전환', onClick: doExcel }, { label: '🖨 인쇄', onClick: doPrint }]} />
    </div>
  );
};

export default PbReport;
