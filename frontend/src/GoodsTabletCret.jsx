/**
 * 태블릿(QR) 상품 관리 PC (GoodsTabletCret.jsx) — 모바일 메뉴명은 '태블릿 상품 관리'
 *
 * 상품 등록에서 "태블릿/QR 연동"(goods.tablet_use_yn='Y')을 체크한 상품에 태블릿·QR 전용 옵션을 정한다:
 *   상태(N=정상/S=품절/P=준비중/B=공백), 사용, 순서, 태블릿명, 배지
 * 백엔드: /api/goods-tablet-cret (list, save) — 모바일 GoodsTabletCretMobile 과 같은 API
 * 저장 테이블: goods_tablet — cubeQR 메뉴 조회(/api/shop-direct/qr/menu)도 같은 값을 읽는다.
 *   고친 칸만 저장한다(행의 _chg). 목록에 보이는 상품명·순서·단가·사용은 상품 등록 값이라 그대로는 저장하지 않는다.
 *   태블릿명(gdt_nm)은 비우면 상품명이 나간다.
 *   배지는 "텍스트|#색상" 또는 텍스트만 (CubeStation 태블릿 상품 옵션 배지 편집기와 같은 규칙)
 * 더블클릭: 상태·사용 컬럼 → 해당 행~끝 일괄 적용 (PB doubleclicked, 품절상품 관리와 같음)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { addChg } from './goodsSaveUtils';

const MENU_ID = 'm_good_tablet_cret';

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 140 };

/* ── 상태 ── */
const STATUS_OPTS = [
  { value: 'N', label: '정상',  color: '#16a34a' },
  { value: 'S', label: '품절',  color: '#dc2626' },
  { value: 'P', label: '준비중', color: '#d97706' },
  { value: 'B', label: '공백',  color: '#94a3b8' },
];
const statusColor = (v) => (STATUS_OPTS.find(o => o.value === v) || STATUS_OPTS[0]).color;

/* 저장 행 — 상품ID + 고친 칸만 (백엔드는 _chg 에 든 컬럼만 저장) */
const toSaveRow = (r) => {
  const chg = r._chg || [];
  const out = { gd_id: r.gd_id, _chg: chg };
  chg.forEach(k => { out[k] = r[k]; });
  return out;
};

/* ── 배지 "텍스트|#색상" (CubeStation GoodsTabletCret parseBadge/buildBadge 와 같은 규칙, 모바일도 동일) ── */
const BADGE_TEXT_MAX = 8;          // 텍스트 8자 + "|#RRGGBB" 8자 → goods_tablet.badge NVARCHAR(20) 이내
const BADGE_DEFAULT_BG = '#6b7280';
const BADGE_TEXTS = ['NEW', 'HOT', 'BEST', '추천', '인기', '할인', '한정', '매진임박'];
const BADGE_COLORS = [
  { color: '#ef4444', label: '빨강' }, { color: '#f97316', label: '주황' },
  { color: '#eab308', label: '노랑' }, { color: '#22c55e', label: '초록' },
  { color: '#3b82f6', label: '파랑' }, { color: '#8b5cf6', label: '보라' },
  { color: '#ec4899', label: '분홍' }, { color: '#1e293b', label: '검정' },
  { color: '#6b7280', label: '회색' }, { color: '#ffffff', label: '흰색' },
];
const parseBadge = (v) => {
  const s = String(v || '');
  const idx = s.lastIndexOf('|');
  if (idx > 0 && s.substring(idx + 1).startsWith('#')) return { text: s.substring(0, idx), bg: s.substring(idx + 1) };
  return { text: s, bg: '' };
};
const buildBadge = (text, bg) => {
  const t = (text || '').trim();
  if (!t) return '';
  return bg ? `${t}|${bg}` : t;
};

function BadgeChip({ text, bg, big = false }) {
  if (!text) return null;
  const b = bg || BADGE_DEFAULT_BG;
  const white = b.toLowerCase() === '#ffffff';
  return (
    <span style={{
      display: 'inline-block', padding: big ? '4px 14px' : '1px 8px', borderRadius: big ? 6 : 4,
      fontSize: big ? 14 : 11, fontWeight: 700, lineHeight: big ? '20px' : '17px', whiteSpace: 'nowrap',
      background: b, color: white ? '#1e293b' : '#fff', border: white ? '1px solid #d1d5db' : '1px solid transparent',
    }}>{text}</span>
  );
}

