import React, { useState, useEffect, useCallback, useRef } from 'react';
import AlertDialog from './AlertDialog';

/**
 * NotifySettingMobile – 모바일 푸시 알림 설정 화면
 *
 * 좌측 메뉴 "홈" 바로 아래 "알림 설정" 클릭 시 진입.
 * 확장성: 안전재고 외에 공지사항, 취소/반품 등 알림 유형 추가 예정.
 */

const BRAND = '#00c896';

/* ── 툴팁 컴포넌트 ── */
const Tip = ({ text }) => {
  const [show, setShow] = useState(false);
  const ref = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const toggle = () => {
    if (!show && ref.current) {
      const r = ref.current.getBoundingClientRect();
      setPos({ top: r.bottom + 6, left: Math.max(12, Math.min(r.left - 60, window.innerWidth - 220)) });
    }
    setShow(v => !v);
  };

  useEffect(() => {
    if (!show) return;
    let armed = false;
    const tid = setTimeout(() => { armed = true; }, 200);
    const close = () => { if (armed) setShow(false); };
    document.addEventListener('touchend', close);
    document.addEventListener('click', close);
    return () => { clearTimeout(tid); document.removeEventListener('touchend', close); document.removeEventListener('click', close); };
  }, [show]);

  return (
    <>
      <span ref={ref} onClick={e => { e.preventDefault(); e.stopPropagation(); toggle(); }}
        onTouchEnd={e => { e.preventDefault(); e.stopPropagation(); toggle(); }}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                 width: 18, height: 18, borderRadius: '50%', background: '#e5e7eb',
                 fontSize: 11, fontWeight: 700, color: '#6b7280', cursor: 'pointer',
                 marginLeft: 5, flexShrink: 0, WebkitTapHighlightColor: 'transparent' }}>i</span>
      {show && (
        <div style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999,
                      background: '#1f2937', color: '#f3f4f6', fontSize: 12, lineHeight: 1.5,
                      padding: '10px 14px', borderRadius: 10, maxWidth: 200,
                      boxShadow: '0 4px 12px rgba(0,0,0,0.25)', whiteSpace: 'pre-line' }}>
          {text}
        </div>
      )}
    </>
  );
};

/* ── VAPID public key → Uint8Array 변환 ── */
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

