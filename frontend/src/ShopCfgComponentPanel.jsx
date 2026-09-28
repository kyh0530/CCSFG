/**
 * ShopCfgComponentPanel - 매장 POS 설정 › 화면 버튼 (component)
 *
 * CubeStation ComponentDesignCret.jsx 의 화면 구성을 옮겼다.
 *   상단 : POS 선택 · 운영만 · POS 간 복사
 *   좌측 : POS 유형별 화면 스크린샷 위에서 영역을 누른다 (탭: 주문/결제/메인/그룹버튼/결제조회 …)
 *   우측 : 그 영역의 버튼 — 간단모드(카드) / 고급모드(표), 드래그로 순서 변경
 *
 * 행 데이터는 부모(ShopCfgCret)가 단독 소유한다. 여기서는 고친 결과를 onRowsChange 로 돌려준다.
 * 조회 규칙(POS·영역·화면 유형 필터, 제외 기능)은 CubeStation component_design_db
 * fetch_component_list 와 같다. 기능 선택지는 POS 공용 마스터의 기능 카탈로그에서 나온다.
 *
 * CubeStation 과 다른 점
 *   - 기능 카탈로그에 없는 기능이 배치돼 있어도 카탈로그에 자동 등록하지 않는다(공용 마스터는
 *     별도 화면에서 관리). 선택지에 '(목록에 없음)' 으로 보여 준다.
 *   - 삭제는 표에서 바로 빠진다. 저장·배포해야 매장에 반영된다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import ToggleSwitch from './ToggleSwitch';
import { INPUT_STYLE } from './ClearableInput';
import { patchChanged } from './ShopCfgOptRows';
import { CDPOS_POPUP_AREA_IDS, CdposMainSchematic, CdposPreviewPopup } from './ShopCfgCdposPreview';
import './ToggleSwitch.css';
import './ShopCfgComponentPanel.css';

const IMG_BASE = `${import.meta.env.BASE_URL}pos.image/`;

/* ── POS 유형별 이미지 + 클릭 영역 ──
   좌표(x,y,w,h)는 이미지 크기 대비 %. CubeStation ComponentDesignCret.POS_TYPE_CONFIG 와 같다. */
