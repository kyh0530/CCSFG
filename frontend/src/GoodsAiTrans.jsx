/**
 * GoodsAiTrans - 상품 다국어 자동전환 (메뉴 m_goods_ai_trans, 상품관리 > 상품PLU 관리 바로 아래)
 *
 * 키오스크·태블릿에 보이는 상품명·상품설명·분류명을 AI 로 영어·중국어·일본어로 바꿔 바로 저장한다.
 * 모든 매장에 보이는 메뉴다 — 번역이 비어 있는 상품을 보여줘 관심을 끌고,
 *   · AI 기능 사용이 켜진 매장 : 바로 번역 (매장당 월 AI 사용 금액 한도 — 2026-09-30 건수 → 금액, 모든 AI 기능 공통)
 *   · 꺼진 매장               : 매장당 1회 20개 무료 체험 (실제 반영)
 *   · 체험을 다 쓴 매장        : "사용하려면 설치 대리점에 연락하세요" 안내 (구독은 오프라인 관리)
 * 2026-09-30 상품등록·유통형 상품등록·상품분류 등록 화면의 [AI 다국어] 버튼은 이 메뉴로 일원화하며 제거했다.
 *
 * 백엔드: /api/ai-translate (backend/ai/translate/ai_translate_router.py · ai_translate_db.py)
 *   /list   목록(조회 전용)   /status 사용 허용·체험·한도   /goods · /minor 번역 실행(번역 창)
 * 번역을 손으로 고치는 것은 상품등록(분류등록) 화면에서 한다 — 고친 번역은 그 브랜드에서 다시 쓰인다.
 * 상품 탭 분류 검색조건: 조회할 때 소분류 목록(/list?kind=minor)도 받아 "분류명 (개수)" 로 보여준다.
 *   고른 분류가 곧 번역 대상 범위다 ([지금 목록 N개 번역]).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import AiTranslateDialog, { patchAiRows } from './AiTranslateDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import { quotaText } from './aiUtils';

const MENU_ID = 'm_goods_ai_trans';

const TABS = [['goods', '상품'], ['minor', '분류']];
const KEY_COL = { goods: 'gd_id', minor: 'gdmr_id' };
const NAME_COL = { goods: 'gd_nm', minor: 'gdmr_nm' };
// 번역 칸 (목록 API 가 알려준 컬럼만 보여준다 — 센터마다 상품설명 컬럼이 없을 수 있음)
const TRANS_COLS = {
  goods: [
    ['gd_eng_nm', '상품명(영어)', 150], ['gd_chn_nm', '상품명(중국어)', 150], ['gd_jpn_nm', '상품명(일본어)', 150],
    ['gd_desc_eng', '상품설명(영어)', 200], ['gd_desc_chn', '상품설명(중국어)', 200], ['gd_desc_jpn', '상품설명(일본어)', 200],
  ],
  minor: [['gdmr_eng_nm', '분류명(영어)', 150], ['gdmr_chn_nm', '분류명(중국어)', 150], ['gdmr_jpn_nm', '분류명(일본어)', 150]],
};
// "번역 안 된 것만" 판단에 쓰는 이름 칸 (영·중·일)
const RATE_COLS = {
  goods: [['gd_eng_nm', '영어'], ['gd_chn_nm', '중국어'], ['gd_jpn_nm', '일본어']],
  minor: [['gdmr_eng_nm', '영어'], ['gdmr_chn_nm', '중국어'], ['gdmr_jpn_nm', '일본어']],
};

const NO_MINOR = '__none__';      // 분류 검색조건 "분류 없음" (분류 목록에 없는 gdmr_id)
const isEmpty = (v) => !String(v ?? '').trim();
const emptyCell = (v) => (isEmpty(v) ? <span style={{ color: '#f43f5e', fontSize: 11 }}>비어 있음</span> : v);
// 상품설명은 원문(Memo)이 없으면 번역할 것이 없다 → 빨간 "비어 있음" 대신 회색 "원문 없음"
const descCell = (v, row) => (!isEmpty(v) ? v
  : isEmpty(row?.memo) ? <span style={{ color: '#cbd5e1', fontSize: 11 }}>원문 없음</span> : emptyCell(v));

export default function GoodsAiTrans({ user, onClose }) {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('goods');
  const [rows, setRows] = useState([]);
  const [cols, setCols] = useState([]);
  const [status, setStatus] = useState(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const [withUnused, setWithUnused] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [minors, setMinors] = useState([]);        // 상품 탭 분류 검색조건용 소분류 목록
  const [gdmrId, setGdmrId] = useState('');        // '' = 전체, NO_MINOR = 분류 없음
  const [aiOpen, setAiOpen] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const doSearch = useCallback(async (which = tab) => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', kind: which };
      const opts = { signal: ctrl.signal };
      const [list, st, mn] = await Promise.all([
        apiFetchRaw('/api/ai-translate/list', params, opts),
        apiFetchRaw('/api/ai-translate/status', params, opts).catch(e => ({ allowed: false, reason: e.message })),
        // 상품 탭: 분류 검색조건 목록 (분류명만 쓴다)
        which === 'goods'
          ? apiFetchRaw('/api/ai-translate/list', { ...params, kind: 'minor' }, opts).catch(() => null)
          : Promise.resolve(null),
      ]);
      setRows(list?.rows || []);
      setCols(list?.cols || []);
      setStatus(st);
      if (mn) {
        const m = (mn.rows || []).map(r => ({ gdmr_id: String(r.gdmr_id), gdmr_nm: r.gdmr_nm || '' }));
        setMinors(m);
        setGdmrId(prev => (!prev || prev === NO_MINOR || m.some(x => x.gdmr_id === prev) ? prev : ''));
      }
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg(`조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [filters.h_id, filters.s_id, filters.shop_id, tab, showMsg]);

  // 상단 브랜드·매장을 바꾸면 다시 조회 (한 번 조회한 뒤부터)
  const prevRef = useRef(filters);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (searched && filters.s_id) doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeTab = (k) => {
    if (k === tab) return;
    setTab(k); setRows([]); setCols([]);
    if (searched) doSearch(k);
  };

  const onButton = (action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  };

  const transCols = useMemo(() => TRANS_COLS[tab].filter(([k]) => cols.includes(k)), [tab, cols]);
  const nameCols = useMemo(() => RATE_COLS[tab].filter(([k]) => cols.includes(k)), [tab, cols]);

  const liveRows = useMemo(() => rows.filter(r => withUnused || (r.live_yn || 'Y') === 'Y'), [rows, withUnused]);

  // 분류 검색조건: 지금 목록(사용 안 함 포함 여부 반영)에 상품이 있는 분류만, 분류 순서대로 "분류명 (개수)"
  const minorOptions = useMemo(() => {
    if (tab !== 'goods') return [];
    const cnt = {};
    liveRows.forEach(r => { const k = String(r.gdmr_id ?? ''); cnt[k] = (cnt[k] || 0) + 1; });
    const known = new Set(minors.map(m => m.gdmr_id));
    const opts = minors.filter(m => cnt[m.gdmr_id]).map(m => ({ value: m.gdmr_id, label: `${m.gdmr_nm || m.gdmr_id} (${numFmt(cnt[m.gdmr_id])})` }));
    const none = Object.keys(cnt).filter(k => !known.has(k)).reduce((s, k) => s + cnt[k], 0);
    if (none) opts.push({ value: NO_MINOR, label: `분류 없음 (${numFmt(none)})` });
    return opts;
  }, [tab, liveRows, minors]);
  const knownMinor = useMemo(() => new Set(minors.map(m => m.gdmr_id)), [minors]);

  const viewRows = useMemo(() => {
    const kw = keyword.trim();
    return liveRows.filter(r => {
      if (tab === 'goods' && gdmrId) {
        const g = String(r.gdmr_id ?? '');
        if (gdmrId === NO_MINOR ? knownMinor.has(g) : g !== gdmrId) return false;
      }
      if (kw && !String(r[NAME_COL[tab]] || '').includes(kw)) return false;
      if (onlyEmpty && !nameCols.some(([k]) => isEmpty(r[k]))) return false;
      return true;
    });
  }, [liveRows, keyword, onlyEmpty, nameCols, tab, gdmrId, knownMinor]);

  /* 합계줄: 번역 칸마다 "채움 / 전체" (지금 목록 기준). 상품설명은 원문(Memo)이 있는 상품만 전체로 센다.
     값은 ref 로 읽는다 — columns 배열이 바뀌면 DataGrid(useGridConfig)가 컬럼 설정을 초기화하고
     저장된 설정을 다시 불러오므로, 번역할 때마다 columns 를 새로 만들지 않는다. */
  const fillCountRef = useRef({});
  fillCountRef.current = useMemo(() => {
    const out = {};
    transCols.forEach(([k]) => {
      const base = k.startsWith('gd_desc') ? viewRows.filter(r => !isEmpty(r.memo)) : viewRows;
      out[k] = { filled: base.filter(r => !isEmpty(r[k])).length, total: base.length };
    });
    return out;
  }, [viewRows, transCols]);

  const columns = useMemo(() => {
    const base = tab === 'goods'
      ? [{ key: 'gd_id', label: 'ID', width: 80 }, { key: 'gd_nm', label: '상품명', width: 200 }]
      : [{ key: 'gdmr_id', label: 'ID', width: 80 }, { key: 'gdmr_nm', label: '분류명', width: 160 }];
    const trans = transCols.map(([key, label, width]) => ({
      key, label, width, format: key.startsWith('gd_desc') ? descCell : emptyCell,
      footerValue: () => {
        const c = fillCountRef.current[key] || { filled: 0, total: 0 };
        return (
          <span style={{ color: c.total && c.filled < c.total ? '#e11d48' : '#047857' }}>
            채움 {numFmt(c.filled)} / {numFmt(c.total)}
          </span>
        );
      },
    }));
    const tail = [{ key: 'live_yn', label: '사용', width: 50, align: 'center' }];
    if (tab === 'goods' && transCols.some(([k]) => k.startsWith('gd_desc'))) {
      tail.unshift({ key: 'memo', label: 'Memo(상품설명 원문)', width: 200 });
    }
    return [...base, ...trans, ...tail];
  }, [tab, transCols]);

  const applyAiRows = useCallback((updated) => {
    setRows(prev => patchAiRows(prev, updated, KEY_COL[tab]));
  }, [tab]);

  const closeAi = () => {
    setAiOpen(false);
    doSearch();          // 한도·체험 남은 개수와 목록을 새로 (번역이 반영된 값 확인)
  };

  const ids = useMemo(() => viewRows.map(r => String(r[KEY_COL[tab]])), [viewRows, tab]);
  const canTranslate = searched && status?.allowed && ids.length > 0;
  const noun = tab === 'goods' ? '상품' : '분류';

  let banner = null;
  if (searched && status) {
    if (!status.allowed) {
      banner = { bg: '#fef2f2', fg: '#991b1b', text: status.reason || 'AI 기능을 쓸 수 없습니다.' };
    } else if (status.trial) {
      banner = { bg: '#fdf4ff', fg: '#86198f', text: `🎁 ${status.trial_msg}` };
    } else {
      banner = { bg: '#ecfeff', fg: '#155e75', text: `AI 기능 사용 중 · ${quotaText(status)}` };
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      />

      {/* 2행: 탭 + 필터 + 번역 실행 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px', flexWrap: 'wrap',
                    borderBottom: '1px solid #e0e0e0', background: '#fafafa', minHeight: 34 }}>
        <div className="tab-header">
          {TABS.map(([k, l]) => (
            <button type="button" key={k} className={`tab-btn ${tab === k ? 'active' : ''}`}
                    onClick={() => changeTab(k)}>{l}</button>
          ))}
        </div>
        <div style={{ width: 1, height: 22, background: '#ccc', margin: '0 4px' }} />
        {tab === 'goods' && (
          <>
            <label className="filter-label">분류</label>
            <select value={gdmrId} onChange={e => setGdmrId(e.target.value)} style={{ ...INPUT_STYLE, width: 170 }}>
              <option value="">전체</option>
              {minorOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </>
        )}
        <label className="filter-label">{noun}명</label>
        <ClearableInput value={keyword} onChange={e => setKeyword(e.target.value)} onClear={() => setKeyword('')}
          placeholder={`${noun}명 검색`} className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }} />
        <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3 }}>
          <input type="checkbox" checked={onlyEmpty} onChange={e => setOnlyEmpty(e.target.checked)} />
          번역 안 된 것만
        </label>
        <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3 }}>
          <input type="checkbox" checked={withUnused} onChange={e => setWithUnused(e.target.checked)} />
          사용 안 함 포함
        </label>
        <button type="button" disabled={!canTranslate} onClick={() => setAiOpen(true)}
          title={status && !status.allowed ? status.reason : '지금 목록을 번역합니다'}
          style={{
            marginLeft: 'auto', height: 26, padding: '0 12px', fontSize: 12, fontWeight: 700, borderRadius: 6,
            border: `1px solid ${canTranslate ? '#0e7490' : '#cbd5e1'}`,
            background: canTranslate ? '#0e7490' : '#f1f5f9', color: canTranslate ? '#fff' : '#94a3b8',
            cursor: canTranslate ? 'pointer' : 'not-allowed',
          }}>
          🌐 지금 목록 {numFmt(ids.length)}개 번역
        </button>
      </div>

      {banner && (
        <div style={{ margin: '8px 10px', padding: '7px 10px', borderRadius: 6, fontSize: 12, lineHeight: 1.6,
                      background: banner.bg, color: banner.fg }}>
          {banner.text}
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID} gridId={tab} columns={columns} data={viewRows} showFooter
          excelName={`${noun}_다국어`} cancelField="live_yn"
          emptyMessage={searched
            ? (onlyEmpty ? `번역이 필요한 ${noun}이(가) 없습니다.` : '조회 결과가 없습니다.')
            : '조회 버튼을 눌러 우리 매장 다국어 준비 상태를 확인하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AiTranslateDialog
        show={aiOpen} kind={tab} filters={filters} ids={ids}
        onApplied={applyAiRows} onClose={closeAi} onMsg={showMsg}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