const NotifySettingMobile = ({ user, onBack, onMenuOpen }) => {
  const [loading, setLoading] = useState(true);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  // 알림 설정 상태
  const [alertStockYn, setAlertStockYn] = useState('N');
  const [alertHours, setAlertHours] = useState('09,10,11,12,13,14,15,16,17,18,19,20,21');
  const [shopIds, setShopIds] = useState('ALL');
  const [shops, setShops] = useState([]);
  const [pushSupported, setPushSupported] = useState(true);
  const [permissionState, setPermissionState] = useState('default'); // default, granted, denied
  const [subscribed, setSubscribed] = useState(false); // 현재 기기 구독 여부

  // PWA 앱 모드인지 (홈 화면에서 실행)
  const isPwa = window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone;

  /* ── 초기 로드 ── */
  useEffect(() => {
    // Push API 지원 여부 + PWA 모드에서만 구독 허용
    if (!isPwa || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushSupported(false);
      setLoading(false);
      return;
    }
    setPermissionState(Notification.permission);
    loadSettings();
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      // 알림 설정 + 매장 목록 병렬 조회
      const [settingsRes, shopsRes] = await Promise.all([
        fetch('/api/notify/settings', { credentials: 'include' }),
        fetch('/api/notify/shops', { credentials: 'include' }),
      ]);

      if (settingsRes.ok) {
        const s = await settingsRes.json();
        setAlertStockYn(s.alert_stock_yn || 'N');
        setAlertHours(s.alert_hours || '09,10,11,12,13,14,15,16,17,18,19,20,21');
        setShopIds(s.shop_ids || 'ALL');
      }
      if (shopsRes.ok) {
        setShops(await shopsRes.json());
      }

      // 현재 기기 구독 상태 확인 (서비스 워커 미등록 시 스킵)
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setSubscribed(!!sub);
      }

    } catch (e) {
      console.error('알림 설정 로드 오류:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  /* ── 푸시 구독 등록 ── */
  const doSubscribe = useCallback(async () => {
    try {
      // 알림 권한 요청
      const perm = await Notification.requestPermission();
      setPermissionState(perm);
      if (perm !== 'granted') {
        showMsg('알림 권한이 거부되었습니다.\n브라우저 설정에서 알림을 허용해주세요.', 'warning');
        return false;
      }

      // VAPID key 조회
      const keyRes = await fetch('/api/notify/vapid-key', { credentials: 'include' });
      if (!keyRes.ok) {
        showMsg('VAPID 키 조회 실패', 'error');
        return false;
      }
      const { publicKey } = await keyRes.json();

      // 서비스 워커에 푸시 구독 등록
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const subJson = sub.toJSON();

      // 백엔드에 구독 정보 저장
      const res = await fetch('/api/notify/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          p256dh: subJson.keys.p256dh,
          auth: subJson.keys.auth,
          shop_ids: shopIds,
          alert_stock_yn: 'Y',
        }),
      });

      if (!res.ok) {
        showMsg('구독 등록 실패', 'error');
        return false;
      }

      setSubscribed(true);
      return true;
    } catch (e) {
      showMsg('구독 등록 오류: ' + e.message, 'error');
      return false;
    }
  }, [shopIds]);

  /* ── 알림 토글 ── */
  const handleToggle = useCallback(async (key, currentVal) => {
    const nextVal = currentVal === 'Y' ? 'N' : 'Y';

    // ON 시 항상 subscribe 호출 (DB row 보장 — UPSERT)
    if (nextVal === 'Y') {
      const ok = await doSubscribe();
      if (!ok) return;
    }

    // 설정 업데이트
    try {
      const body = {};
      if (key === 'alert_stock_yn') body.alert_stock_yn = nextVal;

      const res = await fetch('/api/notify/update-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        showMsg('설정 변경 실패', 'error');
        return;
      }

      if (key === 'alert_stock_yn') setAlertStockYn(nextVal);
      showMsg(nextVal === 'Y' ? '알림이 켜졌습니다.' : '알림이 꺼졌습니다.', 'success');
    } catch (e) {
      showMsg('설정 변경 오류: ' + e.message, 'error');
    }
  }, [subscribed, doSubscribe]);

  /* ── 매장 선택 변경 ── */
  const handleShopToggle = useCallback(async (shopId) => {
    let newIds;
    if (shopId === 'ALL') {
      newIds = 'ALL';
    } else {
      const current = shopIds === 'ALL' ? [] : shopIds.split(',').filter(Boolean);
      if (current.includes(shopId)) {
        const filtered = current.filter(id => id !== shopId);
        newIds = filtered.length === 0 ? 'ALL' : filtered.join(',');
      } else {
        newIds = [...current, shopId].join(',');
      }
    }

    try {
      const res = await fetch('/api/notify/update-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ shop_ids: newIds }),
      });
      if (res.ok) setShopIds(newIds);
    } catch (e) {
      showMsg('매장 변경 오류: ' + e.message, 'error');
    }
  }, [shopIds]);

  /* ── 알림 시간 토글 ── */
  const handleHourToggle = useCallback(async (hour) => {
    const current = alertHours.split(',').filter(Boolean);
    let next;
    if (current.includes(hour)) {
      next = current.filter(h => h !== hour);
    } else {
      next = [...current, hour].sort();
    }
    const nextStr = next.join(',');
    try {
      const res = await fetch('/api/notify/update-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ alert_hours: nextStr }),
      });
      if (res.ok) setAlertHours(nextStr);
    } catch (e) {
      showMsg('시간 변경 오류: ' + e.message, 'error');
    }
  }, [alertHours]);

  const selectedHours = alertHours.split(',').filter(Boolean);
  const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));

  const selectedShopIds = shopIds === 'ALL' ? [] : shopIds.split(',').filter(Boolean);
  const isAllShops = shopIds === 'ALL' || selectedShopIds.length === 0;
  const isShopUser = user?.ccu_st === 'S' || user?.ccu_st === 'U';

  /* ── 렌더링 ── */
  return (
    <div style={st.root}>
      {/* 헤더 */}
      <div style={st.header}>
        <button type="button" style={st.headerBtn} onClick={onMenuOpen}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <span style={st.headerTitle}>알림 설정</span>
        <button type="button" style={st.headerBtn} onClick={onBack}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* 본문 */}
      <div style={st.body}>

        {/* 상단 안내 */}
        <div style={{ fontSize: 12, color: '#6b7280', padding: '0 2px 8px', lineHeight: 1.5 }}>
          푸시 알림은 매시간 자동으로 전송됩니다. 설정한 시간 내에서만 알림을 받습니다.
        </div>

        {/* Push 미지원 안내 */}
        {!pushSupported && (
          <div style={st.card}>
            <div style={st.warnBox}>
              <span style={{ fontSize: 20 }}>⚠️</span>
              <div>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>푸시 알림은 모바일 앱에서만 사용할 수 있습니다</div>
                <div style={{ fontSize: 12, color: '#6b7280' }}>
                  핸드폰에서 홈 화면에 앱을 추가한 후 알림을 설정해주세요.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 권한 거부 안내 */}
        {pushSupported && permissionState === 'denied' && (
          <div style={st.card}>
            <div style={st.warnBox}>
              <span style={{ fontSize: 20 }}>🚫</span>
              <div>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>알림 권한이 차단되어 있습니다</div>
                <div style={{ fontSize: 12, color: '#6b7280' }}>
                  브라우저 설정 &gt; 사이트 설정 &gt; 알림에서 허용으로 변경해주세요.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── 알림 유형 섹션 ─── */}
        <div style={st.sectionLabel}>알림 유형</div>

        {/* 재고 부족 알림 */}
        <div style={st.card}>
          <div style={st.toggleRow}>
            <div style={{ flex: 1 }}>
              <div style={st.toggleLabel}>
                <span style={{ fontSize: 16, marginRight: 6 }}>📦</span>
                재고 부족 알림
                <Tip text={"재고 수량이 안전재고 이하로 떨어지면 알림을 받습니다.\n매시간 자동 체크하며, 같은 상품은 하루 1회만 알림됩니다."} />
              </div>
            </div>
            <div
              style={{ ...st.toggle, background: alertStockYn === 'Y' ? BRAND : '#d1d5db',
                        opacity: pushSupported && permissionState !== 'denied' ? 1 : 0.4 }}
              onClick={() => {
                if (!pushSupported || permissionState === 'denied') return;
                handleToggle('alert_stock_yn', alertStockYn);
              }}
            >
              <div style={{
                ...st.toggleKnob,
                transform: alertStockYn === 'Y' ? 'translateX(20px)' : 'translateX(0)',
              }} />
            </div>
          </div>
        </div>

        {/* 공지사항 알림 (준비 중) */}
        <div style={st.card}>
          <div style={st.toggleRow}>
            <div style={{ flex: 1 }}>
              <div style={st.toggleLabel}>
                <span style={{ fontSize: 16, marginRight: 6 }}>📢</span>
                공지사항 알림
                <Tip text="새로운 공지사항이 등록되면 알림을 받습니다." />
              </div>
            </div>
            <div style={{ ...st.toggle, background: '#d1d5db', opacity: 0.4 }}>
              <div style={{ ...st.toggleKnob, transform: 'translateX(0)' }} />
            </div>
          </div>
          <div style={st.comingSoonBadge}>준비 중</div>
        </div>

        {/* 취소/반품 알림 (준비 중) */}
        <div style={st.card}>
          <div style={st.toggleRow}>
            <div style={{ flex: 1 }}>
              <div style={st.toggleLabel}>
                <span style={{ fontSize: 16, marginRight: 6 }}>↩️</span>
                취소/반품 알림
                <Tip text="취소 또는 반품이 발생하면 알림을 받습니다." />
              </div>
            </div>
            <div style={{ ...st.toggle, background: '#d1d5db', opacity: 0.4 }}>
              <div style={{ ...st.toggleKnob, transform: 'translateX(0)' }} />
            </div>
          </div>
          <div style={st.comingSoonBadge}>준비 중</div>
        </div>

        {/* ─── 알림 시간 섹션 ─── */}
        <div style={{ ...st.sectionLabel, marginTop: 20 }}>알림 받을 시간 ({selectedHours.length}개 선택)</div>
        <div style={st.card}>
          <div style={st.hourGrid}>
            {HOURS.map(h => {
              const active = selectedHours.includes(h);
              return (
                <div key={h} style={{ ...st.hourBtn, ...(active ? st.hourBtnActive : {}) }}
                  onClick={() => handleHourToggle(h)}>
                  {parseInt(h)}
                </div>
              );
            })}
          </div>
        </div>

        {/* ─── 알림 받을 매장 섹션 ─── */}
        <div style={{ ...st.sectionLabel, marginTop: 20 }}>알림 받을 매장</div>

        <div style={st.card}>
          {/* 전체 매장 토글 (브랜드 권한 이상만 표시) */}
          {!isShopUser && (
            <div
              style={{ ...st.shopRow, borderBottom: '1px solid #f3f4f6' }}
              onClick={() => handleShopToggle('ALL')}
            >
              <div style={{ ...st.checkbox, background: isAllShops ? BRAND : '#fff',
                            borderColor: isAllShops ? BRAND : '#d1d5db' }}>
                {isAllShops && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                    stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </div>
              <span style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>전체 매장</span>
            </div>
          )}

          {/* 개별 매장 목록 */}
          {shops.map(shop => {
            const checked = isAllShops || selectedShopIds.includes(shop.shop_id);
            return (
              <div key={shop.shop_id} style={st.shopRow}
                onClick={() => handleShopToggle(shop.shop_id)}>
                <div style={{ ...st.checkbox, background: checked ? BRAND : '#fff',
                              borderColor: checked ? BRAND : '#d1d5db' }}>
                  {checked && (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                      stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
                <span style={{ fontSize: 13, color: '#374151' }}>{shop.shop_nm}</span>
              </div>
            );
          })}

          {shops.length === 0 && !loading && (
            <div style={{ padding: 16, textAlign: 'center', fontSize: 13, color: '#9ca3af' }}>
              매장 목록이 없습니다.
            </div>
          )}
        </div>

        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* 로딩 */}
      {loading && (
        <div style={st.loadingOverlay}>
          <div style={st.spinner} />
        </div>
      )}

      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
        onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default NotifySettingMobile;


/* ══════════════════════════════════════
   스타일
══════════════════════════════════════ */

const st = {
  root: {
    display: 'flex', flexDirection: 'column', height: '100%',
    background: '#f4f6f9',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '0 8px', height: 52, background: '#fff',
    borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  headerBtn: {
    width: 36, height: 36, border: 'none', background: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: '#374151',
  },
  headerTitle: {
    fontSize: 16, fontWeight: 700, color: '#111827',
  },
  body: {
    flex: 1, overflowY: 'auto', padding: '12px 16px 0',
    WebkitOverflowScrolling: 'touch',
  },
  sectionLabel: {
    fontSize: 12, fontWeight: 600, color: '#6b7280',
    marginBottom: 8, paddingLeft: 2,
  },
  card: {
    background: '#fff', borderRadius: 12, marginBottom: 8,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)', overflow: 'hidden',
    position: 'relative',
  },
  toggleRow: {
    display: 'flex', alignItems: 'center', padding: '14px 16px', gap: 12,
  },
  toggleLabel: {
    fontSize: 14, fontWeight: 600, color: '#111827',
    display: 'flex', alignItems: 'center',
  },
  toggleDesc: {
    fontSize: 12, color: '#6b7280', marginTop: 3, lineHeight: 1.4,
  },
  toggle: {
    width: 44, height: 24, borderRadius: 12,
    position: 'relative', cursor: 'pointer', flexShrink: 0,
    transition: 'background 0.2s',
  },
  toggleKnob: {
    width: 20, height: 20, borderRadius: '50%', background: '#fff',
    position: 'absolute', top: 2, left: 2,
    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
    transition: 'transform 0.2s',
  },
  comingSoonBadge: {
    position: 'absolute', top: 14, right: 16,
    fontSize: 10, fontWeight: 600, color: '#9ca3af',
    background: '#f3f4f6', padding: '2px 8px', borderRadius: 10,
  },
  hourGrid: {
    display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6,
    padding: '12px 14px',
  },
  hourBtn: {
    height: 34, borderRadius: 8, border: '1px solid #e5e7eb',
    background: '#f9fafb', color: '#6b7280',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 13, fontWeight: 500, cursor: 'pointer',
    transition: 'all 0.15s',
  },
  hourBtnActive: {
    background: BRAND, color: '#fff', borderColor: BRAND, fontWeight: 700,
  },
  shopRow: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '11px 16px', cursor: 'pointer',
  },
  checkbox: {
    width: 20, height: 20, borderRadius: 5, border: '2px solid',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0, transition: 'all 0.15s',
  },
  warnBox: {
    display: 'flex', alignItems: 'flex-start', gap: 10,
    padding: '14px 16px', background: '#fffbeb',
  },
  loadingOverlay: {
    position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 100,
  },
  spinner: {
    width: 32, height: 32, border: '3px solid #e5e7eb',
    borderTopColor: BRAND, borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
};
