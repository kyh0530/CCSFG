/**
 * SuserSalaryRtv – 인건비 분석 (경영관리 > 인건비 분석)  [CCSFG 2026-11-10 PB 그대로 다시 만듦]
 * PB 원본: w_suser_salary_rtv (ccsuser_work.pbl, '인건비분석') / 메뉴 m_suser_salary_rtv
 * API: backend/suser_work/suser_salary_pb_router.py (/api/suser-salary-pb/detail · /all) · 양식 배치 /api/pbdw/specs
 *   (예전 webCC '급여 조회' 화면을 바꿈 — 그 API /api/suser-salary-rtv 는 쓰지 않음)
 *
 * 탭 (PB 에서 보이는 2개 — 근태 확인·출금 확인·이체 확인·기간별 내역은 PB 에서 숨긴 탭)
 *  - 인건비 내역: d_suser_salary_rtv — 브랜드·매장 필수, 시작·끝은 같은 달. 서버가 PB chg_dayname 계산(합계·비율·객단가 …)을 해서 준다
 *      날짜 칸 제목 = MM/DD + 요일(일 빨강·토 파랑), 기간 밖 날짜 칸은 숨김
 *      매출액·인건비율·인건비·운용인원·접객현황·효율성 체크 = 그 묶음 줄 보이기 (PB cbx_1~6 → ue_filter_all)
 *      줄마다 단위가 다른 지표라 아래 합계 줄은 두지 않는다 (맨 오른쪽 '합계' 칸이 PB 합계 — CLAUDE.md §26 예외)
 *  - 전체 인건비: d_suser_salary_rtv_all_ff — 본사 전 매장, 위쪽 브랜드·매장으로 거름(서버) + 브랜드·매장명 검색(쉼표로 여러 개)
 *  - [신규]·[저장]·[삭제] 없음 (PB f_msg 601·604·603)
 */
import React, { useEffect, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import PbReport, { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, firstOfMonth, ymd, relDate } from './pbTerm';

const DW_DETAIL = 'd_suser_salary_rtv';
const DW_ALL = 'd_suser_salary_rtv_all_ff';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);   // PB ddlb_term
// PB cbx_1~6 — 끄면 그 제목(title) 줄을 숨김
const GROUPS = [['sales', '매출액', ['매출액']], ['rate', '인건비율', ['인건비율']], ['cost', '인건비', ['인건비']],
  ['staff', '운용인원', ['운용인원']], ['guest', '접객현황', ['접객현황']], ['eff', '효율성', ['좌석당', '테이블당', '평당', '직원당']]];
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_COLS = Array.from({ length: 31 }, (_, i) => `bsn_dt_${String(i + 1).padStart(2, '0')}`);
// 줄마다 단위가 다른 지표(매출액·%·명·원) — 세로로 더하면 뜻이 없어 자동 합계를 끈다
const HEAD_MERGE = [{ cols: ['title', 'bsn_name'], text: '구  분' }];   // PB foreground t_1
const NO_SUM = [...DAY_COLS, 'cal_sum', 'asdf'];

