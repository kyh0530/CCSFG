/**
 * SuserDtlRtv – 직원 현황 (환경관리 > 직원 현황)  [CCSFG 2026-10-23]
 * PB 원본: w_suser_dtl_rtv (ccsuser.pbl) / 메뉴 m_직원현황
 * API: backend/business/suser_dtl_rtv_router.py (/api/suser-dtl/list) · 양식 배치 /api/pbdw/specs
 *
 * 탭 '직원 내역 조회' → PbGrid + PB ue_filter_all 거르기(화면):
 *   사번 = · 이름 포함 · ID = · 계정유형 = · 고용형태 포함 · 직종 = · 직책 = · 재직 = (대소문자 무시, 앞뒤 공백 무시)
 *   전체조회·근무자(기본)·퇴사자 / 입사일·퇴사일 범위(체크해야 적용, 기본 2010-01-01 ~ 2099-12-31)
 * 탭 '직원 권한설정' [2026-11-13] d_suser_open_emp_cret PbGrid 입력(사번·직원 분류·POS관리자·비밀번호·근무중), 라디오 전체 조회·개점 가능 직원·일반 직원(PB ue_filter),
 *   관리자·대리점·매장운영 관리자만(PB open), 저장은 매장을 골라야(PB 401). 비밀번호는 서버가 보내지 않고 새로 넣은 줄만 바꿈.
 * 전화번호는 서버에서 가려서 온다.
 */