/* ── 배지 편집 창 (텍스트·프리셋·배경색) ── */
function BadgeEditDialog({ show, goodsNm, value, onApply, onCancel }) {
  const [text, setText] = useState('');
  const [bg, setBg] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!show) return;
    const p = parseBadge(value);
    setText(p.text.slice(0, BADGE_TEXT_MAX));
    setBg(p.bg);
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [show, value]);

  useEffect(() => {
    if (!show) return;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onCancel?.(); }
      if (e.key === 'Enter') { e.preventDefault(); onApply?.(buildBadge(text, bg)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, text, bg, onApply, onCancel]);

  if (!show) return null;
  const chipBtn = (active) => ({
    padding: '4px 10px', fontSize: 12, fontWeight: 600, borderRadius: 4, cursor: 'pointer',
    border: active ? '1px solid #2563eb' : '1px solid #d1d5db',
    background: active ? '#2563eb' : '#f8fafc', color: active ? '#fff' : '#1e293b', whiteSpace: 'nowrap',
  });
  return (
    <div style={dlg.overlay} onClick={onCancel}>
      <div style={dlg.box} onClick={e => e.stopPropagation()}>
        <div style={dlg.header}>🏷️ 배지 설정{goodsNm ? <span style={dlg.headerSub}> · {goodsNm}</span> : null}</div>
        <div style={dlg.body}>
          <div style={dlg.preview}>
            {text.trim()
              ? <BadgeChip text={text.trim()} bg={bg} big />
              : <span style={{ color: '#94a3b8', fontSize: 13 }}>배지 없음</span>}
          </div>

          <div style={dlg.label}>배지 글자 (최대 {BADGE_TEXT_MAX}자)</div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <input ref={inputRef} type="text" value={text} maxLength={BADGE_TEXT_MAX}
              onChange={e => setText(e.target.value)}
              placeholder="예: 추천, NEW" className="placeholder-faint"
              style={{ ...INPUT_STYLE, flex: 1, height: 30, fontSize: 13 }} />
            <button type="button" style={{ ...chipBtn(false), color: '#dc2626' }}
              onClick={() => { setText(''); setBg(''); }}>지우기</button>
          </div>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 14 }}>
            {BADGE_TEXTS.map(t => (
              <button key={t} type="button" style={chipBtn(text === t)} onClick={() => setText(t)}>{t}</button>
            ))}
          </div>

          <div style={dlg.label}>배경색 (고르지 않으면 회색)</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {BADGE_COLORS.map(c => (
              <button key={c.color} type="button" title={c.label}
                onClick={() => setBg(bg === c.color ? '' : c.color)}
                style={{
                  width: 26, height: 26, borderRadius: '50%', cursor: 'pointer', padding: 0, background: c.color,
                  border: bg === c.color ? '3px solid #1e293b' : '2px solid #e2e8f0',
                  boxShadow: bg === c.color ? '0 0 0 2px #fff inset' : 'none',
                }} />
            ))}
          </div>
        </div>
        <div style={dlg.footer}>
          <button type="button" style={{ ...dlg.btn, background: '#2563eb', color: '#fff' }}
            onClick={() => onApply?.(buildBadge(text, bg))}>적용</button>
          <button type="button" style={{ ...dlg.btn, background: '#e5e7eb', color: '#333' }} onClick={onCancel}>취소</button>
        </div>
      </div>
    </div>
  );
}

