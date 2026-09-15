/**
 * QrCardIssue - 사전제작 QR 카드 발행 (CC 슈퍼 관리자 전용)
 *
 * 사이드바 메뉴로는 등록하지 않고, Mdi.jsx 대시보드 우상단의 "QR 발행" 버튼
 * → PAGE_MAP['m_qr_card_issue'] 로 열린다. (DDL 관리 버튼과 같은 방식)
 *
 * 하는 일: 인쇄소에 넘길 테이블 QR 카드를 N장 만들어 ZIP 한 개로 내려받는다.
 * 기본 카드 규격은 78×109mm — 재단 후 74×105mm + 사방 2mm 도련(bleed). 인쇄소 요청 반영(2026-09-08).
 *
 * 배경 디자인은 매장에서 만든 SVG 로 갈아 끼울 수 있다(2026-09-10). QR 은 이 화면이 만들고
 * 매장은 배경 그림만 담당한다. 파일은 서버에 올리지 않고 발행할 때마다 고른다.
 * 카드 크기가 디자인마다 다르므로 판 격자(몇 열 몇 행)는 배경을 읽어 그때그때 계산한다.
 *
 * 납품물은 낱장이 아니라 910×900mm 인쇄 판이다. 카드를 6mm 간격 격자로 앉혀
 * 판당 10열×7행 = 70장. 화면 미리보기만 카드 1장 기준으로 보여준다.
 *   → sheet-01.svg … (인쇄소 납품물) · index.csv(코드별 판·행·열) · batch.json · _proof.html(검수)
 *
 * 카드는 매장·테이블을 모르는 채 선발주하고, 설치 시점에 webCC 모바일 앱
 * [테이블 QR카드 등록] 화면에서 스캔해 테이블에 붙인다(stable.STB_QR_CODE).
 *
 * ★ 코드 규약은 백엔드 master_data/stable_cret_db.py 의 normalize_qr_code / _qr_check_char,
 *   그리고 cubeQR scripts/gen_qr_cards.py 와 반드시 같아야 한다. 한쪽만 바꾸면
 *   이미 인쇄된 카드가 전부 등록 불가가 된다.
 *     발행일 3자 + 난수 8자 + 검증문자 1자 = 12자 (Crockford Base32, I·L·O·U 제외)
 *     발행일이 앞에 붙어 충돌 범위가 하루로 좁혀지므로 발행대장(레지스트리)이 필요 없다.
 *
 * 서버를 거치지 않는다 — 코드 생성·QR 렌더·ZIP 묶기가 전부 브라우저에서 끝나므로
 * 백엔드 API도, 발행 이력 테이블도 없다.
 */
import { useState, useCallback, useMemo, useRef } from 'react';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { SingleDatePicker } from './DateRangePicker';
import { createZip, downloadBlob } from './zipUtils';
import CARD_BG_RAW from './assets/table-qr-card-78x109mm-bleed-outlined.svg?raw';
import './page-common.css';

const MENU_ID = 'm_qr_card_issue';

/* ── 카드 코드 규약 (cubeQR gen_qr_cards.py · stable_cret_db.py 와 동일) ── */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // Crockford Base32
const EPOCH_MS = Date.UTC(2026, 0, 1);                 // 발행일 인코딩 기준일
const DAY_LEN = 3;
const RAND_LEN = 8;
const CODE_LEN = DAY_LEN + RAND_LEN + 1;               // 12
const MAX_DAY_INDEX = 32 ** DAY_LEN;                   // 32,768일 ≈ 89년

/* ── 발행 기본값 ── */
// cubeQR 전용 서브도메인 (2026-09-08 확정). 서브도메인이라 /qr-app 접두어가 없다.
// 아래에서 `${base}/q/{코드}` 로 조립된다.
const DEFAULT_BASE = 'https://qr.cube-tech.co.kr';
const MAX_COUNT = 2000;          // 브라우저에서 한 번에 만들 수 있는 현실적인 상한
// ★ 버전 6 고정이 인쇄 설계의 핵심이다. URL 이 짧아지면 QR 은 저절로 작은 버전(예 41자 → 버전 5,
//   37칸)으로 떨어지는데, 그러면 41mm 슬롯에서 1칸이 1mm 가 아니게 된다. 고정해서 41칸을 유지한다.
//   (자동으로 두면: 48자 → 버전 6 / 41자 → 버전 5. 고정하면 둘 다 버전 6)
const QR_VERSION = 6;
const EXPECT_MODULES = 41;       // 41모듈이 41mm 슬롯에 들어가 1모듈 = 정확히 1mm
const SLOT_SIZE_MM = 41;         // 배경에 id="qr-slot" 이 없을 때 이 크기의 사각형을 슬롯으로 본다
const QR_EC = 'H';               // 중앙 배지가 QR을 가리므로 H(30% 복구) 고정

/* QR 중앙에 얹는 cubeQR 배지 — 가림 면적은 QR 면적의 3.6% (10% 이하 유지)
 *
 * 글자는 <text> 가 아니라 아웃라인 패스다. 인쇄소 Illustrator 에 Pretendard 가 없어
 * "사용할 수 없는 글꼴" 경고가 뜨고 다른 글꼴로 대체되던 문제 때문(2026-09-08).
 * path 는 글자 베이스라인 가운데가 원점(0,0)이라 배지 중심으로 translate 해서 쓴다.
 * 다시 뽑으려면: python frontend/tools/outline_card_svg.py --badge
 */