const POS_TYPE_CONFIG = {
  DEFAULT: {
    tabs: [
      { key: 'order', label: '주문화면', image: 'pos_O.JPG', areas: [
        { id: 'BSN_ODR#FCT#BT', label: '기능버튼', x: 87.2, y: 8.4, w: 12.5, h: 91.0 },
        { id: 'BSN_ODR#BG#BT', label: '배경버튼', x: 49.1, y: 0.6, w: 9.9, h: 47.6 },
        { id: 'BSN_ODR#BODY#GOODS', label: '상품영역', x: 0.9, y: 52.9, w: 85.5, h: 7.6 },
        { id: 'BSN_ODR#BM', label: '중간영역', x: 60.2, y: 14.0, w: 24.7, h: 29.4 },
      ] },
      { key: 'charge', label: '결제화면', image: 'pos_C.JPG', areas: [
        { id: 'BSN_CRG#FCT#BT', label: '기능버튼', x: 87.2, y: 9.2, w: 12.4, h: 89.6 },
        { id: 'BSN_CRG#BT1', label: '결제버튼1', x: 49.8, y: 54.3, w: 36.4, h: 12.9 },
        { id: 'BSN_CRG#BT2', label: '결제버튼2', x: 49.8, y: 69.7, w: 36.4, h: 12.9 },
        { id: 'BSN_CRG#BT3', label: '결제버튼3', x: 49.8, y: 85.4, w: 36.4, h: 12.9 },
      ] },
      { key: 'main', label: '메인화면', image: 'pos_M.JPG', areas: [
        { id: 'BSN_MST#BT', label: '메인버튼', x: 87.0, y: 7.6, w: 12.5, h: 90.5 },
        { id: 'BSN_MST#TITLE', label: '타이틀', x: 47.6, y: 0.3, w: 39.6, h: 7.6 },
      ] },
    ],
  },
  // 직원주문 태블릿 — 스크린샷이 없어 영역 목록으로 고른다
  T_ST_1: {
    tabs: [{ key: 'tablet', label: '태블릿 버튼', image: null, areas: [
      { id: 'BSN_ODR#FCT#BT', label: '주문 화면 버튼' },
      { id: 'BSN_CRG#BT1', label: '결제 화면 버튼' },
      { id: 'OPTION#BSN_FIND#FUNC', label: '결제내역 버튼' },
    ] }],
  },
  F_ST_2: {
    tabs: [{ key: 'unified', label: '일체형1', image: 'pos_OC.JPG', showGdmj: true, areas: [
      { id: 'BSN_ODR#FCT#BT', label: '기능버튼', x: 87, y: 8.5, w: 12.6, h: 91.5 },
      { id: 'BSN_ODR#BG#BT', label: '상품팝업버튼', x: 27.8, y: 15.1, w: 10.0, h: 31.8 },
      { id: 'BSN_ODR#FT#BT', label: '상품기능버튼', x: 0, y: 49.1, w: 32.6, h: 8.0 },
      { id: 'BSN_ODR#BM', label: '결제내역조회', x: 0.4, y: 63.9, w: 20.4, h: 35.8 },
      { id: 'BSN_CRG#BT1', label: '결제버튼', x: 32.6, y: 84.1, w: 53.7, h: 15.9 },
    ] }],
  },
  F_ST_3: {
    tabs: [{ key: 'unified2', label: '일체형2', image: 'pos_NC.JPG', showGdmj: true, areas: [
      { id: 'BSN_ODR#FCT#BT', label: '기능버튼', x: 41.0, y: 73.3, w: 45.5, h: 11.0 },
      { id: 'BSN_ODR#BG#BT', label: '상품팝업버튼', x: 35, y: 12.0, w: 12.0, h: 37.0 },
      { id: 'BSN_ODR#QUICK#BODY', label: '대형버튼1개', x: 130.6, y: 73.3, w: 13.0, h: 27.0 },
      { id: 'BSN_ODR#FT#BT', label: '상품기능버튼', x: 0, y: 60.0, w: 41.5, h: 7.0 },
      { id: 'BSN_ODR#BM', label: '결제내역조회', x: 0, y: 73.3, w: 21.0, h: 26.5 },
      { id: 'BSN_CRG#BT1', label: '결제버튼', x: 41.0, y: 84.5, w: 45.5, h: 15.5 },
    ] }],
  },
  R_ST_1: {
    tabs: [{ key: 'retail', label: '유통형', image: 'pos_R.JPG', areas: [
      { id: 'BSN_ODR#FCT#BT', label: '기능버튼', x: 91.0, y: 7.0, w: 9.1, h: 54.0 },
      { id: 'BSN_ODR#FT#BT', label: '상품기능버튼', x: 25, y: 53, w: 26, h: 6.7 },
      { id: 'BSN_ODR#CSE', label: '고객정보', x: 68.5, y: 18.0, w: 20.4, h: 43.0 },
      { id: 'BSN_CRG#BT1', label: '결제버튼', x: 68.5, y: 62.0, w: 31.5, h: 36.7 },
    ] }],
  },
  R_ST_2: {
    tabs: [{ key: 'retail2', label: '유통형2', image: 'pos_R_2.JPG', areas: [
      { id: 'BSN_ODR#FCT#BT', label: '기능버튼', x: 87.2, y: 7.0, w: 11.8, h: 59.1 },
      { id: 'BSN_ODR#FT#BT', label: '상품기능버튼', x: 30.3, y: 60.8, w: 33.8, h: 6.7 },
      { id: 'BSN_ODR#BM', label: '결제내역조회', x: 64.0, y: 68.1, w: 35.3, h: 31.0 },
      { id: 'BSN_ODR#CSE', label: '고객정보', x: 0.7, y: 77.2, w: 21.1, h: 21.9 },
      { id: 'BSN_ODR#QUICK#BODY', label: '빠른선택1', x: 45.4, y: 78.1, w: 16.9, h: 9.4 },
      { id: 'BSN_ODR#QUICK#BODY2', label: '빠른선택2', x: 45.4, y: 89.5, w: 16.9, h: 9.4 },
    ] }],
  },
  D_ST_1: {
    tabs: [
      { key: 'delivery', label: '배달형', image: 'pos_D_ST_1.JPG', showGdmj: true, areas: [
        { id: 'BSN_ODR#FCT#BT', label: '기능버튼', x: 30.3, y: 90.3, w: 68.8, h: 8.8 },
        { id: 'BSN_ODR#FT#BT', label: '상품기능버튼', x: 30.1, y: 61.1, w: 32.1, h: 6.4 },
        { id: 'BSN_ODR#BM', label: '결제내역조회', x: 30.1, y: 67.8, w: 15.0, h: 21.4 },
      ] },
      { key: 'delivery_main', label: '메인화면', image: 'pos_M.JPG', areas: [
        { id: 'BSN_MST#BT', label: '메인버튼', x: 87.0, y: 7.6, w: 12.5, h: 90.5 },
        { id: 'BSN_MST#TITLE', label: '타이틀', x: 47.6, y: 0.3, w: 39.6, h: 7.6 },
      ] },
    ],
  },
  K_ST_2: {
    tabs: [{ key: 'kiosk', label: '키오스크', image: 'pos_k_st_2.png', areas: [
      { id: 'BSN_ODR#FT#BT', label: '상품기능버튼', x: 28.0, y: 77.7, w: 28.9, h: 22.0 },
      { id: 'BSN_ODR#QUICK#BODY', label: '빠른선택', x: 57.8, y: 87.8, w: 13.9, h: 12.2 },
    ] }],
  },
  K_ST_3: {
    tabs: [{ key: 'kiosk3', label: '키오스크', image: 'pos_k_st_3.png', areas: [
      { id: 'BSN_ODR#FT#BT', label: '상품기능버튼', x: 21, y: 71, w: 39.5, h: 29.0 },
      { id: 'BSN_ODR#QUICK#BODY', label: '빠른선택', x: 60.8, y: 82.8, w: 18.9, h: 17.2 },
    ] }],
  },
  K_ST_R1: {
    tabs: [{ key: 'kiosk_r1', label: '키오스크', image: 'pos_k_st_r1.png', areas: [
      { id: 'BSN_ODR#QUICK#BODY', label: '빠른선택1', x: 43, y: 87, w: 13.9, h: 13.2 },
      { id: 'BSN_ODR#QUICK#BODY2', label: '빠른선택2', x: 57.1, y: 87, w: 13.9, h: 13.2 },
    ] }],
  },
  CDPOS: {
    tabs: [{ key: 'cdpos', label: 'CDPOS', image: 'pos_cdpos.png', hasCdposPreview: true, areas: [
      { id: 'BSN_ODR#FT#BT', label: '상품기능버튼', x: 16, y: 63, w: 24, h: 7.2 },
      { id: 'BSN_ODR#FCT#BT', label: '기능버튼', x: 40, y: 79.5, w: 48, h: 8 },
      { id: 'BSN_CRG#BT1', label: '결제버튼', x: 40, y: 88, w: 48, h: 12 },
      { id: 'BSN_ODR#QUICK#BODY', label: '대형버튼', x: 89, y: 79.5, w: 10, h: 20.5 },
    ] }],
  },
};
POS_TYPE_CONFIG.R_ST_3 = POS_TYPE_CONFIG.R_ST_1;          // CRPOS 는 유통형과 같은 구성
POS_TYPE_CONFIG.K_ST_R2 = POS_TYPE_CONFIG.K_ST_R1;

