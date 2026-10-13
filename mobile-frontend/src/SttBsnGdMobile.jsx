import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, fmtW } from './formatUtils';
import { useAbort, apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import MobileDataGrid from './MobileDataGrid';

/* ─── 매출 비중 계산 ─── */
// 분류·0원 필터를 거친 뒤 호출 → 보이는 상품끼리 비중 합이 100%
function addComputedFields(data) {
  const totalAmt = data.reduce((s, r) => s + (Number(r.cal_sbg_real_amt) || 0), 0);
  return data.map((r) => {
    const amt = Number(r.cal_sbg_real_amt) || 0;
    return {
      ...r,
      real_amt_per: totalAmt !== 0 ? ((amt / totalAmt) * 100).toFixed(1) : '0.0',
    };
  });
}

/* ─── 날짜 유틸 (로컬 날짜. toISOString은 UTC라 오전 9시 전엔 어제 날짜가 나온다) ─── */
const fmt = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => fmt(new Date());
const monthStart = () => { const d = new Date(); d.setDate(1); return fmt(d); };

/* ─── 리치 텍스트 파서 (InfoTip용) ─── */
const parseInline = (text) => {
  const parts = [];
  const regex = /\*\*(.+?)\*\*|\{(#[0-9a-fA-F]{3,8})\}(.+?)\{\/\}/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    if (match[1]) {
      parts.push(<b key={match.index} style={{ color:'#fff', fontWeight:700 }}>{match[1]}</b>);
    } else if (match[2] && match[3]) {
      parts.push(<span key={match.index} style={{ color:match[2], fontWeight:600 }}>{match[3]}</span>);
    }
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts.length ? parts : text;
};

const parseRichText = (text) => {
  if (!text) return null;
  const lines = text.split('\n');
  return lines.map((line, li) => {
    const hdrMatch = line.match(/^\[(.+?)\](.*)$/);
    if (hdrMatch) {
      return (
        <div key={li} style={{ marginTop: li > 0 ? 6 : 0, marginBottom: 2 }}>
          <span style={{ color:'#fbbf24', fontWeight:700, fontSize:11.5 }}>{hdrMatch[1]}</span>
          {hdrMatch[2] && <span>{parseInline(hdrMatch[2])}</span>}
        </div>
      );
    }
    return <div key={li}>{parseInline(line)}</div>;
  });
};

/* ─── InfoTip (모바일 전용) ─── */
const InfoTip = ({ text, light }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });
  const ref = useRef(null);

  const open = () => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const below = rect.top < 96;
      setPos({
        top: below ? rect.bottom + 8 : rect.top - 8,
        left: Math.min(Math.max(rect.left + rect.width / 2, 130), window.innerWidth - 130),
        below,
      });
    }
    setShow(true);
  };
  const close = () => setShow(false);

  return (
    <span ref={ref} style={{ display: 'inline-flex', alignItems: 'center', marginLeft: 4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={(e) => { e.stopPropagation(); show ? close() : open(); }}>
      <span style={{
        width: 14, height: 14, borderRadius: '50%',
        background: light ? 'rgba(255,255,255,0.3)' : '#e5e7eb',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 9, fontWeight: 700, color: light ? '#fff' : '#6b7280',
        cursor: 'help', lineHeight: 1,
      }}>?</span>
      {show && (
        <div style={{
          position: 'fixed', top: pos.top, left: pos.left,
          transform: pos.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          background: '#1f2937', color: '#f9fafb', fontSize: 11, lineHeight: '1.5',
          padding: '8px 12px', borderRadius: 8, whiteSpace: 'pre-line', width: 240,
          boxShadow: '0 4px 16px rgba(0,0,0,.25)', zIndex: 9999, fontWeight: 400,
          pointerEvents: 'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position: 'absolute',
            ...(pos.below
              ? { bottom: '100%', borderBottom: '5px solid #1f2937', borderTop: 'none' }
              : { top: '100%', borderTop: '5px solid #1f2937', borderBottom: 'none' }),
            left: '50%', transform: 'translateX(-50%)', width: 0, height: 0,
            borderLeft: '5px solid transparent', borderRight: '5px solid transparent',
          }} />
        </div>
      )}
    </span>
  );
};

/* ─── 분류별 보기 단계 (상위 분류는 보조줄에 표시) ─── */
const CLASS_LEVELS = [
  { key: 'gdh',  label: '대분류' },
  { key: 'gdmj', label: '중분류' },
  { key: 'gdmr', label: '소분류' },
];
const PARENT_LEVEL = { gdmr: 'gdmj', gdmj: 'gdh', gdh: null };

/* ─── 그리드 셀: 이름 + 보조줄 ─── */
const NameCell = ({ main, sub, more }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, paddingLeft: 8 }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={st.cellMain}>{main}</div>
      <div style={st.cellSub}>{sub}</div>
    </div>
    {more && <span style={{ color: '#c4c4c4', fontSize: 14, flexShrink: 0 }}>›</span>}
  </div>
);