const BADGE = {
  w: 13.0, h: 4.6, rx: 1.0,
  fontSize: 3.0, fill: '#0F172A', bg: '#FFFFFF',
  path: 'M-5.41 -0.79Q-5.41 -1.03 -5.31 -1.22Q-5.22 -1.4 -5.03 -1.51Q-4.85 -1.61 -4.61 -1.61Q-4.39 -1.61 -4.23 -1.53Q-4.07 -1.45 -3.97 -1.31Q-3.88 -1.16 -3.88 -0.97H-4.34Q-4.35 -1.1 -4.42 -1.17Q-4.49 -1.24 -4.6 -1.24Q-4.74 -1.24 -4.82 -1.12Q-4.9 -1.01 -4.9 -0.8Q-4.9 -0.58 -4.82 -0.47Q-4.74 -0.35 -4.6 -0.35Q-4.49 -0.35 -4.42 -0.42Q-4.35 -0.49 -4.34 -0.62H-3.88Q-3.88 -0.42 -3.97 -0.28Q-4.07 -0.13 -4.23 -0.05Q-4.39 0.03 -4.61 0.03Q-4.85 0.03 -5.04 -0.07Q-5.22 -0.18 -5.31 -0.36Q-5.41 -0.55 -5.41 -0.79ZM-2.66 -1.59H-2.16V0H-2.63V-0.29H-2.65Q-2.7 -0.15 -2.83 -0.06Q-2.96 0.02 -3.14 0.02Q-3.3 0.02 -3.42 -0.05Q-3.55 -0.13 -3.61 -0.26Q-3.68 -0.4 -3.68 -0.58V-1.59H-3.19V-0.67Q-3.19 -0.54 -3.12 -0.47Q-3.05 -0.39 -2.93 -0.39Q-2.85 -0.39 -2.79 -0.42Q-2.73 -0.46 -2.69 -0.53Q-2.66 -0.59 -2.66 -0.69ZM-1.9 -2.12H-1.41V-1.32H-1.4Q-1.34 -1.44 -1.23 -1.53Q-1.12 -1.61 -0.95 -1.61Q-0.77 -1.61 -0.63 -1.52Q-0.48 -1.43 -0.4 -1.25Q-0.31 -1.06 -0.31 -0.79Q-0.31 -0.53 -0.39 -0.35Q-0.48 -0.16 -0.62 -0.07Q-0.77 0.02 -0.95 0.02Q-1.12 0.02 -1.23 -0.06Q-1.34 -0.14 -1.4 -0.26H-1.41V0H-1.9ZM-1.12 -0.36Q-0.98 -0.36 -0.9 -0.48Q-0.82 -0.6 -0.82 -0.8Q-0.82 -0.99 -0.9 -1.11Q-0.97 -1.22 -1.12 -1.22Q-1.26 -1.22 -1.34 -1.11Q-1.42 -1 -1.42 -0.8Q-1.42 -0.6 -1.34 -0.48Q-1.26 -0.36 -1.12 -0.36ZM-0.17 -0.79Q-0.17 -1.03 -0.07 -1.22Q0.02 -1.41 0.2 -1.51Q0.38 -1.61 0.61 -1.61Q0.84 -1.61 1.01 -1.52Q1.19 -1.42 1.28 -1.24Q1.38 -1.06 1.38 -0.8V-0.67H0.31V-0.67Q0.31 -0.51 0.4 -0.42Q0.49 -0.33 0.64 -0.33Q0.74 -0.33 0.81 -0.37Q0.88 -0.41 0.92 -0.48H1.38Q1.35 -0.33 1.25 -0.21Q1.15 -0.1 0.99 -0.03Q0.83 0.03 0.63 0.03Q0.38 0.03 0.2 -0.07Q0.02 -0.17 -0.07 -0.35Q-0.17 -0.54 -0.17 -0.79ZM0.92 -0.96Q0.92 -1.05 0.88 -1.11Q0.84 -1.18 0.78 -1.22Q0.71 -1.25 0.63 -1.25Q0.54 -1.25 0.47 -1.22Q0.4 -1.18 0.36 -1.11Q0.32 -1.05 0.31 -0.96ZM2.79 -0.76 2.93 -0.58Q2.99 -0.67 3.03 -0.79Q3.06 -0.91 3.06 -1.06Q3.06 -1.27 3 -1.42Q2.94 -1.56 2.83 -1.64Q2.72 -1.71 2.56 -1.71Q2.41 -1.71 2.29 -1.64Q2.18 -1.56 2.12 -1.42Q2.06 -1.27 2.06 -1.06Q2.06 -0.85 2.12 -0.71Q2.18 -0.56 2.29 -0.48Q2.41 -0.41 2.56 -0.41Q2.61 -0.41 2.65 -0.42L2.39 -0.76ZM3.24 -0.22 3.55 0.17H3.1L2.93 -0.03Q2.76 0.03 2.56 0.03Q2.27 0.03 2.04 -0.1Q1.82 -0.23 1.68 -0.47Q1.55 -0.72 1.55 -1.06Q1.55 -1.4 1.68 -1.65Q1.82 -1.89 2.04 -2.02Q2.27 -2.15 2.56 -2.15Q2.85 -2.15 3.08 -2.02Q3.31 -1.89 3.44 -1.65Q3.57 -1.4 3.57 -1.06Q3.57 -0.79 3.48 -0.57Q3.4 -0.36 3.24 -0.22ZM3.81 -2.12H4.67Q4.91 -2.12 5.09 -2.04Q5.26 -1.95 5.35 -1.79Q5.44 -1.63 5.44 -1.42Q5.44 -1.2 5.35 -1.05Q5.26 -0.89 5.08 -0.81L5.52 0H4.97L4.58 -0.73H4.31V0H3.81ZM4.57 -1.13Q4.93 -1.13 4.93 -1.42Q4.93 -1.57 4.84 -1.64Q4.75 -1.72 4.57 -1.72H4.31V-1.13Z',
};

/* ── 코드 생성 ── */

const b32 = (num, width) => {
  let s = '';
  for (let i = width - 1; i >= 0; i--) s += ALPHABET[Math.floor(num / 32 ** i) % 32];
  return s;
};

/** 검증문자 — 앞 11자의 가중합 mod 32 (수동 입력 오타 검출용) */
const checkChar = (payload) => {
  let sum = 0;
  for (let i = 0; i < payload.length; i++) sum += ALPHABET.indexOf(payload[i]) * (i + 1);
  return ALPHABET[sum % 32];
};

/** 발행일 → 기준일(2026-01-01)로부터의 경과일수 */
const dayIndexOf = (isoDate) => {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return -1;
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH_MS) / 86400000);
};

