/**
 * ShopCfgPrintFormPanel - 매장 POS 설정 › 출력물 양식 (print_form)
 *
 * CubeStation PrintFormSetting.jsx 의 화면 구성을 옮겼다.
 *   상단  : [출력물][마감지] 탭 + 양식 종류 버튼 (영수증·계산서·주문서 …)
 *   출력물: 항목 카드(드래그 순서) | 속성 | 실시간 미리보기 3패널
 *   마감지: 표
 *
 * 행 데이터는 부모(ShopCfgCret)가 단독 소유한다. 여기서는 고친 결과를 onRowsChange 로 돌려준다.
 *
 * CubeStation 과 다른 점
 *   - 테스트 출력 없음 (매장 프린터로 직접 보내는 기능)
 *   - 포맷(CUBE기본/G스타일) 일괄 교체 없음 → [가져오기]의 표준 템플릿으로 대신한다
 *   - 시스템 항목(음수 번호) 이름은 매장 로컬 공통코드(common PRINT_FORM_DTL)에만 있다.
 *     여기서는 항목명과 번호로 보여준다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import ToggleSwitch from './ToggleSwitch';
import { INPUT_STYLE } from './ClearableInput';
import { patchChanged } from './ShopCfgOptRows';
import './ToggleSwitch.css';
import './ShopCfgPrintFormPanel.css';

/* 입력·드롭다운은 공용 INPUT_STYLE — 폭·정렬만 덧붙인다 */
const PROP_INPUT = { ...INPUT_STYLE, flex: 1, minWidth: 0 };
const NUM_INPUT = { ...INPUT_STYLE, width: 56, textAlign: 'center' };
const PW_INPUT = { ...INPUT_STYLE, height: 22, width: 46, textAlign: 'center' };

/* ── 양식 종류 ── */
const FORM_TYPES = [
  { group: '기본', items: [
    { id: 'B2', label: '영수증' }, { id: 'S', label: '계산서' },
    { id: 'O', label: '주문서' }, { id: 'SUB_CS', label: '고객정보' },
    { id: 'BM', label: '상품정보' }, { id: 'D', label: '카드전표' },
    { id: 'R', label: '현금영수증' },
  ] },
  { group: '부가', items: [
    { id: 'BR', label: '현금영수증(內)' }, { id: 'BD', label: '카드승인(內)' },
    { id: 'BE', label: '이벤트(상품)' }, { id: 'BF', label: '이벤트(금액)' },
  ] },
];

/* 치환 옵션 (prtf_opt_st) */
const OPT_OPTIONS = [
  { value: '', label: '(없음)' },
  { value: 'REPEAT', label: '선긋기(반복)' },
  { value: 'SHOP_NM', label: '매장명칭' }, { value: 'SHOP_ONR_NM', label: '대표자명' },
  { value: 'SHOP_KEY_TEL', label: '전화번호' }, { value: 'SHOP_ADS_INFO', label: '주소' },
  { value: 'SHOP_BCDT', label: '업종' }, { value: 'SHOP_BCTR', label: '업태' },
  { value: 'BIZ_NO', label: '사업자번호' }, { value: 'POS_ID', label: '포스명칭' },
  { value: 'PPRT_NM', label: '프린터명' },
];

const YN_OPTIONS = [{ value: 'Y', label: 'Y' }, { value: 'N', label: 'N' }];

/* 마감지 표 (PB d_print_form_mng_stt visible=1 기준) */
const STT_COLUMNS = [
  { key: 'sort_no', label: '순서', width: 60, type: 'num', editable: true, noSum: true },
  { key: 'prtf_nm', label: '마감 출력 형태', width: 300, editable: true },
  { key: 'live_yn', label: '사용', width: 55, type: 'select', editable: true, options: YN_OPTIONS },
  { key: 'prtf_nl_yn', label: '커팅', width: 55, type: 'select', editable: true, options: YN_OPTIONS },
  { key: 'memo', label: '메모', width: 250, editable: true },
];

/* 금액 우측정렬 대상 (B2 uo_prt_sheet.sru 기준) */
const AMT_NOS = new Set([
  -402, -403, -404, -405, -406, -407, -408, -409, -411, -412, -413, -414, -421, -422,
]);

const ALN_OPTIONS = [
  { value: 'L', label: '왼쪽' }, { value: 'C', label: '가운데' }, { value: 'R', label: '오른쪽' },
];

/* 확대 — 컬럼은 3개(dbl/wdt/hgt)지만 하나만 'Y' 인 상호 배타 값이다 */
const ZOOM_OPTIONS = [
  { value: '', label: '없음' }, { value: 'DBL', label: '2배' },
  { value: 'WDT', label: '가로' }, { value: 'HGT', label: '세로' },
];

/* 고객정보(SUB_CS) 전화번호(-5) / 고객명(-2) 마스킹 (prtf_sct_st) */
const SCT_OPTIONS = [
  { value: '', label: '표시 (마스킹 없음)' },
  { value: '1', label: '뒷자리 4자리 숨김' },
  { value: '2', label: '중간 4자리 숨김' },
];
const SCT_NAME_OPTIONS = [
  { value: '', label: '표시 (마스킹 없음)' },
  { value: '2', label: '2번째 글자 숨김' },
];