/* ── 그리드 컬럼 (편집 칸을 앞쪽에 — 매장 POS 1024 화면에서 좌측 메뉴를 펼쳐도 배지까지 보이게) ── */
const COLUMNS = [
  { key: 'gdmr_nm',   label: '분류',     width: 90 },
  { key: 'gd_id',     label: '상품ID',   width: 70 },
  { key: 'goods_nm',  label: '상품명',   width: 160 },
  { key: 'gd_uc',     label: '판매가',   width: 70, type: 'num', noSum: true },
  { key: 'gd_status', label: '상태',     width: 72, align: 'center', type: 'select', editable: true,
    options: STATUS_OPTS.map(({ value, label }) => ({ value, label })),
    cellStyle: (row) => ({ color: statusColor(row.gd_status), fontWeight: 600 }) },
  { key: 'live_yn',   label: '사용',     width: 48, type: 'checkbox' },
  { key: 'sort_no',   label: '순서',     width: 56, type: 'num', noSum: true, editable: true },
  { key: 'badge',     label: '배지',     width: 100, align: 'center',
    format: (v) => {
      const { text, bg } = parseBadge(v);
      return text ? <span style={{ cursor: 'pointer' }}><BadgeChip text={text} bg={bg} /></span>
                  : <span style={{ cursor: 'pointer', color: '#94a3b8' }}>(클릭)</span>;
    } },
  { key: 'gdt_nm',    label: '태블릿명', width: 160, editable: true },
  { key: 'gdmr_tablet_use_yn', label: '분류연동', width: 64, align: 'center',
    format: (v) => (v === 'Y' ? '연동'
      : <span style={{ color: '#dc2626', fontWeight: 600 }}
          title="상품분류 등록에서 이 분류의 'QR·태블릿 연동'을 켜야 QR 메뉴에 나옵니다.">미연동</span>) },
  { key: 'mod_usrid', label: '수정ID',   width: 80 },
  { key: 'mod_dt',    label: '수정일시', width: 140, dateFmt: 'YYYY-MM-DD HH:mm:ss' },
];