/** 난수 8자 — 256 % 32 === 0 이라 하위 5비트를 그대로 써도 편향이 없다 */
const randomPart = () => {
  const bytes = new Uint8Array(RAND_LEN);
  crypto.getRandomValues(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += ALPHABET[bytes[i] & 31];
  return s;
};

const makeCode = (dayPart) => {
  const payload = dayPart + randomPart();
  return payload + checkChar(payload);
};

/** 표기용 하이픈 구분 — 07S-A7K3M9P2-X (URL·DB 에는 하이픈 없이 저장) */
const fmtCode = (code) =>
  `${code.slice(0, DAY_LEN)}-${code.slice(DAY_LEN, DAY_LEN + RAND_LEN)}-${code.slice(-1)}`;

/** 생성 직후 자체 검증 — 백엔드 normalize_qr_code 가 통과시킬 형태인지 확인 */
const verifyCode = (code) =>
  code.length === CODE_LEN
  && [...code].every((c) => ALPHABET.includes(c))
  && checkChar(code.slice(0, -1)) === code.slice(-1);

/* ── 카드 SVG 조립 ── */

/**
 * 배경 SVG 정리 — 납품물에 남으면 안 되는 것들을 걷어낸다.
 *  ① C2PA 서명 메타데이터: 카드 한 장당 11KB나 되고 인쇄에는 쓸모가 없다
 *  ② "QR 코드 배치 영역 41×41mm" 같은 안내 문구: 디자인 시안용 표시
 *  ③ 재단선 점선 가이드: 인쇄 후 잘려 나갈 자리에 그은 선. 재단 오차로 카드에
 *     남을 수 있어 기본으로 뺀다(화면에서 체크하면 검수용으로 넣을 수 있음).
 */
const TRIM_GUIDE_RE = /<g[^>]*stroke-dasharray="1\.5 1\.5"[^>]*>[\s\S]*?<\/g>\s*/;

const sanitizeBg = (raw, keepTrimGuide) => {
  let s = raw
    .replace(/<metadata>[\s\S]*?<\/metadata>\s*/g, '')
    .replace(/\s*xmlns:c2pa="[^"]*"/g, '')
    // 안내 문구 그룹 (중첩 <g> 없는 블록만 대상)
    .replace(/<g\b[^>]*>(?:(?!<\/?g\b)[\s\S])*?배치 영역(?:(?!<\/?g\b)[\s\S])*?<\/g>\s*/g, '');
  if (!keepTrimGuide) s = s.replace(TRIM_GUIDE_RE, '');
  return s.trim();
};

/** 배경 SVG 의 캔버스 크기 (viewBox 기준, 단위 mm) */
const parseCanvas = (bg) => {
  const vb = bg.match(/viewBox="([-\d.\s]+)"/);
  if (!vb) throw new Error('카드 배경 SVG 에 viewBox 가 없습니다.');
  const [, , w, h] = vb[1].trim().split(/\s+/).map(Number);
  return { w, h };
};

/**
 * QR 배치 영역 사각형을 찾아 좌표를 읽는다.
 * id="qr-slot" 이 있으면 그것을, 없으면 41×41mm 짜리 사각형을 슬롯으로 본다
 * (cubeQR gen_qr_cards.py 의 load_background 와 같은 규칙).
 * 좌표는 그 사각형이 놓인 그룹 기준이다 — 자리에 그대로 끼워 넣으므로
 * 바깥 <g transform="translate(2 2)"> 같은 도련 이동은 저절로 따라간다.
 */
const parseSlot = (bg) => {
  const rects = bg.match(/<rect\b[^>]*?(?:\/>|><\/rect>)/g) || [];
  const num = (tag, name) => {
    const hit = tag.match(new RegExp(`\\s${name}="([-\\d.]+)"`));
    return hit ? Number(hit[1]) : NaN;
  };
  let tag = rects.find((r) => /\sid="qr-slot"/.test(r));
  if (!tag) {
    tag = rects.find((r) => num(r, 'width') === SLOT_SIZE_MM && num(r, 'height') === SLOT_SIZE_MM);
  }
  if (!tag) {
    throw new Error(`카드 배경 SVG 에서 QR 배치 영역을 찾지 못했습니다 `
                  + `(id="qr-slot" 또는 ${SLOT_SIZE_MM}×${SLOT_SIZE_MM} 사각형이 필요합니다).`);
  }
  const x = num(tag, 'x');
  const y = num(tag, 'y');
  const size = num(tag, 'width');
  if (![x, y, size].every(Number.isFinite)) {
    throw new Error('QR 배치 영역에 x/y/width 좌표가 없습니다.');
  }
  return { tag, x, y, size };
};

/* 배경 SVG 에서 카드 치수를 읽는다 (전체 = 도련 포함, 재단 = 잘라낸 뒤 실제 카드) */
const readCard = (raw) => {
  const canvas = parseCanvas(raw);
  const guide = raw.match(TRIM_GUIDE_RE);
  const rect = guide && guide[0].match(/<rect\b[^>]*>/);
  const num = (t, n) => {
    const h = t.match(new RegExp(`\\s${n}="([-\\d.]+)"`));
    return h ? Number(h[1]) : NaN;
  };
  const w = rect ? num(rect[0], 'width') : NaN;
  // 재단선 가이드가 있으면 그게 실제 카드 크기, 없으면 도련이 없는 디자인으로 본다
  const trim = Number.isFinite(w)
    ? { w, h: num(rect[0], 'height'), bleed: num(rect[0], 'x') }
    : { w: canvas.w, h: canvas.h, bleed: 0 };
  return { canvas, trim };
};

/* ── 인쇄 판 조판 (imposition) ────────────────────────────────
 * 인쇄소에 넘기는 것은 낱장이 아니라 큰 판 한 장이다. 판 위에 카드를
 * 도련 포함 크기 그대로 격자로 앉히고, 카드 사이를 SHEET_GAP 만큼 띄운다.
 * (간격 기준 = 도련 포함 사각형끼리. 도련 2mm 면 재단선끼리는 6 + 2 + 2 = 10mm.)
 * 카드 크기는 배경 디자인마다 다를 수 있으므로 격자는 그때그때 계산한다.
 * ────────────────────────────────────────────────────────── */
const SHEET_W = 910;      // 판 가로 (mm)
const SHEET_H = 900;      // 판 세로 (mm)
const SHEET_GAP = 6;      // 카드(도련 포함) 사이 간격 (mm)

const computeSheet = ({ w, h }) => {
  const cols = Math.floor((SHEET_W + SHEET_GAP) / (w + SHEET_GAP));
  const rows = Math.floor((SHEET_H + SHEET_GAP) / (h + SHEET_GAP));
  if (cols < 1 || rows < 1) {
    throw new Error(`판(${SHEET_W}×${SHEET_H}mm)에 카드(${w}×${h}mm)가 한 장도 들어가지 않습니다.`);
  }
  const usedW = cols * w + (cols - 1) * SHEET_GAP;
  const usedH = rows * h + (rows - 1) * SHEET_GAP;
  return {
    cols, rows, perSheet: cols * rows,
    marginX: (SHEET_W - usedW) / 2,     // 격자를 판 가운데에 앉힌다
    marginY: (SHEET_H - usedH) / 2,
  };
};

/** 좌표 문자열 — 불필요한 소수점 자리를 없앤다 (50.500 → 50.5) */
const mm = (v) => String(Number(v.toFixed(3)));

/** 카드가 판 위에서 몇 번째 판·행·열에 놓이는지 (1부터) */
const placeOf = (idx, sheet) => {
  const inSheet = idx % sheet.perSheet;
  return {
    sheet: Math.floor(idx / sheet.perSheet) + 1,
    row: Math.floor(inSheet / sheet.cols) + 1,
    col: (inSheet % sheet.cols) + 1,
  };
};

/* ── 배경 디자인 불러오기 ────────────────────────────────────
 * 기본 디자인 대신 매장에서 만든 SVG 를 쓸 수 있다. QR 은 여기서 만들고
 * 배경 그림만 갈아 끼우는 방식이라, 파일은 서버에 올리지 않고 그때그때 고른다.
 * ────────────────────────────────────────────────────────── */
const MAX_BG_BYTES = 2 * 1024 * 1024;
const DEFAULT_BG_NAME = '기본 디자인 (cubeQR 주황)';

/**
 * 남이 만든 SVG 를 화면에 미리보기로 그리기 전에 위험한 부분을 걷어낸다.
 * 미리보기는 그림을 그대로 문서에 넣는 방식이라 스크립트가 있으면 실행되기 때문이다.
 */
const stripUnsafe = (raw) => raw
  .replace(/<script\b[\s\S]*?<\/script>\s*/gi, '')
  .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>\s*/gi, '')
  .replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, '')
  .replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, '')
  .replace(/\s(?:xlink:)?href\s*=\s*(["'])\s*javascript:[^"']*\1/gi, '');

/**
 * 배경 SVG 를 화면이 쓸 수 있는 형태로 분석한다.
 * 못 쓰면 error, 쓸 수는 있지만 확인이 필요하면 warnings 를 담아 돌려준다.
 */
const analyzeBg = (raw, name) => {
  const clean = stripUnsafe(raw);
  const bg = { raw: clean, name, warnings: [] };
  try {
    const { canvas, trim } = readCard(clean);
    const slot = parseSlot(sanitizeBg(clean, false));
    Object.assign(bg, { canvas, trim, slotSize: slot.size, sheet: computeSheet(canvas) });

    if (slot.size !== SLOT_SIZE_MM) {
      bg.warnings.push(`QR 자리가 ${slot.size}mm 라 기준(${SLOT_SIZE_MM}mm)과 다릅니다. `
        + 'QR 한 칸이 1mm 로 딱 떨어지지 않으니 실물 스캔 테스트를 꼭 하세요.');
    }
    if (/<text[\s>]/.test(clean)) {
      bg.warnings.push('디자인에 글자가 그대로 들어 있습니다. 인쇄소 PC 에 같은 글꼴이 없으면 '
        + '다른 글꼴로 바뀝니다. 일러스트에서 [문자 → 윤곽선 만들기] 로 글자를 그림으로 바꾼 뒤 '
        + '다시 저장해 주세요.');
    }
    if (trim.bleed === 0) {
      bg.warnings.push('재단 여유분(도련) 표시를 찾지 못해 카드 크기 그대로 인쇄합니다. '
        + '자를 때 흰 테두리가 남을 수 있으니 인쇄소에 확인하세요.');
    }
    if (clean.length > 300 * 1024) {
      bg.warnings.push('디자인 파일이 큽니다. 판 파일이 아주 커질 수 있습니다.');
    }
  } catch (e) {
    bg.error = e.message;
  }
  return bg;
};

/** QR 모듈 비트맵 → 가로 연속 구간을 묶은 path d 문자열 (1모듈 = 1단위) */
const qrPathData = (data, size) => {
  const out = [];
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!data[r * size + c]) { c += 1; continue; }
      let len = 1;
      while (c + len < size && data[r * size + c + len]) len += 1;
      out.push(`M${c} ${r}h${len}v1h-${len}z`);
      c += len;
    }
  }
  return out.join('');
};

