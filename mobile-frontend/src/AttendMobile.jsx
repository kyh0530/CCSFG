/**
 * AttendMobile.jsx — 근태 전용(SUSER_ATTEND) 메인 화면
 *
 * 단순 출근/퇴근 버튼만 노출. 다른 화면 진입 불가.
 * 흐름:
 *   1) GET /api/attend/today  → 당일 상태(NONE/IN/OUT)
 *   2) [출근] / [퇴근] 버튼 → navigator.geolocation 으로 좌표 수집
 *   3) POST /api/attend/in 또는 /out  → 백엔드에서 매장 거리 검증
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetchRaw, useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

const API_BASE = '/api';

/** 시: HH:MM */
const fmtTm = (iso) => {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '--:--';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
};

/** 근무시간 분 → HHh MMm */
const fmtMin = (min) => {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

/** 기기 고유번호(UUID)
 *  최초 1회만 발급해 폰 저장소에 보관하고, 이후 출퇴근마다 그대로 보낸다.
 *  이전에는 UA + 화면크기 + 타임존을 해시한 핑거프린트를 보냈는데, 브라우저나 OS를
 *  업데이트하면 값이 바뀌고 기종이 같으면 다른 폰과 값이 겹쳐서 기기 식별에 쓸 수 없었다.
 *  (2026-09-07 폐기 — 서버도 더 이상 받지 않는다)
 *  한계: 폰의 브라우저 저장소를 지우거나 시크릿 모드로 들어오면 새 번호가 발급된다.
 */
const DEVICE_UUID_KEY = 'webcc_attend_devid';

const getDeviceUuid = () => {
  try {
    const saved = localStorage.getItem(DEVICE_UUID_KEY);
    if (saved) return saved;
    // crypto.randomUUID는 HTTPS(보안 컨텍스트)에서만 동작 → 없으면 난수로 직접 조립
    let uuid = '';
    if (crypto?.randomUUID) {
      uuid = crypto.randomUUID();
    } else if (crypto?.getRandomValues) {
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40;   // version 4
      b[8] = (b[8] & 0x3f) | 0x80;   // variant
      const hex = [...b].map(v => v.toString(16).padStart(2, '0')).join('');
      uuid = `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    } else {
      uuid = `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 14)}`;
    }
    localStorage.setItem(DEVICE_UUID_KEY, uuid);
    return uuid;
  } catch {
    return '';   // 저장소 차단 환경 — 기기번호 없이 진행 (핑거프린트만 남는다)
  }
};

const getLocation = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) {
    reject(new Error('이 브라우저는 위치 정보를 지원하지 않습니다.'));
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => resolve({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: Math.round(pos.coords.accuracy || 0),
    }),
    (err) => {
      const msg = err.code === err.PERMISSION_DENIED
        ? '위치 권한이 거부되었습니다. 설정에서 위치 권한을 허용해주세요.'
        : err.code === err.POSITION_UNAVAILABLE
          ? '위치를 확인할 수 없습니다. GPS를 켜고 다시 시도하세요.'
          : '위치 조회 시간 초과. 다시 시도하세요.';
      reject(new Error(msg));
    },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 },
  );
});

const AttendMobile = ({ user, onLogout }) => {
  const [status, setStatus] = useState(null);   // {status:'NONE'|'IN'|'OUT', suw_fm_tm, suw_to_tm, ...}
  const [busy, setBusy] = useState(false);      // 출근/퇴근 처리 중
  const [loading, setLoading] = useState(true); // 초기 상태 로드
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [nowText, setNowText] = useState('');

  // 메모리 누수 방지: 화면 언마운트 시 진행 중 API abort + setState 차단
  const { apiFetch } = useAbort();
  const punchCtrlRef = useRef(null);
  useEffect(() => () => { punchCtrlRef.current?.abort(); }, []);

  // 위치 권한 상태 + 실시간 위경도
  const [geoState, setGeoState] = useState('unknown'); // unknown|granted|prompt|denied|unsupported
  const [coord, setCoord] = useState(null);            // {lat, lng, accuracy}
  const watchIdRef = useRef(null);

  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  // 시계
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const yyyy = d.getFullYear(); const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      setNowText(`${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // 위치 권한 상태 확인 + 변경 감지
  useEffect(() => {
    if (!navigator.geolocation) {
      setGeoState('unsupported');
      return;
    }
    if (!navigator.permissions?.query) {
      // permissions API 미지원(구형 브라우저) → 일단 prompt 상태로 두고 사용자 버튼으로 진행
      setGeoState('prompt');
      return;
    }
    let permStatus = null;
    navigator.permissions.query({ name: 'geolocation' })
      .then((s) => {
        permStatus = s;
        setGeoState(s.state);
        s.onchange = () => setGeoState(s.state);
      })
      .catch(() => setGeoState('prompt'));
    return () => { if (permStatus) permStatus.onchange = null; };
  }, []);

  // 권한 granted 시 watchPosition으로 위경도 실시간 추적
  useEffect(() => {
    if (geoState !== 'granted' || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setCoord({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setGeoState('denied');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    watchIdRef.current = id;
    return () => {
      if (id != null) navigator.geolocation.clearWatch(id);
    };
  }, [geoState]);

  // 위치 권한 요청 (prompt 또는 denied 상태에서 사용자 버튼 클릭)
  const requestGeoPermission = useCallback(() => {
    if (!navigator.geolocation) { setGeoState('unsupported'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoState('granted');
        setCoord({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setGeoState('denied');
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 },
    );
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      // useAbort.apiFetch — 컴포넌트 언마운트 시 자동 abort
      const d = await apiFetch(`${API_BASE}/attend/today`);
      if (!d) return;  // 취소된 경우
      setStatus(d);
    } catch (e) {
      if (e?.name !== 'AbortError') showMsg(e?.message || '상태 조회 오류', 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  const doPunch = useCallback(async (kind /* 'in' | 'out' */) => {
    if (busy) return;
    // 출퇴근 API는 useAbort 대신 별도 ref — 같은 컴포넌트 내에서 loadStatus와 독립 abort
    punchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    punchCtrlRef.current = ctrl;

    setBusy(true);
    try {
      // watchPosition으로 이미 잡힌 좌표를 우선 사용 (TWA에서 즉시 측위가 timeout 나는 이슈 회피).
      // 없을 때만 getCurrentPosition 호출.
      const loc = coord ?? await getLocation();
      const d = await apiFetchRaw(`${API_BASE}/attend/${kind}`, null, {
        method: 'POST',
        body: JSON.stringify({
          lat: loc.lat, lng: loc.lng,
          accuracy: loc.accuracy,
          dev_id: getDeviceUuid(),
        }),
        signal: ctrl.signal,
      });
      const label = kind === 'in' ? '출근' : '퇴근';
      const tot = kind === 'out' && d?.tot_min != null ? `\n근무시간: ${fmtMin(d.tot_min)}` : '';
      showMsg(`${label} 완료\n${d?.shop_nm || ''} (거리 ${d?.distance_m}m)${tot}`, 'success');
      await loadStatus();
    } catch (e) {
      if (e?.name !== 'AbortError') showMsg(e?.message || '오류', 'error');
    } finally {
      setBusy(false);
    }
  }, [busy, coord, loadStatus]);

  const askPunch = (kind) => {
    const label = kind === 'in' ? '출근' : '퇴근';
    setConfirmDlg({
      show: true,
      type: 'confirm',
      message: `${label}하시겠습니까?\n현재 위치를 매장과 대조합니다.`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        await doPunch(kind);
      },
    });
  };

  const handleLogout = () => {
    setConfirmDlg({
      show: true,
      type: 'warning',
      message: '로그아웃 하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        try { await apiFetchRaw(`${API_BASE}/auth/logout`, null, { method: 'POST' }); } catch {}
        if (onLogout) onLogout();
      },
    });
  };

  // 상태 칩 색상/문구
  const stChip = (() => {
    if (loading) return { bg: '#e5e7eb', color: '#374151', text: '확인 중...' };
    if (!status || status.status === 'NONE') return { bg: '#fef3c7', color: '#92400e', text: '미출근' };
    if (status.status === 'IN') return { bg: '#d1fae5', color: '#065f46', text: '근무 중' };
    return { bg: '#dbeafe', color: '#1e40af', text: '퇴근 완료' };
  })();

  const canIn = !loading && (!status || status.status === 'NONE' || status.status === 'OUT');
  const canOut = !loading && status?.status === 'IN';

  return (
    <div style={S.root}>
      {/* 헤더 */}
      <div style={S.header}>
        <div>
          <div style={S.headerTitle}>출퇴근</div>
          <div style={S.headerSub}>
            {user?.shop_nm || ''} ·{' '}
            {user?.suser_nm || user?.if_id || user?.username || ''}
            {user?.suser_nm && user?.if_id ? ` (${user.if_id})` : ''}
          </div>
        </div>
        <button type="button" onClick={handleLogout} style={S.logoutBtn}>
          로그아웃
        </button>
      </div>

      {/* 시계 */}
      <div style={S.clockCard}>
        <div style={S.clockTime}>{nowText.slice(11)}</div>
        <div style={S.clockDate}>{nowText.slice(0, 10)}</div>
        <div style={{ ...S.statusChip, background: stChip.bg, color: stChip.color }}>
          {stChip.text}
        </div>
      </div>

      {/* 출퇴근 시각 카드 */}
      <div style={S.timeCard}>
        <div style={S.timeRow}>
          <span style={S.timeLabel}>출근</span>
          <span style={S.timeVal}>{fmtTm(status?.suw_fm_tm)}</span>
        </div>
        <div style={S.timeDivider} />
        <div style={S.timeRow}>
          <span style={S.timeLabel}>퇴근</span>
          <span style={S.timeVal}>{fmtTm(status?.suw_to_tm)}</span>
        </div>
      </div>

      {/* 버튼 */}
      <div style={S.btnRow}>
        <button type="button"
                disabled={!canIn || busy}
                onClick={() => askPunch('in')}
                style={{ ...S.btn, ...S.btnIn, opacity: (!canIn || busy) ? 0.5 : 1 }}>
          <div style={{ fontSize: 36 }}>🏃</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>출근</div>
        </button>
        <button type="button"
                disabled={!canOut || busy}
                onClick={() => askPunch('out')}
                style={{ ...S.btn, ...S.btnOut, opacity: (!canOut || busy) ? 0.5 : 1 }}>
          <div style={{ fontSize: 36 }}>🚪</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>퇴근</div>
        </button>
      </div>

      {busy && (
        <div style={S.busyHint}>
          <span style={S.spinner} />
          <span>위치 확인 중...</span>
        </div>
      )}

      {/* 위치 권한 상태 + 실시간 위경도 */}
      <div style={S.geoBox}>
        {geoState === 'granted' && coord && (
          <>
            <div style={S.geoOk}>
              📍 <strong>위치 확인됨</strong>
              <span style={{ color: '#9ca3af', fontSize: 11, marginLeft: 6 }}>
                정확도 ±{coord.accuracy}m
              </span>
            </div>
            <div style={S.geoCoord}>
              위도 <strong>{coord.lat.toFixed(6)}</strong> · 경도 <strong>{coord.lng.toFixed(6)}</strong>
            </div>
          </>
        )}
        {geoState === 'granted' && !coord && (
          <div style={S.geoOk}>
            📍 위치 확인 중...
          </div>
        )}
        {(geoState === 'prompt' || geoState === 'unknown') && (
          <div style={S.geoPrompt}>
            <div style={{ marginBottom: 8, fontWeight: 600 }}>📍 위치 권한이 필요합니다</div>
            <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 10 }}>
              출퇴근은 매장 위치 확인이 필요합니다. 아래 버튼을 눌러 위치 권한을 허용해주세요.
            </div>
            <button type="button" onClick={requestGeoPermission} style={S.geoBtn}>
              위치 권한 허용
            </button>
          </div>
        )}
        {geoState === 'denied' && (
          <div style={S.geoDenied}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>⚠ 위치 권한이 거부되었습니다</div>
            <div style={{ fontSize: 12, color: '#7f1d1d', lineHeight: 1.55, marginBottom: 10 }}>
              핸드폰 <strong>설정</strong>에서 위치 권한을 허용해주세요.<br />
              · 안드로이드 앱: 설정 → 앱 → 큐브포스 모바일 → 권한 → 위치<br />
              · 안드로이드 브라우저: 설정 → 사이트 설정 → 위치<br />
              · 아이폰: 설정 → Safari → 위치
            </div>
            <button type="button" onClick={requestGeoPermission} style={{ ...S.geoBtn, background: '#ef4444' }}>
              위치 권한 다시 시도
            </button>
          </div>
        )}
        {geoState === 'unsupported' && (
          <div style={S.geoDenied}>
            이 브라우저는 위치 정보를 지원하지 않습니다.
          </div>
        )}
      </div>

      <div style={S.footer}>
        매장 100m 이내에서만 출퇴근이 가능합니다.
      </div>

      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog
        show={!!alertMsg}
        message={alertMsg}
        type={alertType}
        onClose={() => setAlertMsg('')}
      />

      <style>{`@keyframes attspin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
};

const S = {
  root: {
    minHeight: '100dvh',
    background: 'linear-gradient(180deg, #f0fdfa 0%, #ffffff 60%)',
    paddingBottom: 'env(safe-area-inset-bottom)',
    display: 'flex', flexDirection: 'column',
    fontFamily: "-apple-system, 'Noto Sans KR', sans-serif",
  },
  header: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '16px 18px', background: '#10b981', color: '#fff',
  },
  headerTitle: { fontSize: 20, fontWeight: 800, letterSpacing: -0.3 },
  headerSub: { fontSize: 12, opacity: 0.9, marginTop: 2 },
  logoutBtn: {
    padding: '6px 12px', background: 'rgba(255,255,255,0.2)',
    border: '1px solid rgba(255,255,255,0.4)', borderRadius: 8,
    color: '#fff', fontSize: 12, cursor: 'pointer',
  },
  clockCard: {
    margin: '20px 18px 12px', padding: '24px 16px',
    background: '#fff', borderRadius: 16, textAlign: 'center',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
  },
  clockTime: { fontSize: 42, fontWeight: 800, color: '#111827', letterSpacing: -1, fontFamily: 'DM Sans, sans-serif' },
  clockDate: { fontSize: 14, color: '#6b7280', marginTop: 4 },
  statusChip: {
    display: 'inline-block', marginTop: 14,
    padding: '6px 14px', borderRadius: 999,
    fontSize: 13, fontWeight: 700,
  },
  timeCard: {
    margin: '0 18px 16px', padding: '14px 18px',
    background: '#fff', borderRadius: 14,
    boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
  },
  timeRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '10px 0',
  },
  timeLabel: { fontSize: 14, color: '#6b7280', fontWeight: 600 },
  timeVal: { fontSize: 22, color: '#111827', fontWeight: 700, fontFamily: 'DM Sans, sans-serif' },
  timeDivider: { height: 1, background: '#f3f4f6' },
  btnRow: {
    display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12,
    margin: '0 18px 20px',
  },
  btn: {
    padding: '24px 12px', border: 'none', borderRadius: 16,
    cursor: 'pointer', color: '#fff',
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
    transition: 'transform .1s',
  },
  btnIn: { background: 'linear-gradient(135deg, #34d399 0%, #059669 100%)' },
  btnOut: { background: 'linear-gradient(135deg, #60a5fa 0%, #2563eb 100%)' },
  busyHint: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    fontSize: 13, color: '#4b5563', marginBottom: 16,
  },
  spinner: {
    width: 16, height: 16, borderRadius: '50%',
    border: '2px solid #d1d5db', borderTopColor: '#10b981',
    animation: 'attspin .8s linear infinite',
  },
  geoBox: {
    margin: '0 18px 12px',
  },
  geoOk: {
    padding: '10px 14px', background: '#ecfdf5', border: '1px solid #a7f3d0',
    borderRadius: 10, fontSize: 13, color: '#065f46',
    display: 'flex', alignItems: 'center', flexWrap: 'wrap',
  },
  geoCoord: {
    marginTop: 6, padding: '8px 14px', background: '#fff', border: '1px solid #e5e7eb',
    borderRadius: 10, fontSize: 13, color: '#1f2937',
    fontFamily: "'DM Sans','Noto Sans KR',sans-serif",
    letterSpacing: 0.3,
  },
  geoPrompt: {
    padding: '14px 16px', background: '#eff6ff', border: '1px solid #bfdbfe',
    borderRadius: 10, color: '#1e40af', textAlign: 'left',
  },
  geoBtn: {
    padding: '8px 16px', background: '#2563eb', color: '#fff',
    border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700,
    cursor: 'pointer',
  },
  geoDenied: {
    padding: '12px 14px', background: '#fef2f2', border: '1px solid #fecaca',
    borderRadius: 10, color: '#b91c1c',
  },
  footer: {
    textAlign: 'center', fontSize: 11, color: '#9ca3af',
    padding: '12px 18px', marginTop: 'auto',
  },
};

export default AttendMobile;