export default function GoodsTabletCret({ user, onClose }) {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [liveFilter, setLiveFilter] = useState('ALL');   // 'ALL' | 'Y' | 'N'
  const [gdmrFilter, setGdmrFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [badgeDlg, setBadgeDlg] = useState({ show: false, uid: null, value: '', goodsNm: '' });

  const uidRef = useRef(0);
  const { apiFetch } = useAbort();

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      // 사용/미사용은 화면에서 거른다 (사용을 끈 행이 바로 사라지지 않도록 전체를 받는다)
      const res = await apiFetch('/api/goods-tablet-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, live_yn: '',
      });
      if (!res) return;
      setData((res || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, apiFetch]);

  /* 브랜드/매장 변경 시 자동 조회 (PB itemchanged) */
  useEffect(() => {
    setGdmrFilter('');
    if (filters.s_id && filters.shop_id && filters.shop_id !== 'ALL') doSearch();
    else { setData([]); setSearched(false); }
  }, [filters.s_id, filters.shop_id]);

  /* 분류 목록 — 조회 결과에서 (조회 순서 = 분류 순서) */
  const gdmrList = useMemo(() => {
    const seen = new Map();
    data.forEach(r => { if (r.gdmr_id && !seen.has(r.gdmr_id)) seen.set(r.gdmr_id, r.gdmr_nm || r.gdmr_id); });
    return [...seen].map(([id, nm]) => ({ id, nm }));
  }, [data]);

  /* ── 프론트 필터 ── */
  const filteredData = useMemo(() => {
    let rows = data;
    if (liveFilter !== 'ALL') rows = rows.filter(r => r.live_yn === liveFilter);
    if (gdmrFilter) rows = rows.filter(r => r.gdmr_id === gdmrFilter);
    const kw = keyword.trim().toUpperCase();
    if (kw) {
      rows = rows.filter(r =>
        (r.goods_nm || '').toUpperCase().includes(kw) ||
        (r.gdt_nm || '').toUpperCase().includes(kw) ||
        (r.gd_id || '').toUpperCase().includes(kw));
    }
    return rows;
  }, [data, liveFilter, gdmrFilter, keyword]);

  const filteredRef = useRef(filteredData);
  filteredRef.current = filteredData;

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => r._uid === target._uid
      ? { ...r, [key]: value, _dirty: true, _chg: addChg(r._chg, [key]) } : r));
  }, []);

  /* ── 배지 셀 클릭 → 편집 창 ── */
  const handleCellSingleClick = useCallback((row, rowIdx, col) => {
    if (col.key !== 'badge') return;
    setBadgeDlg({ show: true, uid: row._uid, value: row.badge || '', goodsNm: row.goods_nm || '' });
  }, []);

  const applyBadge = useCallback((val) => {
    const uid = badgeDlg.uid;
    setData(prev => prev.map(r => (r._uid === uid && (r.badge || '') !== val)
      ? { ...r, badge: val, _dirty: true, _chg: addChg(r._chg, ['badge']) } : r));
    setBadgeDlg({ show: false, uid: null, value: '', goodsNm: '' });
  }, [badgeDlg.uid]);
  const closeBadge = useCallback(() => setBadgeDlg({ show: false, uid: null, value: '', goodsNm: '' }), []);

  /* ── 더블클릭: 상태·사용 → 해당 행~끝 일괄 적용 ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n같은 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const filtered = filteredRef.current;
        const uids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) uids.add(filtered[i]._uid);
        setData(prev => prev.map(r =>
          (uids.has(r._uid) && r[col.key] !== value)
            ? { ...r, [col.key]: value, _dirty: true, _chg: addChg(r._chg, [col.key]) } : r));
      },
    });
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length < 1) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/goods-tablet-cret/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              rows: dirtyRows.map(toSaveRow),
            }),
          });
          if (!res) return;
          showMsg(`저장 완료: ${res.saved || dirtyRows.length}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, filters, apiFetch, doSearch]);

  const onButton = (action) => {
    if (action === 'search') doSearch();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  const unlinkedCnt = useMemo(() => data.filter(r => r.gdmr_tablet_use_yn !== 'Y').length, [data]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          filters={filters}
          onFilterChange={setFilters}
          user={user}
          buttons={{ new: false, search: true, delete: false, save: true, close: true }}
          onButton={onButton}
        >
          <div className="toolbar-radio-group">
            <label><input type="radio" checked={liveFilter === 'ALL'} onChange={() => setLiveFilter('ALL')} /><span>전체</span></label>
            <label><input type="radio" checked={liveFilter === 'Y'} onChange={() => setLiveFilter('Y')} /><span>사용</span></label>
            <label><input type="radio" checked={liveFilter === 'N'} onChange={() => setLiveFilter('N')} /><span>미사용</span></label>
          </div>
          <span className="filter-label">분류</span>
          <select value={gdmrFilter} onChange={e => setGdmrFilter(e.target.value)} style={selectStyle}>
            <option value="">전체</option>
            {gdmrList.map(g => <option key={g.id} value={g.id}>{g.nm}</option>)}
          </select>
          <span className="filter-label">검색</span>
          <ClearableInput value={keyword}
            onChange={e => setKeyword(e.target.value)} onClear={() => setKeyword('')}
            placeholder="상품명·태블릿명·ID" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 150 }} />
          <span style={hintStyle} title="상태·사용 칸을 더블클릭하면 그 행부터 마지막 행까지 같은 값으로 바꿉니다.">
            상태·사용 더블클릭 = 아래로 일괄 적용
          </span>
          {unlinkedCnt > 0 && (
            <span style={{ ...hintStyle, color: '#dc2626' }}
              title="상품분류 등록에서 해당 분류의 'QR·태블릿 연동'을 켜세요.">
              분류 미연동 {unlinkedCnt}건은 QR 메뉴에 안 나옵니다
            </span>
          )}
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={filteredData}
          onCellChange={handleCellChange}
          onCellSingleClick={handleCellSingleClick}
          onCellDblClick={handleCellDblClick}
          excelName="태블릿상품관리"
          showFooter
          cancelField="live_yn"
          emptyMessage={searched
            ? "조회 결과가 없습니다. 상품 등록에서 '태블릿/QR 연동'을 체크한 상품만 나옵니다."
            : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : undefined} />
      <BadgeEditDialog show={badgeDlg.show} goodsNm={badgeDlg.goodsNm} value={badgeDlg.value}
        onApply={applyBadge} onCancel={closeBadge} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}

const hintStyle = { fontSize: 11, color: '#6b7280', whiteSpace: 'nowrap', flexShrink: 0 };

/* 배지 편집 창 스타일 (ConfirmDialog 와 같은 톤) */
const dlg = {
  overlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.35)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000,
  },
  box: {
    background: '#fff', borderRadius: 10, width: 380, maxWidth: 'calc(100vw - 32px)',
    boxShadow: '0 8px 30px rgba(0,0,0,0.18)', overflow: 'hidden',
    fontFamily: "'Pretendard', -apple-system, BlinkMacSystemFont, sans-serif",
  },
  header: {
    padding: '8px 16px', background: '#eff6ff', borderBottom: '2px solid #2563eb',
    fontSize: 13, fontWeight: 700, color: '#2563eb', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  },
  headerSub: { fontWeight: 500, color: '#475569' },
  body: { padding: '14px 18px' },
  preview: {
    minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12,
    background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8,
  },
  label: { fontSize: 12, color: '#64748b', marginBottom: 6 },
  footer: { display: 'flex', gap: 10, justifyContent: 'center', padding: '0 18px 16px' },
  btn: { padding: '8px 28px', fontSize: 13, fontWeight: 700, borderRadius: 6, cursor: 'pointer', border: 'none' },
};
