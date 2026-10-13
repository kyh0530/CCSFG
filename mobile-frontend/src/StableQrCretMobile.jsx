/**
 * StableQrCretMobile – 테이블 QR카드 등록 (모바일)
 *
 * 사전제작 QR 카드(에폭시 스티커)를 매장 테이블에 연결한다.
 * 카드는 매장·테이블을 모르는 채 인쇄소에 선발주하므로, 설치 시점에 여기서 붙인다.
 *
 * 흐름:
 *   테이블 조회 → 카드 QR 스캔(또는 코드 직접입력) → stable.STB_QR_CODE 저장
 *   → 매장 사장이 cubeQR 어드민에서 [테이블 새로고침] → 고객이 카드 스캔하면 주문 진입
 *
 * API: /api/stable-cret/list · /stbmr-options · /qr-bind · /qr-unbind  (PC 테이블등록과 같은 라우터)
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import MobileToolbar from './MobileToolbar';
import { BRAND } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import BarcodeScanner from './BarcodeScanner';

/** 코드 표기 — 07SA7K3M9P2X → 07S-A7K3M9P2-X (저장은 하이픈 없이 12자) */
const fmtCode = (c) => {
  const s = (c || '').trim();
  return s.length === 12 ? `${s.slice(0, 3)}-${s.slice(3, 11)}-${s.slice(11)}` : s;
};

const hasCard = (r) => !!(r.stb_qr_code || '').trim();

const StableQrCretMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [data, setData] = useState([]);
  const [stbmrOptions, setStbmrOptions] = useState([]);   // 테이블 분류 (이름 표시용)
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [tab, setTab] = useState('all');            // 'all' | 'unbound' | 'bound'
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manual, setManual] = useState(null);       // 직접입력 대상 행
  const [manualCode, setManualCode] = useState('');
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: undefined });

  const targetRef = useRef(null);                   // 스캔 대상 테이블
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const scope = useCallback(() => ({
    h_id: filters.h_id || user?.h_id || '',
    s_id: filters.s_id || '',
    shop_id: filters.shop_id || 'ALL',
  }), [filters, user]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const { h_id, s_id, shop_id } = scope();
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    setLoading(true);
    setSearched(true);
    try {
      // ⚠ live_yn 파라미터는 이름과 의미가 반대다 (stable_cret_db.fetch_list 의 CASE).
      //    'N' 을 보내야 활성(live_yn='Y') 테이블만 조회된다. PC 화면도 같은 방식.
      // hide_space='Y' — 공백 칸(stb_dp_spc_yn='Y', 화장실·벽처럼 배치도용 빈칸)은 카드 붙일 일이 없어 뺀다.
      // 분류명은 PC 테이블등록과 같은 분류 목록 API 로 받아 stbmr_id → 이름으로 붙인다
      const opts = { signal: ctrl.signal };
      const [res, stbmr] = await Promise.all([
        apiFetchRaw('/api/stable-cret/list',
          { h_id, s_id, shop_id, live_yn: 'N', stbmr_id: '', hide_space: 'Y' }, opts),
        apiFetchRaw('/api/stable-cret/stbmr-options', { h_id, s_id, shop_id }, opts),
      ]);
      setData(Array.isArray(res) ? res : (res?.data ?? []));
      setStbmrOptions(Array.isArray(stbmr) ? stbmr : []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [scope]);

  const stbmrNm = useMemo(() => {
    const m = {};
    stbmrOptions.forEach((o) => { if (o.stbmr_id) m[o.stbmr_id] = o.stbmr_nm; });
    return m;
  }, [stbmrOptions]);

  const totals = useMemo(() => ({
    all: data.length,
    bound: data.filter(hasCard).length,
    unbound: data.filter((r) => !hasCard(r)).length,
  }), [data]);

  const shown = useMemo(() => {
    if (tab === 'bound') return data.filter(hasCard);
    if (tab === 'unbound') return data.filter((r) => !hasCard(r));
    return data;
  }, [data, tab]);

  /* ── 연결 (스캔·직접입력 공용) ── */
  const bind = useCallback(async (row, rawCode) => {
    const { h_id, s_id, shop_id } = scope();
    const code = (rawCode || '').trim();
    if (!row || !code) return;
    setLoading(true);
    try {
      const res = await apiFetchRaw(
        `/api/stable-cret/qr-bind?h_id=${encodeURIComponent(h_id)}`
        + `&s_id=${encodeURIComponent(s_id)}&shop_id=${encodeURIComponent(shop_id)}`,
        null,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stb_id: row.stb_id, qr_code: code }),
        },
      );
      const moved = (res?.released || 0) > 0
        ? '\n\n다른 테이블에 연결돼 있던 카드를 이 테이블로 옮겼습니다.'
        : '';
      showMsg(`[${row.stb_nm || row.stb_id}] 카드 연결 완료\n${fmtCode(res?.stb_qr_code)}${moved}`, 'success');
      doSearch();
    } catch (e) {
      showMsg('연결 실패\n' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [scope, doSearch]);

  /* ── 스캔 결과 (useCallback 필수 — 없으면 렌더마다 카메라 재시작) ── */
  const handleScanResult = useCallback((decoded) => {
    setScannerOpen(false);
    const row = targetRef.current;
    targetRef.current = null;
    // URL 전체가 넘어와도 서버가 /q/ 뒤를 잘라 검증한다
    bind(row, decoded);
  }, [bind]);

  /* ── 해제 ── */
  const unbind = useCallback((row) => {
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${row.stb_nm || row.stb_id}] 의 QR 카드 연결을 해제하시겠습니까?\n`
        + `${fmtCode(row.stb_qr_code)}\n\n해제하면 이 카드를 스캔한 고객은 주문할 수 없습니다.`,
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        const { h_id, s_id, shop_id } = scope();
        setLoading(true);
        try {
          await apiFetchRaw(
            `/api/stable-cret/qr-unbind?h_id=${encodeURIComponent(h_id)}`
            + `&s_id=${encodeURIComponent(s_id)}&shop_id=${encodeURIComponent(shop_id)}`,
            null,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ stb_id: row.stb_id }),
            },
          );
          showMsg('연결을 해제했습니다.', 'success');
          doSearch();
        } catch (e) {
          showMsg('해제 실패\n' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [scope, doSearch]);

  const openScanner = (row) => { targetRef.current = row; setScannerOpen(true); };
  const openManual = (row) => { setManual(row); setManualCode(''); };

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%',
      background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
    }}>
      <MobileToolbar
        user={user} title="테이블 QR카드 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="none"
      />

      {searched && (
        <div style={st.summaryBar}>
          {[['all', '전체', totals.all], ['unbound', '미연결', totals.unbound], ['bound', '연결됨', totals.bound]]
            .map(([key, label, n]) => (
              <button key={key} type="button" onClick={() => setTab(key)}
                style={{ ...st.summaryItem, ...(tab === key ? st.summaryItemOn : null) }}>
                <span style={st.summaryLabel}>{label}</span>
                <span style={{ ...st.summaryValue, ...(tab === key ? { color: BRAND } : null) }}>{n}</span>
              </button>
            ))}
        </div>
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>매장을 선택하고 조회 버튼을 눌러주세요.</div>
        ) : shown.length === 0 ? (
          <div style={st.emptyMsg}>
            {tab === 'unbound' ? '미연결 테이블이 없습니다.'
              : tab === 'bound' ? '연결된 카드가 없습니다.'
                : '조회 결과가 없습니다.'}
          </div>
        ) : shown.map((r) => {
          const bound = hasCard(r);
          const clsNm = stbmrNm[r.stbmr_id];
          return (
            <div key={r.stb_id} style={st.card}>
              {/* 테이블명 · 분류 · ID 한 줄 (이름이 길면 이름만 말줄임) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={st.titleRow}>
                  <span style={st.tableNm}>{r.stb_nm || r.stb_id}</span>
                  {clsNm && <span style={st.clsChip}>{clsNm}</span>}
                  {r.stb_nm && <span style={st.tableId}>{r.stb_id}</span>}
                </div>
                <span style={bound ? st.chipOn : st.chipOff}>
                  {bound ? '🔗 연결됨' : '미연결'}
                </span>
              </div>

              {bound && <div style={st.codeBox}>{fmtCode(r.stb_qr_code)}</div>}

              <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                <button type="button" style={st.btnMain} onClick={() => openScanner(r)}>
                  📷 {bound ? '카드 교체' : '카드 스캔'}
                </button>
                <button type="button" style={st.btnSub} onClick={() => openManual(r)}>
                  ⌨ 직접입력
                </button>
                {bound && (
                  <button type="button" style={st.btnDanger} onClick={() => unbind(r)}>해제</button>
                )}
              </div>
            </div>
          );
        })}

        {searched && shown.length > 0 && (
          <div style={st.notice}>
            등록 후 매장 사장님이 <b>cubeQR 어드민 → QR 발급 → [↻ 테이블 새로고침]</b> 을
            눌러야 연결 현황이 반영됩니다.
          </div>
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* 직접입력 바텀시트 */}
      {manual && (
        <div style={st.sheetBackdrop} onClick={() => setManual(null)}>
          <div style={st.sheet} onClick={(e) => e.stopPropagation()}>
            <div style={st.sheetHandle} />
            <div style={st.sheetTitle}>카드 코드 직접입력</div>
            <div style={st.sheetSub}>{manual.stb_nm || manual.stb_id}</div>
            <input
              type="text" value={manualCode} autoFocus
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="예: 07S-A7K3M9P2-X"
              inputMode="text" autoCapitalize="characters" autoCorrect="off"
              spellCheck={false} maxLength={16}
              style={st.sheetInput}
            />
            <div style={st.sheetHint}>
              카드에는 코드가 인쇄돼 있지 않습니다. 발주 목록(index.csv)의 코드를 입력하세요.
              카드가 잘 안 읽히면 <b>[📷 카드 스캔] → [사진으로 스캔]</b> 을 먼저 시도해 보세요.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button type="button" style={st.btnSheetCancel} onClick={() => setManual(null)}>취소</button>
              <button type="button" style={st.btnSheetOk}
                disabled={!manualCode.trim()}
                onClick={() => { const row = manual; setManual(null); bind(row, manualCode); }}>
                연결
              </button>
            </div>
            <div style={{ height: 'calc(8px + env(safe-area-inset-bottom))' }} />
          </div>
        </div>
      )}

      {loading && (
        <div style={st.loadingOverlay}>
          <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
          <div style={st.spinner} />
        </div>
      )}

      <BarcodeScanner
        show={scannerOpen}
        square
        title="QR 카드 스캔"
        onScan={handleScanResult}
        onClose={() => { targetRef.current = null; setScannerOpen(false); }}
      />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg((p) => ({ ...p, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

/* ── 스타일 (CSS 파일 import 금지 — 인라인 객체로 관리) ── */
const st = {
  summaryBar: {
    display: 'flex', alignItems: 'stretch', gap: 0,
    background: '#fff', margin: '8px 12px 0', borderRadius: 12,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)', overflow: 'hidden',
  },
  summaryItem: {
    flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
    gap: 2, padding: '10px 4px', background: 'transparent', border: 0,
    borderBottom: '3px solid transparent', cursor: 'pointer',
  },
  summaryItemOn: { borderBottomColor: BRAND, background: '#f0fdf9' },
  summaryLabel: { fontSize: 11, color: '#64748b' },
  summaryValue: { fontSize: 18, fontWeight: 800, color: '#0f172a' },

  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  titleRow: { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 },
  tableNm: {
    fontSize: 15, fontWeight: 700, color: '#0f172a', minWidth: 0,
    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  },
  clsChip: {
    flexShrink: 0, fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 6,
    background: '#f1f5f9', color: '#475569', whiteSpace: 'nowrap',
  },
  tableId: { flexShrink: 0, fontSize: 11, color: '#94a3b8', whiteSpace: 'nowrap' },
  chipOn: {
    fontSize: 11, fontWeight: 700, padding: '4px 9px', borderRadius: 999,
    background: '#dcfce7', color: '#15803d', whiteSpace: 'nowrap',
  },
  chipOff: {
    fontSize: 11, fontWeight: 700, padding: '4px 9px', borderRadius: 999,
    background: '#fef3c7', color: '#b45309', whiteSpace: 'nowrap',
  },
  codeBox: {
    marginTop: 8, padding: '6px 10px', borderRadius: 8, background: '#f1f5f9',
    fontSize: 13, fontWeight: 700, letterSpacing: 0.5, color: '#334155',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  },
  btnMain: {
    flex: 1, padding: '10px 8px', borderRadius: 9, border: 0,
    background: BRAND, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer',
  },
  btnSub: {
    flex: 1, padding: '10px 8px', borderRadius: 9,
    border: `1px solid ${BRAND}`, background: '#fff', color: BRAND,
    fontSize: 13, fontWeight: 700, cursor: 'pointer',
  },
  btnDanger: {
    padding: '10px 12px', borderRadius: 9, border: '1px solid #fecaca',
    background: '#fff', color: '#dc2626', fontSize: 13, fontWeight: 700, cursor: 'pointer',
  },
  notice: {
    margin: '4px 2px 12px', padding: '10px 12px', borderRadius: 10,
    background: '#eff6ff', color: '#1e40af', fontSize: 12, lineHeight: 1.6,
  },
  emptyMsg: { padding: '48px 20px', textAlign: 'center', color: '#94a3b8', fontSize: 13, lineHeight: 1.7 },

  sheetBackdrop: {
    position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)',
    zIndex: 9998, display: 'flex', alignItems: 'flex-end',
  },
  sheet: {
    width: '100%', maxHeight: '75dvh', overflowY: 'auto',
    background: '#fff', borderRadius: '20px 20px 0 0', padding: '10px 18px 14px',
  },
  sheetHandle: {
    width: 40, height: 4, borderRadius: 2, background: '#cbd5e1', margin: '0 auto 12px',
  },
  sheetTitle: { fontSize: 16, fontWeight: 800, color: '#0f172a' },
  sheetSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  sheetInput: {
    width: '100%', boxSizing: 'border-box', marginTop: 12,
    padding: '12px 12px', border: '1px solid #cbd5e1', borderRadius: 10,
    fontSize: 17, fontWeight: 700, letterSpacing: 1, textAlign: 'center',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  },
  sheetHint: { marginTop: 10, fontSize: 12, color: '#64748b', lineHeight: 1.6 },
  btnSheetCancel: {
    flex: 1, padding: 13, borderRadius: 10, border: '1px solid #cbd5e1',
    background: '#fff', color: '#475569', fontSize: 14, fontWeight: 700, cursor: 'pointer',
  },
  btnSheetOk: {
    flex: 1, padding: 13, borderRadius: 10, border: 0,
    background: BRAND, color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer',
  },

  loadingOverlay: {
    position: 'fixed', inset: 0, background: 'rgba(255,255,255,0.55)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9997,
  },
  spinner: {
    width: 34, height: 34, borderRadius: '50%',
    border: `3px solid ${BRAND}`, borderTopColor: 'transparent',
    animation: 'spin 0.8s linear infinite',
  },
};

export default StableQrCretMobile;
