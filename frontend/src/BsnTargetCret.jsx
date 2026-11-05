/**
 * BsnTargetCret – 영업 목표 분석 (경영관리 > 영업 목표 분석)  [CCSFG 2026-10-22]
 * PB 원본: w_bsn_target_cret (ccBussiness_Etc.pbl) / 메뉴 m_bsn_target_cret
 * API: backend/business/bsn_target_cret_router.py (/api/bsn-target/target · /repair) · 양식 배치 /api/pbdw/specs
 *
 * 탭 '목표 조회'   라디오 매출·자재·인건비·소모품 → PB 양식(그래프 + 월별 표) 그대로 PbReport. 매장 필수.
 *                  라디오를 바꾸면 PB 처럼 양식만 바뀌고 다시 [조회]. 소모품일 때만 [도움말] (PB pb_1)
 * 탭 '소모품 분석' 라디오 누적금액·전월대비 (PbGrid) + 월. 매장 '전체' 허용.
 * 탭 '목표 등록'   입출금 관리자만(PB open: sct.epse_admin_yn) — BsnTargetReg.jsx (조회·저장·삭제·엑셀 등록, 2026-10-23)
 * 연도: PB em_month(yyyy) — 기본 올해. 월: PB em_mm — 소모품 분석 탭에서만, 기본 이번 달
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import PbReport, { PbGrid } from './pbdw/PbReport';
import { printReport } from './pbdw/pbPrint';
import BsnTargetReg from './BsnTargetReg';
import { isCcUser } from './ccUser';

const KINDS = [
  { k: 'bsn', label: '매출', dw: 'd_bsn_target_rtv' },
  { k: 'res', label: '자재', dw: 'd_bsn_target_rtv1' },
  { k: 'emp', label: '인건비', dw: 'd_bsn_target_rtv1' },
  { k: 'exp', label: '소모품', dw: 'd_bsn_target_rtv2' },
];
const REPAIRS = [
  { k: 'sum', label: '누적금액', dw: 'd_bsn_target_repair_rtv' },
  { k: 'prev', label: '전월대비', dw: 'd_bsn_target_repair_rtv1' },
];
const DWS = [...new Set([...KINDS.map((x) => x.dw), ...REPAIRS.map((x) => x.dw),
  'd_bsn_target_bm_grid', 'd_bsn_target_bm_grid1', 'd_bsn_target_bm_grid2', 'd_bsn_target_bm_grid3'])];

// PB pb_1 도움말 (소모품) 원문
const EXP_HELP = [
  '- 소모품 항목 설명 -', '',
  '1. 매출액: 실 매출액',
  '2. 당월예산 : 목표 등록 → 목표 소모품비',
  '3. 총사입액 : [수발주관리 - 발주 분류 - info: \'M3\' 입력] + [입출금관리 - 발주 분류 - info: \'M3\' 입력]',
  '4. 사입제외 : [수발주관리 - 발주 분류 - info: \'M4\' 입력]',
  '5. 정책금액 : 목표 등록 → 정책금액',
  '6. 합계 : 총사입액 - 사입제외 - 정책금액',
  '7. 비율 : (합계 / 매출액) * 100',
  '8. 사전품의 : 목표 등록 → 사전품의',
  '9. 당월절감액 : 합계 - 당월예산',
  '10. 미품의초과 : 당월절감액 - 사전품의',
].join('\n');

const thisYear = () => String(new Date().getFullYear());
const thisMonth = () => String(new Date().getMonth() + 1).padStart(2, '0');

const BsnTargetCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('target');
  const [year, setYear] = useState(thisYear);
  const [mm, setMm] = useState(thisMonth);
  const [kind, setKind] = useState('bsn');
  const [repair, setRepair] = useState('sum');
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({ target: null, repair: null });
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const reportRef = useRef(null);
  const regRef = useRef(null);
  const canReg = isCcUser(user) || String(user?.epse_admin_yn || '').toUpperCase() === 'Y';

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DWS.join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const years = useMemo(() => {
    const y = Number(thisYear());
    return Array.from({ length: 8 }, (_, i) => String(y + 1 - i));
  }, []);

  // PB: 라디오를 바꾸면 양식만 바꾸고(이전 자료 지움) 다시 조회
  const pickKind = (k) => { if (k !== kind) { setKind(k); setRes((p) => ({ ...p, target: null })); } };
  const pickRepair = (k) => { if (k !== repair) { setRepair(k); setRes((p) => ({ ...p, repair: null })); } };

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (tab === 'target' && (!filters.shop_id || filters.shop_id === 'ALL')) { showMsg('매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const base = { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', year };
      if (tab === 'target') {
        const d = await apiFetch('/api/bsn-target/target', { ...base, kind });
        if (d) { setRes((p) => ({ ...p, target: d })); if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info'); }
      } else {
        const d = await apiFetch('/api/bsn-target/repair', { ...base, mm, kind: repair });
        if (d) { setRes((p) => ({ ...p, repair: d })); if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info'); }
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doPrint = () => {
    if (!res.target?.rows?.length) { showMsg('조회를 먼저 하세요.', 'warning'); return; }
    printReport(reportRef.current, `영업 목표 분석 (${KINDS.find((x) => x.k === kind)?.label})`);
  };

  const repairDw = REPAIRS.find((x) => x.k === repair)?.dw;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: tab === 'reg', save: tab === 'reg', close: true }}
          onButton={(k) => {
            if (k === 'close') { onClose?.(); return; }
            if (tab === 'reg') { if (k === 'search') regRef.current?.doSearch(); if (k === 'save') regRef.current?.doSave(); if (k === 'delete') regRef.current?.doDelete(); return; }
            if (k === 'search') doSearch();
          }}>
          <span className="filter-label">연도</span>
          <select value={year} onChange={(e) => setYear(e.target.value)} style={{ ...INPUT_STYLE, width: 76 }}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          {tab === 'repair' && (
            <>
              <span className="filter-label">월</span>
              <select value={mm} onChange={(e) => setMm(e.target.value)} style={{ ...INPUT_STYLE, width: 60 }}>
                {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </>
          )}
          {tab === 'reg' ? null : tab === 'target' ? (
            <div className="toolbar-radio-group">
              {KINDS.map((x) => (
                <label key={x.k}>
                  <input type="radio" name="bt_kind" checked={kind === x.k} onChange={() => pickKind(x.k)} />
                  <span>{x.label}</span>
                </label>
              ))}
            </div>
          ) : (
            <div className="toolbar-radio-group">
              {REPAIRS.map((x) => (
                <label key={x.k}>
                  <input type="radio" name="bt_repair" checked={repair === x.k} onChange={() => pickRepair(x.k)} />
                  <span>{x.label}</span>
                </label>
              ))}
            </div>
          )}
          {tab === 'target' && kind === 'exp' && (
            <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={() => showMsg(EXP_HELP, 'info')}>도움말</button>
          )}
          {tab === 'target' && (
            <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doPrint}>인쇄</button>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 'target' ? 'active' : ''}`} onClick={() => setTab('target')}>목표 조회</button>
        <button type="button" className={`tab-btn ${tab === 'repair' ? 'active' : ''}`} onClick={() => setTab('repair')}>소모품 분석</button>
        {canReg && <button type="button" className={`tab-btn ${tab === 'reg' ? 'active' : ''}`} onClick={() => setTab('reg')}>목표 등록</button>}
      </div>

      {canReg && (
        <div style={{ flex: 1, minHeight: 0, display: tab === 'reg' ? 'flex' : 'none', flexDirection: 'column' }}>
          <BsnTargetReg ref={regRef} filters={filters} year={year} showMsg={showMsg} setLoading={setLoading} />
        </div>
      )}
      {tab === 'reg' ? null : tab === 'target' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#e5e7eb', padding: 12 }}>
          <div style={{ display: 'inline-block', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.12)' }} ref={reportRef}>
            <PbReport specs={specs} data={res.target?.rows?.length ? res.target : null}
              emptyText={res.target ? '조회된 자료가 없습니다.' : '매장과 연도를 고르고 조회 버튼을 누르세요.'} />
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {specs[repairDw]
            ? <PbGrid spec={specs[repairDw]} data={res.repair} />
            : null}
        </div>
      )}

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnTargetCret;