/**
 * 버전 고정 → 실패 시 자동 버전으로 내려가는 QR 생성기.
 * 버전을 고정해 두면 URL 이 짧아져도 41칸(1칸 = 1mm)이 유지된다. 반대로 QR 주소를 아주 길게
 * 바꾸면 버전 6에 안 들어갈 수 있는데, 그때만 자동 버전으로 만들고 슬롯 크기에 맞춰 축소한다.
 */
const makeQrFactory = (QRCode) => {
  let version = QR_VERSION;
  return (url) => {
    if (version) {
      try {
        return QRCode.create(url, { errorCorrectionLevel: QR_EC, version });
      } catch {
        version = 0;   // 이후 카드는 곧바로 자동 버전으로
      }
    }
    return QRCode.create(url, { errorCorrectionLevel: QR_EC });
  };
};

/**
 * 정리된 배경을 <svg> 여는 태그와 알맹이로 쪼갠다.
 * 알맹이만 있어야 판 위에 <g transform="translate(...)"> 로 여러 장 앉힐 수 있다.
 * <title> 은 카드마다 반복되면 지저분하므로 떼고, 판/미리보기 쪽에서 새로 붙인다.
 */
const splitBg = (bg) => {
  const open = bg.match(/<svg\b[^>]*>/);
  const close = bg.lastIndexOf('</svg>');
  if (!open || close < 0) throw new Error('카드 배경 SVG 구조를 읽지 못했습니다.');
  const inner = bg.slice(bg.indexOf(open[0]) + open[0].length, close)
    .replace(/<title>[\s\S]*?<\/title>\s*/, '');
  return { openTag: open[0], inner };
};

/** 카드 한 장의 알맹이(<svg> 안쪽) 를 만든다 — 판에도, 미리보기에도 이걸 쓴다 */
const buildCardBody = (inner, slot, url, createQr) => {
  const qr = createQr(url);
  const size = qr.modules.size;
  const scale = slot.size / size;
  const qrGroup =
    `<g transform="translate(${slot.x},${slot.y}) scale(${scale.toFixed(6)})">`
    + `<path d="${qrPathData(qr.modules.data, size)}" fill="#000000"/></g>`;

  const cx = slot.x + slot.size / 2;
  const cy = slot.y + slot.size / 2;
  const badge =
    '<g>'
    + `<rect x="${(cx - BADGE.w / 2).toFixed(2)}" y="${(cy - BADGE.h / 2).toFixed(2)}"`
    + ` width="${BADGE.w}" height="${BADGE.h}" rx="${BADGE.rx}" fill="${BADGE.bg}"/>`
    + `<g transform="translate(${cx.toFixed(2)},${(cy + BADGE.fontSize * 0.35).toFixed(2)})">`
    + `<path d="${BADGE.path}" fill="${BADGE.fill}"/></g></g>`;

  // 자리표시 rect 자리에 QR + 배지를 그대로 끼워 넣는다.
  // ★ 배지를 문서 끝이 아니라 이 자리에 넣어야 슬롯과 같은 그룹에 들어가서
  //   도련용 <g transform="translate(2 2)"> 이동을 똑같이 따라간다.
  //   바로 뒤에 오므로 QR 위에 그려지고, 이 아래 요소들은 QR 영역과 겹치지 않는다.
  // (치환 문자열의 $ 특수패턴 해석을 막으려고 함수형 replace 사용)
  return { body: inner.replace(slot.tag, () => qrGroup + badge), modules: size };
};

