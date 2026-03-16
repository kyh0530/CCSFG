import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

/**
 * StoreAuditMobile – 모바일 매장 점검 작성 화면
 *
 * - 점검유형 탭: 일일(D) / 주간(W) / 월간(M) + 시간(T, disabled 구조만)
 * - 대분류 > 소분류 > 항목 아코디언
 * - 3단 터치: 미체크 → ✓(합격) → ✕(불합격) → 미체크
 * - 임시저장(draft) / 점검완료(complete)
 * - 기존 결과 있으면 자동 복원 (수정모드)
 */

/* ── 점검유형 ── */
const SA_ST_TABS = [
  { value: 'D', label: '일일점검', enabled: true },
  { value: 'W', label: '주간점검', enabled: true },
  { value: 'M', label: '월간점검', enabled: true },
  { value: 'T', label: '시간점검', enabled: false },
];

/* ── 색상 ── */
const C = {
  brand: BRAND, brandLight: '#e6faf3',
  green: '#10b981', red: '#ef4444',
  gray: '#6b7280', grayLight: '#f3f4f6', border: '#e5e7eb',
};

/* ══════════════════════════════════════════════════════
   메인 컴포넌트
══════════════════════════════════════════════════════ */
const StoreAuditMobile = ({ user, onBack, onMenuOpen }) => {
  const [saSt, setSaSt] = useState('D');
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [tree, setTree] = useState([]);
  const [totalItems, setTotalItems] = useState(0);
  const [results, setResults] = useState({});
  const [expanded, setExpanded] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const shopId = filters.shop_id || user?.shop_id || '';
  const isToday = dates.date === today();

  /* ── 체크리스트 + 기존 결과 통합 로드 (1회 API 호출) ── */
  const doLoad = useCallback(async () => {
    if (!shopId || shopId === 'ALL') return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || user?.s_id || '';

    setLoading(true);
    try {
      const res = await apiFetchRaw('/api/audit/checklist-with-result', {
        h_id, s_id, shop_id: shopId, sa_st: saSt, sae_dt: dates.date,
      }, { signal: ctrl.signal });

      const serverTree = Array.isArray(res?.tree) ? res.tree : [];
      setTree(serverTree);
      setTotalItems(res?.total || 0);

      // 기존 결과 복원 (val 필드가 있는 항목)
      const resMap = {};
      serverTree.forEach(mj => {
        mj.minors?.forEach(mr => {
          mr.items?.forEach(it => {
            if (it.val != null) resMap[it.sa_no] = it.val;
          });
        });
      });
      setResults(resMap);

      if (serverTree.length > 0) {
        setExpanded({ [serverTree[0].samj_id]: true });
      }
      setLoaded(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, user, shopId, saSt, dates.date]);

  /* ── 탭/날짜 변경 시 자동 로드 (로드 완료 후에만) ── */
  const prevSaSt = useRef(saSt);
  const prevDate = useRef(dates.date);
  useEffect(() => {
    if (!loaded) return;
    if (prevSaSt.current !== saSt || prevDate.current !== dates.date) {
      prevSaSt.current = saSt;
      prevDate.current = dates.date;
      doLoad();
    }
  }, [saSt, dates.date, loaded, doLoad]);

  /* ── 전체 항목 수, 체크된 수 ── */
  const checkedItems = Object.keys(results).length;
  const passItems = Object.values(results).filter(v => v === 'Y').length;
  const failItems = Object.values(results).filter(v => v === 'N').length;
  const progressPct = totalItems > 0 ? Math.round(checkedItems / totalItems * 100) : 0;

  /* ── 대분류별 진행 카운트 ── */
  const mjCounts = useMemo(() => {
    const counts = {};
    tree.forEach(mj => {
      let total = 0, checked = 0;
      mj.minors.forEach(mr => {
        mr.items.forEach(it => {
          total++;
          if (results[it.sa_no] != null) checked++;
        });
      });
      counts[mj.samj_id] = { total, checked };
    });
    return counts;
  }, [tree, results]);

  /* ── 체크 토글 (3단: null → Y → N → null) ── */
  const toggleCheck = (saNo) => {
    if (!isToday) {
      showMsg('오늘 날짜만 점검할 수 있습니다.', 'warning');
      return;
    }
    setResults(prev => {
      const curr = prev[saNo];
      const next = { ...prev };
      if (curr == null) next[saNo] = 'Y';
      else if (curr === 'Y') next[saNo] = 'N';
      else delete next[saNo];
      return next;
    });
  };

  /* ── 아코디언 토글 ── */
  const toggleExpand = (mjId) => {
    setExpanded(prev => ({ ...prev, [mjId]: !prev[mjId] }));
  };

  /* ── 저장 ── */
  const doSave = useCallback(async (status) => {
    if (!isToday) {
      showMsg('오늘 날짜만 점검할 수 있습니다.', 'warning');
      return;
    }
    if (!shopId || shopId === 'ALL') {
      showMsg('매장을 선택해주세요.', 'warning');
      return;
    }

    const items = Object.entries(results).map(([sa_no, live_yn]) => ({
      sa_no: Number(sa_no), live_yn,
    }));

    if (status === 'complete' && items.length === 0) {
      showMsg('체크한 항목이 없습니다.', 'warning');
      return;
    }

    const doActualSave = async () => {
      setSaving(true);
      try {
        const body = {
          h_id: filters.h_id || user.h_id,
          s_id: filters.s_id || user.s_id,
          shop_id: shopId,
          sa_st: saSt, sae_dt: dates.date,
          ccu_id: user.username || user.ccu_id || '',
          items,
        };
        const res = await fetch('/api/audit/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          showMsg(data.detail || '저장 실패', 'error');
          return;
        }
        showMsg(status === 'complete'
          ? `점검 완료! (${data.saved}건 저장)`
          : `임시저장 완료 (${data.saved}건)`, 'success');
      } catch (e) {
        showMsg('저장 오류: ' + e.message, 'error');
      } finally {
        setSaving(false);
      }
    };

    if (status === 'complete' && items.length < totalItems) {
      const unchecked = totalItems - items.length;
      setConfirmDlg({
        show: true,
        message: `미체크 항목이 ${unchecked}건 있습니다.\n그래도 점검 완료하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          await doActualSave();
        },
      });
      return;
    }

    await doActualSave();
  }, [results, totalItems, shopId, saSt, dates.date, filters, user]);

  /* ══════════════════════════════════════════════
     렌더링
  ══════════════════════════════════════════════ */
  return (
    <div style={st.wrap}>
      {/* ── 상단 영역: MobileToolbar + 진행률 (필터 열려도 높이 제한) ── */}
      <div style={{ flexShrink: 0 }}>
        <MobileToolbar
          user={user}
          title="매장 점검"
          filters={filters}
          onFilterChange={setFilters}
          onSearch={doLoad}
          onBack={onBack}
          onMenuOpen={onMenuOpen}
          dateMode="single"
          dates={dates}
          onDateChange={setDates}
        >
          {/* 점검유형 탭 */}
          <div style={fs.row}>
            {SA_ST_TABS.map(t => (
              <div key={t.value}
                onClick={() => t.enabled && setSaSt(t.value)}
                style={{
                  ...fs.radioBtn,
                  ...(saSt === t.value ? fs.radioBtnActive : {}),
                  ...(t.enabled ? {} : { opacity: 0.4, pointerEvents: 'none' }),
                }}
              >
                {t.label}
              </div>
            ))}
          </div>
        </MobileToolbar>

        {/* ── 진행률 바 ── */}
        <div style={st.progressSection}>
          <div style={st.progressInfo}>
            <span style={{ color: C.green, fontWeight: 700, fontSize: 13 }}>✓ {passItems}</span>
            <span style={{ color: C.red, fontWeight: 700, fontSize: 13 }}>✕ {failItems}</span>
            <span style={{ color: C.gray, fontSize: 13 }}>미체크 {totalItems - checkedItems}</span>
            <span style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 700, color: C.brand }}>
              {checkedItems}/{totalItems} ({progressPct}%)
            </span>
          </div>
          <div style={st.progressBar}>
            <div style={{ ...st.progressFill, width: `${progressPct}%` }} />
          </div>
        </div>
      </div>

      {/* ── 체크리스트 본문 ── */}
      <div style={st.body}>
        {loading && (
          <div style={st.emptyBox}>로딩 중...</div>
        )}

        {!loading && loaded && tree.length === 0 && (
          <div style={st.emptyBox}>등록된 점검항목이 없습니다.</div>
        )}

        {!loading && !loaded && (
          <div style={st.emptyBox}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        )}

        {!loading && tree.map(mj => {
          const cnt = mjCounts[mj.samj_id] || { total: 0, checked: 0 };
          const isOpen = expanded[mj.samj_id];

          return (
            <div key={mj.samj_id} style={st.card}>
              {/* 대분류 헤더 */}
              <button type="button" onClick={() => toggleExpand(mj.samj_id)} style={st.catHead}>
                <span style={st.catName}>{mj.samj_nm}</span>
                <span style={st.catCount}>
                  {cnt.checked}/{cnt.total}
                  <span style={{ marginLeft: 6, fontSize: 12 }}>{isOpen ? '▲' : '▼'}</span>
                </span>
              </button>

              {/* 소분류 + 항목 */}
              {isOpen && mj.minors.map(mr => (
                <div key={mr.samr_id}>
                  <div style={st.subHead}>{mr.samr_nm}</div>
                  {mr.items.map(item => {
                    const val = results[item.sa_no];
                    return (
                      <button type="button" key={item.sa_no}
                        onClick={() => toggleCheck(item.sa_no)}
                        style={st.checkItem}
                      >
                        <div style={{
                          ...st.checkBox,
                          ...(val === 'Y' ? st.checkPass : val === 'N' ? st.checkFail : {}),
                        }}>
                          {val === 'Y' ? '✓' : val === 'N' ? '✕' : ''}
                        </div>
                        <div style={{
                          ...st.checkText,
                          ...(val === 'N' ? { color: C.red, fontWeight: 600 } : {}),
                        }}>
                          {item.sa_nm}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {/* ── 하단 버튼 ── */}
      <div style={st.bottomBar}>
        {!isToday && loaded ? (
          <div style={{ flex: 1, textAlign: 'center', fontSize: 13, color: C.red, fontWeight: 600 }}>
            오늘 날짜만 점검할 수 있습니다 (조회만 가능)
          </div>
        ) : (
          <>
            <button type="button" onClick={() => doSave('draft')}
              disabled={saving || checkedItems === 0}
              style={{ ...st.btn, ...st.btnOutline, opacity: saving || checkedItems === 0 ? 0.5 : 1 }}
            >
              임시저장
            </button>
            <button type="button" onClick={() => doSave('complete')}
              disabled={saving || checkedItems === 0}
              style={{ ...st.btn, ...st.btnPrimary, opacity: saving || checkedItems === 0 ? 0.5 : 1 }}
            >
              {saving ? '저장 중...' : '점검 완료'}
            </button>
          </>
        )}
      </div>
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

/* ── 스타일 ── */
const st = {
  wrap: {
    display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden',
    background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
  },
  progressSection: {
    padding: '8px 16px 10px', background: '#fff',
    borderBottom: `1px solid ${C.border}`, flexShrink: 0,
  },
  progressInfo: {
    display: 'flex', alignItems: 'center', gap: 12,
    marginBottom: 6,
  },
  progressBar: {
    height: 4, background: '#e5e7eb', borderRadius: 2, overflow: 'hidden',
  },
  progressFill: {
    height: '100%', background: C.brand, borderRadius: 2,
    transition: 'width 0.3s ease',
  },
  body: {
    flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 12px 0',
    WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain',
  },
  emptyBox: {
    textAlign: 'center', padding: 40, color: C.gray, fontSize: 14,
  },
  card: {
    background: '#fff', borderRadius: 12, marginBottom: 8,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)', overflow: 'hidden',
  },
  catHead: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    width: '100%', padding: '12px 14px', background: '#f9fafb',
    border: 'none', cursor: 'pointer', WebkitAppearance: 'none', appearance: 'none',
    textAlign: 'left',
  },
  catName: { fontSize: 14, fontWeight: 700, color: '#111827' },
  catCount: { fontSize: 13, fontWeight: 600, color: C.brand },
  subHead: {
    padding: '8px 14px 4px', fontSize: 12, fontWeight: 700,
    color: C.gray, borderTop: `1px solid ${C.grayLight}`,
    background: '#fafbfc',
  },
  checkItem: {
    display: 'flex', alignItems: 'flex-start', gap: 10,
    padding: '11px 14px', borderBottom: `1px solid ${C.grayLight}`,
    width: '100%', background: 'none', border: 'none',
    cursor: 'pointer', WebkitAppearance: 'none', appearance: 'none',
    textAlign: 'left',
  },
  checkBox: {
    width: 24, height: 24, borderRadius: 6, flexShrink: 0,
    border: '2px solid #d1d5db', display: 'flex', alignItems: 'center',
    justifyContent: 'center', fontSize: 14, fontWeight: 700,
    marginTop: 1,
  },
  checkPass: {
    background: C.green, borderColor: C.green, color: '#fff',
  },
  checkFail: {
    background: C.red, borderColor: C.red, color: '#fff', fontSize: 12,
  },
  checkText: {
    fontSize: 14, lineHeight: 1.5, color: '#374151', flex: 1,
  },
  bottomBar: {
    display: 'flex', gap: 8, padding: '12px 16px',
    paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
    background: '#fff', borderTop: `1px solid ${C.border}`,
    flexShrink: 0, zIndex: 10,
  },
  btn: {
    flex: 1, padding: '13px 0', borderRadius: 10,
    textAlign: 'center', fontSize: 15, fontWeight: 700,
    cursor: 'pointer', border: 'none', WebkitAppearance: 'none', appearance: 'none',
  },
  btnPrimary: { background: C.brand, color: '#fff' },
  btnOutline: { background: '#fff', color: C.gray, border: `1px solid ${C.border}` },
};

export default StoreAuditMobile;
