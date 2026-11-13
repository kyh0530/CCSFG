/**
 * 매장 등록 (ShopCret.jsx)
 * PB w_shop_cret 변환
 *
 * 구조: 좌측 매장 목록 그리드(dw_1) + 우측 매장 상세 폼(dw_2)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ClearableInput from './ClearableInput';
import IfFtpDialog from './IfFtpDialog';

const MENU_ID = 'm_shop_cret';

/* datetime → YYYY-MM-DD HH:MM:SS */
const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 카카오 우편번호 + 카카오맵 services(Geocoder) 동적 로드 ──
 * VITE_KAKAO_JS_KEY 있으면 좌표 자동 변환, 없으면 좌표 수동 입력 fallback.
 */
const loadScriptOnce = (src) => new Promise((resolve, reject) => {
  if (document.querySelector(`script[src="${src}"]`)) return resolve();
  const s = document.createElement('script');
  s.src = src; s.async = true;
  s.onload = () => resolve();
  s.onerror = () => reject(new Error('script load failed: ' + src));
  document.head.appendChild(s);
});
const ensureKakaoPostcode = async () => {
  if (window.daum?.Postcode) return true;
  try {
    await loadScriptOnce('https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js');
    return !!window.daum?.Postcode;
  } catch { return false; }
};
/** 카카오맵 services(Geocoder) 로드. 결과: 'ok' | 'no_key' | 'sdk_fail' | 'no_services' */
const ensureKakaoMapsServices = async () => {
  if (window.kakao?.maps?.services?.Geocoder) return 'ok';
  const key = import.meta.env.VITE_KAKAO_JS_KEY;
  if (!key) return 'no_key';
  try {
    await loadScriptOnce(`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${key}&autoload=false&libraries=services`);
  } catch { return 'sdk_fail'; }
  if (!window.kakao?.maps) return 'sdk_fail';
  try {
    await new Promise((resolve, reject) => {
      const tid = setTimeout(() => reject(new Error('kakao.maps.load timeout')), 5000);
      window.kakao.maps.load(() => { clearTimeout(tid); resolve(); });
    });
  } catch { return 'sdk_fail'; }
  if (!window.kakao.maps.services?.Geocoder) return 'no_services';
  return 'ok';
};

/* ── 좌측 매장 목록 그리드 컬럼 ── */
const LIST_COLUMNS = [
  { key: 'shop_id',    label: '매장ID',   width: 60 },
  { key: 'shop_nm',    label: '매장명',   width: 110 },
];

/* ── 드롭다운 옵션 정의 (d_shop_cret_dtl.srd 사용 필드 기준) ── */
const OPT_CC_STK_ST = [
  { value: 'N', label: '사용안함' },
  { value: 'S', label: '매장수신' },
  { value: 'C', label: 'CubeCenter 정산' },
  { value: 'D', label: '서버재고 매장송신' },
];
const OPT_DN = [
  { value: 'N', label: '수신안함' },
  { value: 'B', label: '본사' },
  { value: 'S', label: '매장' },
];
const OPT_PPC_ST = [
  { value: '', label: '기본 금액 충전' },
  { value: 'A', label: '추가 금액 충전' },
  { value: 'M', label: '마일리지 적립' },
];
const OPT_PPC_CRG_ST = [
  { value: 'C', label: '결제' },
  { value: 'D', label: '할인' },
];
const OPT_GOODS_REPORT = [
  { value: 'S', label: '매장 상품' },
  { value: 'B', label: '본사 통합 상품' },
];

/* ── QR 오더 유형별 admin(운영자) 로그인 페이지 절대 URL ──
 * admin 페이지는 로그인 시 매장이 자동 결정되므로 URL에 매장 식별자가 없는 고정 절대 URL.
 * QR 오더 사용 ON일 때 이 URL을 인코딩한 admin QR을 보여준다(shop_qr_type 기준 분기).
 */
const ADMIN_QR_URLS = {
  CHANDA: 'https://cd.cube-tech.co.kr/admin/login',
  CUBEQR: 'https://qr.cube-tech.co.kr/admin/login',   // cubeQR 전용 서브도메인 (2026-09-08)
  // STORESEC(매장비서)은 admin 페이지가 넥스트뱅크 앱 쪽에 있어 여기서 QR을 만들지 않는다.
};
const QR_TYPE_LABELS = { CHANDA: '찬다', CUBEQR: '큐브QR', STORESEC: '매장비서' };


