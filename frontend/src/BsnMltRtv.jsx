/**
 * BsnMltRtv – 식권 사용 현황 (영업분석 > 식권 사용 현황)
 * PB 원본: w_bsn_mlt_rtv (ccBussiness_Etc.pbl)
 * API: backend/etcRtv/bsn_mlt_rtv_router.py (/api/bsn-mlt/list · /vcr-list · /term-month) · 양식 배치 /api/pbdw/specs
 *
 * 탭1 '식권사용내역(상세)' d_bsn_mlt_gd_term · 탭2 '식권사용내역(집계)' d_bsn_mlt_term
 *   — [CCSFG 2026-11-13] PB 양식 그대로(PbReport: 칸·매장별 합계·전체 합계). 예전엔 상품을 한 칸에 묶고 상품명·단가·수량·금액 칸이 없었음.
 *   식권 고르기(PB dw_ts): 조회 뒤 거름 — 탭1 vcr_id · 탭2 bsn_crg_vcr_id (PB ue_filter)
 * 탭3 '월 내역 합계' d_bsn_mlt_term_month (교차표, 천원 단위) — 월 선택(PB em_month), 서버 자료를 여기서 일자별로 펼침
 * PB '내역' 탭은 PB 에서도 숨긴 탭이라 옮기지 않음. 조회는 선택된 탭만, 본사만 검사, 0건이면 PB f_msg(204).
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_term 그대로)
 */
