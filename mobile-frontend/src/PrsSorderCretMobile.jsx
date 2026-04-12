/**
 * PrsSorderCretMobile – 매장 입고 등록 (모바일)
 * 바코드 스캔 + 상품 검색 → 수량 입력 → 저장
 * 백엔드 API: 기존 prs-sorder-cret 라우터 공유
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import BarcodeScanner from './BarcodeScanner';
import GoodsRetailCretMobile from './GoodsRetailCretMobile';

const PrsSorderCretMobile = ({ user, onBack, onMenuOpen }) => {
  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 데이터 ── */
  const [goodsRaw, setGoodsRaw] = useState([]);    // 상품 마스터
  const [headers, setHeaders] = useState([]);        // 기존 입고 헤더
  const [selectedHeader, setSelectedHeader] = useState(null);
  const [details, setDetails] = useState([]);        // 입고 상세
  const uidRef = useRef(0);
  const headerUidRef = useRef(0);  // 신규 헤더 임시 so_no 카운터

  /* ── 검색 ── */
  const [searchText, setSearchText] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const searchInputRef = useRef(null);

  /* ── 바코드 스캐너 (공통 컴포넌트) ── */
  const [scannerOpen, setScannerOpen] = useState(false);

  /* ── 상품 등록 팝업 (유통형 상품 등록 embedded 마운트) ── */
  const [goodsPopup, setGoodsPopup] = useState(null);  // { barcode } 또는 null

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* ── 응답 언랩 헬퍼: 백엔드가 {code, data}로 감싸서 반환 ── */
  const unwrap = (res) => {
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.data)) return res.data;
    return [];
  };

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    setLoading(true);
    setSelectedHeader(null);
    setDetails([]);
    headerUidRef.current = 0;
    try {
      const [gRes, hRes] = await Promise.all([
        apiFetchRaw('/api/prs-sorder-cret/goods-list', { h_id, s_id, shop_id }, opts),
        apiFetchRaw('/api/prs-sorder-cret/header-list', { h_id, s_id, shop_id, so_dt: dates.date }, opts),
      ]);
      setGoodsRaw(unwrap(gRes));
      const hList = unwrap(hRes);
      setHeaders(hList);
      // 첫 번째 헤더 자동 선택
      if (hList.length > 0) {
        setSelectedHeader(hList[0]);
        await loadDetail(h_id, s_id, shop_id, dates.date, hList[0].so_no, opts);
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ── 상세 로드 ── */
  const loadDetail = async (h_id, s_id, shop_id, so_dt, so_no, opts = {}) => {
    try {
      const res = await apiFetchRaw('/api/prs-sorder-cret/detail-list',
        { h_id, s_id, shop_id, so_dt, so_no }, opts);
      const rows = unwrap(res).map(r => ({
        ...r,
        sog_amt: (r.sog_si_qty || r.sog_qty || 0) * (r.sog_uc || 0),
        live_yn: 'Y',
        _uid: ++uidRef.current,
        _existing: true,  // DB에 이미 있는 행 (삭제 시 soft delete 필요)
      }));
      setDetails(rows);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('상세 조회 오류: ' + e.message, 'error');
    }
  };

  /* ── 화면 표시용: live_yn='Y'만 ── */
  const visibleDetails = useMemo(
    () => details.filter(d => (d.live_yn || 'Y') !== 'N'),
    [details],
  );

  /* ── 헤더 선택 ── */
  const selectHeader = useCallback(async (h) => {
    setSelectedHeader(h);
    // 신규(_isNew)는 DB에 아직 없으므로 상세 로드 스킵, 빈 배열만
    if (h._isNew) { setDetails([]); return; }
    setLoading(true);
    try {
      await loadDetail(filters.h_id, filters.s_id, filters.shop_id, dates.date, h.so_no);
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  /* ── 신규 헤더 (프론트 state에만 추가, 저장 시 DB INSERT) ── */
  const doNewHeader = useCallback(() => {
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    const doCreate = () => {
      const tempNo = -(++headerUidRef.current);  // 음수 임시 번호
      const newHeader = {
        so_no: tempNo, so_dt: dates.date, so_st: 'I',
        so_amt: 0, memo: '', _isNew: true,
      };
      setHeaders(prev => [...prev, newHeader]);
      setSelectedHeader(newHeader);
      setDetails([]);
    };

    // 기존 입고장이 있으면 확인
    const existingNos = headers.filter(h => !h._isNew).map(h => h.so_no);
    if (existingNos.length > 0) {
      setConfirmDlg({
        show: true,
        message: `${dates.date} 기존 입고(${existingNos.join(',')})가 있습니다.\n신규 입고장을 추가하시겠습니까?`,
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); doCreate(); },
      });
    } else {
      doCreate();
    }
  }, [filters, dates, headers]);

  /* ── 상품 검색 필터 ── */
  const filteredGoods = useMemo(() => {
    if (!searchText.trim()) return [];
    const s = searchText.trim().toLowerCase();
    return goodsRaw.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    ).slice(0, 20);
  }, [goodsRaw, searchText]);

  /* ── 상품 추가 ── */
  const addGoods = useCallback((gd, qty = 1) => {
    // live_yn='Y' 행 중에서만 중복 체크 (soft delete된 행은 별개로 취급)
    const existing = details.find(d => d.gd_id === gd.gd_id && (d.live_yn || 'Y') !== 'N');
    if (existing) {
      showMsg(`${gd.gd_nm} - 이미 등록된 상품입니다.`, 'warning');
      return;
    } else {
      const newRow = {
        gd_id: gd.gd_id, gd_nm: gd.gd_nm, unit_id: gd.unit_nm || gd.unit_id,
        gd_barcode: gd.gd_barcode || '',
        gd_uc: gd.gd_uc || 0,  // 판매단가 (표시용)
        stk_qty: gd.stk_qty ?? 0,  // 현재고 (표시용)
        sog_si_qty: qty, sog_uc: gd.gd_sorder_uc || 0,
        sog_amt: qty * (gd.gd_sorder_uc || 0),
        gd_tax_st: gd.gd_tax_st || 'V', memo: '',
        live_yn: 'Y',
        _uid: ++uidRef.current, _dirty: true,
      };
      setDetails(prev => [newRow, ...prev]);
    }
    setSearchText('');
    setShowSearch(false);
  }, [details]);

  /* ── 바코드 스캔 결과 처리 (공통 BarcodeScanner 콜백)
     - goods-list 전체 로드 없이 백엔드 /goods-by-barcode로 1건만 조회
     - 입고장만 생성되어 있으면 바로 스캔 가능 (goods-list 조회 불필요) ── */
  const handleScanResult = useCallback(async (barcode) => {
    setScannerOpen(false);
    const bc = (barcode || '').trim();
    if (!bc) return;
    if (!selectedHeader) {
      showMsg('입고장을 먼저 선택하거나 신규 생성하세요.', 'warning');
      return;
    }

    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';

    setLoading(true);
    try {
      const res = await apiFetchRaw('/api/prs-sorder-cret/goods-by-barcode',
        { h_id, s_id, shop_id, gd_barcode: bc });
      const gd = res && (res.data ?? res);
      if (gd && gd.gd_id) {
        addGoods(gd, 1);
      } else {
        // 상품 마스터에 없음 → 신규 등록 안내 후 팝업 오픈
        setConfirmDlg({
          show: true,
          type: 'warning',
          message: `바코드 ${bc}\n\n등록되지 않은 상품입니다.\n지금 상품을 등록하시겠습니까?`,
          onOk: () => {
            setConfirmDlg(prev => ({ ...prev, show: false }));
            setGoodsPopup({ barcode: bc });
          },
        });
      }
    } catch (e) {
      showMsg('바코드 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, user, selectedHeader, addGoods]);

  /* ── 상품 등록 팝업 저장 완료 콜백
     - /goods-by-barcode로 방금 저장한 1건만 조회해 바로 addGoods
     - goods-list 전체 reload 불필요 (인덱스 시킹 1건만) ── */
  const handleGoodsSaved = useCallback(async (gd_id, row) => {
    setGoodsPopup(null);
    if (!selectedHeader) return;
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    const barcode = (row?.gd_barcode || '').trim();
    if (!barcode) {
      showMsg('상품 등록 완료', 'success');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetchRaw('/api/prs-sorder-cret/goods-by-barcode',
        { h_id, s_id, shop_id, gd_barcode: barcode });
      const gd = res && (res.data ?? res);
      if (gd && gd.gd_id) {
        addGoods(gd, 1);
        showMsg(`${gd.gd_nm} 추가 완료`, 'success');
      } else {
        showMsg('상품 등록 완료', 'success');
      }
    } catch (e) {
      showMsg('상품 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, user, selectedHeader, addGoods]);

  /* ── 수량 변경 ── */
  const changeQty = useCallback((uid, delta) => {
    setDetails(prev => prev.map(d => {
      if (d._uid !== uid) return d;
      const newQty = Math.max(0, (d.sog_si_qty || 0) + delta);
      return { ...d, sog_si_qty: newQty, sog_amt: newQty * (d.sog_uc || 0), _dirty: true };
    }));
  }, []);

  /* ── 수량 직접 입력 ── */
  const setQty = useCallback((uid, val) => {
    const qty = Math.max(0, Number(val) || 0);
    setDetails(prev => prev.map(d => {
      if (d._uid !== uid) return d;
      return { ...d, sog_si_qty: qty, sog_amt: qty * (d.sog_uc || 0), _dirty: true };
    }));
  }, []);

  /* ── 입고단가 직접 입력 ── */
  const setUc = useCallback((uid, val) => {
    const uc = Math.max(0, Number(val) || 0);
    setDetails(prev => prev.map(d => {
      if (d._uid !== uid) return d;
      return { ...d, sog_uc: uc, sog_amt: (d.sog_si_qty || 0) * uc, _dirty: true };
    }));
  }, []);

  /* ── 행 삭제 (soft delete)
     - 기존 행(_existing): live_yn='N' + _dirty 마킹 → 화면에서 숨김, 저장 시 백엔드 UPDATE로 soft delete
     - 신규 추가 행: 바로 배열에서 제거 (DB에 없음) */
  const removeRow = useCallback((uid) => {
    setDetails(prev => {
      const row = prev.find(d => d._uid === uid);
      if (!row) return prev;
      if (row._existing) {
        return prev.map(d =>
          d._uid === uid ? { ...d, live_yn: 'N', _dirty: true } : d
        );
      }
      return prev.filter(d => d._uid !== uid);
    });
  }, []);

  /* ── 저장 (신규 헤더면 create-header 먼저 → save + 재고 반영) ── */
  const doSave = useCallback(async () => {
    if (!selectedHeader) { showMsg('입고장을 선택하세요.', 'warning'); return; }

    // 변경된 행 (_dirty) 카운트
    const dirtyDetails = details.filter(d => d._dirty && d.gd_id);
    if (dirtyDetails.length === 0) { showMsg('변경 사항이 없습니다.', 'warning'); return; }

    // 활성 행 중 수량 0인 건 체크
    const zeroQty = details.find(d => d._dirty && (d.live_yn || 'Y') !== 'N' && (d.sog_si_qty || 0) <= 0);
    if (zeroQty) { showMsg(`${zeroQty.gd_nm} - 수량을 입력하세요.`, 'warning'); return; }

    // 전송 대상: dirty 행만 (신규+수정+soft delete)
    const sendDetails = dirtyDetails;

    setConfirmDlg({
      show: true,
      message: `${dirtyDetails.length}건 저장 + 재고 반영하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          let soNo = selectedHeader.so_no;

          // 신규 헤더면 DB에 먼저 생성 (PC PrsSorderCret.jsx 동일 로직)
          if (selectedHeader._isNew) {
            const createRes = await apiFetchRaw('/api/prs-sorder-cret/create-header',
              { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, so_dt: dates.date },
              { method: 'POST' });
            if (!createRes || !createRes.so_no) {
              showMsg('입고장 생성 실패', 'error'); return;
            }
            soNo = createRes.so_no;
          }

          // 상세 저장 (백엔드가 내부에서 재고 반영까지 처리)
          const body = {
            so_dt: dates.date, so_no: soNo, memo: '',
            detail_list: sendDetails.map(d => ({
              gd_id: d.gd_id, sog_qty: d.sog_si_qty || 0, sog_si_qty: d.sog_si_qty || 0,
              sog_uc: d.sog_uc || 0, gd_tax_st: d.gd_tax_st || 'V', memo: d.memo || '',
              live_yn: d.live_yn || 'Y',
            })),
          };
          const res = await fetch(
            `/api/prs-sorder-cret/save?h_id=${filters.h_id}&s_id=${filters.s_id}&shop_id=${filters.shop_id}`,
            { method: 'POST', headers: { 'Content-Type': 'application/json' },
              credentials: 'include', body: JSON.stringify(body) }
          );
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            showMsg(err.detail || '저장 실패', 'error'); return;
          }
          showMsg('저장 + 재고 반영 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedHeader, details, dates, filters, doSearch]);

  /* ── 합계 (live_yn='Y'만) ── */
  const totalAmt = useMemo(() => visibleDetails.reduce((s, d) => s + (d.sog_amt || 0), 0), [visibleDetails]);
  const totalQty = useMemo(() => visibleDetails.reduce((s, d) => s + (d.sog_si_qty || 0), 0), [visibleDetails]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>

      {/* ── 툴바 ── */}
      <MobileToolbar
        user={user} title="입고 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true, save: true, new: true }}
        onSave={doSave} onNew={doNewHeader}
      />

      {/* ── 액션 바: 바코드 + 검색 ── */}
      <div style={st.actionBar}>
        <button type="button" onClick={() => {
          if (!selectedHeader) {
            showMsg('입고장을 먼저 선택하거나 [신규] 버튼으로 생성하세요.', 'warning');
            return;
          }
          setScannerOpen(true);
        }}
          style={{ ...st.actionBtn, background: BRAND, color: '#fff' }}>
          📷 바코드
        </button>
        <button type="button" onClick={() => { setShowSearch(!showSearch); setTimeout(() => searchInputRef.current?.focus(), 100); }}
          style={{ ...st.actionBtn, background: '#2563eb', color: '#fff' }}>
          🔍 검색
        </button>
        {selectedHeader && (
          <div style={{ fontSize: 12, color: selectedHeader._isNew ? '#f59e0b' : '#6b7280', marginLeft: 'auto', fontWeight: 600 }}>
            {selectedHeader._isNew ? '신규 입고장' : `No.${selectedHeader.so_no}`}
          </div>
        )}
      </div>

      {/* ── 상품 검색 패널 ── */}
      {showSearch && (
        <div style={st.searchPanel}>
          <div style={{ position: 'relative' }}>
            <input
              ref={searchInputRef}
              type="text"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder="상품ID / 상품명 / 바코드"
              style={{ ...st.searchInput, paddingRight: 32 }}
            />
            {searchText && (
              <button type="button" onClick={() => setSearchText('')}
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
                         background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                         fontSize: 16, color: '#9ca3af', lineHeight: 1 }}>✕</button>
            )}
          </div>
          {filteredGoods.length > 0 && (
            <div style={st.searchResults}>
              {filteredGoods.map(gd => (
                <div key={gd.gd_id} onClick={() => addGoods(gd, 1)} style={st.searchItem}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{gd.gd_nm}</div>
                  <div style={{ fontSize: 11, color: '#6b7280' }}>
                    {gd.gd_id} · {numFmt(gd.gd_sorder_uc || 0)}원 · 재고 {gd.stk_qty ?? '-'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── 헤더 선택 (2건 이상) ── */}
      {headers.length > 1 && (
        <div style={st.headerBar}>
          {headers.map(h => (
            <button type="button" key={h.so_no}
              onClick={() => selectHeader(h)}
              style={{ ...st.headerChip, ...(selectedHeader?.so_no === h.so_no ? st.headerChipActive : {}) }}>
              {h._isNew ? '신규' : `No.${h.so_no}`}
            </button>
          ))}
        </div>
      )}

      {/* ── 입고 상세 리스트 ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!selectedHeader ? (
          <div style={st.emptyMsg}>
            {headers.length === 0 ? '조회 후 [신규] 버튼으로 입고를 시작하세요.' : '입고 헤더를 선택하세요.'}
          </div>
        ) : visibleDetails.length === 0 ? (
          <div style={st.emptyMsg}>바코드 스캔 또는 검색으로 상품을 추가하세요.</div>
        ) : (
          visibleDetails.map(d => (
            <div key={d._uid} style={st.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#1f2937' }}>{d.gd_nm}</div>
                  <div style={{ fontSize: 11, lineHeight: '16px', color: '#6b7280', marginTop: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                    <span>{d.gd_id}</span>
                    {d.gd_barcode && <span style={{ color: '#2563eb', fontFamily: 'monospace' }}>{d.gd_barcode}</span>}
                    <span>{d.unit_id}</span>
                    <span>판매 {numFmt(d.gd_uc || 0)}원</span>
                    <span style={{ color: '#f59e0b', fontWeight: 600 }}>재고 {numFmt(d.stk_qty ?? 0)}</span>
                  </div>
                </div>
                <button type="button" onClick={() => removeRow(d._uid)} style={st.removeBtn}>✕</button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', marginTop: 10, gap: 6 }}>
                <button type="button" onClick={() => changeQty(d._uid, -1)} style={st.qtyBtn}>−</button>
                <input
                  type="number"
                  inputMode="numeric"
                  value={d.sog_si_qty || 0}
                  onChange={e => setQty(d._uid, e.target.value)}
                  onFocus={e => e.target.select()}
                  style={st.qtyInput}
                />
                <button type="button" onClick={() => changeQty(d._uid, 1)} style={{ ...st.qtyBtn, background: BRAND, color: '#fff' }}>+</button>
                <span style={st.ucLabel}>단가</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={numFmt(d.sog_uc || 0)}
                  onChange={e => setUc(d._uid, e.target.value.replace(/[^0-9]/g, ''))}
                  onFocus={e => e.target.select()}
                  style={st.ucInput}
                />
                <div style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 15, color: '#1f2937', whiteSpace: 'nowrap' }}>
                  {numFmt(d.sog_amt)}원
                </div>
              </div>
            </div>
          ))
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* ── 하단 합계 바 ── */}
      {visibleDetails.length > 0 && (
        <div style={st.summaryBar}>
          <div style={{ fontSize: 13, color: '#6b7280' }}>
            {visibleDetails.length}품목 · 수량 {numFmt(totalQty)}
          </div>
          <div style={{ fontWeight: 800, fontSize: 18, color: '#1f2937' }}>
            {numFmt(totalAmt)}원
          </div>
        </div>
      )}

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /></div>}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
      <BarcodeScanner show={scannerOpen} onScan={handleScanResult} onClose={() => setScannerOpen(false)} title="입고 바코드 스캔" />

      {/* ── 상품 등록 팝업 (embedded GoodsRetailCretMobile) ── */}
      {goodsPopup && (
        <div style={st.popupOverlay}>
          <GoodsRetailCretMobile
            user={user}
            embedded
            initialBarcode={goodsPopup.barcode}
            initialFilters={{
              h_id: filters.h_id || user?.h_id || '',
              s_id: filters.s_id || '',
              shop_id: filters.shop_id || 'ALL',
            }}
            onSaved={handleGoodsSaved}
            onClose={() => setGoodsPopup(null)}
          />
        </div>
      )}
    </div>
  );
};

/* ── 스타일 ── */
const st = {
  actionBar: {
    display: 'flex', gap: 8, padding: '8px 12px', background: '#fff',
    borderBottom: '1px solid #e5e7eb', alignItems: 'center',
  },
  actionBtn: {
    padding: '8px 14px', borderRadius: 8, border: 'none',
    fontSize: 13, fontWeight: 600, cursor: 'pointer',
  },
  searchPanel: {
    padding: '8px 12px', background: '#fff', borderBottom: '1px solid #e5e7eb',
  },
  searchInput: {
    width: '100%', padding: '10px 12px', border: '1px solid #d1d5db',
    borderRadius: 8, fontSize: 14, boxSizing: 'border-box',
  },
  searchResults: {
    maxHeight: 200, overflowY: 'auto', marginTop: 4,
    border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff',
  },
  searchItem: {
    padding: '10px 12px', borderBottom: '1px solid #f3f4f6', cursor: 'pointer',
  },
  headerBar: {
    display: 'flex', gap: 6, padding: '6px 12px', background: '#fff',
    borderBottom: '1px solid #e5e7eb', overflowX: 'auto',
  },
  headerChip: {
    padding: '4px 12px', borderRadius: 16, border: '1px solid #d1d5db',
    background: '#fff', fontSize: 12, fontWeight: 500, cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  headerChipActive: {
    background: BRAND, color: '#fff', borderColor: BRAND,
  },
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  removeBtn: {
    background: 'none', border: 'none', fontSize: 18, color: '#9ca3af',
    cursor: 'pointer', padding: '0 4px',
  },
  qtyBtn: {
    width: 36, height: 36, borderRadius: 8, border: '1px solid #d1d5db',
    background: '#f3f4f6', fontSize: 18, fontWeight: 700,
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
  },
  qtyInput: {
    width: 60, height: 36, textAlign: 'center', fontSize: 16, fontWeight: 700,
    border: '1px solid #d1d5db', borderRadius: 8,
    background: '#fefdfa',  // PC DataGrid editable-cell 동일 크림톤
  },
  ucLabel: {
    fontSize: 11, color: '#9ca3af', marginLeft: 6, flexShrink: 0,
  },
  ucInput: {
    width: 80, flexShrink: 0, height: 36, textAlign: 'right',
    fontSize: 14, fontWeight: 600, color: '#1f2937',
    border: '1px solid #d1d5db', borderRadius: 8, padding: '0 8px',
    boxSizing: 'border-box',
    background: '#fefdfa',  // PC DataGrid editable-cell 동일 크림톤
  },
  summaryBar: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '10px 16px', background: '#fff', borderTop: '1px solid #e5e7eb',
    paddingBottom: 'calc(10px + env(safe-area-inset-bottom))',
    flexShrink: 0,
  },
  emptyMsg: {
    textAlign: 'center', padding: 40, color: '#9ca3af', fontSize: 13,
  },
  loadingOverlay: {
    position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
  },
  spinner: {
    width: 32, height: 32, border: '3px solid #e5e7eb', borderTop: `3px solid ${BRAND}`,
    borderRadius: '50%', animation: 'spin 0.8s linear infinite',
  },
  /* 상품 등록 팝업 오버레이 (전체화면) */
  popupOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: '#f4f6f9', zIndex: 500,
  },
};

export default PrsSorderCretMobile;