/** 카드 한 장짜리 SVG 문서 (화면 미리보기용 — 납품물은 판 SVG 다) */
const wrapCard = (openTag, body) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n${openTag}${body}</svg>`;

/** 카드 여러 장을 격자로 앉힌 인쇄 판 SVG */
const buildSheetSvg = (bodies, sheetNo, sheetCount, issueDate, card, sheet) => {
  const { w, h } = card.canvas;
  const cells = bodies.map((body, i) => {
    const x = sheet.marginX + (i % sheet.cols) * (w + SHEET_GAP);
    const y = sheet.marginY + Math.floor(i / sheet.cols) * (h + SHEET_GAP);
    return `<g transform="translate(${mm(x)},${mm(y)})">${body}</g>`;
  }).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET_W}mm" height="${SHEET_H}mm"`
    + ` viewBox="0 0 ${SHEET_W} ${SHEET_H}">`
    + `<title>cubeQR 테이블 QR 카드 조판 ${sheetNo}/${sheetCount} — 판 ${SHEET_W}×${SHEET_H}mm,`
    + ` 카드 ${w}×${h}mm(재단 후 ${card.trim.w}×${card.trim.h}mm), 간격 ${SHEET_GAP}mm,`
    + ` ${sheet.cols}열×${sheet.rows}행 ${bodies.length}장 — ${issueDate}</title>\n`
    + `${cells}\n</svg>`;
};

const sheetFileName = (no, count) =>
  `sheet-${String(no).padStart(String(count).length < 2 ? 2 : String(count).length, '0')}.svg`;

/* ── 부가 산출물 ── */

const buildIndexCsv = (rows) =>
  '﻿'   // 엑셀에서 바로 열리도록 UTF-8 BOM
  + ['no,code,code_fmt,url,sheet,row,col',
     ...rows.map((r) => `${r.no},${r.code},${r.code_fmt},${r.url},${r.sheet},${r.row},${r.col}`)]
    .join('\r\n')
  + '\r\n';

/* 로컬 시각 ISO 표기 — toISOString() 은 UTC 라 한국 시각과 9시간 어긋난다 */
const localIso = (d) => {
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
       + `T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

const buildBatchJson = (batch, username) => JSON.stringify({
  generated_at: localIso(batch.at),
  issue_date: batch.issueDate,
  count: batch.rows.length,
  base: batch.base,
  format: 'svg (인쇄 판 조판)',
  background: batch.bgName,
  background_has_text: batch.bgHasText,
  card_size_mm: `${batch.card.canvas.w}x${batch.card.canvas.h}`
              + ` (재단 후 ${batch.card.trim.w}x${batch.card.trim.h},`
              + ` 사방 ${batch.card.trim.bleed}mm 도련)`,
  sheet_size_mm: `${SHEET_W}x${SHEET_H}`,
  sheet_gap_mm: SHEET_GAP,
  sheet_gap_basis: '도련 포함 카드 사각형 사이 (재단선끼리는 '
                 + `${SHEET_GAP + batch.card.trim.bleed * 2}mm)`,
  sheet_grid: `${batch.sheet.cols}열 x ${batch.sheet.rows}행 = 판당 ${batch.sheet.perSheet}장`,
  sheet_margin_mm: `좌우 ${mm(batch.sheet.marginX)} / 상하 ${mm(batch.sheet.marginY)}`,
  sheet_count: batch.sheetCount,
  trim_guide: batch.keepTrimGuide,
  ec: QR_EC,
  modules: batch.modules,
  code_spec: `${DAY_LEN}(발행일)+${RAND_LEN}(난수)+1(검증) Crockford Base32`,
  issued_by: username || '',
  issued_from: 'webCC QR 카드 발행 화면',
}, null, 2);

const buildProofHtml = (batch) => {
  const sheets = Array.from({ length: batch.sheetCount }, (_, i) => {
    const n = i + 1;
    const cnt = Math.min(batch.sheet.perSheet, batch.rows.length - i * batch.sheet.perSheet);
    const file = sheetFileName(n, batch.sheetCount);
    return `<figure><img src="${file}" alt="${file}">`
         + `<figcaption>${file} · ${cnt}장</figcaption></figure>`;
  }).join('\n');
  return '<!doctype html><meta charset="utf-8">'
    + `<title>QR 카드 판 검수 — ${batch.issueDate}</title>`
    + '<style>body{font-family:Pretendard,sans-serif;background:#f4f6f9;margin:24px}'
    + 'h1{font-size:18px}p{font-size:13px;color:#475569}main{display:grid;'
    + 'grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:20px}'
    + 'figure{margin:0;background:#fff;padding:10px;border-radius:8px}'
    + 'img{width:100%;display:block;background:#fff}'
    + 'figcaption{font-size:12px;text-align:center;margin-top:8px;color:#475569}'
    + '@media print{body{background:#fff}}</style>'
    + `<h1>사전제작 QR 카드 판 검수 — ${batch.issueDate} · `
    + `${batch.sheetCount}판 ${batch.rows.length}장</h1>`
    + `<p>판 ${SHEET_W}×${SHEET_H}mm · 카드 ${batch.card.canvas.w}×${batch.card.canvas.h}mm`
    + `(재단 후 ${batch.card.trim.w}×${batch.card.trim.h}mm) · 간격 ${SHEET_GAP}mm · `
    + `${batch.sheet.cols}열×${batch.sheet.rows}행 · 배경 ${batch.bgName}</p>`
    + `<main>${sheets}</main>`;
};

/* 미리보기용 — XML 선언 제거 + 물리 크기(mm) 대신 컨테이너에 맞춤 */
const toPreview = (svg) => svg
  .replace(/^<\?xml[^>]*\?>\s*/, '')
  .replace(/(<svg\b[^>]*?)\swidth="[\d.]+mm"\sheight="[\d.]+mm"/,
           (_, head) => `${head} width="100%" height="100%"`);

const COLUMNS = [
  { key: 'no', label: 'No', width: 55, align: 'center' },
  { key: 'code_fmt', label: '카드 코드', width: 145 },
  { key: 'code', label: '저장값(하이픈 없음)', width: 130 },
  { key: 'sheet', label: '판', width: 45, align: 'center', noSum: true },
  { key: 'place', label: '판 위치', width: 75, align: 'center' },
  { key: 'url', label: 'QR URL', width: 300 },
];

const Field = ({ label, children }) => (
  <div style={{ marginBottom: 10 }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: '#374151', marginBottom: 3 }}>{label}</div>
    {children}
  </div>
);

const SummaryRow = ({ label, value, warn }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12 }}>
    <span style={{ color: '#6b7280' }}>{label}</span>
    <span style={{ fontWeight: 700, color: warn ? '#dc2626' : '#111827' }}>{value}</span>
  </div>
);

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const QrCardIssue = ({ user, onClose }) => {
  const [issueDate, setIssueDate] = useState(todayIso);
  const [count, setCount] = useState('100');
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE);
  const [includeProof, setIncludeProof] = useState(true);
  const [keepTrimGuide, setKeepTrimGuide] = useState(false);

  // 배경 디자인 — 기본은 내장 디자인, 매장에서 만든 SVG 로 갈아 끼울 수 있다
  const [bg, setBg] = useState(() => analyzeBg(CARD_BG_RAW, DEFAULT_BG_NAME));
  const bgInputRef = useRef(null);

  const [loading, setLoading] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [batch, setBatch] = useState(null);        // { issueDate, base, dayPart, modules, rows, at }
  const [selectedCode, setSelectedCode] = useState('');

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  // 카드 알맹이는 그리드/엑셀로 넘기지 않고 별도 보관 (장마다 8KB라 그리드가 무거워진다).
  // 판 SVG 는 이 알맹이를 격자로 붙여 다운로드 시점에 만든다.
  const cardsRef = useRef({ openTag: '', bodies: [] });

  const gridRows = useMemo(
    () => (batch?.rows || []).map(({ no, code, code_fmt, url, sheet, row, col }) =>
      ({ no, code, code_fmt, url, sheet, place: `${row}행 ${col}열` })),
    [batch],
  );

  /* 미리보기는 판이 아니라 카드 1장 기준 (디자인 확인용) */
  const previewSvg = useMemo(() => {
    if (!batch) return '';
    const idx = Math.max(0, batch.rows.findIndex((r) => r.code === selectedCode));
    const body = cardsRef.current.bodies[idx];
    return body ? toPreview(wrapCard(cardsRef.current.openTag, body)) : '';
  }, [batch, selectedCode]);

  /* ── 발행 ── */
  const doIssue = useCallback(async () => {
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1) {
      showMsg('발행 장수를 1 이상의 숫자로 입력하세요.', 'warning'); return;
    }
    if (n > MAX_COUNT) {
      showMsg(`한 번에 최대 ${MAX_COUNT.toLocaleString()}장까지 발행할 수 있습니다.\n`
            + '더 필요하면 나눠서 발행하세요.', 'warning');
      return;
    }
    const dayIdx = dayIndexOf(issueDate);
    if (dayIdx < 0 || dayIdx >= MAX_DAY_INDEX) {
      showMsg('발행일은 2026-01-01 이후 날짜여야 합니다.', 'warning'); return;
    }
    const base = (baseUrl || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\/\S+$/.test(base)) {
      showMsg('QR 주소는 http:// 또는 https:// 로 시작해야 합니다.', 'warning'); return;
    }
    if (bg.error) {
      showMsg(`배경 디자인을 쓸 수 없습니다.
