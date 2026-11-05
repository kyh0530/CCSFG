/**
 * BsnGoodsBomRtv – 레시피 분석 (영업분석 > 레시피 분석)
 * PB 원본: w_bsn_goods_bom_rtv (ccBussiness_Etc.pbl) / 메뉴 m_bsn_goods_bom_rtv
 * API: backend/business/bsn_goods_bom_rtv_router.py (/api/goods-bom) · 그리드 배치 /api/pbdw/specs
 *
 * 탭1 '상품 - 재료내역' : 상품(그룹 줄: 판매 수량·총액·투입 금액 합·상품 이익·이익률) 아래 레시피 재료별 투입량·투입 금액·구매 원가
 * 탭2 '재료 - 상품내역' : 재료(그룹 줄: 투입량 합·투입 합계) 아래 그 재료를 쓰는 상품과 비율(%)
 * 그리드는 PB DataWindow 그대로(PbGrid 그룹 머리줄). 조회는 선택된 탭만(PB 와 같음).
 * 품목명 검색: PB sle_gd_nm → 탭1 결과 안에서 상품명 필터(PB 도 탭1 에만 적용).
 *   PB 의 대분류·중분류 선택칸은 필터 식이 이 DataWindow 에 없는 칸(gdmr_id·goods_minor_gdmj_id)을 가리켜 PB 에서도 동작하지 않음 → 옮기지 않음.
 * 합계(§26): 상품·재료 줄 값은 그룹마다 한 번만 더함(PbGrid). 단위가 섞인 수량(투입량·재료량)과 줄마다 반복된 값(구매량·구매합계, 탭2 판매 수량·총액)은 noSum.
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_term 계산 그대로)
 */
import React, { useEffect, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

/* PB ddlb_term: 사용자 선택·오늘·어제·이번달·지난달 (계산식은 pbTerm.js 에 원본 식과 함께) */
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const TABS = [
  { key: 'gd', label: '상품 - 재료내역', dw: 'd_bsn_goods_bom_rtv_gd', noSum: ['gdbe_sum_qty', 'gdbe_gdbe_qty', 'sog_qty', 'sog_amt'] },
  { key: 'bom', label: '재료 - 상품내역', dw: 'd_bsn_goods_bom_rtv_bom', noSum: ['gdbe_sum_qty', 'goods_bom_entry_gdbe_qty', 'sbg_odr_qty', 'sbg_real_amt'] },
];

const BsnGoodsBomRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [tab, setTab] = useState('gd');
  const [kw, setKw] = useState('');
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const cur = TABS.find((t) => t.key === tab);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: TABS.map((t) => t.dw).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  /* PB ue_filter: gd_nm LIKE '%검색어(대문자)%' — 탭1 만 */
  const rowFilter = useMemo(() => {
    const k = kw.trim().toUpperCase();
    if (tab !== 'gd' || !k) return undefined;
    return (r) => String(r.gd_nm ?? '').toUpperCase().includes(k);
  }, [kw, tab]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/goods-bom/list', {
        kind: tab, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (d) setRes((p) => ({ ...p, [tab]: d }));
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExcel = () => {
    const r = res[tab];
    const rows = r ? (rowFilter ? r.rows.filter(rowFilter) : r.rows) : [];
    if (!rows.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel({ ...r, rows }, specs, `레시피분석_${cur.label.replace(/\s/g, '')}_${dates.fromDate}_${dates.toDate}`);
  };

  const spec = specs[cur.dw];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        {tab === 'gd' && (
          <ClearableInput value={kw} onChange={(e) => setKw(e.target.value)} onClear={() => setKw('')}
            placeholder="품목명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 150 }} />
        )}
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res[tab]
          ? <PbGrid spec={spec} data={res[tab]} filter={rowFilter} noSum={cur.noSum} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnGoodsBomRtv;
