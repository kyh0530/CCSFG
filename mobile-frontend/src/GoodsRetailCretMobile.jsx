/**
 * 유통형 상품 등록 모바일 (GoodsRetailCretMobile.jsx)
 *
 * 유통 브랜드(BSN_TYPE='RETAIL') 전용. 외식형과 다르게 바코드 중심 UX.
 *   - 편집 폼에 바코드 필드 + 📷 스캔 버튼
 *   - 스캔 시 기존 상품이 있으면 알림 → 확인 후 해당 상품 편집으로 전환
 *   - 없으면 현재 폼의 바코드 필드만 자동 채움
 *
 * 필드(최소):
 *   gd_barcode, gd_id(미입력 시 자동채번), gd_nm(필수), gdmr_id(필수),
 *   gd_uc(판매가), gd_prs_yn(매입 사용, 기본 Y), gd_prs_uc(매입가)
 *
 * 백엔드 API: 기존 goods-cret 라우터 공유 + /by-barcode 추가
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import BarcodeScanner from './BarcodeScanner';

/**
 * Props:
 *   user, onBack, onMenuOpen — 일반 화면 모드
 *
 *   embedded       (bool)          — true면 팝업 모드: 리스트/툴바 생략, 바로 신규 폼
 *   initialBarcode (string)        — 팝업 진입 시 바코드 pre-fill
 *   initialFilters (object)        — 팝업 진입 시 h_id/s_id/shop_id 강제 지정
 *   onSaved        (gd_id => void) — 저장 성공 콜백 (팝업 모드)
 *   onClose        (() => void)    — 팝업 닫기 콜백 (취소 버튼)
 */