/* 그룹버튼 탭 — 모든 POS 유형 공통 */
const GROUP_BTN_TAB = {
  key: 'group', label: '그룹버튼', image: null, isGroupBtn: true,
  areas: [
    { id: 'GBT#CRG', label: '결제그룹', img: 'gbt_crg.gif' },
    { id: 'GBT#CS', label: '고객그룹', img: 'gbt_cs.gif' },
    { id: 'GBT#STABLE', label: '테이블그룹', img: 'gbt_table.gif' },
    { id: 'GBT#BG', label: '기타그룹', img: 'gbt_odr.gif' },
    { id: 'GBT#STT', label: '정산그룹', img: 'gbt_stt.gif' },
    { id: 'GBT#BSN', label: '영업그룹', img: 'gbt_bsn.gif' },
  ],
};

/* 후불제 메인화면 — POS 유형(pos_st) B=하단 / R=우측 */
const MAIN_TAB_RIGHT = {
  key: 'main', label: '메인화면', image: 'pos_M.JPG', areas: [
    { id: 'BSN_MST#BT', label: '메인버튼', x: 87.0, y: 7.6, w: 12.5, h: 90.5 },
    { id: 'BSN_MST#TITLE', label: '타이틀', x: 48, y: 0, w: 38, h: 8 },
  ],
};
const MAIN_TAB_BOTTOM = {
  key: 'main', label: '메인화면', image: 'pos_MB.JPG', areas: [
    { id: 'BSN_MST#BT', label: '메인버튼', x: 0, y: 88, w: 100, h: 12 },
    { id: 'BSN_MST#TITLE', label: '타이틀', x: 12.9, y: 0, w: 36, h: 8 },
  ],
};
const CDPOS_MAIN_TAB = {
  key: 'main', label: '메인화면', image: null, isCdposMain: true,
  areas: [{ id: 'BSN_MST#BT', label: '메인버튼' }],
};

/* 결제조회 탭 — 화면 형태(1~5)를 고르면 첫 행의 기능 값으로 저장된다 */
const FIND_SUB_OPTIONS = [
  { value: '1', label: '세부내역 조회형', image: 'pos_sub_1.JPG' },
  { value: '2', label: '주문계산 일체형', image: 'pos_sub_2.JPG' },
  { value: '3', label: '기능 일체형(유통)', image: 'pos_sub_3.JPG' },
  { value: '4', label: '기능 일체형(외식)', image: 'pos_sub_3.JPG' },
  { value: '5', label: '기능 통합형', image: 'pos_sub_5.JPG' },
];
const FIND_TAB = {
  key: 'find', label: '결제조회', image: null, isFind: true,
  areas: [
    { id: 'OPTION#BSN_FIND', label: '조회조건', x: 0, y: 0, w: 100, h: 45 },
    { id: 'OPTION#BSN_FIND#FUNC', label: '기능버튼', x: 0, y: 87.5, w: 100, h: 12.5 },
  ],
};

/* 행 수 제한 영역 */
const MAX_ROW_AREAS = { 'BSN_ODR#QUICK#BODY': 1, 'BSN_ODR#QUICK#BODY2': 1, 'BSN_ODR#BM': 5 };

/* 조회 규칙 — CubeStation fetch_component_list */
const USE_ALL_RUN_ST = new Set(['BSN_ODR#BODY#GOODS', 'OPTION#BSN_FIND', 'BSN_CRG#PRT']);
const EXCLUDE_FCT = { 'BSN_ODR#BODY#GOODS': 'MINOR', 'BSN_MST#TITLE': '', 'BSN_CRG#PRT': '' };

/* 영역 → 기능 카탈로그 영역 (같은 후보를 공유하는 영역) — CubeStation _cpt_id_to_cmnp_id */
function cmnpIdOf(cptId, posRunSt) {
  if (cptId === 'BSN_ODR#QUICK#BODY' && posRunSt === 'CDPOS') return 'BSN_ODR#FCT#BT';
  if (['BSN_ODR#QUICK#BODY', 'BSN_ODR#QUICK#BODY2', 'BSN_CRG#BT2', 'BSN_CRG#BT3'].includes(cptId)) return 'BSN_CRG#BT1';
  if (['GBT#BSN', 'BSN_MST#FCT#BT', 'GBT#STT'].includes(cptId)) return 'GBT#CRG';
  return cptId;
}

/* 간단모드 '보안' 켜기 = 보안그룹 1(전체 기능 가능). 다른 그룹은 고급모드에서 직접 입력 */
const CARD_SCT_ON_VALUE = '1';

const YN_OPTIONS = [{ value: 'Y', label: 'Y' }, { value: 'N', label: 'N' }];

const bySortThenNo = (a, b) => (Number(a.sort_no) || 0) - (Number(b.sort_no) || 0)
  || (Number(a.cpt_no) || 0) - (Number(b.cpt_no) || 0);

const posLabel = p => (p ? `${p.pos_id}${p.pos_nm ? ` (${p.pos_nm})` : ''}` : '');