/* ─── 그리드 셀: 비중 % + 막대 (막대는 목록 1위를 꽉 찬 길이로) ─── */
const ShareCell = ({ pct, maxPct }) => {
  const w = maxPct > 0 ? Math.min((parseFloat(pct) || 0) / maxPct * 100, 100) : 0;
  return (
    <div style={{ paddingRight: 8 }}>
      <div style={{ fontVariantNumeric: 'tabular-nums', color: '#4b5563' }}>{pct}%</div>
      <div style={st.barBg}><div style={{ ...st.barFill, width: `${w}%` }} /></div>
    </div>
  );
};


/* ═══════════════════════════════════════════════ */
/*  메인 컴포넌트                                      */
/* ═══════════════════════════════════════════════ */
const SttBsnGdMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const BRAND = '#00c896';
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* ── 공통 state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* ── 분류 드롭다운 state ── */
  const [gdClass, setGdClass] = useState({ gdh_id: '', gdmj_id: '', gdmr_id: '' });
  const [higherList, setHigherList] = useState([]);
  const [majorList, setMajorList] = useState([]);
  const [majorAll, setMajorAll] = useState([]);     // 대분류 미선택 시 받은 전체 중분류 (분류별 보기 이름표)
  const [minorList, setMinorList] = useState([]);

  /* ── 데이터 state ── */
  const [data, setData] = useState([]);
  const [zeroExcl, setZeroExcl] = useState(true);
  const [appliedClass, setAppliedClass] = useState({ gdh_id: '', gdmj_id: '', gdmr_id: '' });

  /* ── 보기 state: 상품별 / 분류별 ── */
  const [view, setView] = useState('gd');            // 'gd' | 'class'
  const [classLevel, setClassLevel] = useState('gdmr');
  const [drill, setDrill] = useState(null);          // 분류 행을 눌러 좁힌 분류 { level, id, nm }

  /* ═══ 분류 드롭다운 캐스케이드 ═══ */
  const shopIdForClass = filters.shop_id === 'ALL' ? 'ALL' : filters.shop_id;

  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    apiFetchRaw('/api/stt_bsn_gd/goods-higher', {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass,
    }).then(setHigherList).catch(() => setHigherList([]));
    setGdClass({ gdh_id: '', gdmj_id: '', gdmr_id: '' });
    setMajorList([]); setMinorList([]);
  }, [filters.h_id, filters.s_id, shopIdForClass]);

  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    const gdhId = gdClass.gdh_id;
    apiFetchRaw('/api/stt_bsn_gd/goods-major', {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass, gdh_id: gdhId,
    }).then((list) => {
      setMajorList(list);
      if (!gdhId) setMajorAll(list);   // 추가 호출 없이 전체 목록 재사용
    }).catch(() => setMajorList([]));
    setGdClass((p) => ({ ...p, gdmj_id: '', gdmr_id: '' }));
    setMinorList([]);
  }, [filters.h_id, filters.s_id, shopIdForClass, gdClass.gdh_id]);

  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    apiFetchRaw('/api/stt_bsn_gd/goods-minor', {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass, gdmj_id: gdClass.gdmj_id,
    }).then(setMinorList).catch(() => setMinorList([]));
    setGdClass((p) => ({ ...p, gdmr_id: '' }));
  }, [filters.h_id, filters.s_id, shopIdForClass, gdClass.gdmj_id]);


  /* ═══ 조회 함수 ═══ */
  const doSearch = useCallback(async () => {
    setLoading(true);
    setSearched(true);
    setAppliedClass({ ...gdClass });   // 조회 시점 분류 (아래 base에서 걸러냄)
    setDrill(null);
    try {
      // ★ 분류는 서버로 보내지 않는다 (PC 상품조회 탭1과 동일).
      //   보내면 쿼리의 LEFT JOIN ON절이 선택 분류 밖 상품을 '미등록 상품'·미분류로
      //   잘라 함께 내려준다. 전체를 받아 화면에서 선택 분류만 남긴다.
      const json = await apiFetch('/api/stt_bsn_gd/tab1-gd', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!json) return; // aborted
      setData(json);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, gdClass]);


  /* ═══ 분류 + 0원 필터 → 비중 계산 (상품별·분류별 공통 기준) ═══ */
  const base = useMemo(() => {
    let d = data;
    const { gdh_id, gdmj_id, gdmr_id } = appliedClass;
    if (gdh_id || gdmj_id || gdmr_id) {
      const eq = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
      d = d.filter((r) => (!gdmr_id || eq(r.gdmr_id, gdmr_id))
        && (!gdmj_id || eq(r.gdmj_id, gdmj_id))
        && (!gdh_id || eq(r.gdh_id, gdh_id)));
    }
    if (zeroExcl) d = d.filter((r) => Number(r.cal_sbg_real_amt) !== 0);
    return addComputedFields(d);
  }, [data, appliedClass, zeroExcl]);

  /* ═══ 합계 계산 ═══ */
  const totals = useMemo(() => {
    const d = base;
    return {
      cnt: d.length,
      realQty: d.reduce((s, r) => s + (Number(r.sbg_real_qty) || 0), 0),
      realAmt: d.reduce((s, r) => s + (Number(r.cal_sbg_real_amt) || 0), 0),
      odrNum: d.reduce((s, r) => s + (Number(r.sbg_odr_num) || 0), 0),
    };
  }, [base]);

  /* ═══ 상품별: 분류 행을 눌러 좁혔으면 그 분류 상품만 (비중은 전체 기준 유지) ═══ */
  const gdRows = useMemo(() => {
    if (!drill) return base;
    return base.filter((r) => String(r[`${drill.level}_id`] ?? '').trim() === drill.id);
  }, [base, drill]);

  /* ═══ 분류별 집계 ═══
     조회한 상품 행을 화면에서 묶는다 → 추가 DB 조회 없음, 상단 분류·0원 제외·합계와 일치.
     소분류명은 상품 행에 있고, 중·대분류명은 분류 드롭다운 목록에서 찾는다 (백엔드 변경 없음). */
  const classNames = useMemo(() => ({
    gdh: new Map(higherList.map((h) => [String(h.gdh_id ?? '').trim(), h.gdh_nm])),
    gdmj: new Map(majorAll.map((m) => [String(m.gdmj_id ?? '').trim(), m.gdmj_nm])),
  }), [higherList, majorAll]);

  const classRows = useMemo(() => {
    const lv = classLevel;
    const parent = PARENT_LEVEL[lv];
    const idOf = (r, level) => String(r[`${level}_id`] ?? '').trim();
    const nameOf = (r, level) => (level === 'gdmr' ? r.gdmr_nm : classNames[level].get(idOf(r, level))) || '';
    const map = new Map();
    base.forEach((r) => {
      const id = idOf(r, lv);
      let g = map.get(id);
      if (!g) {
        g = {
          cls_id: id,
          cls_nm: id ? (nameOf(r, lv) || id) : '미분류',
          parent_nm: id && parent ? nameOf(r, parent) : '',
          gds: new Set(), sbg_real_qty: 0, cal_sbg_real_amt: 0,
        };
        map.set(id, g);
      }
      g.gds.add(r.gd_id);
      g.sbg_real_qty += Number(r.sbg_real_qty) || 0;
      g.cal_sbg_real_amt += Number(r.cal_sbg_real_amt) || 0;
    });
    const total = totals.realAmt;
    return [...map.values()].map(({ gds, ...g }) => ({
      ...g,
      gd_cnt: gds.size,
      real_amt_per: total !== 0 ? ((g.cal_sbg_real_amt / total) * 100).toFixed(1) : '0.0',
    }));
  }, [base, classLevel, classNames, totals.realAmt]);

  /* ═══ 그리드 컬럼 ═══ */
  const isClassView = view === 'class';
  const gridRows = isClassView ? classRows : gdRows;
  const maxPct = useMemo(
    () => gridRows.reduce((m, r) => Math.max(m, parseFloat(r.real_amt_per) || 0), 0),
    [gridRows]
  );
  const numCols = useMemo(() => [
    { key: 'sbg_real_qty', label: '수량', width: 46, num: true, align: 'right', firstDir: 'desc' },
    { key: 'cal_sbg_real_amt', label: '매출액', width: 90, num: true, align: 'right', firstDir: 'desc',
      render: (r) => <span style={st.amt}>{numFmt(r.cal_sbg_real_amt)}</span> },
    { key: 'real_amt_per', label: '비중', width: 56, num: true, align: 'right', firstDir: 'desc',
      render: (r) => <ShareCell pct={r.real_amt_per} maxPct={maxPct} /> },
  ], [maxPct]);
  const gridColumns = useMemo(() => {
    if (!isClassView) {
      return [
        { key: 'gd_nm', label: '상품명',
          render: (r) => <NameCell main={r.gd_nm} sub={r.gdmr_nm || '미분류'} /> },
        ...numCols,
      ];
    }
    const lvLabel = CLASS_LEVELS.find((l) => l.key === classLevel)?.label || '분류';
    return [
      { key: 'cls_nm', label: lvLabel,
        render: (r) => (
          <NameCell main={r.cls_nm} more
            sub={`${r.parent_nm ? `${r.parent_nm} · ` : ''}상품 ${numFmt(r.gd_cnt)}개`} />
        ) },
      ...numCols,
    ];
  }, [isClassView, classLevel, numCols]);

  /* 분류 행 → 그 분류 상품만 상품별로 (상품 행은 누름 동작 없음) */
  const onClassRowClick = useCallback((row) => {
    setDrill({ level: classLevel, id: row.cls_id, nm: row.cls_nm });
    setView('gd');
  }, [classLevel]);


  /* ═══ 렌더링 ═══ */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <MobileToolbar
        user={user}
        title="상품 조회"
        filters={filters}
        onFilterChange={setFilters}
        onSearch={doSearch}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
        dateMode="range"
        dates={dates}
        onDateChange={setDates}
      >
        {/* ── 분류 드롭다운 (children) ── */}
        <div style={fs.row}>
          <select value={gdClass.gdh_id} style={st.classSelect}
            onChange={(e) => setGdClass((p) => ({ ...p, gdh_id: e.target.value, gdmj_id: '', gdmr_id: '' }))}>
            <option value="">대분류 전체</option>
            {higherList.map((h) => <option key={h.gdh_id} value={h.gdh_id}>{h.gdh_nm}</option>)}
          </select>
          <select value={gdClass.gdmj_id} style={st.classSelect}
            onChange={(e) => setGdClass((p) => ({ ...p, gdmj_id: e.target.value, gdmr_id: '' }))}>
            <option value="">중분류 전체</option>
            {majorList.map((m) => <option key={m.gdmj_id} value={m.gdmj_id}>{m.gdmj_nm}</option>)}
          </select>
          <select value={gdClass.gdmr_id} style={st.classSelect}
            onChange={(e) => setGdClass((p) => ({ ...p, gdmr_id: e.target.value }))}>
            <option value="">소분류 전체</option>
            {minorList.map((mr) => <option key={mr.gdmr_id} value={mr.gdmr_id}>{mr.gdmr_nm}</option>)}
          </select>
        </div>

        {/* ── 0원 제외 체크박스 ── */}
        <div style={{ ...fs.row, gap: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            onClick={() => setZeroExcl((p) => !p)}>
            <span style={{
              width: 16, height: 16, borderRadius: 3,
              border: `1.5px solid ${zeroExcl ? BRAND : '#ccc'}`,
              background: zeroExcl ? BRAND : '#fff',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              color: '#fff', fontSize: 11, fontWeight: 700, flexShrink: 0,
            }}>{zeroExcl ? '✓' : ''}</span>
            0원 상품 제외
          </label>
        </div>
      </MobileToolbar>

      {/* ═══ 합계 바 ═══ */}
      <div style={st.summaryBar}>
        <div style={st.summaryItem}>
          <span style={st.summaryLabel}>상품수</span>
          <span style={st.summaryValue}>{numFmt(totals.cnt)}</span>
        </div>
        <div style={st.summaryDivider} />
        <div style={st.summaryItem}>
          <span style={st.summaryLabel}>주문건</span>
          <span style={st.summaryValue}>{numFmt(totals.odrNum)}</span>
        </div>
        <div style={st.summaryDivider} />
        <div style={st.summaryItem}>
          <span style={st.summaryLabel}>판매수량</span>
          <span style={st.summaryValue}>{numFmt(totals.realQty)}</span>
        </div>
        <div style={st.summaryDivider} />
        <div style={st.summaryItem}>
          <span style={st.summaryLabel}>매출합계
            <InfoTip text={"[산출 방법]\n**매출금액** = 실판매금액 - 할인금액\n[비중 계산]\n비중 = 해당 상품(분류) 매출 / {#fbbf24}전체 매출{/} × 100\n[분류별]\n분류 행을 누르면 그 분류의 **상품만** 보여줍니다"} />
          </span>
          <span style={{ ...st.summaryValue, color: BRAND, fontWeight: 700 }}>{fmtW(totals.realAmt)}</span>
        </div>
      </div>

      {/* ═══ 보기 전환: 상품별 / 분류별 ═══ */}
      <div style={st.viewBar}>
        <div style={st.seg}>
          {[{ key: 'gd', label: '상품별' }, { key: 'class', label: '분류별' }].map((v) => (
            <button type="button" key={v.key}
              style={{ ...st.segBtn, ...(view === v.key ? st.segBtnActive : {}) }}
              onClick={() => { if (v.key !== view) { setView(v.key); setDrill(null); } }}>
              {v.label}
            </button>
          ))}
        </div>
        {isClassView ? (
          <div style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
            {CLASS_LEVELS.map((l) => (
              <button type="button" key={l.key}
                style={{ ...st.levelBtn, ...(classLevel === l.key ? st.levelBtnActive : {}) }}
                onClick={() => setClassLevel(l.key)}>
                {l.label}
              </button>
            ))}
          </div>
        ) : drill ? (
          <button type="button" style={st.drillChip} onClick={() => setDrill(null)}>
            <span style={st.drillName}>{drill.nm}</span>
            <span style={{ marginLeft: 4, fontWeight: 700 }}>✕</span>
          </button>
        ) : null}
      </div>

      {/* ═══ 그리드 ═══ */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fff' }}>
        {!searched ? (
          <div style={st.emptyMsg}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : loading ? (
          <div style={st.emptyMsg}>조회 중...</div>
        ) : (
          <MobileDataGrid
            key={isClassView ? `class-${classLevel}` : 'gd'}
            columns={gridColumns}
            data={gridRows}
            defaultSort={{ key: 'cal_sbg_real_amt', dir: 'desc' }}
            onRowClick={isClassView ? onClassRowClick : undefined}
            emptyMessage="조회 결과가 없습니다."
            fit
            fontSize={12}
            bottomSpacer
          />
        )}
      </div>

      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};


/* ═══════════════════════════════════════════════ */
/*  스타일 객체                                        */
/* ═══════════════════════════════════════════════ */
const st = {
  /* 분류 드롭다운 */
  classSelect: {
    flex: 1, minWidth: 0, height: 32, fontSize: 12, border: '1px solid #ddd',
    borderRadius: 6, padding: '0 6px', background: '#fff', color: '#333',
  },

  /* 합계 바 */
  summaryBar: {
    display: 'flex', alignItems: 'center', padding: '8px 12px',
    background: '#fff', borderBottom: '1px solid #eee', flexShrink: 0,
  },
  summaryItem: {
    flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
  },
  summaryLabel: {
    fontSize: 10, color: '#999', fontWeight: 500,
    display: 'flex', alignItems: 'center',
  },
  summaryValue: { fontSize: 13, fontWeight: 600, color: '#333', fontVariantNumeric: 'tabular-nums' },
  summaryDivider: { width: 1, height: 28, background: '#eee', flexShrink: 0 },

  /* 보기 전환 바 */
  viewBar: {
    display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px',
    background: '#fafafa', borderBottom: '1px solid #eee', flexShrink: 0,
  },
  seg: {
    display: 'flex', background: '#eef0f2', borderRadius: 8, padding: 2, flexShrink: 0,
  },
  segBtn: {
    border: 'none', background: 'transparent', borderRadius: 6,
    padding: '5px 12px', fontSize: 12, fontWeight: 500, color: '#6b7280', cursor: 'pointer',
  },
  segBtnActive: {
    background: '#fff', color: '#00a87e', fontWeight: 700, boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
  },
  levelBtn: {
    fontSize: 11, padding: '4px 9px', borderRadius: 12, border: '1px solid #ddd',
    background: '#fff', color: '#666', whiteSpace: 'nowrap', cursor: 'pointer',
  },
  levelBtnActive: {
    background: '#00c896', color: '#fff', border: '1px solid #00c896', fontWeight: 600,
  },
  drillChip: {
    marginLeft: 'auto', display: 'flex', alignItems: 'center', minWidth: 0,
    fontSize: 11, padding: '4px 10px', borderRadius: 12, border: '1px solid #00c896',
    background: '#e6faf4', color: '#00a87e', cursor: 'pointer',
  },
  drillName: {
    fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 150,
  },

  /* 그리드 셀 */
  cellMain: {
    fontSize: 12.5, fontWeight: 600, color: '#1a1a1a', lineHeight: 1.3,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  cellSub: {
    fontSize: 10, color: '#9ca3af', lineHeight: 1.3, marginTop: 1,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  amt: { fontWeight: 600, color: '#111827', fontVariantNumeric: 'tabular-nums' },

  /* 비중 막대 */
  barBg: { height: 3, background: '#f0f0f0', borderRadius: 2, overflow: 'hidden', marginTop: 3 },
  barFill: { height: '100%', background: '#00c896', borderRadius: 2, transition: 'width 0.3s ease' },

  /* 빈 상태 */
  emptyMsg: {
    textAlign: 'center', color: '#aaa', fontSize: 13, padding: '60px 0',
  },
};

export default SttBsnGdMobile;
