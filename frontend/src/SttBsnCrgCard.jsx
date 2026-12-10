/**
 * SttBsnCrgCard – 카드사별 분석 (매출분석, PB 메뉴 m_stt_bsn_crg_card)  [CCSFG 2026-12-10 PB 양식으로 다시 짬]
 *
 * PB 원본 w_stt_bsn_crg_card — 탭·라디오마다 DataWindow 하나 (TABS 의 dw)
 *   집계 분석: 전체(매출)(처음, 브랜드 없이도 조회) · 전체 카드 · 매출 · 미/선수금 카드 입금 · 상품권 판매 · 선불카드 구매
 *   카드사별 세부 내역: 전체 · 매출(처음) · 상품권 판매 · 미/선수금 카드 입금 · 선불카드 구매 — 카드사마다 소계
 *   전체 승인 내역: 위와 같은 5개(처음 매출) + 포스승인·단말기승인 체크(apv_flag Y/N) + 매장정보 검색('!' 로 시작하면 제외)
 *   단말기승인 내역: 인쇄 양식(PbReport) · 단말기승인 월별 금액: 월 하나, 날짜 칸 1~말일
 * 기간: 처음 이번 달 1일 ~ 어제 (PB em_fm·em_to)
 * 신화푸드 회신(2026-12-10): 카드사 개수·이름·금액 불일치, 전체(매출) 없음, 빌 평균 단가·VAN 명칭·승인일수·소계·매장명 없음, 월별 합계 없음 → PB 양식 그대로
 * API: backend/business/stt_bsn_crg_card_router.py (/api/stt-bsn-crg-card/list?kind=)
 */