/* ── 간단모드 카드 한 줄 ── 배지를 누르면 기능을 바로 고른다 */
function FunctionCard({ row, protect, fctOptions, selected, onSelect, onFieldChange, dragProps, onDragStart, onDragEnd }) {
  const [editingFct, setEditingFct] = useState(false);
  const selRef = useRef(null);
  const fctLabel = fctOptions.find(o => o.value === row.cpt_fct)?.label;
  const label = row.cpt_nm || fctLabel || row.cpt_fct || '';
  const stop = e => e.stopPropagation();

  useEffect(() => {
    if (!editingFct || !selRef.current) return;
    selRef.current.focus();
    try { selRef.current.showPicker?.(); } catch { /* 미지원 브라우저 */ }
  }, [editingFct]);

  return (
    <div className={`cpt-card${selected ? ' cpt-card--selected' : ''}`}
         onClick={() => onSelect(row)} {...dragProps}>
      <div className="cpt-card-row">
        <span className="cpt-drag-handle" draggable onClick={stop}
              onDragStart={e => onDragStart(e, row._uid)} onDragEnd={onDragEnd}
              title="드래그해서 순서 변경">☰</span>
        {editingFct ? (
          <select ref={selRef} style={{ ...INPUT_STYLE, width: 130, flexShrink: 0 }}
                  value={row.cpt_fct || ''} onClick={stop}
                  onChange={e => { onFieldChange(row._uid, 'cpt_fct', e.target.value); setEditingFct(false); }}
                  onBlur={() => setEditingFct(false)}>
            <option value="">(선택)</option>
            {fctOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : (
          <button type="button" className={`cpt-card-swatch${row.live_yn !== 'Y' ? ' off' : ''}`}
                  onClick={e => { stop(e); if (!protect) setEditingFct(true); }}
                  title={protect ? '이 영역은 기능을 바꿀 수 없습니다' : '눌러서 기능 변경'}>
            {(label || '?').charAt(0)}
          </button>
        )}
        <input className="placeholder-faint"
               style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }}
               value={row.cpt_nm || ''} maxLength={50}
               placeholder={fctLabel || '명칭'}
               title={!row.cpt_nm && fctLabel ? '비워두면 기능 이름으로 표시됩니다' : undefined}
               onClick={stop}
               onChange={e => onFieldChange(row._uid, 'cpt_nm', e.target.value)} />
        <div className="cpt-card-toggle" onClick={stop}>
          <span className="cpt-card-toggle-label">사용</span>
          <ToggleSwitch compact disabled={protect} checked={row.live_yn === 'Y'}
                        onChange={v => onFieldChange(row._uid, 'live_yn', v ? 'Y' : 'N')} />
        </div>
        <div className="cpt-card-toggle" onClick={stop}>
          <span className="cpt-card-toggle-label">보임</span>
          <ToggleSwitch compact disabled={protect} checked={row.cpt_dp_yn === 'Y'}
                        onChange={v => onFieldChange(row._uid, 'cpt_dp_yn', v ? 'Y' : 'N')} />
        </div>
        <div className="cpt-card-toggle" onClick={stop}>
          <span className="cpt-card-toggle-label">보안</span>
          <ToggleSwitch compact disabled={protect} checked={!!row.sct_id}
                        onChange={v => onFieldChange(row._uid, 'sct_id', v ? CARD_SCT_ON_VALUE : '')} />
        </div>
      </div>
    </div>
  );
}