/* 값이 비어 있을 때 매장 프로그램이 쓰는 값 (CubeStation fetch_print_form_list 의 IFNULL) */
const DFLT = {
  prtf_dbl_yn: 'N', prtf_wdt_yn: 'N', prtf_hgt_yn: 'N', prtf_spc_cp: 0, prtf_opt_st: '',
  prtf_nl_yn: 'Y', prtf_nl_cnt: 1, prtf_shop_yn: 'Y', prtf_pkg_yn: 'Y', prtf_dlr_yn: 'Y',
  prtf_avb_cp: 0, prtf_aln_st: 'L', prtf_line_u_yn: 'N', prtf_sct_st: '', live_yn: 'Y', sort_no: 0,
};
const fv = (r, k) => r[k] ?? DFLT[k];

/* 표시폭 — 한글/CJK 2칸, 나머지 1칸 (PB lena() 동일) */
function strWidth(s) {
  let w = 0;
  for (let i = 0; i < s.length; i++) w += s.charCodeAt(i) > 0x7F ? 2 : 1;
  return w;
}
function strCut(s, maxW) {
  let w = 0;
  for (let i = 0; i < s.length; i++) {
    w += s.charCodeAt(i) > 0x7F ? 2 : 1;
    if (w > maxW) return s.substring(0, i);
  }
  return s;
}

/* 전화번호 마스킹 — 실제 출력(kiosk_db._phone_mask)과 같은 규칙 */
function maskPhone(tel, sctSt) {
  if (!tel) return tel;
  const d = tel.replace(/-/g, '');
  if (d.length <= 6) return tel;
  let parts = d.slice(0, 2) === '02'
    ? [d.slice(0, 2), d.slice(2, -4), d.slice(-4)]
    : [d.slice(0, 3), d.slice(3, -4), d.slice(-4)];
  parts = parts.filter(p => p);
  if (sctSt === '1') parts[parts.length - 1] = '****';
  else if (sctSt === '2' || sctSt === '3') {
    if (parts.length >= 3) parts[1] = '****';
    else parts[parts.length - 1] = '****';
  }
  return parts.join('-');
}
function maskName(name, sctSt) {
  if (!name || sctSt !== '2' || name.length < 2) return name;
  return name[0] + '*' + name.slice(2);
}

function getZoom(row) {
  if (row.prtf_dbl_yn === 'Y') return 'DBL';
  if (row.prtf_wdt_yn === 'Y') return 'WDT';
  if (row.prtf_hgt_yn === 'Y') return 'HGT';
  return '';
}

/* 미리보기 샘플값 — 양식별 (번호 대역이 양식끼리 겹친다). CubeStation 과 같은 값 */
const SYS_PREVIEW_MAP = {
  B2: {
    '-101': '2024-11-30', '-102': '2024/11/30 14:25:00', '-103': '2024/11/30 14:30:00',
    '-104': '매장', '-105': '000001', '-106': '홍길동', '-107': 'T-01',
    '-108': '홍길동', '-109': '2', '-111': '', '-112': '', '-113': '001',
    '-401': ' 아메리카노    2  8,000\n 카페라떼      1  5,500',
    '-402': '13,500', '-403': '0', '-404': '0', '-405': '0', '-406': '13,500',
    '-407': '12,273', '-408': '1,227', '-409': '0',
    '-411': '0', '-412': '0', '-413': '0', '-414': '13,500',
    '-415': '', '-416': '', '-417': '신용카드  13,500',
    '-418': '승인번호:12345678\n카드번호:1234-56**-****-7890',
    '-419': '현금영수증 승인\n승인번호:87654321',
    '-421': '15,000', '-422': '1,500', '-425': '001002411300001',
    '-427': '감사합니다.', '-431': '', '-434': '** 반 품 **',
  },
  S: {
    '-201': '2024-11-30', '-202': '2024/11/30 14:25:00', '-203': '000001',
    '-204': '홍길동', '-205': 'T-01', '-206': '001', '-207': '0', '-208': '2',
    '-209': '2024-11-30 15:20:30', '-211': '', '-213': '13,500', '-214': '13,500',
    '-215': '12,273', '-216': '1,227', '-217': '0', '-218': '13,500',
    '-219': '0', '-220': '0', '-221': '13,500', '-222': '할인:0', '-225': '',
    '-300': '신용카드 13,500',
    '-333': '------------------------------------------\n   상   품   명         수량          금액\n------------------------------------------\n1  아메리카노            2         8,000\n2  카페라떼              1         5,500',
  },
  O: {
    '-1': '2024-11-30', '-2': '14:30', '-3': '001', '-4': 'T-01', '-5': '2', '-6': '홍길동',
    '-8': ' 아메리카노  2\n 카페라떼    1',
    '-9': '옵션1', '-10': '옵션2', '-11': '메모내용',
    '-13': '본점', '-14': '001', '-15': '', '-16': '1', '-17': '신규',
    '-18': ' 아메리카노  x2  8,000', '-19': ' 카페라떼    x1  5,500',
    '-21': '홍길동', '-23': 'T-01', '-24': '', '-25': '주방프린터',
    '-26': '신용카드 13,500', '-27': 'POS-01', '-29': '홍길동', '-30': '음료',
    '-31': '001',
  },
  BD: {
    '-1': '', '-2': '1234-56**-****-7890', '-4': '27', '-5': '12', '-6': '일시불',
    '-7': '12,273', '-8': '1,227', '-9': '0', '-10': '13,500', '-11': '삼성카드',
    '-12': '삼성카드', '-13': '2024-11-30 14:30:00', '-14': '12345678', '-15': '',
    '-16': '정상승인', '-17': '', '-18': '', '-19': '', '-20': '1234567890',
  },
  SUB_CS: {
    '-1': '', '-2': '홍길동', '-3': '1234-5678-****', '-4': '서울시 마포구 합정동',
    '-5': '010-1234-5678', '-6': '15', '-7': '', '-9': 'CS0001', '-10': '0',
    '-11': '단골고객', '-12': '알레르기 주의', '-13': 'VIP회원', '-14': '0', '-15': '0',
  },
  BM: {
    '-203': '  1', '-204': '아메리카노', '-205': '  2', '-206': '  4,000',
    '-207': '     8,000', '-208': '', '-302': '     8,000',
  },
  R: {
    '-1': '', '-2': '', '-3': '13,500', '-4': '12,273', '-5': '1,227',
    '-6': '2024-11-30 14:30:00', '-7': '87654321', '-8': '', '-9': '', '-10': '',
    '-12': '010-****-1234', '-19': '',
  },
  BR: {
    '-1': '', '-2': '', '-3': '13,500', '-4': '12,273', '-5': '1,227',
    '-6': '2024-11-30 14:30:00', '-7': '87654321', '-8': '', '-9': '', '-10': '',
    '-12': '010-****-1234', '-19': '',
  },
};