import React, { useEffect, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ConfirmDialog from './ConfirmDialog';
import { isCcUser } from './ccUser';
import { PbGrid } from './pbdw/PbReport';

const DW = 'd_suser_dtl_rtv';
const DW_OPEN = 'd_suser_open_emp_cret';
// [칸 이름, 컬럼, 같음(eq)/포함(like)] — PB ue_filter_all 순서
const TEXTS = [['사번', 'if_id', 'eq'], ['이름', 'suser_nm', 'like'], ['ID', 'suser_id', 'eq'], ['계정유형', 'suser_style_id', 'eq'],
  ['고용형태', 'suser_attb_id1', 'like'], ['직종', 'suser_attb_id2', 'eq'], ['직책', 'suser_attb_id3', 'eq'], ['재직', 'suser_attb_id4', 'eq']];
const norm = (v) => String(v ?? '').trim().toUpperCase();
const day = (v) => String(v ?? '').slice(0, 10);

const SuserDtlRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [kw, setKw] = useState({});
  const [live, setLive] = useState('Y');   // A 전체조회 · Y 근무자(PB 기본) · N 퇴사자
  const [inOn, setInOn] = useState(false);
  const [outOn, setOutOn] = useState(false);
  const [inDt, setInDt] = useState({ fromDate: '2010-01-01', toDate: '2099-12-31' });
  const [outDt, setOutDt] = useState({ fromDate: '2010-01-01', toDate: '2099-12-31' });
  const [spec, setSpec] = useState(null);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* 탭2 직원 권한설정 */
  const canOpen = isCcUser(user) || ['A', 'P'].includes(user?.ccu_st) || user?.shop_admin_yn === 'Y';   // PB open
  const [tab, setTab] = useState('dtl');
  const [specOpen, setSpecOpen] = useState(null);
  const [resOpen, setResOpen] = useState(null);
  const [openFilter, setOpenFilter] = useState('A');   // A 전체 조회 · B 개점 가능 직원 · N 일반 직원
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW_OPEN }).then((d) => d && setSpecOpen(d[DW_OPEN])).catch(() => {});
  }, []);

  const searchOpen = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/suser-dtl/open', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' });
      if (d) {
        setResOpen({ ...d, rows: (d.rows || []).map((r, i) => ({ ...r, _uid: i + 1 })) });
        if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  const onOpenEdit = (row, col, val) => setResOpen((p) => ({
    ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [col]: val, _dirty: true } : r)),
  }));
  const saveOpen = () => {
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }   // PB f_msg(401)
    const rows = (resOpen?.rows || []).filter((r) => r._dirty);
    if (!rows.length) { showMsg('변경된 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true, message: `${rows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/suser-dtl/open/save', null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, rows }) });
          showMsg('저장되었습니다.', 'success');
          searchOpen();
        } catch (e) {
          showMsg('저장 오류: ' + (e?.message || e), 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };
  const openRowFilter = useMemo(() => (openFilter === 'A' ? undefined
    : (r) => (openFilter === 'B' ? String(r.susermr_bsn_id ?? '').trim() !== '' : String(r.susermr_bsn_id ?? '').trim() === '')), [openFilter]);
  const openEdit = useMemo(() => ({
    cols: {
      if_id: { maxBytes: 20 },
      susermr_bsn_id: { options: resOpen?.minors || [] },
      suser_mst_yn: { check: true },
      suser_sct_pw: { maxBytes: 50, password: true },
      live_yn: { check: true },
    },
    onChange: onOpenEdit,
  }), [resOpen?.minors]);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW]))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/suser-dtl/list', { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' });
      if (d) { setRes(d); if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info'); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const rowFilter = useMemo(() => {
    const texts = TEXTS.map(([, col, how]) => [col, how, norm(kw[col])]).filter(([, , v]) => v);
    return (r) => texts.every(([c, how, v]) => (how === 'eq' ? norm(r[c]) === v : norm(r[c]).includes(v)))
      && (live === 'A' || r.live_yn === live)
      && (!inOn || (day(r.suser_fm_dt) >= inDt.fromDate && day(r.suser_fm_dt) <= inDt.toDate))
      && (!outOn || (day(r.suser_to_dt) >= outDt.fromDate && day(r.suser_to_dt) <= outDt.toDate));
  }, [kw, live, inOn, outOn, inDt, outDt]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: tab === 'open', close: true }}
          onButton={(b) => (b === 'search' ? (tab === 'open' ? searchOpen() : doSearch()) : b === 'save' ? saveOpen() : b === 'close' ? onClose?.() : null)}>
          {tab === 'open' ? (
            <div className="toolbar-radio-group">
              {[['A', '전체 조회'], ['B', '개점 가능 직원'], ['N', '일반 직원']].map(([v, l]) => (
                <label key={v}><input type="radio" name="suser_open" checked={openFilter === v} onChange={() => setOpenFilter(v)} /><span>{l}</span></label>
              ))}
            </div>
          ) : (<>
          <div className="toolbar-radio-group">
            {[['A', '전체조회'], ['Y', '근무자'], ['N', '퇴사자']].map(([v, l]) => (
              <label key={v}><input type="radio" name="suser_live" checked={live === v} onChange={() => setLive(v)} /><span>{l}</span></label>
            ))}
          </div>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={inOn} onChange={(e) => setInOn(e.target.checked)} />입사일
          </label>
          <DateRangePicker fromDate={inDt.fromDate} toDate={inDt.toDate} onChange={setInDt} showPreset={false} />
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={outOn} onChange={(e) => setOutOn(e.target.checked)} />퇴사일
          </label>
          <DateRangePicker fromDate={outDt.fromDate} toDate={outDt.toDate} onChange={setOutDt} showPreset={false} />
          </>)}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 'dtl' ? 'active' : ''}`} onClick={() => setTab('dtl')}>직원 내역 조회</button>
        {canOpen && <button type="button" className={`tab-btn ${tab === 'open' ? 'active' : ''}`} onClick={() => setTab('open')}>직원 권한설정</button>}
      </div>
      {tab === 'open' && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {specOpen && resOpen ? <PbGrid spec={specOpen} data={resOpen} filter={openRowFilter} edit={openEdit} />
            : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 직원을 불러오세요. 저장하려면 매장을 골라야 합니다.</div>}
        </div>
      )}
      {tab === 'dtl' && (<>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid #e5e7eb' }}>
        {TEXTS.map(([label, col]) => (
          <ClearableInput key={col} value={kw[col] || ''} onChange={(e) => setKw((p) => ({ ...p, [col]: e.target.value }))}
            onClear={() => setKw((p) => ({ ...p, [col]: '' }))}
            placeholder={`${label} 검색`} className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} />
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec ? <PbGrid spec={spec} data={res} filter={rowFilter} /> : null}
      </div>
      </>)}

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg((p) => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuserDtlRtv;