${bg.error}`, 'error'); return;
    }

    setLoading(true);
    setProgressMsg('QR 라이브러리 준비 중...');
    try {
      const mod = await import('qrcode');
      const QRCode = mod.default ?? mod;
      const createQr = makeQrFactory(QRCode);
      const clean = sanitizeBg(bg.raw, keepTrimGuide);
      const slot = parseSlot(clean);
      const { openTag, inner } = splitBg(clean);
      // 발행 시점의 배경·격자를 batch 에 박아 둔다 — 발행 뒤 배경을 바꿔도
      // 이미 만든 판이 흐트러지지 않게.
      const card = { canvas: bg.canvas, trim: bg.trim };
      const sheet = bg.sheet;
      const dayPart = b32(dayIdx, DAY_LEN);

      const seen = new Set();
      const rows = [];
      const bodies = [];
      const modulesSeen = new Set();

      while (rows.length < n) {
        const code = makeCode(dayPart);
        if (seen.has(code)) continue;              // 배치 안 중복은 완전 제거
        if (!verifyCode(code)) throw new Error(`코드 자체검증 실패: ${code}`);
        seen.add(code);

        const url = `${base}/q/${code}`;
        const { body, modules } = buildCardBody(inner, slot, url, createQr);
        modulesSeen.add(modules);
        bodies.push(body);
        rows.push({ no: rows.length + 1, code, code_fmt: fmtCode(code), url,
                    ...placeOf(rows.length, sheet) });

        // 화면이 멈추지 않게 50장마다 한 번씩 양보
        if (rows.length % 50 === 0) {
          setProgressMsg(`카드 생성 ${rows.length.toLocaleString()} / ${n.toLocaleString()}`);
          await new Promise((r) => setTimeout(r));
        }
      }

      cardsRef.current = { openTag, bodies };
      const modules = [...modulesSeen][0];
      // 대략적인 ZIP 용량 — 글자를 아웃라인으로 넣어 카드 1장이 30KB 안팎이라 미리 알려준다
      const approxBytes = bodies.reduce((a, b) => a + b.length, 0);
      const sheetCount = Math.ceil(rows.length / sheet.perSheet);
      setBatch({ issueDate, base, dayPart, modules, slotSize: slot.size,
                 keepTrimGuide, sheetCount, approxBytes, card, sheet,
                 bgName: bg.name, bgHasText: /<text[\s>]/.test(bg.raw),
                 rows, at: new Date() });
      setSelectedCode(rows[0].code);

      const lastCnt = rows.length - (sheetCount - 1) * sheet.perSheet;
      const sheetDesc = sheetCount === 1
        ? `${sheetCount}판(${lastCnt}장)`
        : `${sheetCount}판(${sheet.perSheet}장 × ${sheetCount - 1} + ${lastCnt}장)`;
      if (modules !== EXPECT_MODULES) {
        showMsg(`카드 ${rows.length.toLocaleString()}장 · ${sheetDesc}을 만들었습니다.\n`
              + `다만 QR이 ${modules}칸으로 나와 기준(${EXPECT_MODULES}칸)과 다릅니다. `
              + 'QR 주소 길이가 바뀐 것 같습니다. 인쇄 전에 실물 스캔 테스트를 꼭 하세요.', 'warning');
      } else {
        showMsg(`카드 ${rows.length.toLocaleString()}장 · ${sheetDesc}을 만들었습니다.\n`
              + '[ZIP 다운로드]로 내려받으세요.', 'success');
      }
    } catch (e) {
      console.error('QR 카드 발행 실패:', e);
      showMsg(`발행 오류: ${e.message || e}`, 'error');
    } finally {
      setLoading(false);
      setProgressMsg('');
    }
  }, [count, issueDate, baseUrl, keepTrimGuide, bg]);

  /* ── ZIP 다운로드 (인쇄소 납품물) ── */
  const doDownloadZip = useCallback(() => {
    if (!batch) { showMsg('먼저 [발행]을 눌러 카드를 만드세요.', 'warning'); return; }
    setLoading(true);
    setProgressMsg('ZIP 묶는 중...');
    // 상태 변화가 화면에 반영된 뒤 무거운 작업을 시작한다
    setTimeout(() => {
      try {
        const dir = `cards-${batch.issueDate}`;
        const { bodies } = cardsRef.current;
        // 판 단위로 잘라 조판 (낱장 SVG 는 넣지 않는다 — 인쇄소는 판만 쓴다)
        const files = Array.from({ length: batch.sheetCount }, (_, i) => ({
          name: `${dir}/${sheetFileName(i + 1, batch.sheetCount)}`,
          data: buildSheetSvg(
            bodies.slice(i * batch.sheet.perSheet, (i + 1) * batch.sheet.perSheet),
            i + 1, batch.sheetCount, batch.issueDate, batch.card, batch.sheet),
        }));
        files.push({ name: `${dir}/index.csv`, data: buildIndexCsv(batch.rows) });
        files.push({ name: `${dir}/batch.json`, data: buildBatchJson(batch, user?.username) });
        if (includeProof) files.push({ name: `${dir}/_proof.html`, data: buildProofHtml(batch) });

        downloadBlob(createZip(files, batch.at), `${dir}.zip`);
      } catch (e) {
        console.error('ZIP 생성 실패:', e);
        showMsg(`ZIP 생성 오류: ${e.message || e}`, 'error');
      } finally {
        setLoading(false);
        setProgressMsg('');
      }
    }, 0);
  }, [batch, includeProof, user]);

  /* ── 코드 목록만 CSV 로 ── */
  const doDownloadCsv = useCallback(() => {
    if (!batch) { showMsg('먼저 [발행]을 눌러 카드를 만드세요.', 'warning'); return; }
    downloadBlob(new Blob([buildIndexCsv(batch.rows)], { type: 'text/csv;charset=utf-8' }),
                 `cards-${batch.issueDate}-index.csv`);
  }, [batch]);

  const handleRowClick = useCallback((row) => setSelectedCode(row?.code || ''), []);

  const modulesOk = batch && batch.modules === EXPECT_MODULES;
  const isDefaultBg = bg.name === DEFAULT_BG_NAME;

  /* 미리보기 비율·도련은 발행한 배치 기준(없으면 지금 고른 배경) */
  const previewRatio = useMemo(() => {
    const c = batch?.card || bg;
    return { w: c.canvas?.w || 1, h: c.canvas?.h || 1, bleed: c.trim?.bleed ?? 0 };
  }, [batch, bg]);

  /* 입력한 장수가 몇 판이 되는지 미리 알려준다 (판당 장수가 딱 안 떨어질 때가 많다) */
  const plannedSheets = useMemo(() => {
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || n > MAX_COUNT || !bg.sheet) return '';
    const per = bg.sheet.perSheet;
    const s = Math.ceil(n / per);
    const last = n - (s - 1) * per;
    return last === per
      ? `→ ${s}판 (판당 ${per}장 꽉 참)`
      : `→ ${s}판 (마지막 판 ${last}장, ${per - last}칸 빔)`;
  }, [count, bg]);

  /* ── 배경 디자인 파일 고르기 ── */
  const handlePickBg = useCallback(async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';                     // 같은 파일을 다시 골라도 반응하도록
    if (!file) return;
    if (!/\.svg$/i.test(file.name)) {
      showMsg('SVG 파일만 쓸 수 있습니다. 일러스트에서 [다른 이름으로 저장 → SVG] 하세요.', 'warning');
      return;
    }
    if (file.size > MAX_BG_BYTES) {
      showMsg(`디자인 파일이 너무 큽니다 (${(file.size / 1024 / 1024).toFixed(1)}MB).\n`
            + `${MAX_BG_BYTES / 1024 / 1024}MB 이하로 줄여 주세요.`, 'warning');
      return;
    }
    try {
      const next = analyzeBg(await file.text(), file.name);
      setBg(next);
      if (next.error) {
        showMsg(`이 디자인은 쓸 수 없습니다.\n${next.error}`, 'error');
      } else if (next.warnings.length) {
        showMsg(`배경을 "${file.name}" 로 바꿨습니다.\n\n확인할 점:\n`
              + next.warnings.map((w) => `· ${w}`).join('\n'), 'warning');
      } else {
        showMsg(`배경을 "${file.name}" 로 바꿨습니다.`, 'success');
      }
    } catch (err) {
      console.error('배경 SVG 읽기 실패:', err);
      showMsg(`디자인 파일을 읽지 못했습니다: ${err.message || err}`, 'error');
    }
  }, []);

  const resetBg = useCallback(() => {
    setBg(analyzeBg(CARD_BG_RAW, DEFAULT_BG_NAME));
    showMsg('기본 디자인으로 되돌렸습니다.', 'success');
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* 상단 툴바 (브랜드/매장 없음 — 카드는 매장을 모르는 채 발행한다) */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '6px 10px', borderBottom: '1px solid #e5e7eb', background: '#f8f9fb', flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            fontSize: 10, fontWeight: 700, color: '#7c3aed', background: '#ede9fe',
            padding: '2px 8px', borderRadius: 10,
          }}>CC 전용</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>QR 카드 발행</span>

          <span className="filter-label" style={{ marginLeft: 8 }}>발행일</span>
          <SingleDatePicker value={issueDate} onChange={setIssueDate} />

          <span className="filter-label" style={{ marginLeft: 4 }}>장수</span>
          <input
            type="number" min={1} max={MAX_COUNT}
            value={count} onChange={(e) => setCount(e.target.value)}
            style={{ ...INPUT_STYLE, width: 70, textAlign: 'right' }}
          />
          <span style={{ fontSize: 11, color: '#9ca3af' }}>장 (최대 {MAX_COUNT.toLocaleString()})</span>
          <span style={{ fontSize: 11, color: '#6b7280', marginLeft: 2 }}>{plannedSheets}</span>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={doIssue} className="toolbar-btn search">발행</button>
          <button type="button" onClick={doDownloadZip}
                  className={`toolbar-btn${batch ? '' : ' disabled'}`}>ZIP 다운로드</button>
          <button type="button" onClick={doDownloadCsv}
                  className={`toolbar-btn${batch ? '' : ' disabled'}`}>코드 CSV</button>
          <button type="button" onClick={onClose} className="toolbar-btn close">닫기</button>
        </div>
      </div>

      {/* 본문: 좌측 코드 목록 + 우측 발행 조건/미리보기 */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={COLUMNS}
            data={gridRows}
            onRowClick={handleRowClick}
            excelName="QR카드발행"
            emptyMessage="[발행] 버튼을 눌러 카드를 만드세요."
            showFooter={false}
          />
        </div>

        <div style={{
          width: 340, flexShrink: 0, overflow: 'auto', padding: '10px 14px',
          background: '#fff', borderLeft: '1px solid #e5e7eb',
        }}>
          <Field label="QR 주소 (카드에 들어가는 링크의 앞부분)">
            <ClearableInput
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              onClear={() => setBaseUrl(DEFAULT_BASE)}
              placeholder={DEFAULT_BASE}
              className="placeholder-faint"
              style={{ ...INPUT_STYLE, width: '100%' }}
            />
            <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3, wordBreak: 'break-all' }}>
              실제 링크: {(baseUrl || '').trim().replace(/\/+$/, '')}/q/{'{카드코드}'}
            </div>
          </Field>

          <Field label="카드 배경 디자인">
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="toolbar-btn" style={{ flex: 1 }}
                      onClick={() => bgInputRef.current?.click()}>SVG 파일 선택</button>
              <button type="button" className={`toolbar-btn${isDefaultBg ? ' disabled' : ''}`}
                      onClick={resetBg}>기본으로</button>
            </div>
            <input ref={bgInputRef} type="file" accept=".svg,image/svg+xml"
                   onChange={handlePickBg} style={{ display: 'none' }} />
            <div style={{
              marginTop: 5, fontSize: 11, lineHeight: 1.5,
              color: bg.error ? '#dc2626' : '#4b5563', wordBreak: 'break-all',
            }}>
              현재: <b>{bg.name}</b>
              {bg.error && <div style={{ marginTop: 2 }}>⛔ {bg.error}</div>}
              {bg.warnings?.map((w) => (
                <div key={w} style={{ marginTop: 2, color: '#b45309' }}>⚠ {w}</div>
              ))}
            </div>
            <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 5, lineHeight: 1.5 }}>
              매장에서 디자인한 SVG 를 쓸 수 있습니다. QR 은 이 화면이 만들어 얹으므로
              디자인에는 <b>QR 이 들어갈 빈 정사각형</b>만 두면 됩니다.
              그 사각형에 이름(ID)을 <code>qr-slot</code> 으로 지정하거나
              {` ${SLOT_SIZE_MM}×${SLOT_SIZE_MM}mm`} 크기로 만들어 주세요.
              글자는 미리 <b>윤곽선(아웃라인)</b>으로 바꿔야 인쇄소에서 글꼴이 안 깨집니다.
              고른 파일은 서버에 저장되지 않습니다.
            </div>
          </Field>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginBottom: 6, cursor: 'pointer' }}>
            <input type="checkbox" checked={includeProof} onChange={(e) => setIncludeProof(e.target.checked)} />
            검수용 미리보기 페이지(_proof.html) 포함
          </label>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 12, marginBottom: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={keepTrimGuide} style={{ marginTop: 2 }}
                   onChange={(e) => setKeepTrimGuide(e.target.checked)} />
            <span>
              재단선 점선 표시
              <span style={{ display: 'block', color: '#9ca3af', fontSize: 11, lineHeight: 1.4 }}>
                자를 위치를 점선으로 그려 넣습니다. 재단 오차로 카드에 점선이 남을 수 있어
                기본은 꺼둡니다. 인쇄소가 요청하면 켜세요.
              </span>
            </span>
          </label>

          <div style={{
            border: '1px solid #e5e7eb', borderRadius: 6, padding: '8px 10px',
            background: '#f9fafb', marginBottom: 12,
          }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#374151', marginBottom: 4 }}>판 규격</div>
            <SummaryRow label="판 크기" value={`${SHEET_W}×${SHEET_H}mm`} />
            {bg.sheet ? (
              <>
                <SummaryRow label="카드 배치"
                            value={`${bg.sheet.cols}열 × ${bg.sheet.rows}행 = ${bg.sheet.perSheet}장`} />
                <SummaryRow label="카드 크기"
                            value={`${bg.canvas.w}×${bg.canvas.h}mm`} />
                <SummaryRow label="재단 후"
                            value={`${bg.trim.w}×${bg.trim.h}mm (도련 ${bg.trim.bleed}mm)`} />
                <SummaryRow label="QR 자리"
                            value={`${bg.slotSize}×${bg.slotSize}mm`}
                            warn={bg.slotSize !== SLOT_SIZE_MM} />
                <SummaryRow label="카드 간격"
                            value={`${SHEET_GAP}mm (재단선끼리 ${SHEET_GAP + bg.trim.bleed * 2}mm)`} />
                <SummaryRow label="판 여백"
                            value={`좌우 ${mm(bg.sheet.marginX)} / 상하 ${mm(bg.sheet.marginY)}mm`} />
              </>
            ) : (
              <div style={{ fontSize: 12, color: '#dc2626', marginTop: 4 }}>
                배경 디자인을 읽지 못해 판 규격을 계산할 수 없습니다.
              </div>
            )}

            <div style={{ fontSize: 11, fontWeight: 700, color: '#374151', margin: '8px 0 4px' }}>발행 결과</div>
            {batch ? (
              <>
                <SummaryRow label="발행일" value={batch.issueDate} />
                <SummaryRow label="코드 앞 3자" value={batch.dayPart} />
                <SummaryRow label="장수"
                            value={`${batch.rows.length.toLocaleString()}장 · ${batch.sheetCount}판`} />
                <SummaryRow label="QR 격자" value={`${batch.modules}칸`} warn={!modulesOk} />
                <SummaryRow label="한 칸 크기"
                            value={`${(batch.slotSize / batch.modules).toFixed(4)}mm`} warn={!modulesOk} />
                <SummaryRow label="ZIP 크기(대략)"
                            value={`${(batch.approxBytes / 1024 / 1024).toFixed(1)}MB`} />
              </>
            ) : (
              <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>아직 발행하지 않았습니다.</div>
            )}
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: '#374151', marginBottom: 4 }}>
            카드 미리보기 {batch && `(${fmtCode(selectedCode || batch.rows[0].code)})`}
          </div>
          <div style={{
            border: '1px solid #e5e7eb', borderRadius: 6, background: '#f3f4f6',
            padding: 10, display: 'flex', justifyContent: 'center',
          }}>
            {previewSvg ? (
              // 배경은 stripUnsafe 로 스크립트·이벤트 속성을 걷어낸 뒤 쓰고, 나머지는
              // 이 화면이 만든 문자열이다. 인라인으로 넣어야 실물과 같은 모양으로 보인다.
              <div style={{ width: 190, aspectRatio: `${previewRatio.w} / ${previewRatio.h}` }}
                   dangerouslySetInnerHTML={{ __html: previewSvg }} />
            ) : (
              <div style={{ fontSize: 12, color: '#9ca3af', padding: '40px 0' }}>
                발행하면 카드가 여기 표시됩니다
              </div>
            )}
          </div>
          <div style={{ fontSize: 11, color: '#6b7280', marginTop: 6, lineHeight: 1.5 }}>
            미리보기는 카드 1장 기준이고, 도련(재단 여유분)까지 포함한 크기라 실제 카드보다
            사방으로 {previewRatio.bleed}mm씩 큽니다.
            <b> 인쇄소 납품물은 ZIP 안의 판 SVG(sheet-01.svg …)</b>이고 낱장 파일은 넣지 않습니다.
            발주 전에 이 화면이나 검수 페이지의 카드를 휴대폰으로 직접 스캔해 보세요.
          </div>
        </div>
      </div>

      <LoadingOverlay show={loading} message={progressMsg || '처리 중...'} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default QrCardIssue;