/* 항목 표시 이름 */
function itemName(row) {
  const no = Number(row.prtf_no);
  const nm = String(row.prtf_nm || '').trim();
  const opt = row.prtf_opt_st || '';
  if (no < 0) return nm || `시스템 항목 ${no}`;
  if (opt === 'REPEAT') return nm ? `${nm} 반복` : '선긋기';
  if (opt) return OPT_OPTIONS.find(o => o.value === opt)?.label || opt;
  return nm || '(빈 항목)';
}

/* 저장 순서 — CubeStation 조회 ORDER BY SORT_NO, PRTF_NM, PRTF_NO 와 같다 */
function cmpRow(a, b) {
  return (Number(fv(a, 'sort_no')) || 0) - (Number(fv(b, 'sort_no')) || 0)
    || String(a.prtf_nm || '').localeCompare(String(b.prtf_nm || ''))
    || Number(a.prtf_no) - Number(b.prtf_no);
}

export default function ShopCfgPrintFormPanel({ rows, shopRows, refs, onRowsChange, uidRef, setConfirmDlg }) {
  const [activeTab, setActiveTab] = useState(0);        // 0 출력물 / 1 마감지
  const [prtfId, setPrtfId] = useState('B2');
  const [selUid, setSelUid] = useState(null);
  const [paperWidth, setPaperWidth] = useState(42);
  const dragFrom = useRef(null);
  const listRef = useRef(null);

  const shopInfo = refs?.shop_info || {};
  const curId = activeTab === 0 ? prtfId : 'STT';

  const formRows = useMemo(
    () => rows.filter(r => r.prtf_id === curId).sort(cmpRow), [rows, curId]);
  const formRef = useRef(formRows);
  formRef.current = formRows;

  const selectedRow = formRows.find(r => r._uid === selUid) || null;

  /* 양식이 바뀌면 첫 항목을 고른다. 마감지 표는 고르지 않은 채로 둔다
     (표에 선택 표시가 없는데 [삭제]가 첫 줄을 지우는 일을 막는다). */
  useEffect(() => {
    if (formRows.some(r => r._uid === selUid)) return;
    const next = activeTab === 0 && formRows.length ? formRows[0]._uid : null;
    if (next !== selUid) setSelUid(next);
  }, [formRows, selUid, activeTab]);

  /* 고른 항목이 목록에서 보이게 (미리보기 클릭 등) */
  useEffect(() => {
    const list = listRef.current;
    if (activeTab !== 0 || selUid == null || !list) return;
    const el = list.querySelector(`[data-uid="${selUid}"]`);
    if (!el) return;
    const lr = list.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.top < lr.top) list.scrollTop -= (lr.top - er.top);
    else if (er.bottom > lr.bottom) list.scrollTop += (er.bottom - lr.bottom);
  }, [selUid, activeTab]);

  /* 양식별 건수 — 버튼에 표시 */
  const countById = useMemo(() => {
    const m = {};
    rows.forEach(r => { m[r.prtf_id] = (m[r.prtf_id] || 0) + 1; });
    return m;
  }, [rows]);

  const patchRow = useCallback((uid, patch) => {
    onRowsChange(prev => prev.map(r => (r._uid === uid ? patchChanged(r, patch) : r)));
  }, [onRowsChange]);

  const updateProp = (key, value) => { if (selectedRow) patchRow(selectedRow._uid, { [key]: value }); };

  const updateZoom = (zoom) => {
    if (!selectedRow) return;
    const next = {
      prtf_dbl_yn: zoom === 'DBL' ? 'Y' : 'N',
      prtf_wdt_yn: zoom === 'WDT' ? 'Y' : 'N',
      prtf_hgt_yn: zoom === 'HGT' ? 'Y' : 'N',
    };
    if (Object.keys(next).every(k => next[k] === fv(selectedRow, k))) return;
    patchRow(selectedRow._uid, next);
  };

  /* 텍스트 항목 번호 — 같은 양식의 양수 최대값 + 1 (CubeStation save_print_form 채번과 같다) */
  const nextTextNo = useCallback((id) => {
    let max = 0;
    rows.forEach(r => { if (r.prtf_id === id && Number(r.prtf_no) > max) max = Number(r.prtf_no); });
    return max + 1;
  }, [rows]);

  /* 기능(시스템 항목) 선택지 — 이 매장이 쓰는 번호만 안다. 다른 항목이 쓰는 번호는 뺀다. */
  const sysNoOptions = useMemo(() => {
    const known = new Map();
    [...(shopRows || []), ...rows].forEach(r => {
      const no = Number(r.prtf_no);
      if (r.prtf_id !== curId || !(no < 0)) return;
      const nm = String(r.prtf_nm || '').trim();
      if (!known.has(no) || (!known.get(no) && nm)) known.set(no, nm);
    });
    const used = new Set(formRows.filter(r => r._uid !== selUid && Number(r.prtf_no) < 0)
      .map(r => Number(r.prtf_no)));
    const list = [...known.entries()]
      .filter(([no]) => !used.has(no))
      .sort((a, b) => b[0] - a[0])
      .map(([no, nm]) => ({ value: no, label: `${nm || '시스템 항목'} (${no})` }));
    return [{ value: 0, label: '(텍스트 직접입력)' }, ...list];
  }, [shopRows, rows, curId, formRows, selUid]);

  const changeFunc = (no) => {
    if (!selectedRow) return;
    if (no === 0) {
      if (Number(selectedRow.prtf_no) > 0) return;
      updateProp('prtf_no', nextTextNo(curId));
    } else {
      updateProp('prtf_no', no);
    }
  };

  /* ── 항목 추가·삭제 ── */
  const doAdd = () => {
    const maxSort = formRows.reduce((m, r) => Math.max(m, Number(fv(r, 'sort_no')) || 0), 0);
    const row = {
      _uid: ++uidRef.current, _new: true, _dirty: true,
      prtf_id: curId, prtf_no: nextTextNo(curId), prtf_nm: '',
      prtf_dbl_yn: 'N', prtf_wdt_yn: 'N', prtf_hgt_yn: 'N',
      prtf_spc_cp: 0, prtf_opt_st: '', prtf_nl_yn: 'Y', prtf_nl_cnt: 1,
      prtf_shop_yn: 'Y', prtf_pkg_yn: 'Y', prtf_dlr_yn: 'Y',
      prtf_aln_st: 'L', prtf_line_u_yn: 'N', live_yn: 'Y',
      sort_no: maxSort + 10,
    };
    onRowsChange(prev => [...prev, row]);
    setSelUid(row._uid);
  };

  const doDelete = () => {
    if (!selectedRow) return;
    const remove = () => onRowsChange(prev => prev.filter(r => r._uid !== selectedRow._uid));
    if (selectedRow._new) { remove(); return; }
    setConfirmDlg({
      show: true, type: 'error',
      message: `"${itemName(selectedRow)}" 항목을 삭제할까요?\n저장·배포해야 매장에 반영됩니다.`,
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); remove(); },
    });
  };

  /* ── 순서 — 보이는 순서대로 10 단위로 다시 매긴다 ── */
  const applyOrder = useCallback((ordered) => {
    const sortMap = new Map(ordered.map((r, i) => [r._uid, (i + 1) * 10]));
    onRowsChange(prev => prev.map(r => {
      const s = sortMap.get(r._uid);
      if (s === undefined || Number(r.sort_no) === s) return r;
      return { ...r, sort_no: s, _dirty: true };
    }));
  }, [onRowsChange]);

  const moveRow = (dir) => {
    const list = formRef.current;
    const idx = list.findIndex(r => r._uid === selUid);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= list.length) return;
    const next = [...list];
    [next[idx], next[to]] = [next[to], next[idx]];
    applyOrder(next);
  };

  const handleDrop = (e, toIdx) => {
    e.preventDefault();
    const fromIdx = dragFrom.current;
    dragFrom.current = null;
    if (fromIdx === null || fromIdx === toIdx) return;
    const next = [...formRef.current];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    applyOrder(next);
  };

  const toggleLive = (row) => patchRow(row._uid, { live_yn: fv(row, 'live_yn') === 'Y' ? 'N' : 'Y' });

  /* ── 마감지 표 편집 ── */
  const handleSttCellChange = useCallback((idx, key, value) => {
    const target = formRef.current[idx];
    if (!target || target[key] === value) return;
    patchRow(target._uid, { [key]: value });
  }, [patchRow]);

  /* ── 미리보기 (줄바꿈=N 이면 다음 항목과 같은 줄) — CubeStation previewLines 와 같은 규칙 ── */
  const previewLines = useMemo(() => {
    if (activeTab !== 0) return [];
    const sysPreview = SYS_PREVIEW_MAP[prtfId] || SYS_PREVIEW_MAP.B2;
    const lines = [];
    let pendingSegs = [];
    let pendingUids = [];
    let pendingAln = 'L';
    let pendingWide = false;
    let pendingTall = false;

    /* 줄바꿈=N 병합 — 정렬 'R' 조각이 섞이면 좌측 + 공백 + 우측으로 양끝 정렬.
       실제 프린터 정렬 코드가 줄 단위라 줄 일부만 오른쪽으로 보낼 수 없다. */
    const composeSegs = (segs, isWide) => {
      const joined = segs.map(s => s.text).join('');
      const right = segs.filter(s => s.aln === 'R').map(s => s.text).join('');
      if (!right || joined.includes('\n')) return { text: joined, aln: pendingAln };
      const left = segs.filter(s => s.aln !== 'R').map(s => s.text).join('');
      const effW = isWide ? Math.floor(paperWidth / 2) : paperWidth;
      const pad = Math.max(0, effW - strWidth(left) - strWidth(right));
      return { text: left + ' '.repeat(pad) + right, aln: 'L' };
    };

    const pushWrapped = (sl, aln, isWide, isTall, uids) => {
      if (strWidth(sl) > paperWidth) {
        let wrapped = '';
        let lineW = 0;
        for (let ci = 0; ci < sl.length; ci++) {
          const ch = sl[ci];
          const cw = ch.charCodeAt(0) > 0x7F ? 2 : 1;
          if (lineW + cw > paperWidth) {
            lines.push({ text: wrapped, aln, isWide, isTall, uids });
            wrapped = '';
            lineW = 0;
          }
          wrapped += ch;
          lineW += cw;
        }
        if (wrapped) lines.push({ text: wrapped, aln, isWide, isTall, uids });
      } else {
        lines.push({ text: sl, aln, isWide, isTall, uids });
      }
    };

    const flushPending = () => {
      if (pendingSegs.length > 0 || pendingUids.length > 0) {
        const uids = [...pendingUids];
        const { text, aln } = composeSegs(pendingSegs, pendingWide);
        for (const sl of text.split('\n')) pushWrapped(sl, aln, pendingWide, pendingTall, uids);
        pendingSegs = [];
        pendingUids = [];
        pendingAln = 'L';
        pendingWide = false;
        pendingTall = false;
      }
    };

    for (const row of formRows) {
      if (fv(row, 'live_yn') === 'N') continue;
      const spc = Number(fv(row, 'prtf_spc_cp')) || 0;
      const opt = fv(row, 'prtf_opt_st') || '';
      const no = Number(row.prtf_no);
      const nm = row.prtf_nm || '';
      let text = '';

      if (opt === 'REPEAT') {
        text = (nm || '-').repeat(paperWidth).substring(0, paperWidth);
      } else if (opt) {
        text = ' '.repeat(spc) + nm + (shopInfo[opt] || '');
      } else if (no < 0) {
        let sysVal = sysPreview[String(no)] ?? '';
        const sct = fv(row, 'prtf_sct_st');
        if (prtfId === 'SUB_CS' && no === -5 && sct) sysVal = maskPhone(sysVal, sct);
        if (prtfId === 'SUB_CS' && no === -2 && sct) sysVal = maskName(sysVal, sct);
        if (prtfId === 'S' && no === -333 && sct === 'Y' && sysVal) {
          sysVal = sysVal.split('\n')
            .map(ln => ln.replace(/\s+(?:[\d,]+|금액|Amount)\s*$/, '').replace(/\s+$/, ''))
            .join('\n');
        }
        const avb = Number(fv(row, 'prtf_avb_cp')) || 0;
        if (no === -8 && sysVal) {
          // 주문상품내역: 정렬 L → "<수량> 상품명" / 그 외 → 상품명 … 수량 (양끝정렬)
          const alnSt = String(fv(row, 'prtf_aln_st') || 'L').toUpperCase();
          text = sysVal.split('\n').map(ln => {
            const t = ln.trim();
            if (!t) return '';
            const parts = t.split(/\s+/);
            const qty = parts[parts.length - 1];
            const name = parts.slice(0, -1).join(' ');
            if (alnSt === 'L') return ' '.repeat(spc) + `<${qty}> ${name}`;
            const namePart = ' '.repeat(spc) + name;
            const pad = Math.max(1, paperWidth - strWidth(namePart) - strWidth(qty));
            return namePart + ' '.repeat(pad) + qty;
          }).join('\n');
        } else if (AMT_NOS.has(no) && sysVal) {
          const label = ' '.repeat(spc) + nm;
          const pad = Math.max(1, paperWidth - strWidth(label) - strWidth(sysVal));
          text = label + ' '.repeat(pad) + sysVal;
        } else if (avb > 0 && sysVal) {
          const cut = strCut(sysVal, avb);
          const pad = Math.max(0, avb - strWidth(cut));
          text = ' '.repeat(spc) + nm + cut + ' '.repeat(pad);
        } else {
          text = ' '.repeat(spc) + nm + sysVal;
        }
      } else {
        text = ' '.repeat(spc) + nm;
      }

      // 계산서 상품내역(-333)은 고정폭 표라 가로 확대하면 종이폭을 넘는다 — 세로만 반영
      const isListTable = no === -333;
      const isWide = isListTable ? false : (row.prtf_dbl_yn === 'Y' || row.prtf_wdt_yn === 'Y');
      const isTall = isListTable
        ? (row.prtf_hgt_yn === 'Y' || row.prtf_dbl_yn === 'Y')
        : (row.prtf_hgt_yn === 'Y');
      const aln = no === -8 ? 'L' : (fv(row, 'prtf_aln_st') || 'L');
      const uid = row._uid;

      // -425 영수증 바코드 — 실제는 CODE128 그래픽이라 텍스트 줄로 합치지 않는다
      if (no === -425) {
        flushPending();
        const bcData = sysPreview['-425'] ?? '';
        lines.push({
          text: ' '.repeat(spc) + nm + (bcData ? `[CODE128] ${bcData}` : ''),
          aln, isWide: false, isTall: false, uids: [uid],
        });
        continue;
      }

      if (fv(row, 'prtf_nl_yn') !== 'Y') {
        pendingSegs.push({ text, aln });
        pendingUids.push(uid);
        if (pendingUids.length === 1) { pendingAln = aln; pendingWide = isWide; pendingTall = isTall; }
      } else {
        const allUids = [...pendingUids, uid];
        const finalWide = pendingWide || isWide;
        const finalTall = pendingTall || isTall;
        const { text: fullText, aln: finalAln } = pendingSegs.length > 0
          ? composeSegs([...pendingSegs, { text, aln }], finalWide)
          : { text, aln };
        pendingSegs = [];
        pendingUids = [];
        pendingAln = 'L';
        pendingWide = false;
        pendingTall = false;
        for (const sl of fullText.split('\n')) pushWrapped(sl, finalAln, finalWide, finalTall, allUids);
        const nlCnt = Number(fv(row, 'prtf_nl_cnt')) || 1;
        for (let i = 0; i < nlCnt - 1; i++) {
          lines.push({ text: '', aln: 'L', isWide: false, isTall: false, uids: [uid] });
        }
      }
    }
    flushPending();
    return lines;
  }, [activeTab, formRows, paperWidth, shopInfo, prtfId]);

  const sel = selectedRow;
  const selNo = sel ? Number(sel.prtf_no) : 0;

  const toggleRow = (label, key) => (
    <div className="pf-prop-row">
      <label className="pf-prop-label">{label}</label>
      <ToggleSwitch compact checked={fv(sel, key) === 'Y'}
                    onChange={v => updateProp(key, v ? 'Y' : 'N')} />
    </div>
  );

  return (
    <div className="pf-root">
      {/* ── 상단 바: 탭 + 양식 종류 ── */}
      <div className="pf-topbar">
        <div className="pf-tabs">
          <button type="button" className={`pf-tab${activeTab === 0 ? ' active' : ''}`}
                  onClick={() => setActiveTab(0)}>출력물</button>
          <button type="button" className={`pf-tab${activeTab === 1 ? ' active' : ''}`}
                  onClick={() => setActiveTab(1)}>
            마감지{countById.STT ? <span className="pf-cnt">{countById.STT}</span> : null}
          </button>
        </div>
        {activeTab === 0 && (
          <div className="pf-types">
            {FORM_TYPES.map(g => (
              <div key={g.group} className="pf-type-grp">
                {g.items.map(t => (
                  <button type="button" key={t.id}
                          className={`pf-type-btn${prtfId === t.id ? ' active' : ''}${countById[t.id] ? '' : ' empty'}`}
                          title={countById[t.id] ? `${countById[t.id]}줄` : '등록된 줄이 없습니다'}
                          onClick={() => setPrtfId(t.id)}>{t.label}</button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {activeTab === 0 ? (
        <div className="pf-body">
          {/* 좌: 항목 카드 */}
          <div className="pf-panel pf-list-panel">
            <div className="pf-panel-head">
              <span className="pf-panel-title">{formRows.length}개</span>
              <div className="pf-move-btns">
                <button type="button" className="pf-mv" onClick={() => moveRow(-1)} title="위로">▲</button>
                <button type="button" className="pf-mv" onClick={() => moveRow(1)} title="아래로">▼</button>
                <button type="button" className="pf-mv wide" onClick={doAdd} title="항목 추가">＋</button>
                <button type="button" className="pf-mv wide del" onClick={doDelete}
                        disabled={!sel} title="선택 항목 삭제">삭제</button>
              </div>
            </div>
            <div className="pf-item-list" ref={listRef}>
              {formRows.length === 0 && (
                <div className="pf-empty">등록된 항목이 없습니다.<br />[＋]로 추가하거나 [가져오기]로 불러오세요.</div>
              )}
              {formRows.map((row, idx) => {
                const off = fv(row, 'live_yn') !== 'Y';
                const sys = Number(row.prtf_no) < 0;
                return (
                  <div key={row._uid} data-uid={row._uid}
                       className={`pf-card${row._uid === selUid ? ' sel' : ''}${off ? ' off' : ''}${sys ? ' sys' : ''}${row._dirty ? ' dirty' : ''}`}
                       onClick={() => setSelUid(row._uid)}
                       draggable
                       onDragStart={e => { dragFrom.current = idx; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); }}
                       onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                       onDrop={e => handleDrop(e, idx)}>
                    <span className="pf-card-drag" title="드래그하여 순서 변경">⠿</span>
                    <span className="pf-card-name" title={sys ? `시스템 항목 ${row.prtf_no}` : undefined}>
                      {itemName(row)}
                    </span>
                    {sys && <span className="pf-card-no">{row.prtf_no}</span>}
                    <span className="pf-card-sw" onClick={e => e.stopPropagation()}>
                      <ToggleSwitch compact checked={!off} onChange={() => toggleLive(row)} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 중: 속성 */}
          <div className="pf-panel pf-prop-panel">
            <div className="pf-panel-head"><span className="pf-panel-title">속성</span></div>
            {sel ? (
              <div className="pf-props">
                <div className="pf-prop-section">
                  <div className="pf-prop-section-title">기본 정보</div>
                  <div className="pf-prop-row">
                    <label className="pf-prop-label">기능</label>
                    <select style={PROP_INPUT} value={selNo < 0 ? selNo : 0}
                            onChange={e => changeFunc(Number(e.target.value))}>
                      {sysNoOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                  {selNo < 0 && (
                    <div className="pf-prop-hint">
                      시스템 항목은 POS가 값을 채우는 줄입니다. 이름은 매장 프로그램에만 있어 번호로 표시합니다.
                    </div>
                  )}
                  <div className="pf-prop-row">
                    <label className="pf-prop-label">항목명</label>
                    <input className="placeholder-faint" style={PROP_INPUT} value={sel.prtf_nm || ''} maxLength={100}
                           onChange={e => updateProp('prtf_nm', e.target.value)} />
                  </div>
                  <div className="pf-prop-row">
                    <label className="pf-prop-label">치환 옵션</label>
                    <select style={PROP_INPUT} value={fv(sel, 'prtf_opt_st') || ''}
                            onChange={e => updateProp('prtf_opt_st', e.target.value)}>
                      {OPT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      {fv(sel, 'prtf_opt_st') && !OPT_OPTIONS.some(o => o.value === fv(sel, 'prtf_opt_st')) && (
                        <option value={fv(sel, 'prtf_opt_st')}>{fv(sel, 'prtf_opt_st')} (기존 값)</option>
                      )}
                    </select>
                  </div>
                </div>

                <div className="pf-prop-section">
                  <div className="pf-prop-section-title">정렬 / 확대</div>
                  <div className="pf-prop-row">
                    <label className="pf-prop-label">정렬</label>
                    <div className="pf-aln-group">
                      {ALN_OPTIONS.map(o => (
                        <button type="button" key={o.value}
                                className={`pf-aln-btn${fv(sel, 'prtf_aln_st') === o.value ? ' active' : ''}`}
                                onClick={() => updateProp('prtf_aln_st', o.value)}>{o.label}</button>
                      ))}
                    </div>
                  </div>
                  <div className="pf-prop-row">
                    <label className="pf-prop-label">확대</label>
                    <div className="pf-aln-group">
                      {ZOOM_OPTIONS.map(o => (
                        <button type="button" key={o.value || 'none'}
                                className={`pf-aln-btn${getZoom(sel) === o.value ? ' active' : ''}`}
                                onClick={() => updateZoom(o.value)}>{o.label}</button>
                      ))}
                    </div>
                  </div>
                  <div className="pf-prop-row">
                    <label className="pf-prop-label">앞 공백</label>
                    <input type="number" style={NUM_INPUT}
                           value={fv(sel, 'prtf_spc_cp') || 0} min={0} max={20}
                           onChange={e => updateProp('prtf_spc_cp', Number(e.target.value) || 0)} />
                  </div>
                  <div className="pf-prop-row">
                    <label className="pf-prop-label">최대자릿수</label>
                    <input type="number" style={NUM_INPUT}
                           value={fv(sel, 'prtf_avb_cp') || 0} min={0} max={80}
                           onChange={e => updateProp('prtf_avb_cp', Number(e.target.value) || 0)} />
                  </div>
                </div>

                <div className="pf-prop-section">
                  <div className="pf-prop-section-title">줄바꿈</div>
                  {toggleRow('줄바꿈', 'prtf_nl_yn')}
                  {/* 줄바꿈=N 이면 의미가 없지만 레이아웃이 흔들리지 않게 비활성만 한다 */}
                  <div className={`pf-prop-row${fv(sel, 'prtf_nl_yn') === 'Y' ? '' : ' pf-prop-row--off'}`}>
                    <label className="pf-prop-label">줄 수</label>
                    <input type="number" style={NUM_INPUT}
                           value={fv(sel, 'prtf_nl_cnt') || 0} min={0} max={10}
                           disabled={fv(sel, 'prtf_nl_yn') !== 'Y'}
                           onChange={e => updateProp('prtf_nl_cnt', Number(e.target.value) || 0)} />
                  </div>
                </div>

                <div className="pf-prop-section">
                  <div className="pf-prop-section-title">표시 대상</div>
                  {toggleRow('매장', 'prtf_shop_yn')}
                  {toggleRow('포장', 'prtf_pkg_yn')}
                  {toggleRow('배달', 'prtf_dlr_yn')}
                </div>

                {prtfId === 'SUB_CS' && selNo === -2 && (
                  <div className="pf-prop-section">
                    <div className="pf-prop-section-title">고객명 보안</div>
                    <div className="pf-prop-row">
                      <label className="pf-prop-label">마스킹</label>
                      <select style={PROP_INPUT} value={fv(sel, 'prtf_sct_st') || ''}
                              onChange={e => updateProp('prtf_sct_st', e.target.value)}>
                        {SCT_NAME_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </div>
                  </div>
                )}
                {prtfId === 'SUB_CS' && selNo === -5 && (
                  <div className="pf-prop-section">
                    <div className="pf-prop-section-title">전화번호 보안</div>
                    <div className="pf-prop-row">
                      <label className="pf-prop-label">마스킹</label>
                      <select style={PROP_INPUT}
                              value={fv(sel, 'prtf_sct_st') === '3' ? '2' : (fv(sel, 'prtf_sct_st') || '')}
                              onChange={e => updateProp('prtf_sct_st', e.target.value)}>
                        {SCT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </div>
                  </div>
                )}
                {prtfId === 'BM' && (
                  <div className="pf-prop-section">
                    <div className="pf-prop-section-title">상품정보 옵션</div>
                    {toggleRow('번호 표시', 'prtf_goods_num_yn')}
                    {toggleRow('소분류', 'prtf_gd_sec_prt_yn')}
                    {toggleRow('주방메시지', 'prtf_bg_bill_msg_yn')}
                  </div>
                )}
                {prtfId === 'S' && selNo === -333 && (
                  <div className="pf-prop-section">
                    <div className="pf-prop-section-title">상품 내역 옵션</div>
                    <div className="pf-prop-row">
                      <label className="pf-prop-label">금액 제외</label>
                      <ToggleSwitch compact checked={fv(sel, 'prtf_sct_st') === 'Y'}
                                    onChange={v => updateProp('prtf_sct_st', v ? 'Y' : '')} />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="pf-prop-empty">항목을 선택하세요.</div>
            )}
          </div>

          {/* 우: 미리보기 */}
          <div className="pf-panel pf-preview-panel">
            <div className="pf-panel-head">
              <span className="pf-panel-title">미리보기</span>
              <label className="pf-pw-label">
                <input type="number" style={PW_INPUT} value={paperWidth}
                       onChange={e => setPaperWidth(Number(e.target.value) || 42)} min={20} max={80} />
                자
              </label>
            </div>
            <div className="pf-preview-scroll">
              <div className="pf-receipt">
                <div className="pf-ruler">
                  {Array.from({ length: paperWidth }, (_, i) => {
                    const n = i + 1;
                    return n % 10 === 0 ? String(n / 10) : n % 5 === 0 ? '+' : '-';
                  }).join('')}
                </div>
                {previewLines.length === 0 && (
                  <div className="pf-receipt-empty">출력할 줄이 없습니다.</div>
                )}
                {previewLines.map((line, i) => (
                  <div key={i}
                       className={`pf-rline${line.isWide ? ' lg' : ''}${line.isTall ? ' tall' : ''}${line.uids?.includes(selUid) ? ' hl' : ''}`}
                       style={{ textAlign: line.aln === 'C' ? 'center' : line.aln === 'R' ? 'right' : 'left' }}
                       onClick={() => setSelUid(line.uids?.[0])}>
                    {line.text || ' '}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ── 마감지: 표 ── */
        <div className="pf-stt-body">
          <div className="pf-stt-bar">
            <span className="pf-panel-title">마감지 출력 양식 {formRows.length}줄</span>
            <span className="pf-stt-hint">순서대로 마감지에 출력됩니다. 커팅 Y 면 그 줄 뒤에서 종이를 자릅니다.</span>
            <button type="button" className="toolbar-btn new" onClick={doAdd}>행 추가</button>
            <button type="button" className={`toolbar-btn delete${sel ? '' : ' disabled'}`}
                    onClick={doDelete} disabled={!sel}>삭제</button>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId="m_shop_cfg_cret"
              gridId="PRINT_FORM_stt"
              columns={STT_COLUMNS}
              data={formRows}
              onRowClick={row => setSelUid(row._uid)}
              onCellChange={handleSttCellChange}
              showFooter={false}
              excelName="마감지양식"
              emptyMessage="등록된 마감지 양식이 없습니다."
            />
          </div>
        </div>
      )}
    </div>
  );
}
