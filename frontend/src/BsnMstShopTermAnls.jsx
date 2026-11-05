/**
 * BsnMstShopTermAnls – 매장별 분석 (매출분석 > 매장별 분석)
 * PB 원본: w_bsn_mst_shop_term_anls (ccBussiness.pbl) / 메뉴 m_bsn_mst_shop_term_anls
 * API: backend/business/bsn_mst_shop_term_anls_router.py (/api/bsn-mst-shop-term-anls)
 *
 * PB 에서 보이는 탭은 '일별순판매현황'(d_bsn_mst_shop_term_anls) 하나 — 탭2·3 은 PB 에서 숨김 → 전환 안 함
 * 교차표: 행 = 영업일자, 열 = 매장(매장명 가나다순) × [순매출 A · 객수 B · 객단가 C], 오른쪽 SUM A·SUM B, 아래 Total
 *   · 순매출 = 마감 매출 공급가액(SB_VOS_AMT) — PB 그대로
 * 조건: 브랜드 + 기간 (매장 조건 없음 → hideShop). 언어 KOR/JPN = 제목·매장명(JPN 은 매장 영문/일문명 SHOP_IF_NM)
 * PB open: 매장 계정(ccu_st='S')은 "사용 권한이 없습니다." (서버도 403)
 */
import React, { useState, useMemo, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_bsn_mst_shop_term_anls';

/* PB 머리글 문구 (if(lang = 'KOR', ..., ...)) */
const TXT = {
  KOR: { tab: '일별순판매현황', dt: '영업일자', a: '순매출 A', b: '객수 B', c: '객단가 C' },
  JPN: { tab: '日付別売上現況', dt: '日付',     a: '純売上 A', b: '顧客数 B', c: '客単価 C' },
};

/** (매장, 일자) 행 → 일자별 한 줄 + 매장별 A·B·C 컬럼 (PB crosstab: columns=shop_nm, rows=bsn_dt) */
const pivot = (rows, lang) => {
  const t = TXT[lang];
  const shops = [...new Set(rows.map(r => r.shop_nm))].sort((x, y) => String(x).localeCompare(String(y), 'ko'));
  const idx = new Map(shops.map((s, i) => [s, i]));
  const byDt = new Map();
  for (const r of rows) {
    const dt = String(r.bsn_dt).slice(0, 10);
    if (!byDt.has(dt)) byDt.set(dt, { bsn_dt: dt, sum_a: 0, sum_b: 0 });
    const o = byDt.get(dt); const i = idx.get(r.shop_nm);
    o[`a_${i}`] = (o[`a_${i}`] || 0) + (Number(r.sb_vos_amt) || 0);
    o[`b_${i}`] = (o[`b_${i}`] || 0) + (Number(r.sb_vst_cnt) || 0);
    o[`c_${i}`] = (o[`c_${i}`] || 0) + (Number(r.vst_amt) || 0);
    o.sum_a += Number(r.sb_vos_amt) || 0;
    o.sum_b += Number(r.sb_vst_cnt) || 0;
  }
  const columns = [{ key: 'bsn_dt', label: t.dt, width: 96, align: 'center' }];
  shops.forEach((s, i) => {
    columns.push({ key: `a_${i}`, label: `${s} ${t.a}`, width: 120, type: 'num', format: (v) => (v == null ? '' : Math.round(v).toLocaleString()) });
    columns.push({ key: `b_${i}`, label: `${s} ${t.b}`, width: 92, type: 'num' });
    columns.push({ key: `c_${i}`, label: `${s} ${t.c}`, width: 100, type: 'num', format: (v) => (v == null ? '' : Math.round(v).toLocaleString()) });
  });
  columns.push({ key: 'sum_a', label: 'SUM A', width: 120, type: 'num', format: (v) => Math.round(v || 0).toLocaleString() });
  columns.push({ key: 'sum_b', label: 'SUM B', width: 92, type: 'num' });
  return { columns, data: [...byDt.values()].sort((x, y) => (x.bsn_dt < y.bsn_dt ? -1 : 1)) };
};

const BsnMstShopTermAnls = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [lang, setLang] = useState('KOR');
  const [rows, setRows] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const noAuth = user?.ccu_st === 'S';   // PB open 이벤트

  const grid = useMemo(() => pivot(rows || [], lang), [rows, lang]);

  const doSearch = async () => {
    if (noAuth) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-mst-shop-term-anls/list', {
        h_id: filters.h_id, s_id: filters.s_id, fm_dt: dates.fromDate, to_dt: dates.toDate, lang,
      });
      if (d) setRows(d);
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  /* 언어를 바꾸면 매장명(JPN=SHOP_IF_NM)도 바뀌므로, 이미 조회했다면 다시 조회 */
  const firstLang = useRef(true);
  useEffect(() => {
    if (firstLang.current) { firstLang.current = false; return; }
    if (rows) doSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters} hideShop
        buttons={{ new: false, search: !noAuth, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
        <div className="toolbar-radio-group">
          {['KOR', 'JPN'].map(l => (
            <label key={l}><input type="radio" name="shop-anls-lang" checked={lang === l} onChange={() => setLang(l)} />{l}</label>
          ))}
        </div>
      </PageToolbar>

      <div className="tab-header">
        <button type="button" className="tab-btn active">{TXT[lang].tab}</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid key={`${lang}_${grid.columns.length}`} menuId={MENU_ID} gridId="dw_1" columns={grid.columns} data={grid.data}
          showFooter cancelField="" excelName="매장별분석" sheetName={TXT[lang].tab}
          emptyMessage={noAuth ? '사용 권한이 없습니다. (매장 계정)' : rows ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstShopTermAnls;