const GoodsRetailCretMobile = ({
  user, onBack, onMenuOpen,
  embedded = false,
  initialBarcode = '',
  initialFilters = null,
  onSaved,
  onClose,
}) => {
  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: initialFilters?.h_id || user?.h_id || '',
    s_id: initialFilters?.s_id || user?.s_id || '',
    b_id: initialFilters?.b_id || user?.b_id || '',
    shop_id: initialFilters?.shop_id || user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [alertOnClose, setAlertOnClose] = useState(null);  // 알림 닫힘 후 콜백
  const showMsg = (msg, type = 'info', onClose = null) => {
    setAlertMsg(msg); setAlertType(type); setAlertOnClose(() => onClose);
  };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 데이터 ── */
  const [data, setData] = useState([]);
  const [gdmrList, setGdmrList] = useState([]);  // 소분류 드롭다운

  /* ── 필터 (목록 내 검색) ── */
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterGdmr, setFilterGdmr] = useState('');

  /* ── 편집 모드 ── */
  const [editItem, setEditItem] = useState(null);
  const [isNew, setIsNew] = useState(false);

  /* ── 바코드 스캐너 모달 ── */
  const [scannerOpen, setScannerOpen] = useState(false);

  /* ── 무한 스크롤: 처음 50개만 렌더, 스크롤 시 50개씩 추가 ── */
  const PAGE_SIZE = 50;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef(null);
  const scrollAreaRef = useRef(null);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* ── embedded 모드: 마운트 시 즉시 신규 폼으로 진입 (바코드 pre-fill)
       buildNewItem이 아래에서 정의되므로 여기서는 ref만 선언, useEffect는 buildNewItem 뒤에 배치 ── */
  const embeddedInitRef = useRef(false);

  /* ── 검색 디바운스 (200ms) — 타이핑 중 필터 연쇄 방지 ── */
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchText), 200);
    return () => clearTimeout(t);
  }, [searchText]);

  /* ── 소분류 드롭다운 자동 로드 (상품 조회 여부와 무관)
     - 브랜드/매장 선택 즉시 로드 → 신규 등록 전에도 소분류 선택 가능 ── */
  const gdmrCtrlRef = useRef(null);
  useEffect(() => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id || !shop_id || shop_id === 'ALL') { setGdmrList([]); return; }

    gdmrCtrlRef.current?.abort();
    const ctrl = new AbortController();
    gdmrCtrlRef.current = ctrl;

    (async () => {
      try {
        const res = await apiFetchRaw('/api/goods-cret/gdmr',
          { h_id, s_id, shop_id, gdmj_id: '' }, { signal: ctrl.signal });
        setGdmrList(Array.isArray(res) ? res : []);
      } catch (e) {
        if (e.name === 'AbortError') return;
        setGdmrList([]);
      }
    })();

    return () => ctrl.abort();
  }, [filters.s_id, filters.shop_id, filters.h_id, user]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) return;

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    const params = { h_id, s_id, shop_id };

    setLoading(true);
    setSearched(true);
    try {
      const [goods, gdmr] = await Promise.all([
        apiFetchRaw('/api/goods-cret/list', params, opts),
        apiFetchRaw('/api/goods-cret/gdmr', { h_id, s_id, shop_id, gdmj_id: '' }, opts),
      ]);
      setData(Array.isArray(goods) ? goods : []);
      setGdmrList(Array.isArray(gdmr) ? gdmr : []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, user]);

  /* ── 목록 필터 (디바운스된 검색어 사용) ── */
  const filteredData = useMemo(() => {
    const s = debouncedSearch.trim().toLowerCase();
    if (!s && !filterGdmr) return data;
    return data.filter(r => {
      if (s) {
        const hit = (r.gd_nm || '').toLowerCase().includes(s)
                 || (r.gd_barcode || '').toLowerCase().includes(s);
        if (!hit) return false;
      }
      if (filterGdmr && r.gdmr_id !== filterGdmr) return false;
      return true;
    });
  }, [data, debouncedSearch, filterGdmr]);

  /* ── 렌더 대상 (가상화 대신 윈도잉) ── */
  const visibleData = useMemo(
    () => filteredData.slice(0, visibleCount),
    [filteredData, visibleCount],
  );

  /* ── 필터 변경 시 visibleCount 리셋 + 스크롤 맨 위로 ── */
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
  }, [debouncedSearch, filterGdmr, data]);

  /* ── IntersectionObserver 로 페이지 추가 로드 ── */
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    if (visibleCount >= filteredData.length) return;  // 이미 전부 렌더
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        setVisibleCount(c => Math.min(c + PAGE_SIZE, filteredData.length));
      }
    }, { root: scrollAreaRef.current || null, rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [visibleCount, filteredData.length]);

  /* ── 소분류명 O(1) 룩업 ── */
  const gdmrMap = useMemo(() => {
    const m = new Map();
    gdmrList.forEach(g => m.set(g.gdmr_id, g.gdmr_nm));
    return m;
  }, [gdmrList]);

  const getGdmrName = useCallback(
    (gdmr_id) => gdmrMap.get(gdmr_id) || gdmr_id || '-',
    [gdmrMap],
  );

  /* ── 카드 터치 → 편집 ── */
  const openEdit = useCallback((item) => {
    setEditItem({ ...item });
    setIsNew(false);
  }, []);

  /* ── 신규 편집 폼 기본값 (goods 테이블 필수 컬럼 대부분 디폴트) ── */
  const buildNewItem = useCallback((overrides = {}) => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    return {
      h_id, s_id, shop_id,
      gd_id: '', gd_nm: '', gdmr_id: '',
      gd_uc: '', sort_no: 0, live_yn: 'Y',
      gd_barcode: '', gd_barcode2: null,
      // 유통형 기본: 매입 사용 Y → gd_prs_yn/gd_sorder_yn 동시 Y, 단가는 빈 칸(저장 시 0 환산)
      gd_prs_yn: 'Y', gd_prs_uc: '',
      gd_sorder_yn: 'Y', gd_sorder_uc: '',
      // 판매 기간 (장기 기본값)
      gd_bsn_fm_dt: '2000-01-01 00:00:00',
      gd_bsn_to_dt: '2099-12-31 00:00:00',
      // 나머지 기본값 (외식형과 동일 — goods 테이블 NOT NULL 대응)
      gd_uc_st: 'N', gd_tax_st: 'V', gd_tax_per: 10, unit_id: 'EA', stk_st: 'Y',
      gd_dp_yn: 'N', gd_dp_spc_yn: 'N', gd_cut_yn: 'N', gd_ea_cut_yn: 'N',  // 유통형은 화면보임 기본 N
      gd_nm_mod_yn: 'N', gd_qty_mod_yn: 'N', gd_uc_mod_yn: 'N', gd_uc_input_yn: 'N',
      gd_dst_yn: 'Y', gd_st: 'N', gd_spl_st: 'N', gd_upp_st: 'N',
      gd_cook_yn: 'N', gd_opt_st: 'N', gd_pgr_yn: 'N',
      gd_pnt_yn: 'N', gd_pnt: 0, gd_pnt_crg_yn: 'Y', gd_cms_yn: 'N',
      gd_mon_yn: 'Y', gd_tue_yn: 'Y', gd_wed_yn: 'Y', gd_thu_yn: 'Y',
      gd_fri_yn: 'Y', gd_sat_yn: 'Y', gd_sun_yn: 'Y', gd_hday_yn: 'Y',
      gd_bsn_fm_tm: '0000', gd_bsn_to_tm: '2359',
      gd_text_bold_yn: 'Y', gd_kds_yn: 'Y', gd_bsn_yn: 'Y',
      gd_pkg_uc: 0, gd_dlr_uc: 0, gd_cs_uc: 0, gd_pcost: 0,
      gd_svc_crg_dval: 0, gd_env_crg_dval: 0, gd_env_crg_st: 'N',
      stk_qty: 0, gd_safety_stk_qty: '', gd_scale_yn: 'N', flag: 'N',
      ...overrides,
    };
  }, [filters, user]);

  /* ── embedded 모드: buildNewItem이 정의된 후 실행 ── */
  useEffect(() => {
    if (!embedded || embeddedInitRef.current) return;
    embeddedInitRef.current = true;
    setEditItem(buildNewItem({ gd_barcode: initialBarcode || '' }));
    setIsNew(true);
  }, [embedded, initialBarcode, buildNewItem]);

  /* ── 신규 버튼 ── */
  const openNew = useCallback(() => {
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setEditItem(buildNewItem());
    setIsNew(true);
  }, [filters, buildNewItem]);

  /* ── 폼 필드 변경 ── */
  const onFieldChange = useCallback((key, value) => {
    setEditItem(prev => ({ ...prev, [key]: value }));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!editItem) return;
    if (!(editItem.gd_nm || '').trim()) { showMsg('상품명을 입력하세요.', 'warning'); return; }
    if (!(editItem.gdmr_id || '').trim()) { showMsg('소분류를 선택하세요.', 'warning'); return; }

    const shop_id = filters.shop_id || 'ALL';

    setConfirmDlg({
      show: true,
      message: '저장하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const row = { ...editItem, _dirty: true };
          // 빈 문자열로 두었던 숫자 필드를 0으로 환산
          ['gd_uc', 'gd_prs_uc', 'gd_sorder_uc', 'gd_safety_stk_qty'].forEach(k => {
            if (row[k] === '' || row[k] == null) row[k] = 0;
          });
          if (isNew) row._isNew = true;
          // gd_prt_nm 자동 채움 (PB ue_dw_validation)
          if (!row.gd_prt_nm) row.gd_prt_nm = row.gd_nm;

          await apiFetchRaw('/api/goods-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({
              target_shop_ids: [shop_id],
              goods_rows: [row],
            }),
          });

          // embedded 모드: 저장 성공 → 바코드로 다시 조회해 gd_id 확보 → onSaved 콜백
          if (embedded) {
            try {
              const h_id = filters.h_id || user?.h_id || '';
              const s_id = filters.s_id || '';
              let savedGdId = row.gd_id || '';
              if (!savedGdId && row.gd_barcode) {
                const found = await apiFetchRaw('/api/goods-cret/by-barcode',
                  { h_id, s_id, shop_id, gd_barcode: row.gd_barcode });
                if (found && found.gd_id) savedGdId = found.gd_id;
              }
              onSaved?.(savedGdId, row);
              return;  // 팝업 닫힘은 부모가 처리
            } catch (fe) {
              // gd_id 조회 실패해도 저장은 완료됐으니 콜백만 빈 값으로 호출
              onSaved?.('', row);
              return;
            }
          }

          showMsg('저장 완료', 'success');
          setEditItem(null);
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [editItem, isNew, filters, user, doSearch, embedded, onSaved]);

  /* ── 바코드 스캔 결과 처리 ── */
  const handleScanResult = useCallback(async (barcode) => {
    setScannerOpen(false);
    if (!barcode) return;

    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';

    // 기존 상품 조회
    setLoading(true);
    try {
      const existing = await apiFetchRaw('/api/goods-cret/by-barcode',
        { h_id, s_id, shop_id, gd_barcode: barcode });

      if (existing && existing.gd_id) {
        // 기존 상품 있음 → 알림 후 편집 폼 전환
        showMsg(
          `이미 등록된 상품입니다.\n\n[${existing.gd_id}] ${existing.gd_nm || ''}`,
          'warning',
          () => {
            // 전체 데이터에서 찾아 편집 모드로 (목록에 없으면 조회 결과만 채워서 열기)
            const fromList = data.find(r => r.gd_id === existing.gd_id);
            const item = fromList ? { ...fromList } : { ...existing };
            if (!item.unit_id) item.unit_id = 'EA';
            if (!item.gd_tax_st) item.gd_tax_st = 'V';
            if (item.gd_tax_per == null) item.gd_tax_per = 10;
            setEditItem(item);
            setIsNew(false);
          },
        );
      } else {
        // 신규 → 바코드만 자동 채움
        if (editItem) {
          // 편집 폼이 열려있으면 바코드 필드만 업데이트
          setEditItem(prev => ({ ...prev, gd_barcode: barcode }));
        } else {
          // 목록에서 바로 스캔한 경우 → 신규 폼을 바코드 채워서 오픈
          if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
          if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
          setEditItem(buildNewItem({ gd_barcode: barcode }));
          setIsNew(true);
        }
      }
    } catch (e) {
      showMsg('바코드 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, user, editItem, data, buildNewItem]);

  /* ── 바코드 자동 생성 (ID_ENV 규칙 기반) ── */
  const handleGenerateBarcode = useCallback(async () => {
    if (!editItem) return;
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!h_id || !s_id) { showMsg('본사/브랜드를 먼저 선택하세요.', 'warning'); return; }

    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/barcode-rule/generate',
        { h_id, s_id, shop_id });
      if (d?.gd_barcode) {
        setEditItem(prev => ({ ...prev, gd_barcode: d.gd_barcode }));
      } else {
        showMsg('바코드 생성에 실패했습니다.', 'error');
      }
    } catch (e) {
      showMsg('바코드 생성 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [editItem, filters, user]);

  /* ── AlertDialog 닫힘 핸들러 (콜백 있으면 실행) ── */
  const handleAlertClose = useCallback(() => {
    const cb = alertOnClose;
    setAlertMsg('');
    setAlertOnClose(null);
    if (typeof cb === 'function') cb();
  }, [alertOnClose]);

  /* ════════════════════════════════════════
     편집 폼 렌더링
  ════════════════════════════════════════ */
  if (editItem) {
    const prsYn = editItem.gd_prs_yn === 'Y';
    const stkYn = editItem.stk_st === 'Y';
    // embedded 모드: 취소/뒤로 버튼은 부모 onClose 호출, 아니면 리스트로 복귀
    const handleFormBack = () => {
      if (embedded) onClose?.();
      else setEditItem(null);
    };
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
        {/* 헤더 */}
        <div style={st.formHeader}>
          <button type="button" style={st.formBackBtn} onClick={handleFormBack}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <span style={st.formHeaderTitle}>{isNew ? '유통 상품 신규' : '유통 상품 수정'}</span>
          <div style={{ width: 36 }} />
        </div>

        {/* 폼 본문 */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px 0', WebkitOverflowScrolling: 'touch' }}>
          <div style={st.formCard}>
            {/* 바코드 + 스캔 버튼 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>바코드</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input type="text" value={editItem.gd_barcode || ''}
                  onChange={e => onFieldChange('gd_barcode', e.target.value)}
                  inputMode="numeric"
                  style={{ ...st.formInput, flex: 1 }}
                  placeholder="수기 입력 또는 스캔" />
                <button type="button" style={st.scanBtn} onClick={() => setScannerOpen(true)}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="7" width="20" height="10" rx="1" />
                    <line x1="6" y1="10" x2="6" y2="14" />
                    <line x1="9" y1="10" x2="9" y2="14" />
                    <line x1="12" y1="10" x2="12" y2="14" />
                    <line x1="15" y1="10" x2="15" y2="14" />
                    <line x1="18" y1="10" x2="18" y2="14" />
                  </svg>
                  <span style={{ fontSize: 12, fontWeight: 700, marginLeft: 4 }}>스캔</span>
                </button>
                <button type="button" style={st.autoGenBtn} onClick={handleGenerateBarcode}
                  title="규칙에 따라 자동 생성">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 7v10" />
                    <path d="M7 7v10" />
                    <path d="M10 7v10" />
                    <path d="M14 7v10" />
                    <path d="M17 7v10" />
                    <path d="M20 7v10" />
                  </svg>
                  <span style={{ fontSize: 12, fontWeight: 700, marginLeft: 4 }}>자동</span>
                </button>
              </div>
            </div>

            {/* 상품 ID (미입력 시 자동 채번) */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>상품 ID <span style={st.hintTxt}>(미입력 시 자동)</span></label>
              <input type="text" value={editItem.gd_id || ''}
                onChange={e => onFieldChange('gd_id', e.target.value)}
                readOnly={!isNew}
                style={!isNew
                  ? { ...st.formInput, background: '#f3f4f6', color: '#9ca3af' }
                  : st.formInput}
                placeholder="예: C00001 (빈칸 시 자동채번)" />
            </div>

            {/* 상품명 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>상품명 <span style={{ color: '#ef4444' }}>*</span></label>
              <input type="text" value={editItem.gd_nm || ''}
                onChange={e => onFieldChange('gd_nm', e.target.value)}
                style={st.formInput} placeholder="상품명을 입력하세요" />
            </div>

            {/* 소분류 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>소분류 <span style={{ color: '#ef4444' }}>*</span></label>
              <select value={editItem.gdmr_id || ''} onChange={e => onFieldChange('gdmr_id', e.target.value)} style={st.formSelect}>
                <option value="">선택</option>
                {gdmrList.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
              </select>
            </div>

            {/* 판매단가 + VAT유형 */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <div style={{ ...st.formGroup, flex: 1, marginBottom: 0 }}>
                <label style={st.formLabel}>판매단가</label>
                <input type="number" inputMode="numeric" value={editItem.gd_uc ?? ''}
                  onChange={e => {
                    const v = e.target.value;
                    onFieldChange('gd_uc', v === '' ? '' : (Number(v) || 0));
                  }}
                  style={st.formInput} />
              </div>
              <div style={{ ...st.formGroup, flex: 1, marginBottom: 0 }}>
                <label style={st.formLabel}>VAT유형</label>
                <select value={editItem.gd_tax_st || 'V'}
                  onChange={e => onFieldChange('gd_tax_st', e.target.value)}
                  style={st.formSelect}>
                  <option value="V">VAT포함</option>
                  <option value="F">면세</option>
                </select>
              </div>
            </div>

            {/* 재고 관리 토글 */}
            <div style={{ ...st.formGroup, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <label style={st.formLabel}>재고 관리</label>
              <div style={{ ...st.toggle, background: stkYn ? BRAND : '#d1d5db' }}
                onClick={() => onFieldChange('stk_st', stkYn ? 'N' : 'Y')}>
                <div style={{ ...st.toggleKnob, transform: stkYn ? 'translateX(20px)' : 'translateX(0)' }} />
              </div>
            </div>

            {/* 안전재고 수량 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>안전재고 수량</label>
              <input type="number" inputMode="numeric"
                value={editItem.gd_safety_stk_qty ?? ''}
                onChange={e => {
                  const v = e.target.value;
                  onFieldChange('gd_safety_stk_qty', v === '' ? '' : (Number(v) || 0));
                }}
                style={st.formInput} />
            </div>

            {/* 매입 사용 토글 (gd_prs_yn + gd_sorder_yn 동시 전환) */}
            <div style={{ ...st.formGroup, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <label style={st.formLabel}>매입 사용</label>
              <div style={{ ...st.toggle, background: prsYn ? BRAND : '#d1d5db' }}
                onClick={() => {
                  const next = prsYn ? 'N' : 'Y';
                  setEditItem(prev => ({ ...prev, gd_prs_yn: next, gd_sorder_yn: next }));
                }}>
                <div style={{ ...st.toggleKnob, transform: prsYn ? 'translateX(20px)' : 'translateX(0)' }} />
              </div>
            </div>

            {/* 매입가 (매입 사용 시만 활성) — gd_prs_uc + gd_sorder_uc 동시 입력 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>매입가</label>
              <input type="number" inputMode="numeric"
                value={editItem.gd_prs_uc ?? ''}
                onChange={e => {
                  const raw = e.target.value;
                  const val = raw === '' ? '' : (Number(raw) || 0);
                  setEditItem(prev => ({ ...prev, gd_prs_uc: val, gd_sorder_uc: val }));
                }}
                disabled={!prsYn}
                style={prsYn ? st.formInput : { ...st.formInput, background: '#f3f4f6', color: '#9ca3af' }} />
            </div>

            {/* 사용여부 토글 */}
            <div style={{ ...st.formGroup, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 0 }}>
              <label style={st.formLabel}>사용</label>
              <div style={{ ...st.toggle, background: editItem.live_yn === 'Y' ? BRAND : '#d1d5db' }}
                onClick={() => onFieldChange('live_yn', editItem.live_yn === 'Y' ? 'N' : 'Y')}>
                <div style={{ ...st.toggleKnob, transform: editItem.live_yn === 'Y' ? 'translateX(20px)' : 'translateX(0)' }} />
              </div>
            </div>
          </div>
        </div>

        {/* 하단 버튼 */}
        <div style={st.formBtnRow}>
          <button type="button" style={st.formCancelBtn} onClick={handleFormBack}>취소</button>
          <button type="button" style={st.formSaveBtn} onClick={doSave}>저장</button>
        </div>

        {loading && <div style={st.loadingOverlay}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
        <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
          onConfirm={confirmDlg.onOk}
          onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
        <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={handleAlertClose} />
        <BarcodeScanner show={scannerOpen} onScan={handleScanResult} onClose={() => setScannerOpen(false)} />
      </div>
    );
  }

  /* embedded 모드: 편집 폼이 아직 준비 안된 1프레임 동안은 빈 화면 유지 (목록 숨김) */
  if (embedded) {
    return <div style={{ height: '100%', background: '#f4f6f9' }} />;
  }

  /* ════════════════════════════════════════
     목록 모드 렌더링
  ════════════════════════════════════════ */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif", position: 'relative' }}>
      <MobileToolbar
        user={user} title="유통형 상품 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="none"
        buttons={{ search: true }}
      >
        <div style={fs.row}>
          <span style={fs.label}>소분류</span>
          <select value={filterGdmr} onChange={e => setFilterGdmr(e.target.value)}
            style={{ flex: 1, padding: '7px 8px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 12, minWidth: 0 }}>
            <option value="">전체</option>
            {gdmrList.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
          </select>
        </div>
        <div style={fs.row}>
          <span style={fs.label}>검색</span>
          <div style={{ flex: 1, position: 'relative', minWidth: 0 }}>
            <input type="text" value={searchText} onChange={e => setSearchText(e.target.value)}
              placeholder="상품명 또는 바코드"
              style={{ width: '100%', padding: '7px 28px 7px 8px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 12, boxSizing: 'border-box' }} />
            {searchText && (
              <button type="button" onClick={() => setSearchText('')}
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                         background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                         fontSize: 16, color: '#9ca3af', lineHeight: 1 }}>✕</button>
            )}
          </div>
        </div>
      </MobileToolbar>

      {/* ── 건수 바 ── */}
      {searched && filteredData.length > 0 && (
        <div style={st.countBar}>
          <span style={st.countText}>
            {visibleData.length < filteredData.length
              ? `${numFmt(visibleData.length)} / ${numFmt(filteredData.length)}건 표시`
              : `${numFmt(filteredData.length)}건${data.length !== filteredData.length ? ` / 전체 ${numFmt(data.length)}건` : ''}`}
          </span>
        </div>
      )}

      {/* ── 카드 목록 ── */}
      <div ref={scrollAreaRef}
        style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : filteredData.length === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            {visibleData.map((item, idx) => (
              <div key={item.gd_id || idx} style={st.card} onClick={() => openEdit(item)}>
                <div style={st.cardTop}>
                  <span style={st.cardName}>{item.gd_nm || '(이름없음)'}</span>
                  <span style={st.cardPrice}>{numFmt(item.gd_uc)}원</span>
                </div>
                <div style={st.cardBottom}>
                  {item.gd_barcode && <span style={st.cardBarcode}>📦 {item.gd_barcode}</span>}
                  <span style={st.cardGdmr}>{getGdmrName(item.gdmr_id)}</span>
                  <span style={{ ...st.cardBadge, background: item.live_yn === 'Y' ? '#dcfce7' : '#fee2e2', color: item.live_yn === 'Y' ? '#16a34a' : '#dc2626' }}>
                    {item.live_yn === 'Y' ? '사용' : '미사용'}
                  </span>
                </div>
              </div>
            ))}
            {/* 무한 스크롤 sentinel */}
            {visibleCount < filteredData.length && (
              <div ref={sentinelRef} style={st.loadMore}>불러오는 중...</div>
            )}
          </>
        )}
        <div style={{ height: 'calc(80px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* ── FAB: 스캔(좌) + 신규(우) ── */}
      <button type="button" style={st.fabScan} onClick={() => {
        const s_id = filters.s_id || '';
        const shop_id = filters.shop_id || 'ALL';
        if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
        if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
        setScannerOpen(true);
      }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="7" width="20" height="10" rx="1" />
          <line x1="6" y1="10" x2="6" y2="14" />
          <line x1="9" y1="10" x2="9" y2="14" />
          <line x1="12" y1="10" x2="12" y2="14" />
          <line x1="15" y1="10" x2="15" y2="14" />
          <line x1="18" y1="10" x2="18" y2="14" />
        </svg>
      </button>
      <button type="button" style={st.fab} onClick={openNew}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={handleAlertClose} />
      <BarcodeScanner show={scannerOpen} onScan={handleScanResult} onClose={() => setScannerOpen(false)} />
    </div>
  );
};

export default GoodsRetailCretMobile;

/* ════════════════════════════════════════
   스타일
════════════════════════════════════════ */
const st = {
  countBar: {
    padding: '6px 16px', background: '#fff', borderBottom: '1px solid #f3f4f6', flexShrink: 0,
  },
  countText: { fontSize: 11, color: '#6b7280', fontWeight: 600 },

  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)', cursor: 'pointer',
  },
  cardTop: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6,
  },
  cardName: { fontSize: 14, fontWeight: 600, color: '#111827', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  cardPrice: { fontSize: 14, fontWeight: 700, color: BRAND, flexShrink: 0, marginLeft: 8 },
  cardBottom: {
    display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
  },
  cardGdmr: { fontSize: 11, color: '#6b7280', background: '#f3f4f6', padding: '1px 6px', borderRadius: 4 },
  cardBarcode: { fontSize: 11, color: '#2563eb', background: '#eff6ff', padding: '1px 6px', borderRadius: 4, fontFamily: 'monospace' },
  cardBadge: {
    fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 10, marginLeft: 'auto',
  },

  /* FAB 2개 (스캔 + 신규) */
  fab: {
    position: 'absolute', bottom: 'calc(20px + env(safe-area-inset-bottom))', right: 16,
    width: 52, height: 52, borderRadius: 26,
    background: BRAND, border: 'none', boxShadow: '0 4px 12px rgba(0,200,150,0.4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
    zIndex: 100,
  },
  fabScan: {
    position: 'absolute', bottom: 'calc(20px + env(safe-area-inset-bottom))', right: 80,
    width: 52, height: 52, borderRadius: 26,
    background: '#2563eb', border: 'none', boxShadow: '0 4px 12px rgba(37,99,235,0.4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
    zIndex: 100,
  },

  emptyMsg: {
    textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '60px 0',
  },
  loadMore: {
    textAlign: 'center', color: '#9ca3af', fontSize: 11, padding: '10px 0',
  },

  /* 편집 폼 */
  formHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 12px',
    background: 'linear-gradient(135deg, #00a87e 0%, #007a5e 100%)',
    flexShrink: 0,
  },
  formBackBtn: {
    width: 36, height: 36, borderRadius: 10,
    background: 'rgba(255,255,255,0.2)', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: '#fff', padding: 0,
  },
  formHeaderTitle: { fontSize: 16, fontWeight: 700, color: '#fff' },

  formCard: {
    background: '#fff', borderRadius: 12, padding: '16px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  formGroup: {
    display: 'flex', flexDirection: 'column', marginBottom: 16,
  },
  formLabel: {
    fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6,
  },
  hintTxt: { fontSize: 10, color: '#9ca3af', fontWeight: 400, marginLeft: 4 },
  formInput: {
    padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 14, color: '#111827', background: '#fff', boxSizing: 'border-box',
    outline: 'none', WebkitAppearance: 'none', minWidth: 0,
  },
  formSelect: {
    padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 14, color: '#111827', background: '#fff', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  },
  scanBtn: {
    flexShrink: 0, padding: '0 14px', background: '#2563eb', color: '#fff',
    border: 'none', borderRadius: 8, cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  autoGenBtn: {
    flexShrink: 0, padding: '0 14px', background: '#0ea5e9', color: '#fff',
    border: 'none', borderRadius: 8, cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },

  toggle: {
    width: 44, height: 24, borderRadius: 12, padding: 2, cursor: 'pointer',
    transition: 'background 0.2s', position: 'relative',
  },
  toggleKnob: {
    width: 20, height: 20, borderRadius: 10, background: '#fff',
    boxShadow: '0 1px 3px rgba(0,0,0,0.2)', transition: 'transform 0.2s',
  },

  formBtnRow: {
    display: 'flex', gap: 10, padding: '12px 16px',
    paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
    background: '#fff', borderTop: '1px solid #e5e7eb', flexShrink: 0,
  },
  formSaveBtn: {
    flex: 1, padding: '12px 0', background: BRAND, color: '#fff', border: 'none',
    borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: 'pointer',
  },
  formCancelBtn: {
    padding: '12px 24px', background: '#fff', color: '#6b7280',
    border: '1px solid #d1d5db', borderRadius: 10,
    fontSize: 15, fontWeight: 700, cursor: 'pointer',
  },

  loadingOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(255,255,255,0.6)', display: 'flex',
    alignItems: 'center', justifyContent: 'center', zIndex: 200,
  },
  spinner: {
    width: 32, height: 32, borderRadius: '50%',
    border: '3px solid #e5e7eb', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },
};