/** 쉼표로 나눈 검색어 중 하나라도 들어 있으면 (PB dw_6.ue_filter — like '%…%', 대문자) */
const anyTerm = (q, v) => {
  const ts = String(q || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  if (!ts.length) return true;
  const s = String(v ?? '').toUpperCase();
  return ts.some((t) => s.includes(t));
};

const SuserSalaryRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  // PB em_fm = 이번 달 1일, em_to = 어제
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: ymd(relDate(new Date(), -1)) }));
  const [tab, setTab] = useState('detail');
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({ detail: null, all: null });
  const [shown, setShown] = useState(() => new Set(GROUPS.map(([k]) => k)));   // PB: 처음에 모두 체크
  const [kwS, setKwS] = useState('');   // 브랜드 검색
  const [kwShop, setKwShop] = useState('');   // 매장명 검색
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => {
    const ctrl = new AbortController();
    apiFetchRaw('/api/pbdw/specs', { dws: `${DW_DETAIL},${DW_ALL}` }, { signal: ctrl.signal })
      .then((d) => d && setSpecs(d))
      .catch((e) => { if (e?.name !== 'AbortError') showMsg('화면 구성 오류: ' + (e?.message || e), 'error'); });
    return () => ctrl.abort();
  }, []);

  const doSearch = async () => {
    const { fromDate: fm, toDate: to } = dates;
    if (fm.slice(0, 7) !== to.slice(0, 7)) { showMsg('시작일과 종료일은 다른 월을 지정할수 없습니다.', 'warning'); return; }   // PB 문구
    if (fm > to) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    if (tab === 'detail') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    }
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch(`/api/suser-salary-pb/${tab}`, {
        h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', fm_dt: fm, to_dt: to,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: { ...d, _fm: fm, _to: to } }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 인건비 내역: PB chg_dayname 의 칸 제목·숨김 ── */
  const det = res.detail;
  const detailSpec = useMemo(() => {
    const s = specs[DW_DETAIL];
    if (!s || !det) return s || null;
    const fm = det._fm; const ym = fm.slice(0, 7);
    return { ...s, objects: s.objects.map((o) => {
      let m = /^bsn_dt_(\d{2})_t$/i.exec(o.name || '');
      if (m) return { ...o, text: `${fm.slice(5, 7)}/${m[1]}` };
      m = /^dayname_(\d{2})$/i.exec(o.name || '');
      if (m) {
        const dow = new Date(`${ym}-${m[1]}T00:00:00`).getDay();
        if (Number.isNaN(dow)) return o;
        return { ...o, text: DAY_NAMES[dow], color: String(dow === 0 ? 255 : dow === 6 ? 16711680 : 33554432) };
      }
      return o;
    }) };
  }, [specs, det]);
  const detailHide = useMemo(() => {
    if (!det) return [];
    const a = Number(det._fm.slice(8, 10)); const b = Number(det._to.slice(8, 10));
    return DAY_COLS.filter((_, i) => i + 1 < a || i + 1 > b);
  }, [det]);
  const detailFilter = useMemo(() => {
    const off = new Set(GROUPS.filter(([k]) => !shown.has(k)).flatMap(([, , ts]) => ts));
    return (r) => !off.has(String(r.title ?? '').trim());
  }, [shown]);

  /* ── 전체 인건비: 브랜드·매장명 검색 ── */
  const allView = useMemo(() => (res.all ? { ...res.all, rows: res.all.rows.filter((r) => anyTerm(kwS, r.s_nm) && anyTerm(kwShop, r.shop_nm)) } : null),
    [res.all, kwS, kwShop]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, close: true }}
          onButton={(k) => ({ search: doSearch, close: () => onClose?.() }[k]?.())}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
          {tab === 'detail' ? (
            GROUPS.map(([k, l]) => (
              <label key={k} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <input type="checkbox" checked={shown.has(k)}
                  onChange={() => setShown((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })} />{l}
              </label>
            ))
          ) : (
            <>
              <ClearableInput value={kwS} onChange={(e) => setKwS(e.target.value)} onClear={() => setKwS('')}
                placeholder="브랜드 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }} />
              <ClearableInput value={kwShop} onChange={(e) => setKwShop(e.target.value)} onClear={() => setKwShop('')}
                placeholder="매장명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }} />
              <span style={{ fontSize: 11, color: '#6b7280' }}>※콤마(,)를 이용해서 복수 검색이 가능합니다. ex)한식, 중식</span>
            </>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 'detail' ? 'active' : ''}`} onClick={() => setTab('detail')}>인건비 내역</button>
        <button type="button" className={`tab-btn ${tab === 'all' ? 'active' : ''}`} onClick={() => setTab('all')}>전체 인건비</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {tab === 'detail' && (detailSpec && det
          ? <PbGrid spec={detailSpec} data={det} filter={detailFilter} hide={detailHide} noSum={NO_SUM} headMerge={HEAD_MERGE} excelName="인건비내역" />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>브랜드·매장과 기간(같은 달)을 고르고 조회 버튼을 누르세요.</div>)}
        {tab === 'all' && (
          <div style={{ display: 'inline-block', background: '#fff' }}>
            <PbReport specs={specs} data={allView?.rows?.length ? allView : null} excelName="전체인건비" printTitle="전체 인건비"
              emptyText={res.all ? '조회된 자료가 없습니다.' : '기간(같은 달)을 고르고 조회 버튼을 누르세요.'} />
          </div>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuserSalaryRtv;