export default function ShopCfgComponentPanel({ rows, refs, onRowsChange, uidRef, showMsg, setConfirmDlg }) {
  const [posId, setPosId] = useState('');
  const [liveOnly, setLiveOnly] = useState(true);
  const [activeTabKey, setActiveTabKey] = useState('');
  const [selectedArea, setSelectedArea] = useState(null);
  const [viewMode, setViewMode] = useState('card');
  const [selRowUid, setSelRowUid] = useState(null);
  const [popupClosed, setPopupClosed] = useState(false);
  const [copyTo, setCopyTo] = useState('');
  const [dragOver, setDragOver] = useState({ uid: null, pos: null });
  const dragUidRef = useRef(null);

  /* 매장 POS 목록 — 매장이 올린 설정본에서. 없으면 버튼 행에서 뽑는다 */
  const refPosList = refs?.pos_list;
  const posList = useMemo(() => {
    if (refPosList?.length) return refPosList;
    const m = new Map();
    rows.forEach(r => {
      if (r.pos_id && !m.has(r.pos_id)) {
        m.set(r.pos_id, { pos_id: r.pos_id, pos_nm: '', pos_run_st: r.pos_run_st || '', pos_st: '', pos_mst_yn: 'N' });
      }
    });
    return [...m.values()].sort((a, b) => a.pos_id.localeCompare(b.pos_id));
  }, [refPosList, rows]);

  /* 처음·목록이 바뀌면 마스터 POS(없으면 첫 POS) */
  useEffect(() => {
    if (posList.some(p => p.pos_id === posId)) return;
    const master = posList.find(p => p.pos_mst_yn === 'Y') || posList[0];
    setPosId(master ? master.pos_id : '');
  }, [posList, posId]);

  const posInfo = posList.find(p => p.pos_id === posId);
  const posRunSt = posInfo?.pos_run_st || '';
  const posSt = posInfo?.pos_st || '';

  const allTabs = useMemo(() => {
    const tabs = [...(POS_TYPE_CONFIG[posRunSt] || POS_TYPE_CONFIG.DEFAULT).tabs];
    // 후불제인데 메인화면 탭이 없으면 추가
    if ((posSt === 'B' || posSt === 'R') && !tabs.some(t => t.key === 'main')) {
      tabs.push(posRunSt === 'CDPOS' ? CDPOS_MAIN_TAB : (posSt === 'B' ? MAIN_TAB_BOTTOM : MAIN_TAB_RIGHT));
    }
    // 그룹버튼·결제조회는 공통 (직원주문 태블릿 제외)
    if (posRunSt !== 'T_ST_1') tabs.push(GROUP_BTN_TAB, FIND_TAB);
    return tabs;
  }, [posRunSt, posSt]);

  const currentTab = allTabs.find(t => t.key === activeTabKey) || allTabs[0];

  /* POS 화면 유형이 바뀌면 첫 탭부터 */
  useEffect(() => {
    setActiveTabKey(allTabs[0]?.key || '');
    setSelectedArea(null);
    setSelRowUid(null);
  }, [posRunSt]); // eslint-disable-line react-hooks/exhaustive-deps

  /* 영역의 버튼 — CubeStation fetch_component_list 와 같은 조건 */
  const rowsOfArea = useCallback((areaId, onlyLive) => rows.filter(r => {
    if (r.pos_id !== posId || r.cpt_id !== areaId) return false;
    if (!USE_ALL_RUN_ST.has(areaId) && posRunSt && posRunSt !== 'ALL'
        && (r.pos_run_st || '') !== posRunSt) return false;
    if (onlyLive && (r.live_yn ?? 'Y') !== 'Y') return false;
    return (r.cpt_fct || '') !== (EXCLUDE_FCT[areaId] ?? 'BODY!');
  }).sort(bySortThenNo), [rows, posId, posRunSt]);

  const areaId = selectedArea?.id || '';
  const data = useMemo(() => (areaId ? rowsOfArea(areaId, liveOnly) : []), [areaId, rowsOfArea, liveOnly]);
  const dataRef = useRef(data);
  dataRef.current = data;

  /* 기능 카탈로그 */
  const entries = refs?.entries;
  const catalogOf = useCallback((id) => {
    const cmnp = cmnpIdOf(id, posRunSt);
    return (entries || [])
      .filter(e => e.cmnp_id === cmnp && (e.live_yn ?? 'Y') === 'Y')
      .sort((a, b) => String(a.ce_name).localeCompare(String(b.ce_name))
        || (Number(b.sort_no) || 0) - (Number(a.sort_no) || 0)
        || String(a.cmn_id).localeCompare(String(b.cmn_id)));
  }, [entries, posRunSt]);

  const nameMapOf = useCallback((id) => {
    const m = {};
    catalogOf(id).forEach(e => { m[e.cmn_id] = e.ce_name || e.cmn_id; });
    return m;
  }, [catalogOf]);

  const fctCatalog = useMemo(() => (areaId ? catalogOf(areaId) : []), [areaId, catalogOf]);

  const fctOptions = useMemo(() => {
    // 결제조회 조건 영역의 기능값은 화면 형태 번호(1~5)다 — 카탈로그가 아니라 형태 이름으로 보인다
    if (areaId === 'OPTION#BSN_FIND') {
      return FIND_SUB_OPTIONS.map(o => ({ value: o.value, label: `${o.value}. ${o.label}` }));
    }
    const opts = fctCatalog.map(e => ({ value: e.cmn_id, label: e.ce_name || e.cmn_id }));
    const known = new Set(opts.map(o => o.value));
    data.forEach(r => {
      const f = r.cpt_fct || '';
      if (f && !known.has(f)) { known.add(f); opts.push({ value: f, label: `${f} (목록에 없음)` }); }
    });
    return opts;
  }, [areaId, fctCatalog, data]);

  const protect = areaId === 'OPTION#BSN_FIND';   // 결제조회 조건 영역은 라디오로만 바꾼다

  /* 매장 POS 목록에 없는 POS 의 버튼 — 배포하면 매장 적용이 실패할 수 있다(POS 외래키) */
  const strayCnt = useMemo(() => {
    if (!refPosList?.length) return 0;
    const ids = new Set(refPosList.map(p => p.pos_id));
    return rows.filter(r => r.pos_id && !ids.has(r.pos_id)).length;
  }, [rows, refPosList]);

  /* ── 편집 ── */
  const handleFieldChange = useCallback((uid, key, value) => {
    const patch = { [key]: value };
    // 기능을 바꾸면 카탈로그의 이미지·연동ID 를 따라 채운다 (PB: 연동ID 는 명칭에도)
    if (key === 'cpt_fct' && value) {
      const item = fctCatalog.find(f => f.cmn_id === value);
      if (item) {
        if (item.ce_image) patch.cpt_1st_img_file = item.ce_image;
        if (item.ce_image_on) patch.cpt_2nd_img_file = item.ce_image_on;
        if (item.if_id) { patch.if_id = item.if_id; patch.cpt_nm = item.if_id; }
      }
    }
    onRowsChange(prev => prev.map(r => (r._uid === uid ? patchChanged(r, patch) : r)));
  }, [fctCatalog, onRowsChange]);

  /* 표(고급모드) 편집 — 인덱스는 넘겨준 data 기준 */
  const handleGridCellChange = useCallback((idx, key, value) => {
    const target = dataRef.current[idx];
    if (target) handleFieldChange(target._uid, key, value);
  }, [handleFieldChange]);

  const handleAreaClick = useCallback((area) => {
    setSelectedArea(area);
    setSelRowUid(null);
    setPopupClosed(false);
  }, []);

  const handleTabClick = (tab) => {
    setActiveTabKey(tab.key);
    setSelRowUid(null);
    if (tab.isFind) { setSelectedArea(tab.areas[0]); return; }   // 결제조회는 조건 영역부터
    setSelectedArea(null);
  };

  /* ── 순서 — 드래그를 놓으면 보이는 순서대로 10 단위로 다시 매긴다 ── */
  const endDrag = useCallback(() => {
    dragUidRef.current = null;
    setDragOver({ uid: null, pos: null });
  }, []);

  const startDrag = useCallback((e, uid) => {
    dragUidRef.current = uid;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
  }, []);

  const dropOn = useCallback((e, toUid, isBottom) => {
    e.preventDefault();
    const fromUid = dragUidRef.current;
    endDrag();
    if (fromUid == null || fromUid === toUid) return;
    const list = [...dataRef.current];
    const from = list.findIndex(r => r._uid === fromUid);
    if (from < 0) return;
    const [moved] = list.splice(from, 1);
    const to = list.findIndex(r => r._uid === toUid);
    list.splice(isBottom ? to + 1 : to, 0, moved);
    const sortMap = new Map(list.map((r, i) => [r._uid, (i + 1) * 10]));
    onRowsChange(prev => prev.map(r => (sortMap.has(r._uid) ? patchChanged(r, { sort_no: sortMap.get(r._uid) }) : r)));
  }, [endDrag, onRowsChange]);

  const dragRowProps = useCallback((row) => {
    const over = dragOver.uid === row._uid && dragUidRef.current !== row._uid;
    const bottomOf = e => {
      const rect = e.currentTarget.getBoundingClientRect();
      return (e.clientY - rect.top) > rect.height / 2;
    };
    return {
      onDragOver: (e) => {
        if (dragUidRef.current == null) return;     // 다른 드래그(컬럼 등)는 무시
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const pos = bottomOf(e) ? 'bottom' : 'top';
        if (dragOver.uid !== row._uid || dragOver.pos !== pos) setDragOver({ uid: row._uid, pos });
      },
      onDrop: e => dropOn(e, row._uid, bottomOf(e)),
      style: over ? {
        boxShadow: dragOver.pos === 'bottom' ? 'inset 0 -2px 0 0 #2563eb' : 'inset 0 2px 0 0 #2563eb',
        background: 'rgba(37,99,235,0.05)',
      } : undefined,
    };
  }, [dragOver, dropOn]);

  /* ── 행 추가·삭제 ── */
  const handleAdd = () => {
    if (!selectedArea) { showMsg('좌측 화면에서 영역을 먼저 선택하세요.', 'warning'); return; }
    const all = rowsOfArea(areaId, false);
    const maxRows = MAX_ROW_AREAS[areaId];
    if (maxRows && all.length >= maxRows) {
      showMsg(`이 영역은 최대 ${maxRows}개까지 등록할 수 있습니다.`, 'warning');
      return;
    }
    const maxSort = all.reduce((m, r) => Math.max(m, Number(r.sort_no) || 0), 0);
    const row = {
      _uid: ++uidRef.current, _new: true, _dirty: true,
      pos_id: posId, cpt_id: areaId, pos_run_st: posRunSt,
      cpt_dp_yn: 'Y', live_yn: 'Y', cpt_fct: '', cpt_nm: '',
      cpt_1st_img_file: '', cpt_2nd_img_file: '', sort_no: maxSort + 10,
    };
    onRowsChange(prev => [...prev, row]);
    setSelRowUid(row._uid);
  };

  const selRow = data.find(r => r._uid === selRowUid) || null;

  const handleDelete = () => {
    if (!selRow) { showMsg('삭제할 버튼을 선택하세요.', 'warning'); return; }
    const remove = () => {
      onRowsChange(prev => prev.filter(r => r._uid !== selRow._uid));
      setSelRowUid(null);
    };
    if (selRow._new) { remove(); return; }
    const nm = selRow.cpt_nm || fctOptions.find(o => o.value === selRow.cpt_fct)?.label || '선택한 버튼';
    setConfirmDlg({
      show: true, type: 'error',
      message: `"${nm}" 버튼을 삭제할까요?\n저장·배포해야 매장에 반영됩니다.`,
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); remove(); },
    });
  };

  /* ── POS 간 복사 — 대상 POS 의 버튼을 모두 지우고 이 POS 것으로 덮는다 (CubeStation copy_pos_design) ── */
  const doCopy = () => {
    const target = posList.find(p => p.pos_id === copyTo);
    if (!target) { showMsg('복사할 대상 POS를 고르세요.', 'warning'); return; }
    const src = rows.filter(r => r.pos_id === posId).sort((a, b) => (Number(a.cpt_no) || 0) - (Number(b.cpt_no) || 0));
    if (!src.length) { showMsg('지금 POS에 복사할 버튼이 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'warning',
      message: `${posLabel(target)}의 화면 버튼을 모두 지우고 지금 POS(${posLabel(posInfo)}) 버튼 ${src.length}개로 덮어씁니다.\n저장·배포해야 매장에 반영됩니다. 복사할까요?`,
      onOk: () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        const copies = src.map(r => ({
          ...r, pos_id: target.pos_id, cpt_no: null,
          cret_usrid: null, cret_dt: null, mod_usrid: null, mod_dt: null,
          _uid: ++uidRef.current, _new: true, _dirty: true,
        }));
        onRowsChange(prev => [...prev.filter(r => r.pos_id !== target.pos_id), ...copies]);
        setCopyTo('');
        showMsg(`${posLabel(target)}에 ${copies.length}개를 복사했습니다. 저장한 뒤 배포하세요.`, 'success');
      },
    });
  };

  /* ── 중분류 표시 (일체형·배달형) — 이 POS 의 중분류 영역 행을 켜고 끈다 ── */
  const gdmjRow = rows.find(r => r.pos_id === posId && r.cpt_id === 'BSN_ODR#BODY#GDMJ' && r.cpt_fct === 'BODY!');
  const gdmjDpYn = gdmjRow ? (gdmjRow.live_yn ?? 'N') : 'N';
  const gdmjSortNo = gdmjRow ? Number(gdmjRow.sort_no ?? 1) : 0;
  const handleGdmjChange = (yn, sortNo) => {
    if (!gdmjRow) return;
    onRowsChange(prev => prev.map(r => {
      if (r._uid === gdmjRow._uid) return patchChanged(r, { live_yn: yn, sort_no: sortNo });
      // 중분류를 보이면 상품영역을 그 아래로 (CubeStation save_components 와 같다)
      if (yn === 'Y' && r.pos_id === posId && r.cpt_id === 'BSN_ODR#BODY#GOODS') return patchChanged(r, { sort_no: 15 });
      return r;
    }));
  };

  /* ── 결제조회 화면 형태 — 조건 영역 첫 행의 기능 값 ── */
  const findRow = currentTab?.isFind ? rowsOfArea('OPTION#BSN_FIND', false)[0] : null;
  const findSub = findRow?.cpt_fct || '1';
  const changeFindSub = (v) => {
    if (!findRow) {
      showMsg('이 POS에는 결제조회 설정이 없습니다. 매장 프로그램의 화면디자인에서 한 번 열면 만들어집니다.', 'warning');
      return;
    }
    handleFieldChange(findRow._uid, 'cpt_fct', v);
  };

  const gridColumns = useMemo(() => [
    { key: '_drag', label: '', width: 30, align: 'center',
      format: (_v, row) => (
        <span className="cpt-drag-handle" draggable title="드래그해서 순서 변경"
              onDragStart={e => startDrag(e, row._uid)} onDragEnd={endDrag}>☰</span>
      ) },
    { key: 'cpt_fct', label: '기능', width: 160, type: 'select', options: fctOptions, editable: !protect },
    protect
      ? { key: 'live_yn', label: '사용', width: 55, type: 'select', options: YN_OPTIONS }
      : { key: 'live_yn', label: '사용', width: 55, type: 'checkbox' },
    protect
      ? { key: 'cpt_dp_yn', label: '보임', width: 55, type: 'select', options: YN_OPTIONS }
      : { key: 'cpt_dp_yn', label: '보임', width: 55, type: 'checkbox' },
    { key: 'sct_id', label: '보안', width: 70, editable: true },
    { key: 'cpt_nm', label: '명칭', width: 120, editable: true },
    { key: 'cpt_1st_img_file', label: '이미지1', width: 200, editable: true },
    { key: 'cpt_2nd_img_file', label: '이미지2', width: 200, editable: true },
    { key: 'sort_no', label: '순서', width: 60, type: 'num', editable: true },
  ], [fctOptions, protect, startDrag, endDrag]);

  const areaLabel = selectedArea?.label || '';

  const overlay = (area) => (
    <button type="button" key={area.id}
            className={`cpt-area-overlay${areaId === area.id ? ' selected' : ''}`}
            style={{ left: `${area.x}%`, top: `${area.y}%`, width: `${area.w}%`, height: `${area.h}%` }}
            onClick={() => handleAreaClick(area)} title={area.label}>
      <span className="cpt-area-label">{area.label}</span>
    </button>
  );

  if (!posList.length) {
    return (
      <div className="cpt-design-wrap">
        <div className="cpt-empty-all">
          이 매장의 POS 정보가 없습니다. 매장 POS가 설정을 한 번 올리거나 [가져오기]로 화면 버튼을 불러오세요.
        </div>
      </div>
    );
  }

  return (
    <div className="cpt-design-wrap">
      {/* ── 상단: POS · 운영만 · 복사 ── */}
      <div className="cpt-design-toolbar">
        <span className="filter-label">POS</span>
        <select value={posId} onChange={e => setPosId(e.target.value)}
                style={{ ...INPUT_STYLE, minWidth: 180 }}>
          {posList.map(p => (
            <option key={p.pos_id} value={p.pos_id}>
              {posLabel(p)}{p.pos_mst_yn === 'Y' ? ' ★' : ''}
            </option>
          ))}
        </select>
        <label className="filter-label cpt-check">
          <input type="checkbox" checked={liveOnly} onChange={e => setLiveOnly(e.target.checked)} />
          운영만
        </label>
        {strayCnt > 0 && (
          <span className="cpt-warn-chip"
                title="배포하면 매장에서 화면 버튼 적용이 실패할 수 있습니다. 해당 버튼을 지우거나 POS를 맞추세요.">
            ⚠ 이 매장 POS 목록에 없는 POS의 버튼 {strayCnt}개
          </span>
        )}
        <span style={{ flex: 1 }} />
        <span className="filter-label">이 POS 디자인을</span>
        <select value={copyTo} onChange={e => setCopyTo(e.target.value)}
                style={{ ...INPUT_STYLE, minWidth: 150 }}>
          <option value="">(대상 POS 선택)</option>
          {posList.filter(p => p.pos_id !== posId).map(p => (
            <option key={p.pos_id} value={p.pos_id}>{posLabel(p)}</option>
          ))}
        </select>
        <button type="button" className={`toolbar-btn${copyTo ? '' : ' disabled'}`}
                onClick={doCopy} disabled={!copyTo}>에 복사</button>
      </div>

      <div className="cpt-design-body">
        {/* ── 좌: POS 화면 ── */}
        <div className="cpt-design-left">
          <div className="cpt-design-tabs">
            {allTabs.map(tab => (
              <button type="button" key={tab.key}
                      className={`cpt-tab${currentTab?.key === tab.key ? ' active' : ''}`}
                      onClick={() => handleTabClick(tab)}>{tab.label}</button>
            ))}
          </div>

          <div className="cpt-design-preview">
            {currentTab?.isCdposMain && (
              <CdposMainSchematic
                rows={rowsOfArea('BSN_MST#BT', false)} nameMap={nameMapOf('BSN_MST#BT')}
                selected={areaId === 'BSN_MST#BT'}
                onClick={() => handleAreaClick(currentTab.areas[0])} />
            )}

            {currentTab?.image && (
              <div className="cpt-img-wrap">
                <img src={IMG_BASE + currentTab.image} alt={currentTab.label}
                     className="cpt-design-img" draggable={false} />
                {currentTab.areas.map(overlay)}
                {currentTab.hasCdposPreview && !popupClosed && CDPOS_POPUP_AREA_IDS.has(areaId) && (
                  <CdposPreviewPopup areaId={areaId} rows={rowsOfArea(areaId, false)}
                                     nameMap={nameMapOf(areaId)} onClose={() => setPopupClosed(true)} />
                )}
              </div>
            )}

            {currentTab?.isGroupBtn && (
              <div className="cpt-group-grid">
                {currentTab.areas.map(area => (
                  <button type="button" key={area.id}
                          className={`cpt-group-item${areaId === area.id ? ' selected' : ''}`}
                          onClick={() => handleAreaClick(area)} title={area.label}>
                    <img src={IMG_BASE + area.img} alt={area.label} draggable={false} />
                    <span className="cpt-group-label">{area.label}</span>
                  </button>
                ))}
              </div>
            )}

            {currentTab?.isFind && (() => {
              const sub = FIND_SUB_OPTIONS.find(o => o.value === findSub) || FIND_SUB_OPTIONS[0];
              return (
                <div>
                  <div className="cpt-find-radio">
                    {FIND_SUB_OPTIONS.map(o => (
                      <label key={o.value} className="cpt-find-radio-label">
                        <input type="radio" name="shopCfgFindSub" checked={findSub === o.value}
                               onChange={() => {
                                 if (areaId !== 'OPTION#BSN_FIND') handleAreaClick(currentTab.areas[0]);
                                 changeFindSub(o.value);
                               }} />
                        {' '}{o.value}. {o.label}
                      </label>
                    ))}
                  </div>
                  <div className="cpt-img-wrap">
                    <img src={IMG_BASE + sub.image} alt={sub.label} className="cpt-design-img" draggable={false} />
                    {findSub === '5' && currentTab.areas.filter(a => a.id !== 'OPTION#BSN_FIND').map(overlay)}
                  </div>
                </div>
              );
            })()}

            {!currentTab?.image && !currentTab?.isGroupBtn && !currentTab?.isFind && !currentTab?.isCdposMain && (
              <div className="cpt-no-img-areas">
                {currentTab?.areas.map(area => (
                  <button type="button" key={area.id}
                          className={`cpt-noimg-btn${areaId === area.id ? ' selected' : ''}`}
                          onClick={() => handleAreaClick(area)}>
                    {area.label}
                    <span className="cpt-noimg-cnt">{rowsOfArea(area.id, false).length}개</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {currentTab?.showGdmj && (
            <div className="cpt-design-gdmj">
              <span className="filter-label">상품 중분류:</span>
              <label>
                <input type="radio" name="shopCfgGdmj" disabled={!gdmjRow}
                       checked={gdmjDpYn === 'N'} onChange={() => handleGdmjChange('N', 0)} /> 안보임
              </label>
              <label>
                <input type="radio" name="shopCfgGdmj" disabled={!gdmjRow}
                       checked={gdmjDpYn === 'Y' && gdmjSortNo === 10} onChange={() => handleGdmjChange('Y', 10)} /> 상단
              </label>
              <label>
                <input type="radio" name="shopCfgGdmj" disabled={!gdmjRow}
                       checked={gdmjDpYn === 'Y' && gdmjSortNo === 20} onChange={() => handleGdmjChange('Y', 20)} /> 하단
              </label>
              {!gdmjRow && <span className="cpt-gdmj-note">매장 프로그램의 화면디자인을 한 번 열면 설정할 수 있습니다.</span>}
            </div>
          )}
        </div>

        {/* ── 우: 영역의 버튼 ── */}
        <div className="cpt-design-right">
          {selectedArea && (
            <div className="cpt-design-area-title">
              {areaLabel}
              <span className="cpt-design-area-cnt">{data.length}건</span>
              <div className="cpt-view-toggle" role="group" aria-label="편집 모드">
                <button type="button" aria-pressed={viewMode === 'card'} onClick={() => setViewMode('card')}>간단모드</button>
                <button type="button" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}>고급모드</button>
              </div>
              {!protect && (
                <>
                  <button type="button" className="toolbar-btn new" onClick={handleAdd}>추가</button>
                  <button type="button" className={`toolbar-btn delete${selRow ? '' : ' disabled'}`}
                          onClick={handleDelete} disabled={!selRow}>삭제</button>
                </>
              )}
              {areaId === 'BSN_MST#TITLE' && (
                <div className="cpt-design-area-desc">
                  타이틀은 더블클릭 시 간단하게 매출을 볼 수 있습니다. 보안이 필요하면 보안 칸에 보안등급 등록 아이디를 넣으면 됩니다.
                </div>
              )}
              {protect && (
                <div className="cpt-design-area-desc">
                  조회조건은 왼쪽의 화면 형태(1~5)로 바꿉니다. 여기서는 명칭·보안만 고칠 수 있습니다.
                </div>
              )}
            </div>
          )}

          {viewMode === 'card' ? (
            <div className="cpt-card-list-wrap">
              {data.length === 0 ? (
                <div className="cpt-card-empty">
                  {!selectedArea ? '좌측 화면에서 영역을 클릭하세요.' : '등록된 버튼이 없습니다. [추가]로 만드세요.'}
                </div>
              ) : (
                <div className="cpt-card-list">
                  {data.map(row => (
                    <FunctionCard
                      key={row._uid}
                      row={row}
                      protect={protect}
                      fctOptions={fctOptions}
                      selected={row._uid === selRowUid}
                      onSelect={r => setSelRowUid(r._uid)}
                      onFieldChange={handleFieldChange}
                      onDragStart={startDrag}
                      onDragEnd={endDrag}
                      dragProps={dragRowProps(row)}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid
                menuId="m_shop_cfg_cret"
                gridId="COMPONENT_area"
                columns={gridColumns}
                data={data}
                onRowClick={row => setSelRowUid(row._uid)}
                onCellChange={handleGridCellChange}
                rowProps={dragRowProps}
                cancelField="_none"
                showFooter={false}
                excelName="화면버튼"
                emptyMessage={!selectedArea ? '좌측 화면에서 영역을 클릭하세요.' : '등록된 버튼이 없습니다.'}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