export default function ShopCret({ user, onClose }) {
  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: '', shop_id: user?.shop_id || 'ALL',
  });
  const [liveOnly, setLiveOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [data, setData] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [shopptList, setShopptList] = useState([]);
  const [brandList, setBrandList] = useState([]);
  const [weatherStnList, setWeatherStnList] = useState([]);
  const [qrToken, setQrToken] = useState({ exists: false, token: null, token_dt: null });
  const [adminQrDataUrl, setAdminQrDataUrl] = useState('');
  const [qrLibMissing, setQrLibMissing] = useState(false);

  const uidRef = useRef(0);
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);

  /* 기타 다운로드 항목 키 (신규 시 'N', 일괄 설정에서 제외) */
  const DN_ETC_KEYS = ['dn_online_crg','dn_print_form','dn_component','dn_pos','dn_file','dn_trader','dn_shop'];

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  // 첨부파일 (PB w_shop_cret dw_1 cal_iff_no → w_if_ftp_cret, 종류 SHOP) [CCSFG 2026-11-10]
  const [ftpShow, setFtpShow] = useState(false);

  /* ── 선택 행 ── */
  const selected = useMemo(() => {
    if (selectedIdx < 0 || selectedIdx >= data.length) return null;
    return data[selectedIdx];
  }, [data, selectedIdx]);

  /* ── admin QR: QR 오더 유형/사용여부 기준 ── */
  const adminQrType = selected?.shop_qr_type || 'CHANDA';
  const qrOrderOn = !!selected && (selected?.qr_order_yn ?? 'N') === 'Y';
  // STORESEC(매장비서)는 admin 로그인 QR 개념이 없다 — URL 없음(빈 문자열)으로 admin QR 블록을 건너뛴다.
  const adminUrl = ADMIN_QR_URLS[adminQrType] || '';

  /* ── 검색 필터 ── */
  const filteredData = useMemo(() => {
    if (!searchText.trim()) return data;
    const q = searchText.trim().toLowerCase();
    return data.filter(r => (r.shop_nm || '').toLowerCase().includes(q) ||
                             (r.shop_id || '').toLowerCase().includes(q));
  }, [data, searchText]);

  /* ── 드롭다운 로드 ── */
  useEffect(() => {
    if (!filters.h_id) return;
    const ctrl = new AbortController();
    const opts = { signal: ctrl.signal };
    const needBrand = user?.branch_yn === 'Y';  // 지사 사용 본사에서만 BRANCH 조회
    (async () => {
      // Promise.allSettled — 한 API 실패해도 나머지는 적용
      const tasks = [
        apiFetchRaw('/api/shop-cret/shoppt', { h_id: filters.h_id }, opts),
        needBrand
          ? apiFetchRaw('/api/shop-cret/brand', { h_id: filters.h_id, s_id: filters.s_id }, opts)
          : Promise.resolve([]),
        apiFetchRaw('/api/weather/stations', null, opts),
      ];
      const [sp, br, ws] = await Promise.allSettled(tasks);
      if (ctrl.signal.aborted) return;
      if (sp.status === 'fulfilled' && sp.value) setShopptList(sp.value);
      if (br.status === 'fulfilled' && br.value) setBrandList(br.value);
      if (ws.status === 'fulfilled' && ws.value) setWeatherStnList(ws.value);
    })();
    return () => ctrl.abort();
  }, [filters.h_id, filters.s_id, user?.branch_yn]);

  /* ── 조회 ── */
  const doSearch = useCallback(async (selectShopId) => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true);
    try {
      const result = await apiFetchRaw('/api/shop-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id,
        b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL',
        live_yn: liveOnly ? 'Y' : 'N',
      }, { signal: ctrl.signal });
      if (!result) return;
      const rows = (result || []).map(r => ({ ...r, _uid: ++uidRef.current }));
      setData(rows);
      setSearched(true);
      // 저장 직후 해당 shop_id 로 이동, 아니면 첫 행
      if (selectShopId) {
        const idx = rows.findIndex(r => r.shop_id === selectShopId);
        setSelectedIdx(idx >= 0 ? idx : (rows.length > 0 ? 0 : -1));
      } else {
        setSelectedIdx(rows.length > 0 ? 0 : -1);
      }
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, liveOnly]);

  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 브랜드/매장 변경 시 자동 조회 (PB itemchanged) ── */
  const initialLoadRef = useRef(true);
  useEffect(() => {
    if (initialLoadRef.current) { initialLoadRef.current = false; return; }
    if (filters.s_id) doSearch();
  }, [filters.s_id, filters.shop_id]);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    const newRow = {
      _uid: ++uidRef.current,
      _dirty: true,
      _isNew: true,
      h_id: filters.h_id,
      s_id: filters.s_id,
      b_id: filters.b_id || '',
      shop_id: '',
      shop_nm: '',
      shop_cc_id: '',
      shop_auto_trs_st: 'N',
      shop_stt_trs_st: 'N',
      shop_stt_trs_svr: 'CC1',
      shop_stc_st: 'N',
      live_yn: 'Y',
      sort_no: (data.length + 1) * 10,
      shop_erp_if_id: '',
    };
    // 이전 행에서 다운로드 설정 복사 (기타 항목은 항상 'N', 마스터 토글 제외)
    if (data.length > 0) {
      const prev = data[data.length - 1];
      Object.keys(prev)
        .filter(k => k.startsWith('dn_'))
        .forEach(k => { newRow[k] = prev[k]; });
    }
    // 기타 항목은 무조건 안함('N')으로 초기화
    DN_ETC_KEYS.forEach(k => { newRow[k] = 'N'; });
    setData(prev => [...prev, newRow]);
    setSelectedIdx(data.length);
  }, [data, filters]);

  /* ── 상세 폼 필드 변경 ── */
  const handleDetailChange = useCallback((key, value) => {
    if (selectedIdx < 0) return;
    setData(prev => prev.map((r, i) =>
      i === selectedIdx ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, [selectedIdx]);

  /* ── 매장 좌표 자동 찾기 (카카오 우편번호 + Geocoding) ── */
  const handleFindCoord = useCallback(async () => {
    if (selectedIdx < 0) { showMsg('매장을 선택하세요.', 'warning'); return; }
    const okPostcode = await ensureKakaoPostcode();
    if (!okPostcode) {
      showMsg('카카오 우편번호 스크립트 로드 실패. 네트워크를 확인하세요.', 'error');
      return;
    }
    const mapsState = await ensureKakaoMapsServices();
    new window.daum.Postcode({
      oncomplete: (d) => {
        const addr = d.roadAddress || d.jibunAddress || '';
        // 우편번호·주소 자동 채움 (한 번에)
        setData(prev => prev.map((r, i) => i === selectedIdx
          ? { ...r, shop_zip_id: d.zonecode || r.shop_zip_id, shop_ads_info: addr || r.shop_ads_info, _dirty: true }
          : r));
        if (mapsState !== 'ok') {
          const reason = mapsState === 'no_key'
              ? 'VITE_KAKAO_JS_KEY 환경변수 미설정 — frontend/.env 확인 후 npm run dev 재시작'
              : mapsState === 'sdk_fail'
                ? '카카오맵 SDK 로드 실패 — 카카오 콘솔에서 이 도메인이 등록되어 있는지 확인 (콘솔 로그 참고)'
                : mapsState === 'no_services'
                  ? '카카오맵 services 라이브러리 미로드 — 콘솔 로그 확인'
                  : '좌표 변환 불가';
          showMsg(`주소는 입력됐어요. 좌표는 수동 입력해주세요.\n(${reason})`, 'warning');
          return;
        }
        new window.kakao.maps.services.Geocoder().addressSearch(addr, (res, status) => {
          if (status === window.kakao.maps.services.Status.OK && res[0]) {
            const lat = Number(res[0].y).toFixed(7);
            const lng = Number(res[0].x).toFixed(7);
            setData(prev => prev.map((r, i) => i === selectedIdx
              ? {
                  ...r,
                  shop_lat: lat,
                  shop_lng: lng,
                  shop_geo_radius: r.shop_geo_radius || 100,
                  _dirty: true,
                }
              : r));
            showMsg(`좌표 변환 완료: ${lat}, ${lng}`, 'success');
          } else {
            showMsg('좌표 변환 실패. 위경도를 수동 입력해주세요.', 'warning');
          }
        });
      },
    }).open();
  }, [selectedIdx]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirtyRows = data.filter(r => r._dirty).map(r => ({
      ...r,
      shop_id: (r.shop_id || '').toUpperCase(),
    }));
    if (dirtyRows.length === 0) {
      showMsg('변경된 데이터가 없습니다.', 'warning');
      return;
    }
    // 유효성 검증 (PB ue_dw_validation)
    for (let i = 0; i < dirtyRows.length; i++) {
      const r = dirtyRows[i];
      if (!r.shop_id || !r.shop_id.trim()) {
        showMsg(`매장ID를 입력하세요.`, 'warning');
        return;
      }
      if (!r.shop_nm || !r.shop_nm.trim()) {
        showMsg(`매장명을 입력하세요.`, 'warning');
        return;
      }
    }
    // 매장ID 중복 체크 (신규 행들 간)
    const newIds = dirtyRows.filter(r => r._isNew).map(r => r.shop_id);
    const dupSet = new Set();
    for (const id of newIds) {
      if (dupSet.has(id)) {
        showMsg(`매장ID '${id}'가 중복됩니다.`, 'warning');
        return;
      }
      dupSet.add(id);
    }

    // 저장 후 포커스할 shop_id: 현재 선택 행 우선, 없으면 마지막 dirty 행
    const focusShopId = selected?.shop_id || dirtyRows[dirtyRows.length - 1]?.shop_id;

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetchRaw('/api/shop-cret/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rows: dirtyRows }),
          });
          if (res) {
            showMsg(`저장 완료: ${res.saved}건`, 'success');
            doSearch(focusShopId);
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, selected, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (!selected) { showMsg('삭제할 매장을 선택하세요.', 'warning'); return; }
    if (selected._isNew) {
      setData(prev => prev.filter((_, i) => i !== selectedIdx));
      setSelectedIdx(prev => Math.min(prev, data.length - 2));
      return;
    }
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${selected.shop_id}] ${selected.shop_nm}\n삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetchRaw('/api/shop-cret/delete', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ h_id: selected.h_id, s_id: selected.s_id, shop_id: selected.shop_id }),
          });
          if (res) {
            showMsg('삭제 완료', 'success');
            doSearch();
          }
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selected, selectedIdx, data, doSearch]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((btn) => {
    switch (btn) {
      case 'new':    doNew(); break;
      case 'search': doSearch(); break;
      case 'save':   doSave(); break;
      case 'delete': doDelete(); break;
      case 'close':  onClose?.(); break;
    }
  }, [doNew, doSearch, doSave, doDelete, onClose]);

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row, idx) => {
    // filteredData에서의 idx → 원본 data에서의 idx
    const realIdx = data.findIndex(r => r._uid === filteredData[idx]?._uid);
    setSelectedIdx(realIdx >= 0 ? realIdx : idx);
  }, [data, filteredData]);

  /* ── QR API 토큰: 선택 매장 변경 시 자동 조회 ── */
  useEffect(() => {
    if (!selected || selected._isNew) {
      setQrToken({ exists: false, token: null, token_dt: null });
      return;
    }
    const ctrl = new AbortController();
    (async () => {
      try {
        const r = await apiFetchRaw('/api/shop-cret/qr-token/get', {
          h_id: selected.h_id, s_id: selected.s_id, shop_id: selected.shop_id,
        }, { signal: ctrl.signal });
        if (r) setQrToken(r);
      } catch (e) {
        if (e.name !== 'AbortError') {
          // 토큰 조회 실패는 alert 띄우지 않음 — 콘솔만 (선택 변경 시마다 시끄럽지 않게)
          console.error('QR 토큰 조회 실패:', e);
        }
      }
    })();
    return () => ctrl.abort();
  }, [selected?._uid]);

  /* ── QR API 토큰: 발급/재발급 ── */
  const handleIssueQrToken = useCallback(() => {
    if (!selected || selected._isNew) return;
    const isReissue = qrToken.exists;
    setConfirmDlg({
      show: true,
      type: isReissue ? 'warning' : 'confirm',
      message: isReissue
        ? '재발급하면 기존 토큰은 즉시 무효화됩니다.\ncubeQR 재연결이 필요합니다.\n계속하시겠습니까?'
        : 'QR API 토큰을 발급하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('QR 토큰 발급 중...');
        try {
          const r = await apiFetchRaw('/api/shop-cret/qr-token/issue', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ h_id: selected.h_id, s_id: selected.s_id, shop_id: selected.shop_id }),
          });
          if (r?.ok) {
            setQrToken({ exists: true, token: r.token, token_dt: r.token_dt });
            showMsg(isReissue ? 'QR 토큰 재발급 완료' : 'QR 토큰 발급 완료', 'success');
          }
        } catch (e) {
          showMsg('QR 토큰 발급 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selected, qrToken.exists]);

  /* ── QR API 토큰: 회수 ── */
  const handleRevokeQrToken = useCallback(() => {
    if (!selected || selected._isNew || !qrToken.exists) return;
    setConfirmDlg({
      show: true,
      type: 'error',
      message: 'QR API 토큰을 회수하시겠습니까?\ncubeQR 호출이 최대 60초 후 401 거부됩니다.',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('QR 토큰 회수 중...');
        try {
          const r = await apiFetchRaw('/api/shop-cret/qr-token/revoke', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ h_id: selected.h_id, s_id: selected.s_id, shop_id: selected.shop_id }),
          });
          if (r?.ok) {
            setQrToken({ exists: false, token: null, token_dt: null });
            showMsg('QR 토큰 회수 완료', 'success');
          }
        } catch (e) {
          showMsg('QR 토큰 회수 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selected, qrToken.exists]);

  /* ── QR API 토큰: 클립보드 복사 ── */
  const handleCopyQrToken = useCallback(async () => {
    if (!qrToken.token) return;
    try {
      await navigator.clipboard.writeText(qrToken.token);
      showMsg('토큰을 클립보드에 복사했습니다.', 'success');
    } catch {
      showMsg('클립보드 복사 실패. 직접 선택해 복사하세요.', 'warning');
    }
  }, [qrToken.token]);

  /* ── admin QR 이미지 생성 (qrcode 동적 import — 미설치 시에도 화면 유지) ── */
  useEffect(() => {
    if (!qrOrderOn || !adminUrl) { setAdminQrDataUrl(''); setQrLibMissing(false); return; }
    let cancelled = false;
    (async () => {
      try {
        const mod = await import('qrcode');
        const QRCode = mod.default ?? mod;
        const dataUrl = await QRCode.toDataURL(adminUrl, {
          width: 240, margin: 1, errorCorrectionLevel: 'M',
        });
        if (!cancelled) { setAdminQrDataUrl(dataUrl); setQrLibMissing(false); }
      } catch (e) {
        if (!cancelled) { setAdminQrDataUrl(''); setQrLibMissing(true); }
        console.error("admin QR 생성 실패 (qrcode 미설치 시 'npm install qrcode' 필요):", e);
      }
    })();
    return () => { cancelled = true; };
  }, [adminUrl, qrOrderOn]);

  /* ── admin URL 복사 ── */
  const handleCopyAdminUrl = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(adminUrl);
      showMsg('admin URL을 클립보드에 복사했습니다.', 'success');
    } catch {
      showMsg('클립보드 복사 실패. URL을 직접 선택해 복사하세요.', 'warning');
    }
  }, [adminUrl]);

  /* ── admin QR PNG 다운로드 ── */
  const handleDownloadAdminQr = useCallback(() => {
    if (!adminQrDataUrl) return;
    const a = document.createElement('a');
    a.href = adminQrDataUrl;
    a.download = `admin_qr_${adminQrType.toLowerCase()}_${selected?.shop_id || 'shop'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [adminQrDataUrl, adminQrType, selected]);

  /* ── 정렬번호 재부여 ── */
  const doReSort = useCallback(() => {
    setConfirmDlg({
      show: true,
      message: '전체 매장의 순서를 재부여하시겠습니까?',
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setData(prev => prev.map((r, i) => ({ ...r, sort_no: (i + 1) * 10, _dirty: true })));
        showMsg('순서가 재부여되었습니다.', 'success');
      },
    });
  }, []);

  /* ── 상세 패널 너비 ── */
  /* 우측 상세 패널: 남은 공간 전부 사용 */

  /* ── Select 필드 렌더 헬퍼 ── */
  const renderSelect = (label, key, options, disabled = false, tip = null) => (
    <div className="detail-field">
      <label style={{ display: 'flex', alignItems: 'center' }}>
        {label}{tip && <InfoTip text={tip} />}
      </label>
      <select value={selected?.[key] ?? ''} disabled={!selected || disabled}
        onChange={e => handleDetailChange(key, e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );

  /* ── Input 필드 렌더 헬퍼 ── */
  const renderInput = (label, key, opts = {}) => {
    const raw = selected?.[key];
    let displayValue = raw ?? '';
    if (opts.type === 'date' && displayValue) {
      // datetime/ISO 문자열에서 YYYY-MM-DD 부분만 추출
      displayValue = String(displayValue).slice(0, 10);
    }
    return (
      <div className="detail-field" style={opts.style}>
        <label style={{ display: 'flex', alignItems: 'center' }}>
          {label}{opts.tip && <InfoTip text={opts.tip} />}
        </label>
        <input
          type={opts.type || 'text'}
          value={displayValue}
          disabled={!selected || opts.disabled}
          readOnly={opts.readOnly}
          style={opts.inputStyle}
          onChange={e => {
            let v = opts.type === 'number' ? Number(e.target.value) : e.target.value;
            if (opts.uppercase && typeof v === 'string') v = v.toUpperCase();
            handleDetailChange(key, v);
          }}
        />
      </div>
    );
  };

  /* ── Toggle 필드 렌더 헬퍼 ── */
  const renderCheck = (label, key, tip) => {
    const checked = (selected?.[key] ?? 'N') === 'Y';
    return (
      <div className="detail-field">
        <label>&nbsp;</label>
        <div className={`detail-toggle${checked ? ' on' : ''}${!selected ? ' disabled' : ''}`}>
          <span className="detail-toggle-label">
            {label}
            {tip && <InfoTip text={tip} />}
          </span>
          <label className="toggle-switch">
            <input type="checkbox" checked={checked}
              disabled={!selected}
              onChange={e => handleDetailChange(key, e.target.checked ? 'Y' : 'N')} />
            <span className="toggle-track" />
          </label>
        </div>
      </div>
    );
  };

  /* ── 다운로드 라디오 렌더 헬퍼 ── */
  const renderDnRadio = (label, key, opts) => {
    const options = opts || [{ value: 'N', label: '안함' }, { value: 'B', label: '본사' }, { value: 'S', label: '매장' }];
    return (
      <div className="dn-radio-field">
        <span className="dn-radio-label">{label}</span>
        <div className="dn-radio-group">
          {options.map(o => (
            <label key={o.value} className={`dn-radio-opt${(selected?.[key] ?? 'N') === o.value ? ' active' : ''}`}>
              <input type="radio" name={key} value={o.value} checked={(selected?.[key] ?? 'N') === o.value}
                disabled={!selected} onChange={() => handleDetailChange(key, o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      </div>
    );
  };

  /* ── 다운로드 유형 일괄 변경 (마스터 토글, DB 저장 안됨) ── */
  /* 기타 항목은 일괄 설정에서 제외 (수동으로만 변경) ── doNew에서도 참조 */
  const DN_KEYS = [
    'dn_goods_higher','dn_goods_major','dn_goods_minor','dn_goods','dn_goods_transform',
    'dn_voucher','dn_discount_minor','dn_discount','dn_discount_goods',
    'dn_customer_use_style','dn_suser_minor',
    'dn_pos_printer_gd','dn_goods_special_minor','dn_goods_special',
    'dn_stock_adjust','dn_del_pps_minor',
  ];
  const applyDnBulk = (value) => {
    if (selectedIdx < 0) return;
    setData(prev => prev.map((r, i) => {
      if (i !== selectedIdx) return r;
      const next = { ...r, _dirty: true };
      DN_KEYS.forEach(k => { next[k] = value; });
      // 기타 항목(DN_ETC_KEYS)은 변경하지 않음
      return next;
    }));
  };

  /* ── 렌더 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={liveOnly} onChange={e => setLiveOnly(e.target.checked)} />
            활성만
          </label>
          <ClearableInput
            placeholder="매장명 검색" className="placeholder-faint"
            value={searchText}
            onChange={e => setSearchText(e.target.value)} onClear={() => setSearchText('')}
            style={{ width: 140, height: 26, fontSize: 12, padding: '0 6px', border: '1px solid #ccc', borderRadius: 3 }}
          />
          <button type="button" className="toolbar-btn" onClick={doReSort}
            style={{ fontSize: 11, padding: '2px 8px' }}>순서재부여</button>
        </PageToolbar>
      </div>

      {/* ── 메인 영역: 좌측 그리드 + 우측 상세 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', gap: 6, padding: '0 6px 6px 0' }}>
        {/* 좌측: 매장 목록 그리드 */}
        <div style={{ width: 180, flexShrink: 0, overflow: 'hidden' }}>
          <DataGrid
            columns={LIST_COLUMNS}
            data={filteredData}
            onRowClick={handleRowClick}
            selectedRow={selectedIdx >= 0 ? filteredData.findIndex(r => r._uid === data[selectedIdx]?._uid) : -1}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            cancelField=""
            showFooter={false}
          />
        </div>

        {/* 우측: 상세 폼 */}
        <div className="shop-detail-panel" style={{
            flex: 1, minWidth: 0, overflow: 'auto',
            background: '#f0f2f5',
            borderRadius: 10,
            boxShadow: '0 2px 8px rgba(0,0,0,.08), 0 0 0 1px rgba(0,0,0,.04)',
            padding: '10px 14px', fontSize: 12,
          }}>
            {!selected ? (
              <div style={{ color: '#9ca3af', textAlign: 'center', marginTop: 40 }}>
                좌측에서 매장을 선택하세요.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', gap: 12, padding: '0 4px 6px', fontSize: 10, color: '#94a3b8' }}>
                  <span>본사 {selected.h_id || '-'}</span>
                  <span>브랜드 {selected.s_id || '-'}</span>
                  <span>파트너ID {selected.p_id || '-'}</span>
                  <span style={{ flex: 1 }} />
                  <button type="button" className="toolbar-btn" style={{ fontSize: 11, padding: '1px 8px' }}
                    title="계약서·사업자등록증 등 매장 파일 (최대 5개)"
                    onClick={() => {
                      if (selected._isNew) { showMsg('내역 저장 후 파일 등록이 가능합니다. \n파일 등록을 하려면 내역을 먼저 저장하세요.', 'warning'); return; }   // PB 문구
                      setFtpShow(true);
                    }}>📎 첨부파일 {Number(selected.iff_no || 0) ? 'O' : '-'}</button>
                </div>

                {/* ─── 기본 정보 ─── */}
                <DetailSection title="기본 정보" defaultOpen>
                  <div className="detail-row" style={{ gridTemplateColumns: user.branch_yn === 'Y' ? 'repeat(5, 1fr)' : 'repeat(4, 1fr)' }}>
                    {renderInput('매장ID', 'shop_id', { disabled: !selected._isNew, uppercase: true })}
                    {user.branch_yn === 'Y' && renderSelect('지사', 'b_id', [{ value: '', label: '(없음)' }, ...brandList.map(b => ({ value: b.b_id, label: b.b_nm }))])}
                    {renderInput('매장명', 'shop_nm')}
                    {renderInput('사업자번호', 'shop_biz_no')}
                    {renderInput('순서', 'sort_no', { type: 'number' })}
                  </div>
                  <div className="detail-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {renderInput('대표자명', 'shop_onr_nm')}
                    {renderInput('대표전화', 'shop_key_tel')}
                    {renderInput('보조전화', 'shop_sub_tel')}
                    {renderInput('FAX', 'shop_fax_tel')}
                  </div>
                  <div className="detail-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {renderInput('매장개점일', 'shop_open_dt', { type: 'date' })}
                    {renderInput('매장폐점일', 'shop_close_dt', { type: 'date' })}
                    {renderInput('업태', 'shop_bctr')}
                    {renderInput('업종', 'shop_bcdt')}
                  </div>
                  <div className="detail-row" style={{ gridTemplateColumns: '120px 1fr 180px' }}>
                    {renderInput('우편번호', 'shop_zip_id')}
                    <div className="detail-field">
                      <label style={{ display: 'flex', alignItems: 'center' }}>
                        주소
                        <InfoTip text={'[매장 주소]\n[📍 좌표찾기] 버튼을 누르면 {#4ade80}카카오 우편번호 검색{/}이 열립니다.\n주소 선택 시 위경도가 {#fbbf24}자동으로 채워집니다.{/}'} />
                      </label>
                      <div style={{ position: 'relative', width: '100%' }}>
                        {/* CSS 셀렉터가 .detail-field > input 직접 자식만 매칭하므로,
                            중첩 div 안의 input은 동일 스타일을 inline으로 명시 */}
                        <input
                          type="text"
                          value={selected?.shop_ads_info ?? ''}
                          disabled={!selected}
                          onChange={e => handleDetailChange('shop_ads_info', e.target.value)}
                          style={{
                            width: '100%', height: 28, fontSize: 12,
                            border: '1px solid #f4f1e9', borderRadius: 6,
                            padding: '0 88px 0 8px',
                            background: !selected ? '#f1f3f5' : '#fefdfa',
                            color: !selected ? '#94a3b8' : '#1e293b',
                            boxSizing: 'border-box', outline: 'none',
                          }}
                        />
                        <button type="button"
                                disabled={!selected}
                                onClick={handleFindCoord}
                                style={{
                                  position: 'absolute',
                                  right: 2, top: 2, bottom: 2,
                                  padding: '0 9px',
                                  border: 'none', borderRadius: 4,
                                  background: !selected ? '#cbd5e1' : '#10b981',
                                  color: '#fff', cursor: !selected ? 'not-allowed' : 'pointer',
                                  fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
                                  display: 'inline-flex', alignItems: 'center', gap: 3,
                                  lineHeight: 1,
                                }}
                                title="카카오 우편번호로 주소·위경도 자동 찾기">
                          📍 좌표찾기
                        </button>
                      </div>
                    </div>
                    {renderSelect('기상관측소', 'stn_id', [
                      { value: '', label: '(미지정 → 서울)' },
                      ...weatherStnList.map(s => ({ value: s.stn_id, label: `${s.stn_nm} (${s.stn_id})` })),
                    ], false,
                      '[기상관측소]\n날씨 매출분석에서 이 매장의 **날씨 데이터**로 사용할 기상청 관측소입니다.\n\n{#fbbf24}미지정 시 서울(108){/}을 사용합니다.\n매장 위치에 가장 가까운 관측소를 선택하세요.')}
                  </div>
                  <div className="detail-row" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                    {renderInput('위도(Lat)', 'shop_lat', {
                      tip: '[매장 위도]\n출퇴근 GPS 검증 기준점.\n예: 37.5665000\n{#fbbf24}주소·좌표 찾기{/}로 자동 채움. 수동 보정 가능.',
                    })}
                    {renderInput('경도(Lng)', 'shop_lng', {
                      tip: '[매장 경도]\n출퇴근 GPS 검증 기준점.\n예: 126.9780000',
                    })}
                    {renderInput('출퇴근 허용 반경(m)', 'shop_geo_radius', { type: 'number',
                      tip: '[지오펜싱 반경]\n매장 좌표를 중심으로 이 반경(m) 안에서만 출퇴근 가능.\n{#fbbf24}기본 100m{/}.\n매장 면적·주차장 등 고려하여 조정.',
                    })}
                  </div>
                </DetailSection>

                {/* ─── 연동 설정 ─── */}
                <DetailSection title="연동 설정">
                  <div className="detail-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {renderCheck('프로모션', 'shop_promotion_yn')}
                    {renderCheck('모바일 조회', 'mobile_rtv_yn')}
                    {renderCheck('태블릿', 'tablet_use_yn')}
                    {renderCheck('하이오더', 'highorder_use_yn')}
                    {renderCheck('직원 출퇴근', 'shop_attend_use_yn',
                      '[직원 출퇴근 사용]\n모바일 로그인 화면에 {#4ade80}직원 출퇴근 진입 링크{/}를 노출합니다.\n\n사용 전 필수:\n· 매장 {#fbbf24}위경도(lat/lng){/} 등록 → 출퇴근 GPS 검증 기준\n· SUSER 직원 마스터 등록\n\n{#94a3b8}끄면 일반 사용자에게는 진입 링크 자체가 보이지 않습니다.{/}')}
                    {/* 켜면 매장 POS가 테이블 사용 현황을 주기적으로 본사로 올리고,
                        매출조회 > 실시간 판매 분석에 [테이블] 탭이 생긴다. */}
                    {renderCheck('실시간 테이블 현황', 'shop_stb_trn_yn',
                      '[실시간 테이블 현황]\n켜면 매장 계산대가 **테이블 사용 현황**을 몇 분 간격으로 본사에 보냅니다.\n{#4ade80}매출조회 > 실시간 판매 분석{/} 에 [테이블] 탭이 생겨, 어느 자리가 차 있고 얼마나 앉아 있는지 지금 이 순간 기준으로 볼 수 있습니다.\n\n{#94a3b8}끄면 탭 자체가 보이지 않고, 매장도 현황을 보내지 않습니다.{/}')}
                  </div>

                  {/* ── QR 오더 + QR API 토큰 그룹 ── */}
                  <fieldset className="qr-token-group">
                    <legend>
                      QR 오더 / 매장비서 연동 (API 토큰)
                      <InfoTip text={
                        '[매장별 API 토큰 — cubeQR / 매장비서(넥스트뱅크) 공용]\n'
                        + '• 아래 토글로 기능을 켜고, **유형**에서 용도를 선택하세요.\n'
                        + '  {#60a5fa}찬다/큐브QR{/} = 매장 내 QR 주문 · {#4ade80}매장비서{/} = 배달앱 통합주문 연동\n'
                        + '• 발급되는 토큰(SHOP_QR_API_TOKEN)은 두 용도 모두 **같은 컬럼**을 씁니다.\n'
                        + '• **발급**: 새 토큰 생성 ({#f87171}기존 토큰은 즉시 무효화{/})\n'
                        + '• **회수**: 토큰 삭제 → 연동 호출 401 (최대 {#fbbf24}60초 후{/} 적용, 캐시 TTL)\n'
                        + '• 발급 후 해당 연동처(cubeQR 어드민 또는 매장비서)에 입력하세요.'
                      } />
                    </legend>

                    {/* QR 오더 on/off 토글 + 유형 라디오 — 그룹 최상단 */}
                    <div className="qr-order-toggle-row">
                      <div className={`detail-toggle${(selected?.qr_order_yn ?? 'N') === 'Y' ? ' on' : ''}${!selected ? ' disabled' : ''}`}>
                        <span className="detail-toggle-label">
                          {adminQrType === 'STORESEC' ? '매장비서 연동 사용' : 'QR 오더 사용'}
                        </span>
                        <label className="toggle-switch">
                          <input type="checkbox"
                            checked={(selected?.qr_order_yn ?? 'N') === 'Y'}
                            disabled={!selected}
                            onChange={e => handleDetailChange('qr_order_yn', e.target.checked ? 'Y' : 'N')} />
                          <span className="toggle-track" />
                        </label>
                      </div>
                      {/* QR 오더 유형 — QR 오더 사용 시에만 활성. STORESEC = 매장비서(배달앱 통합) 연동 */}
                      {(() => {
                        const qrTypeOn = !!selected && (selected?.qr_order_yn ?? 'N') === 'Y';
                        const QR_TYPES = [
                          { value: 'CHANDA', label: '찬다' },
                          { value: 'CUBEQR', label: '큐브QR' },
                          { value: 'STORESEC', label: '매장비서' },
                        ];
                        return (
                          <div className={`qr-type-radio${qrTypeOn ? '' : ' disabled'}`}>
                            <span className="qr-type-radio-label">유형</span>
                            {QR_TYPES.map(o => (
                              <label key={o.value} className={`qr-type-opt${adminQrType === o.value ? ' active' : ''}`}>
                                <input type="radio" name="shop_qr_type" value={o.value}
                                  checked={adminQrType === o.value} disabled={!qrTypeOn}
                                  onChange={() => handleDetailChange('shop_qr_type', o.value)} />
                                {o.label}
                              </label>
                            ))}
                          </div>
                        );
                      })()}
                      {/* QR 등록기능 사용 토글 — QR 오더 사용 ON + 유형이 찬다/큐브QR일 때만 (SHOP_QR_CARD_YN)
                          매장비서는 테이블 QR카드 개념이 없어 표시하지 않는다 */}
                      {adminQrType !== 'STORESEC' && (() => {
                        const qrOn = !!selected && (selected?.qr_order_yn ?? 'N') === 'Y';
                        const cardOn = (selected?.shop_qr_card_yn ?? 'N') === 'Y';
                        return (
                          <div className={`qr-card-toggle${qrOn ? '' : ' disabled'}`}>
                            <div className={`detail-toggle${cardOn ? ' on' : ''}${!qrOn ? ' disabled' : ''}`}>
                              <span className="detail-toggle-label">
                                QR등록기능 사용
                                <InfoTip text={'[QR 등록기능]\n미리 만들어놓은 **QR카드**를 {#4ade80}테이블에 등록{/}하는 방식입니다.'} />
                              </span>
                              <label className="toggle-switch">
                                <input type="checkbox"
                                  checked={cardOn}
                                  disabled={!qrOn}
                                  onChange={e => handleDetailChange('shop_qr_card_yn', e.target.checked ? 'Y' : 'N')} />
                                <span className="toggle-track" />
                              </label>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* ── admin QR (찬다/큐브QR 운영자 admin 로그인 페이지) — QR 오더 사용 ON + 유형이 찬다/큐브QR일 때만 ── */}
                    {qrOrderOn && adminUrl && (
                      <div className="qr-admin-row">
                        <div className="qr-admin-qr">
                          {adminQrDataUrl
                            ? <img src={adminQrDataUrl} alt={`${QR_TYPE_LABELS[adminQrType] || ''} admin QR`} />
                            : <div className="qr-admin-ph">{qrLibMissing ? 'QR 라이브러리 미설치\n(npm install qrcode)' : 'QR 생성 중…'}</div>}
                        </div>
                        <div className="qr-admin-info">
                          <div className="qr-admin-title">
                            {QR_TYPE_LABELS[adminQrType] || adminQrType} admin 페이지 QR
                            <InfoTip text={
                              '[admin 페이지 QR]\n'
                              + '운영자가 휴대폰으로 스캔하면 {#60a5fa}' + (QR_TYPE_LABELS[adminQrType] || adminQrType) + ' admin 로그인 페이지{/}로 이동합니다.\n'
                              + '• 매장은 {#4ade80}로그인 시 자동 결정{/}되므로 URL에 매장 정보가 없습니다.\n'
                              + '• QR 오더 유형(찬다/큐브QR)에 따라 주소가 바뀝니다.'
                            } />
                          </div>
                          <input className="qr-admin-url" type="text" readOnly value={adminUrl}
                            onFocus={(e) => e.target.select()} />
                          <div className="qr-admin-btns">
                            <button type="button" className="qr-token-btn" onClick={handleCopyAdminUrl}>URL 복사</button>
                            <button type="button" className="qr-token-btn" onClick={handleDownloadAdminQr}
                              disabled={!adminQrDataUrl}>PNG 다운로드</button>
                            <a className="qr-token-btn qr-admin-open" href={adminUrl}
                              target="_blank" rel="noopener noreferrer">열기 ↗</a>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ── 매장비서(넥스트뱅크) 연동 안내 — 유형이 매장비서일 때만 (admin QR 없음) ── */}
                    {qrOrderOn && adminQrType === 'STORESEC' && (
                      <div className="qr-admin-row">
                        <div className="qr-admin-info">
                          <div className="qr-admin-title">
                            매장비서(넥스트뱅크) 배달연동
                            <InfoTip text={
                              '[매장비서 연동]\n'
                              + '위에서 발급한 토큰은 {#4ade80}매장비서(넥스트뱅크) 배달주문 연동{/}에 사용됩니다.\n'
                              + '• 배민·요기요·쿠팡 등 배달앱 통합주문을 매장비서가 수집해 본사 서버를 거쳐 매장 CubeStation으로 전달합니다.\n'
                              + '• 관리자 페이지는 {#60a5fa}매장비서(넥스트뱅크) 자체 앱/사이트{/}에서 접속합니다 — 여기서는 admin QR을 만들지 않습니다.\n'
                              + '• 발급된 토큰을 넥스트뱅크(매장비서) 담당자에게 전달하세요.'
                            } />
                          </div>
                        </div>
                      </div>
                    )}

                    {selected._isNew ? (
                      <div style={{ color: '#9ca3af', fontSize: 11, padding: '4px 2px' }}>
                        매장을 먼저 저장하세요. 저장 후 QR 토큰을 발급할 수 있습니다.
                      </div>
                    ) : (
                      <div className="detail-row" style={{ gridTemplateColumns: '1fr 200px auto', alignItems: 'end' }}>
                        <div className="detail-field">
                          <label>현재 토큰</label>
                          <input
                            type="text"
                            readOnly
                            value={qrToken.exists ? (qrToken.token || '') : '(미발급)'}
                            style={{
                              fontFamily: "'Consolas', 'Menlo', monospace",
                              color: qrToken.exists ? '#111827' : '#9ca3af',
                              background: qrToken.exists ? '#f9fafb' : '#fff',
                            }}
                            onFocus={(e) => qrToken.exists && e.target.select()}
                          />
                        </div>
                        <div className="detail-field">
                          <label>발급일시</label>
                          <input
                            type="text"
                            readOnly
                            value={qrToken.token_dt ? dtFmt(qrToken.token_dt) : '-'}
                            style={{ color: '#6b7280' }}
                          />
                        </div>
                        <div className="detail-field">
                          <label>&nbsp;</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="qr-token-btn" onClick={handleIssueQrToken}>
                              {qrToken.exists ? '재발급' : '발급'}
                            </button>
                            <button type="button" className="qr-token-btn revoke"
                              onClick={handleRevokeQrToken} disabled={!qrToken.exists}>
                              회수
                            </button>
                            <button type="button" className="qr-token-btn"
                              onClick={handleCopyQrToken} disabled={!qrToken.exists}>
                              복사
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </fieldset>

                  {renderInput('하이오더 콜백URL', 'highorder_callback_url', { style: { gridColumn: '1 / -1' } })}
                  <div className="detail-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {renderInput('e-Tax 매장명', 'etax_shop_nm')}
                    {renderInput('ERP 연동ID', 'shop_erp_if_id')}
                    {renderInput('발주 연동ID', 'shop_sorder_if_id')}
                    {renderInput('외부시스템 연동ID', 'if_id')}
                  </div>
                  <div className="detail-row">
                    {renderSelect('매장유형', 'shoppt_id', [
                      { value: '', label: '(없음)' },
                      ...shopptList.map(s => ({ value: s.shoppt_id, label: s.shoppt_nm })),
                    ])}
                  </div>
                  <div className="detail-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                    {renderInput('메모', 'memo')}
                    {renderInput('정보', 'info')}
                  </div>
                </DetailSection>

                {/* ─── 재고관리 ─── */}
                <DetailSection title="재고관리">
                  <div className="detail-row">
                    {renderCheck('재고관리', 'shop_stc_st')}
                    {renderSelect('재고관리방식', 'cc_stk_st', OPT_CC_STK_ST, false,
                      '[재고관리방식]\n\n{#94a3b8}**사용안함**{/}\nASP 재고관리를 하지 않습니다.\n\n{#4ade80}**매장수신**{/}\n매장POS에서 작업한 **매입, 판매 자료**를 기반으로 재고 수량을 수신합니다.\n\n{#60a5fa}**CubeCenter 정산**{/}\n매장POS의 **마감자료**와 CubeCenter의 **구매자료**를 토대로 재고 수량을 산출합니다.\n→ 판매자료는 {#fbbf24}마감 후 반영{/}, 구매는 {#4ade80}실시간 반영{/}\n\n{#f87171}**서버재고 매장송신**{/}\n외부 ERP에서 제공하는 재고수량을 매장POS에 전송합니다.\n⚠ 매장송신 기능은 {#fbbf24}별도 개발이 필요{/}합니다.')}
                    {renderCheck('CC 재고관리 매장상품 자동 생성', 'shop_cc_stock_force_yn',
                      '수발주, 재고조정에 등록된 **본사 상품**을 {#4ade80}매장상품으로 자동 등록{/}합니다.')}
                  </div>
                </DetailSection>

                {/* ─── 선불 / 외상 ─── */}
                <DetailSection title="선불 / 외상">
                  <div className="detail-row">
                    {renderSelect('선불방식', 'shop_ppc_st', OPT_PPC_ST, false,
                      '※ 추가 금액 충전은 반드시 충전 유형을 등록해야 사용할 수 있습니다.\n※ 충전 유형은 [기본환경관리 - 선불카드 충전유형 등록] 에서 등록합니다.\n※ 마일리지 적립 방식은 키오스크에서 사용이 가능합니다. (본사 - 선불카드 마일리지 사용 - 체크)')}
                    {renderSelect('선불충전방식', 'shop_ppc_crg_st', OPT_PPC_CRG_ST, false,
                      '선불카드로 물품 내역 구매 시 처리 방식 입니다.')}
                    {renderInput('선불카드 마일리지 적립율(%)', 'shop_ppc_m_add_per', {
                      type: 'number',
                      tip: '값이 없는 경우 본사 설정값을 적용합니다. 매장별로 따로 설정을 하는 경우만 입력하세요.',
                    })}
                  </div>
                  <div className="detail-divider" />
                  <div className="detail-row">
                    {renderCheck('매장별 외상관리', 'cs_tick_mng_shop_yn')}
                    {renderCheck('외상결제 무조건 메시지입력', 'cs_tick_mng_memo_yn')}
                  </div>
                </DetailSection>

                {/* ─── 기타 설정 ─── */}
                <DetailSection title="기타 설정">
                  <div className="detail-row">
                    {renderCheck('POS 마스터 수신 사용', 'cc_live_yn')}
                    {renderCheck('모바일 실시간 테이블 매출, CC 테이블', 'shop_stbmr_st',
                      '실시간으로 테이블 매출을 조회합니다.')}
                    {renderCheck('매장고객 백업 기능', 'shop_cs_backup_yn')}
                  </div>
                  <div className="detail-row">
                    {renderCheck('포스 업로드 본사 (상품 마스터)', 'shop_hq_yn', '※ 매장에서 서버로 전송 시 본사상품으로 전송합니다.\n※ web 고객 가입시 등록되는 매장정보')}
                    {renderSelect('상품레포트', 'goods_report_st', OPT_GOODS_REPORT)}
                  </div>
                </DetailSection>

                {/* ─── 다운로드 설정 ─── */}
                <DetailSection
                  title="다운로드 설정"
                  headerExtra={
                    <div className="dn-bulk-control">
                      <span className="dn-bulk-label">전체 일괄 설정</span>
                      <div className="dn-bulk-group">
                        {[
                          { value: 'N', label: '수신안함' },
                          { value: 'B', label: '본사' },
                          { value: 'S', label: '매장' },
                        ].map(o => (
                          <button
                            key={o.value}
                            type="button"
                            className="dn-bulk-btn"
                            disabled={!selected}
                            onClick={() => applyDnBulk(o.value)}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  }
                >
                  <fieldset className="dn-group">
                    <legend>상품 관련</legend>
                    <div className="dn-radio-grid">
                      {renderDnRadio('상품대분류', 'dn_goods_higher')}
                      {renderDnRadio('상품중분류', 'dn_goods_major')}
                      {renderDnRadio('상품소분류', 'dn_goods_minor')}
                      {renderDnRadio('상품', 'dn_goods')}
                      {renderDnRadio('프린터상품', 'dn_pos_printer_gd')}
                      {renderDnRadio('세트상품', 'dn_goods_special')}
                      {/* POS별 상품분류 노출(POS_GOODS_MINOR)도 이 플래그를 함께 쓴다.
                          가상분류와 같은 시점에 내려가야 분류 코드가 맞물리므로
                          별도 컬럼을 두지 않았다 (2026-09-11 확정). */}
                      {renderDnRadio('PLU상품, POS별분류', 'dn_goods_transform')}
                      {renderDnRadio('PLU분류', 'dn_goods_special_minor')}
                    </div>
                  </fieldset>
                  <fieldset className="dn-group">
                    <legend>할인 관련</legend>
                    <div className="dn-radio-grid">
                      {renderDnRadio('할인분류', 'dn_discount_minor')}
                      {renderDnRadio('할인', 'dn_discount')}
                      {renderDnRadio('할인상품', 'dn_discount_goods')}
                    </div>
                  </fieldset>
                  <fieldset className="dn-group">
                    <legend>등록 마스터</legend>
                    <div className="dn-radio-grid">
                      {renderDnRadio('상품권', 'dn_voucher')}
                      {renderDnRadio('재고조정원인', 'dn_stock_adjust')}
                      {renderDnRadio('취소, 취소분류', 'dn_del_pps_minor')}
                      {renderDnRadio('고객포인트 사용유형', 'dn_customer_use_style')}
                      {renderDnRadio('직원분류', 'dn_suser_minor')}
                    </div>
                  </fieldset>
                  <fieldset className="dn-group">
                    <legend>기타 <span style={{ fontSize: 10, fontWeight: 400, color: '#94a3b8' }}>— 수동으로만 설정 가능합니다</span></legend>
                    <div className="dn-radio-grid">
                      {renderDnRadio('온라인결제 구분', 'dn_online_crg')}
                      {renderDnRadio('영수증 이벤트', 'dn_print_form')}
                      {renderDnRadio('POS화면 버튼 배치', 'dn_component')}
                      {renderDnRadio('POS', 'dn_pos', [{ value: 'N', label: '안함' }, { value: 'Y', label: '매장' }])}
                      {renderDnRadio('상품이미지(파일)', 'dn_file')}
                      {renderDnRadio('거래처', 'dn_trader')}
                      {renderDnRadio('매장옵션(고객, 옵션 등)', 'dn_shop')}
                    </div>
                  </fieldset>
                </DetailSection>

                {/* ─── 등록/수정 정보 ─── */}
                <div style={{ display: 'flex', gap: 16, padding: '8px 4px 4px', fontSize: 10, color: '#94a3b8' }}>
                  <span>등록: {selected.cret_usrid || '-'} ({selected.cret_dt ? String(selected.cret_dt).slice(0, 16).replace('T', ' ') : '-'})</span>
                  <span>수정: {selected.mod_usrid || '-'} ({selected.mod_dt ? String(selected.mod_dt).slice(0, 16).replace('T', ' ') : '-'})</span>
                </div>
              </>
            )}
          </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <IfFtpDialog show={ftpShow && !!selected} kind="SHOP" title={selected ? `매장 ${selected.shop_nm || selected.shop_id}` : ''}
        target={selected ? { h_id: selected.h_id || filters.h_id, s_id: selected.s_id, shop_id: selected.shop_id } : null}
        onClose={(changed, inf) => {   // PB: 다시 조회 → 웹은 그 매장 첨부 표시만 (고치던 내용 보존)
          setFtpShow(false);
          if (changed && selected) setData((prev) => prev.map((r) => (r._uid === selected._uid ? { ...r, iff_no: inf?.iff_no || 0 } : r)));
        }} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />

      <style>{`
        .shop-detail-panel .detail-section {
          background: #fff;
          border-radius: 8px;
          margin-bottom: 10px;
          box-shadow: 0 1px 3px rgba(0,0,0,.06), 0 0 0 1px rgba(0,0,0,.04);
          overflow: hidden;
        }
        .shop-detail-panel .detail-section-hdr {
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 12px;
          background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
          border-bottom: 1px solid #e2e8f0;
          font-weight: 700;
          font-size: 12px;
          color: #1e293b;
          user-select: none;
          letter-spacing: -0.3px;
        }
        .shop-detail-panel .detail-section-hdr:hover {
          background: linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%);
        }
        .shop-detail-panel .detail-section-hdr .hdr-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 20px; height: 20px;
          border-radius: 5px;
          background: #3b82f6;
          color: #fff;
          font-size: 10px;
          flex-shrink: 0;
        }
        .shop-detail-panel .detail-section-hdr .hdr-arrow {
          margin-left: auto;
          font-size: 9px;
          color: #94a3b8;
          transition: transform .15s;
        }
        .shop-detail-panel .detail-section-body {
          padding: 10px 12px 6px;
        }
        .shop-detail-panel .detail-field {
          display: flex; flex-direction: column; gap: 2px; margin-bottom: 6px;
        }
        .shop-detail-panel .detail-field > label {
          font-size: 10px; color: #64748b; font-weight: 600; white-space: nowrap;
          text-transform: uppercase; letter-spacing: 0.3px;
        }
        .shop-detail-panel .detail-field > input,
        .shop-detail-panel .detail-field > select {
          height: 28px; font-size: 12px;
          border: 1px solid #f4f1e9; border-radius: 6px;
          padding: 0 8px; background: #fefdfa; width: 100%; box-sizing: border-box;
          transition: border-color .15s, background .15s, box-shadow .15s;
          color: #1e293b;
        }
        .shop-detail-panel .detail-field > input:hover,
        .shop-detail-panel .detail-field > select:hover {
          background: #fdfbf3;
        }
        .shop-detail-panel .detail-field > input:focus,
        .shop-detail-panel .detail-field > select:focus {
          outline: none;
          background: #fff;
          border-color: #3b82f6;
          box-shadow: 0 0 0 3px rgba(59,130,246,.12);
        }
        .shop-detail-panel .detail-field > input:read-only {
          background: #f1f3f5; color: #64748b; border-color: #e5e7eb;
        }
        .shop-detail-panel .detail-field > input:disabled,
        .shop-detail-panel .detail-field > select:disabled {
          background: #f1f3f5; color: #94a3b8; border-color: #e5e7eb;
        }
        /* ── 토글 박스 (크림톤 컨테이너 + 공용 .toggle-switch 재사용) ── */
        .shop-detail-panel .detail-toggle {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          height: 32px; padding: 0 10px;
          border: 1px solid #f4f1e9; border-radius: 6px;
          background: #fefdfa;
          font-size: 12px; color: #334155; font-weight: 500;
          text-transform: none; letter-spacing: 0;
          transition: border-color .15s, background .15s;
          box-sizing: border-box;
        }
        .shop-detail-panel .detail-toggle:hover {
          border-color: #ebe5d3; background: #fdfbf3;
        }
        .shop-detail-panel .detail-toggle.on {
          background: #fef3c7; border-color: #fde68a; color: #78350f;
        }
        .shop-detail-panel .detail-toggle.on:hover {
          background: #fde68a;
        }
        .shop-detail-panel .detail-toggle.disabled {
          opacity: 0.5;
        }
        .shop-detail-panel .detail-toggle .detail-toggle-label {
          display: flex; align-items: center;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;
          flex: 1;
        }
        /* 공용 .toggle-switch 는 기본 52x24 → 박스에 맞게 축소 */
        .shop-detail-panel .detail-toggle .toggle-switch {
          flex-shrink: 0;
          transform: scale(0.72);
          transform-origin: right center;
        }
        .shop-detail-panel .detail-row {
          display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;
        }
        .shop-detail-panel .detail-divider {
          height: 1px; background: #eef0f4;
          margin: 10px 2px;
        }
        /* ── 다운로드 마스터 일괄 토글 (헤더) ── */
        .shop-detail-panel .dn-bulk-control {
          display: flex; align-items: center; gap: 8px;
          font-size: 11px; font-weight: 500;
        }
        .shop-detail-panel .dn-bulk-label {
          color: #475569; text-transform: none; letter-spacing: 0;
        }
        .shop-detail-panel .dn-bulk-group {
          display: flex; gap: 2px;
          border: 1px solid #d8e0ea; border-radius: 5px;
          background: #fff; padding: 1px;
        }
        .shop-detail-panel .dn-bulk-btn {
          font-size: 11px; font-weight: 500;
          padding: 2px 10px; border-radius: 3px;
          border: none; background: transparent; color: #475569;
          cursor: pointer;
          transition: background .12s, color .12s;
        }
        .shop-detail-panel .dn-bulk-btn:hover:not(:disabled) {
          background: #f1f5f9; color: #1e40af;
        }
        .shop-detail-panel .dn-bulk-btn:disabled {
          opacity: .4; cursor: not-allowed;
        }
        /* ── 다운로드 그룹박스 ── */
        .shop-detail-panel .dn-group {
          border: 1px solid #e7e0cc;
          border-radius: 8px;
          padding: 10px 12px 6px;
          margin: 0 0 4px;
          background: #fdfbf3;
        }
        .shop-detail-panel .dn-group > legend {
          font-size: 11px; font-weight: 600; color: #92400e;
          padding: 0 8px; margin-left: 4px;
          letter-spacing: .3px;
        }
        /* ── 다운로드 라디오 ── */
        .shop-detail-panel .dn-radio-grid {
          display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;
        }
        .shop-detail-panel .dn-radio-field {
          display: flex; align-items: center; gap: 8px;
          height: 30px; padding: 0 10px;
          border: 1px solid #f4f1e9; border-radius: 6px;
          background: #fefdfa;
          transition: border-color .15s, background .15s;
          box-sizing: border-box;
        }
        .shop-detail-panel .dn-radio-field:hover {
          border-color: #ebe5d3; background: #fdfbf3;
        }
        .shop-detail-panel .dn-radio-label {
          font-size: 11px; color: #475569; font-weight: 500;
          min-width: 80px; flex-shrink: 0;
        }
        .shop-detail-panel .dn-radio-group {
          display: flex; gap: 2px; margin-left: auto;
        }
        .shop-detail-panel .dn-radio-opt {
          display: flex; align-items: center;
          font-size: 11px; color: #64748b; cursor: pointer;
          padding: 2px 8px; border-radius: 4px;
          transition: background .12s, color .12s;
        }
        .shop-detail-panel .dn-radio-opt:hover { background: #f3ecd6; }
        .shop-detail-panel .dn-radio-opt.active {
          background: #fef3c7; color: #b45309; font-weight: 600;
        }
        .shop-detail-panel .dn-radio-opt input[type="radio"] {
          display: none;
        }
        /* ── QR API 토큰 그룹박스 (연동 설정 내부) ── */
        .shop-detail-panel .qr-token-group {
          border: 1px solid #dbeafe;
          border-radius: 8px;
          padding: 8px 12px 6px;
          margin: 4px 0;
          background: #f5f9ff;
        }
        .shop-detail-panel .qr-token-group > legend {
          font-size: 11px; font-weight: 600; color: #1e3a8a;
          padding: 0 8px; margin-left: 4px;
          letter-spacing: .3px;
          display: inline-flex; align-items: center;
        }
        .shop-detail-panel .qr-token-group .qr-order-toggle-row {
          display: flex; align-items: center;
          padding: 2px 2px 6px;
          margin-bottom: 4px;
          border-bottom: 1px dashed #cfe0fb;
        }
        .shop-detail-panel .qr-token-group .qr-order-toggle-row .detail-toggle {
          max-width: 220px;
        }
        /* ── QR 오더 유형 라디오 (토글 옆) ── */
        .shop-detail-panel .qr-type-radio {
          display: flex; align-items: center; gap: 4px;
          margin-left: 16px; padding-left: 16px;
          border-left: 1px dashed #cfe0fb;
        }
        .shop-detail-panel .qr-type-radio.disabled { opacity: .45; }
        .shop-detail-panel .qr-type-radio-label {
          font-size: 11px; font-weight: 600; color: #1e3a8a;
          margin-right: 4px;
        }
        .shop-detail-panel .qr-type-opt {
          display: flex; align-items: center;
          font-size: 11px; color: #475569; cursor: pointer;
          padding: 3px 10px; border-radius: 4px;
          border: 1px solid #dbeafe; background: #fff;
          transition: background .12s, color .12s, border-color .12s;
        }
        .shop-detail-panel .qr-type-radio:not(.disabled) .qr-type-opt:hover {
          background: #eff6ff; border-color: #93c5fd;
        }
        .shop-detail-panel .qr-type-opt.active {
          background: #dbeafe; color: #1e40af; font-weight: 600;
          border-color: #93c5fd;
        }
        .shop-detail-panel .qr-type-radio.disabled .qr-type-opt { cursor: not-allowed; }
        .shop-detail-panel .qr-type-opt input[type="radio"] { display: none; }
        /* ── QR 등록기능 사용 토글 (유형 옆) ── */
        .shop-detail-panel .qr-card-toggle {
          display: flex; align-items: center;
          margin-left: 16px; padding-left: 16px;
          border-left: 1px dashed #cfe0fb;
        }
        .shop-detail-panel .qr-card-toggle.disabled { opacity: .45; }
        .shop-detail-panel .qr-card-toggle .detail-toggle {
          width: 200px;
        }
        /* 라벨 + ? 아이콘이 좁은 박스에서 잘리지 않도록 */
        .shop-detail-panel .qr-card-toggle .detail-toggle-label {
          overflow: visible;
        }
        /* ── QR API 토큰 버튼 ── */
        .shop-detail-panel .qr-token-btn {
          font-size: 11px; font-weight: 600;
          height: 26px; padding: 0 12px;
          border: 1px solid #cbd5e1; border-radius: 4px;
          background: #fff; color: #1e40af;
          cursor: pointer;
          transition: background .12s, color .12s, border-color .12s;
        }
        .shop-detail-panel .qr-token-btn:hover:not(:disabled) {
          background: #eff6ff; border-color: #93c5fd;
        }
        .shop-detail-panel .qr-token-btn.revoke {
          color: #b91c1c;
        }
        .shop-detail-panel .qr-token-btn.revoke:hover:not(:disabled) {
          background: #fef2f2; border-color: #fca5a5;
        }
        .shop-detail-panel .qr-token-btn:disabled {
          opacity: .4; cursor: not-allowed;
        }
        /* ── admin QR (찬다/큐브QR admin 페이지) ── */
        .shop-detail-panel .qr-admin-row {
          display: flex; align-items: center; gap: 14px;
          padding: 8px 2px 4px;
          margin: 4px 0 2px;
          border-top: 1px dashed #cfe0fb;
        }
        .shop-detail-panel .qr-admin-qr {
          flex-shrink: 0;
          width: 120px; height: 120px;
          display: flex; align-items: center; justify-content: center;
          background: #fff; border: 1px solid #dbeafe; border-radius: 8px;
          padding: 6px; box-sizing: border-box;
        }
        .shop-detail-panel .qr-admin-qr img {
          width: 100%; height: 100%; display: block; image-rendering: pixelated;
        }
        .shop-detail-panel .qr-admin-ph {
          font-size: 11px; color: #94a3b8; text-align: center; line-height: 1.4;
          white-space: pre-line;
        }
        .shop-detail-panel .qr-admin-info {
          flex: 1; min-width: 0;
          display: flex; flex-direction: column; gap: 6px;
        }
        .shop-detail-panel .qr-admin-title {
          display: flex; align-items: center;
          font-size: 12px; font-weight: 600; color: #1e3a8a;
        }
        .shop-detail-panel .qr-admin-url {
          width: 100%; box-sizing: border-box;
          height: 28px; font-size: 11px;
          font-family: 'Consolas','Menlo',monospace;
          border: 1px solid #dbeafe; border-radius: 6px;
          padding: 0 8px; background: #f9fafb; color: #1e293b;
        }
        .shop-detail-panel .qr-admin-btns {
          display: flex; gap: 6px;
        }
        .shop-detail-panel .qr-admin-open {
          text-decoration: none;
          display: inline-flex; align-items: center;
        }
      `}</style>
    </div>
  );
}


/* ── 섹션별 아이콘 매핑 ── */
const SECTION_ICONS = {
  '기본 정보': 'S',
  '연동 설정': 'E',
  '재고관리': 'B',
  '선불 / 외상': 'T',
  '기타 설정': '*',
  '다운로드 설정': 'D',
  '등록/수정 정보': 'H',
};
const SECTION_COLORS = {
  '기본 정보': '#3b82f6',
  '연동 설정': '#6366f1',
  '재고관리': '#10b981',
  '선불 / 외상': '#f59e0b',
  '기타 설정': '#8b5cf6',
  '다운로드 설정': '#06b6d4',
  '등록/수정 정보': '#64748b',
};

/* ── 접이식 섹션 컴포넌트 ── */
function DetailSection({ title, defaultOpen = false, headerExtra, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const color = SECTION_COLORS[title] || '#3b82f6';
  return (
    <div className="detail-section">
      <div className="detail-section-hdr" onClick={() => setOpen(p => !p)}>
        <span className="hdr-icon" style={{ background: color }}>
          {SECTION_ICONS[title] || '#'}
        </span>
        {title}
        {headerExtra && (
          <div onClick={e => e.stopPropagation()} style={{ marginLeft: 'auto', marginRight: 8 }}>
            {headerExtra}
          </div>
        )}
        <span className="hdr-arrow" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0)', marginLeft: headerExtra ? 0 : 'auto' }}>▼</span>
      </div>
      {open && (
        <div className="detail-section-body">
          {children}
        </div>
      )}
    </div>
  );
}