import { useState, useCallback, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import MonthPicker from './MonthPicker';
import { useAbort, apiFetchRaw } from './fetchUtils';
import PbReport from './pbdw/PbReport';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const MENU_ID = 'bsn_mlt_rtv';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const DW = { gd_term: 'd_bsn_mlt_gd_term', term: 'd_bsn_mlt_term' };
const VCR_KEY = { gd_term: 'vcr_id', term: 'bsn_crg_vcr_id' };   // PB ue_filter 칸

const TABS = [
  { id: 'gd_term',    label: '식권사용내역(상세)' },
  { id: 'term',       label: '식권사용내역(집계)' },   // PB 탭 이름 (2026-11-13)
  { id: 'term_month', label: '월 내역 합계' },
];

const BsnMltRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id || '',
    s_id:    user?.s_id || '',
    b_id:    user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [specs, setSpecs] = useState({});
  const [vcrList, setVcrList] = useState([]);
  const [vcrId, setVcrId] = useState('');   // PB dw_ts — 비면 전체
  const [activeTab, setActiveTab] = useState('gd_term');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // 각 탭 데이터 (탭1·2 = PB 양식 응답 {dw, args, rows})
  const [rep1, setRep1] = useState({});
  const [tab3Data, setTab3Data] = useState([]);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: Object.values(DW).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);
  // PB dw_shop itemchanged → dw_ts.ue_retrieve (식권 목록)
  useEffect(() => {
    if (!filters.h_id) return;
    apiFetchRaw('/api/bsn-mlt/vcr-list', { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' })
      .then((d) => { setVcrList(Array.isArray(d) ? d : []); setVcrId(''); })
      .catch(() => setVcrList([]));
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  // 탭3 월 선택
  const [monthValue, setMonthValue] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }

    let fm, to;
    if (activeTab === 'term_month') {
      // 월 선택 → 해당 월 1일~말일
      fm = monthValue + '-01';
      const dt = new Date(fm);
      dt.setMonth(dt.getMonth() + 1);
      dt.setDate(0);
      to = dt.toISOString().substring(0, 10);
    } else {
      fm = dates.fromDate;
      to = dates.toDate;
    }

    setLoading(true);
    try {
      const params = {
        h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id,
        shop_id: filters.shop_id, fm_dt: fm, to_dt: to,
      };

      if (activeTab === 'term_month') {
        const data = await apiFetch('/api/bsn-mlt/term-month', params);
        if (!data) return;
        setTab3Data(data);
        setSearched(true);
        if (data.length === 0) showMsg('조회된 자료가 없습니다.');   // PB f_msg(204)
      } else {
        const data = await apiFetch('/api/bsn-mlt/list', { ...params, kind: activeTab });
        if (!data) return;
        setRep1((p) => ({ ...p, [activeTab]: data }));
        setSearched(true);
        if (!data.rows?.length) showMsg('조회된 자료가 없습니다.');   // PB f_msg(204)
      }
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 탭1·2: 식권 고르기 (PB ue_filter, 조회 뒤 거름) ── */
  const repView = useMemo(() => {
    const r = rep1[activeTab];
    if (!r) return null;
    if (!vcrId) return r;
    const k = VCR_KEY[activeTab];
    return { ...r, rows: (r.rows || []).filter((x) => String(x[k] ?? '').trim() === vcrId) };
  }, [rep1, activeTab, vcrId]);

  /* ── 탭3: 크로스탭 변환 (일별 피벗) ── */
  const { tab3Columns, tab3Display } = useMemo(() => {
    if (!tab3Data || tab3Data.length === 0) return { tab3Columns: [], tab3Display: [] };

    // 고유 day_num 수집
    const dayNums = [...new Set(tab3Data.map(r => r.day_num))].sort((a, b) => parseInt(a) - parseInt(b));

    // 컬럼 생성
    const cols = [
      { key: 's_nm',      label: '브랜드',  width: 90 },
      { key: 'shop_nm',   label: '매장명',  width: 110 },
    ];
    dayNums.forEach(d => {
      cols.push({ key: `d_${d}`, label: `${parseInt(d)}일`, width: 65, type: 'num' });
    });
    cols.push({ key: '_avg',  label: '평균', width: 75, type: 'num' });
    cols.push({ key: '_sum',  label: '합계', width: 80, type: 'num' });

    // 피벗: (s_nm, shop_nm) 그룹
    const map = new Map();
    tab3Data.forEach(r => {
      const key = `${r.s_nm}||${r.shop_nm}`;
      if (!map.has(key)) map.set(key, { s_nm: r.s_nm, shop_nm: r.shop_nm });
      const row = map.get(key);
      const amt = Number(r.sb_mlt_amt) || 0;
      row[`d_${r.day_num}`] = (row[`d_${r.day_num}`] || 0) + amt;
    });

    const rows = [];
    // 브랜드별 소계용
    let currentSnm = null;
    let groupRows = [];

    const flushSnm = () => {
      if (groupRows.length === 0) return;
      rows.push(...groupRows);
      // 소계행
      const sub = { _isSubtotal: true, s_nm: '', shop_nm: `${groupRows[0].s_nm} Total` };
      dayNums.forEach(d => {
        sub[`d_${d}`] = groupRows.reduce((s, r) => s + (Number(r[`d_${d}`]) || 0), 0);
      });
      sub._sum = groupRows.reduce((s, r) => s + (r._sum || 0), 0);
      sub._avg = dayNums.length > 0 ? Math.round(sub._sum / dayNums.length) : 0;
      rows.push(sub);
      groupRows = [];
    };

    for (const row of map.values()) {
      // 합계/평균 계산
      let sum = 0, cnt = 0;
      dayNums.forEach(d => {
        const v = Number(row[`d_${d}`]) || 0;
        sum += v;
        if (v !== 0) cnt++;
      });
      row._sum = sum;
      row._avg = cnt > 0 ? Math.round(sum / cnt) : 0;

      if (row.s_nm !== currentSnm) {
        flushSnm();
        currentSnm = row.s_nm;
      }
      groupRows.push(row);
    }
    flushSnm();

    return { tab3Columns: cols, tab3Display: rows };
  }, [tab3Data]);

  /* ── 소계행 스타일 ── */
  const subtotalRowClass = useCallback((row) => {
    return row._isSubtotal ? 'subtotal-row' : '';
  }, []);

  /* ── 툴바 버튼 ── */
  const onButton = (action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  };

  /* ── 현재 탭에 맞는 그리드 렌더링 ── */
  const renderGrid = () => {
    const emptyMsg = searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.';

    if (activeTab !== 'term_month') {
      return (
        <div style={{ height: '100%', overflow: 'auto', padding: 8 }}>
          <PbReport specs={specs} data={repView}
            emptyText={emptyMsg}
            excelName={`식권사용현황_${TABS.find((x) => x.id === activeTab)?.label}`} />
        </div>
      );
    }
    // term_month
    return (
      <DataGrid
        menuId={MENU_ID} gridId="dw_3"
        columns={tab3Columns}
        data={tab3Display}
        showFooter
        excelName="식권_월별현황"
        emptyMessage={emptyMsg}
        rowClassName={subtotalRowClass}
      />
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        {activeTab !== 'term_month' ? (
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
            presets={PRESETS}
          />
        ) : (
          <MonthPicker value={monthValue} onChange={setMonthValue} label="월 선택" />
        )}
        {activeTab !== 'term_month' && (
          <>
            <span className="filter-label">식권</span>
            <select value={vcrId} onChange={(e) => setVcrId(e.target.value)}
              style={{ height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', minWidth: 120 }}>
              <option value="">전체</option>
              {vcrList.map((v) => <option key={v.vcr_id} value={v.vcr_id}>{v.vcr_nm || v.vcr_id}</option>)}
            </select>
          </>
        )}
      </PageToolbar>

      {/* ── 탭 헤더 ── */}
      <div style={{
        display: 'flex', borderBottom: '2px solid #1976d2', background: '#f5f5f5',
        paddingLeft: 8,
      }}>
        {TABS.map(tab => (
          <div
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: '7px 18px', cursor: 'pointer', fontSize: 13, fontWeight: 600,
              borderTopLeftRadius: 6, borderTopRightRadius: 6,
              background: activeTab === tab.id ? '#1976d2' : 'transparent',
              color: activeTab === tab.id ? '#fff' : '#555',
              marginRight: 2, transition: 'all 0.15s',
            }}
          >
            {tab.label}
          </div>
        ))}
      </div>

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {renderGrid()}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMltRtv;
