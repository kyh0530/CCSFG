/**
 * CustomerMngRtv – 고객 포인트 소멸 (고객관리 > 고객 포인트 소멸)
 * PB 원본: w_customer_mng_rtv (ccCustomer.pbl) / 메뉴 m_customer_mng_rtv
 * API: backend/business/customer_mng_rtv_router.py (/api/customer-mng) · 그리드 배치 /api/pbdw/specs
 *
 * 탭 '소멸 포인트' : 조회월 기준 소멸 예정 P(1년 전 같은 달 적립분 중 남은 것)·실 소멸 P 와 고객 정보 — PB 그리드 그대로(PbGrid)
 *   (webCC 포인트 대시보드 CustomerPoints 대신 PB 그대로 — 2026-10-20 사용자 결정, docs/ccsfg-compare-customer.md)
 * 고객명·전화번호·고객ID('!' 로 시작하면 제외)·전체/가입/탈퇴·가입일 기간은 PB 의 결과 안 거르기 — 이름·전화를 가려 보내므로
 *   서버가 원래 값으로 거른다 → Enter 또는 [조회] 때 적용 (PB 는 입력 즉시).
 * 개인정보: 고객명·전화는 가린 값, 권한자에게만 [원본 보기].
 */
import React, { useEffect, useState } from 'react';
import PageToolbar from './PageToolbar';
import MonthPicker from './MonthPicker';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { firstOfMonth, todayStr } from './pbTerm';

const DW = 'd_customer_mng_rtv';
const thisMonth = () => todayStr().slice(0, 7);   // PB uo_em_month: String(Today(), 'YYYY-MM')

const CustomerMngRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [month, setMonth] = useState(thisMonth);
  const [kw, setKw] = useState({ nm: '', tel: '', id: '' });
  const [live, setLive] = useState('A');
  const [useJoin, setUseJoin] = useState(false);
  const [join, setJoin] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [unmask, setUnmask] = useState(false);
  const [canUnmask, setCanUnmask] = useState(false);
  const [spec, setSpec] = useState(null);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW]))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async (um = unmask) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/customer-mng/list', {
        h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', month,
        kw_nm: kw.nm, kw_tel: kw.tel, kw_id: kw.id, live,
        join_fm: useJoin ? join.fromDate : '', join_to: useJoin ? join.toDate : '', unmask: um ? 'Y' : 'N',
      });
      if (d) { setRes(d); setCanUnmask(!!d.can_unmask); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleUnmask = (v) => { setUnmask(v); if (res) doSearch(v); };
  const onEnter = (e) => { if (e.key === 'Enter') doSearch(); };
  const kwInput = (k, ph) => (
    <ClearableInput value={kw[k]} onChange={(e) => setKw((p) => ({ ...p, [k]: e.target.value }))} onClear={() => setKw((p) => ({ ...p, [k]: '' }))}
      onKeyDown={onEnter} placeholder={ph} className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }} />
  );

  const doExcel = () => {
    if (!res?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(res, { [DW]: spec }, `고객포인트소멸_${month}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
          <MonthPicker value={month} onChange={setMonth} label="조회월" />
          {kwInput('nm', '고객명 검색')}
          {kwInput('tel', '전화번호 검색')}
          {kwInput('id', '고객ID 검색')}
          <span className="toolbar-radio-group">
            {[['A', '전체'], ['Y', '가입'], ['N', '탈퇴']].map(([v, t]) => (
              <label key={v}><input type="radio" checked={live === v} onChange={() => setLive(v)} /> {t}</label>
            ))}
          </span>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={useJoin} onChange={(e) => setUseJoin(e.target.checked)} /> 가입일
          </label>
          {useJoin && <DateRangePicker fromDate={join.fromDate} toDate={join.toDate} onChange={setJoin} label="" />}
          {canUnmask && (
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
              <input type="checkbox" checked={unmask} onChange={(e) => toggleUnmask(e.target.checked)} /> 원본 보기
            </label>
          )}
          <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className="tab-btn active">소멸 포인트</button>
        <span style={{ marginLeft: 12, fontSize: 12, color: '#6b7280' }}>검색어·가입/탈퇴·가입일은 Enter 또는 [조회]를 누르면 적용됩니다. 고객명·전화번호는 가려서 보입니다.</span>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res
          ? <PbGrid excelMask spec={spec} data={res} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerMngRtv;