import React, { useCallback, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import MonthPicker from './MonthPicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';
import PbReport, { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { pbTermPresets, firstOfMonth, relDate, ymd } from './pbTerm';

const TABS = [
  { key: 'sum', label: '집계 분석', first: 'bsn_all', radios: [
    { v: 'bsn_all', l: '전체(매출)', dw: 'd_stt_bsn_crg_sum_all', noBrand: true },
    { v: 'all', l: '전체 카드', dw: 'd_bsn_crg_card_sum_all' },
    { v: 'acq', l: '매출', dw: 'd_stt_bsn_crg_acq' },
    { v: 'bct', l: '미/선수금 카드 입금', dw: 'd_bsn_crg_card_sum_bct' },
    { v: 'bec', l: '상품권 판매', dw: 'd_bsn_crg_card_sum_bec' },
    { v: 'ppc', l: '선불카드 구매', dw: 'd_bsn_crg_card_sum_ppc' },
  ] },
  { key: 'acq', label: '카드사별 세부 내역', first: 'bsn', radios: [
    { v: 'all', l: '전체', dw: 'd_bsn_crg_card_acq_all' },
    { v: 'bsn', l: '매출', dw: 'd_bsn_crg_card_acq' },
    { v: 'bec', l: '상품권 판매', dw: 'd_bsn_crg_card_acq_bec' },
    { v: 'bct', l: '미/선수금 카드 입금', dw: 'd_bsn_crg_card_acq_bct' },
    { v: 'ppc', l: '선불카드 구매', dw: 'd_bsn_crg_card_acq_ppc' },
  ] },
  { key: 'dtl', label: '전체 승인 내역', first: 'bsn', radios: [
    { v: 'all', l: '전체', dw: 'd_bsn_crg_card_all' },
    { v: 'bsn', l: '매출', dw: 'd_bsn_crg_card' },
    { v: 'bec', l: '상품권 판매', dw: 'd_bsn_crg_card_bec' },
    { v: 'bct', l: '미/선수금 카드 입금', dw: 'd_bsn_crg_card_bct' },
    { v: 'ppc', l: '선불카드 구매', dw: 'd_bsn_crg_card_ppc' },
  ] },
  { key: 'mkr', label: '단말기승인 내역', first: 'dtl', radios: [{ v: 'dtl', l: '', dw: 'd_bsn_apv_mkr_dtl', report: true }] },
  { key: 'mkr_m', label: '단말기승인 월별 금액', first: 'month', radios: [{ v: 'month', l: '', dw: 'd_bsn_apv_mkr_month', kind: 'mkr_month' }] },
];
const DWS = TABS.flatMap((t) => t.radios.map((r) => r.dw));
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);
// 카드사마다 겹치는 날수는 더하지 않는다 (PB 도 합계 없음)
const NO_SUM = ['sdc_day', 'cnt_dt'];

const SttBsnCrgCard = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: ymd(relDate(new Date(), -1)) }));
  const [month, setMonth] = useState(() => ymd(relDate(new Date(), -1)).slice(0, 7));   // PB em_1 = 어제의 달
  const [tab, setTab] = useState('sum');
  const [radio, setRadio] = useState(() => Object.fromEntries(TABS.map((t) => [t.key, t.first])));
  const [posOn, setPosOn] = useState(true);    // PB cbx_1 포스승인
  const [tmlOn, setTmlOn] = useState(true);    // PB cbx_2 단말기승인
  const [memo, setMemo] = useState('');        // PB sle_1 매장정보 검색
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };
  const specs = usePbSpecs(DWS);

  const curTab = TABS.find((t) => t.key === tab);
  const cur = curTab.radios.find((r) => r.v === radio[tab]);
  const kind = cur.kind || `${tab}_${cur.v}`;

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id && !cur.noBrand) { showMsg('브랜드를 선택하세요.'); return; }
    let { fromDate: fm, toDate: to } = dates;
    if (kind === 'mkr_month') {
      const [y, m] = month.split('-').map(Number);
      fm = `${month}-01`; to = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    }
    setLoading(true);
    try {
      const d = await apiFetch('/api/stt-bsn-crg-card/list', {
        kind, h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL', fm_dt: fm, to_dt: to,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [kind]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, month, kind, cur, apiFetch]);

  /* PB dw_3.ue_filter — 매장정보(대문자로 찾기, '!' 로 시작하면 제외) · 포스승인 · 단말기승인 */
  const dtlFilter = useMemo(() => {
    const q = memo.trim();
    if (!q && posOn && tmlOn) return undefined;
    const not = q.startsWith('!');
    const k = (not ? q.slice(1) : q).toUpperCase();
    return (r) => (posOn || r.apv_flag === 'N') && (tmlOn || r.apv_flag === 'Y')
      && (!k || String(r.shop_memo ?? '').toUpperCase().includes(k) !== not);
  }, [memo, posOn, tmlOn]);

  const data = res[kind];
  const spec = specs[cur.dw];
  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        {kind === 'mkr_month'
          ? <MonthPicker value={month} onChange={setMonth} label="조회월" />
          : <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} presets={PRESETS} />}
      </PageToolbar>
      <div className="tab-header">
        {TABS.map((t) => <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>
      {curTab.radios.length > 1 && (
        <div style={{ display: 'flex', gap: 12, padding: '6px 10px', borderBottom: '1px solid #e5e7eb', alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="toolbar-radio-group">
            {curTab.radios.map((r) => (
              <label key={r.v}><input type="radio" name={`card_${tab}`} checked={radio[tab] === r.v} onChange={() => setRadio((p) => ({ ...p, [tab]: r.v }))} /><span>{r.l}</span></label>
            ))}
          </div>
          {tab === 'dtl' && (
            <>
              <ClearableInput value={memo} onChange={(e) => setMemo(e.target.value)} onClear={() => setMemo('')} placeholder="매장정보 검색"
                className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }} />
              <label style={{ fontSize: 12.5 }}><input type="checkbox" checked={posOn} onChange={(e) => setPosOn(e.target.checked)} /> 포스승인</label>
              <label style={{ fontSize: 12.5 }}><input type="checkbox" checked={tmlOn} onChange={(e) => setTmlOn(e.target.checked)} /> 단말기승인</label>
            </>
          )}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {!spec || !data ? <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>
          : cur.report
            ? <div style={{ display: 'inline-block', background: '#fff' }}><PbReport specs={specs} data={data.rows.length ? data : null} printTitle="단말기 승인 현황" emptyText="조회된 자료가 없습니다." /></div>
            : <PbGrid key={kind} spec={spec} data={data} noSum={NO_SUM} filter={tab === 'dtl' ? dtlFilter : undefined}
                excelName={`카드사별분석_${curTab.label}${cur.l ? `_${cur.l.replace('/', '')}` : ''}_${data.args.fm_dt}_${data.args.to_dt}`} />}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnCrgCard;
