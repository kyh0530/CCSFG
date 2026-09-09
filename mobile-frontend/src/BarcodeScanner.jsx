/**
 * 바코드 스캐너 공통 컴포넌트 (BarcodeScanner.jsx)
 *
 * 모바일 후면 카메라로 바코드(EAN-13/UPC/Code128/QR 등)를 인식한다.
 * 상품등록 / 입고등록 / 실사등록 등 여러 화면에서 공용으로 사용.
 *
 * Props:
 *   show     - 모달 표시 여부
 *   onScan   - 바코드 인식 성공 콜백 (barcode: string)
 *   onClose  - 닫기 콜백
 *   title    - 헤더 타이틀 (기본: '바코드 스캔')
 *   square   - true 면 스캔 영역을 정사각형으로 (QR 카드 등). 기본 false(1D 바코드용 가로형)
 *
 * 라이브러리: html5-qrcode
 * HTTPS 필수 (iOS Safari는 HTTPS가 아니면 카메라 권한 자체가 거부됨)
 */
import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { BRAND } from './mobileUtils';

const SCANNER_ELEM_ID = 'barcode-scanner-region';

/* ── 폰별 마지막 설정 기억 (localStorage = 폰/브라우저마다 별개) ── */
const PREF_KEY = 'barcodeScannerPref';
const loadPref = () => {
  try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; }
};
const savePref = (patch) => {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...loadPref(), ...patch })); } catch { /* ignore */ }
};

const BarcodeScanner = ({ show, onScan, onClose, title = '바코드 스캔', square = false }) => {
  const scannerRef = useRef(null);      // Html5Qrcode 인스턴스
  const scannedRef = useRef(false);     // 중복 콜백 방지
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false); // 플래시 지원 여부
  const [torchOn, setTorchOn] = useState(false);               // 플래시 ON/OFF
  const capsRef = useRef({});                                  // 카메라 트랙 capabilities
  const [zoomSupported, setZoomSupported] = useState(false);   // 줌 지원 여부
  const [focusCtrlSupported, setFocusCtrlSupported] = useState(false); // 웹 초점제어 지원 여부
  const [zoom, setZoom] = useState(1);                         // 현재 줌 배율
  const [focusRing, setFocusRing] = useState(null);           // 탭 초점 표시 {x,y}
  const focusTimerRef = useRef(null);
  const overlayRef = useRef(null);
  const fileInputRef = useRef(null);
  const [decoding, setDecoding] = useState(false);            // 사진 디코드 중
  const [photoMsg, setPhotoMsg] = useState('');              // 사진 스캔 실패 안내
  // 모드: 'live'(실시간) | 'photo'(사진). 폰별 마지막 선택 복원
  const [mode, setMode] = useState(() => (loadPref().mode === 'photo' ? 'photo' : 'live'));

  /* ── 카메라 시작/정리 (실시간 모드에서만) ── */
  useEffect(() => {
    if (!show || mode !== 'live') return;

    let cancelled = false;
    scannedRef.current = false;
    setError('');
    setStarting(true);
    setTorchSupported(false);
    setTorchOn(false);

    const start = async () => {
      try {
        // HTTPS 체크 (localhost 제외)
        if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') {
          throw new Error('HTTPS 환경에서만 카메라를 사용할 수 있습니다.');
        }

        const scanner = new Html5Qrcode(SCANNER_ELEM_ID, {
          verbose: false,
          // 안드로이드 Chrome 등에서 네이티브 BarcodeDetector 사용 → 1D 바코드(EAN/Code128) 인식률·속도 향상
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        scannerRef.current = scanner;

        await scanner.start(
          // 첫 인자는 키 1개만 허용됨(폴백용). 상세 제약은 아래 videoConstraints로 전달.
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: (vw, vh) => {
              // square: QR 코드(정사각) 전용. 기본은 1D 바코드용 가로 직사각형.
              if (square) {
                const s = Math.floor(Math.min(vw, vh) * 0.7);
                return { width: s, height: s };
              }
              const w = Math.floor(vw * 0.75);
              return { width: w, height: Math.floor(w * 0.45) };
            },
            // 후면 카메라 + 고해상도 + 연속 자동초점 (흐림 방지의 핵심)
            videoConstraints: {
              facingMode: 'environment',
              width: { ideal: 1920 },
              height: { ideal: 1080 },
              // 바코드는 가까이 대므로 연속 초점이 필수. 미지원 폰은 무시됨.
              advanced: [{ focusMode: 'continuous' }],
            },
          },
          (decodedText) => {
            // 성공 콜백 (스캔 1회로 제한)
            if (scannedRef.current) return;
            scannedRef.current = true;
            const barcode = (decodedText || '').trim();
            if (!barcode) return;
            savePref({ mode: 'live' });  // 실시간으로 성공 → 이 폰은 실시간 기억
            // 스캐너 정지 후 콜백 (카메라 즉시 해제)
            scanner.stop().then(() => {
              scanner.clear();
              scannerRef.current = null;
              onScan?.(barcode);
            }).catch(() => {
              onScan?.(barcode);
            });
          },
          () => { /* 인식 실패 프레임은 무시 */ },
        );

        if (cancelled) {
          // show=false 로 언마운트된 경우 바로 정지
          try { await scanner.stop(); scanner.clear(); } catch { /* ignore */ }
          scannerRef.current = null;
          return;
        }

        // 카메라 트랙 capabilities 확인 (초점/줌/플래시 지원 판단)
        let caps = {};
        try { caps = scanner.getRunningTrackCapabilities() || {}; } catch { /* ignore */ }
        capsRef.current = caps;

        // 웹 초점제어 지원 여부 (focusMode 또는 pointsOfInterest)
        const fm = caps.focusMode || [];
        if ((fm && fm.length > 0) || caps.pointsOfInterest) setFocusCtrlSupported(true);

        // 연속 자동초점 적용 (지원 폰만)
        try {
          if (fm.includes('continuous')) {
            await scanner.applyVideoConstraints({ advanced: [{ focusMode: 'continuous' }] });
          }
        } catch { /* 미지원 폰은 무시 */ }

        // 줌 지원 시: 저장된 줌 복원(없으면 기본). 가까운 바코드 초점에 도움
        if (caps.zoom && typeof caps.zoom.max === 'number') {
          setZoomSupported(true);
          const zmin = caps.zoom.min ?? 1;
          const zmax = caps.zoom.max ?? 1;
          const saved = loadPref().zoom;
          const z0 = (typeof saved === 'number' && saved >= zmin && saved <= zmax)
            ? saved
            : (zmin > 1 ? zmin : 1);
          setZoom(z0);
          if (z0 !== 1) {
            try { await scanner.applyVideoConstraints({ advanced: [{ zoom: z0 }] }); } catch { /* ignore */ }
          }
        }

        // 플래시(torch) 지원 여부 → 버튼 노출
        if (caps.torch) setTorchSupported(true);
      } catch (e) {
        if (!cancelled) {
          const msg = e?.message || String(e);
          if (msg.includes('Permission') || msg.includes('NotAllowed')) {
            setError('카메라 권한이 거부되었습니다. 브라우저 설정에서 허용해주세요.');
          } else if (msg.includes('NotFound')) {
            setError('카메라를 찾을 수 없습니다.');
          } else {
            setError(msg);
          }
        }
      } finally {
        if (!cancelled) setStarting(false);
      }
    };

    start();

    return () => {
      cancelled = true;
      if (focusTimerRef.current) { clearTimeout(focusTimerRef.current); focusTimerRef.current = null; }
      const sc = scannerRef.current;
      if (sc) {
        sc.stop().then(() => { try { sc.clear(); } catch { /* ignore */ } })
          .catch(() => { /* ignore */ });
        scannerRef.current = null;
      }
    };
  }, [show, mode, onScan, square]);

  /* ── 모드 전환 (선택을 폰별로 저장) ── */
  const switchMode = (m) => {
    if (m === mode) return;
    setPhotoMsg('');
    setMode(m);
    savePref({ mode: m });
  };

  /* ── 핀치(두 손가락) 페이지 확대 차단 ── */
  useEffect(() => {
    if (!show) return;
    const el = overlayRef.current;
    if (!el) return;
    const prevent = (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); };
    el.addEventListener('touchmove', prevent, { passive: false });
    el.addEventListener('gesturestart', prevent, { passive: false }); // iOS Safari
    return () => {
      el.removeEventListener('touchmove', prevent);
      el.removeEventListener('gesturestart', prevent);
    };
  }, [show]);

  /* ── 취소 버튼 ── */
  const handleCancel = () => {
    const sc = scannerRef.current;
    if (sc) {
      sc.stop().then(() => { try { sc.clear(); } catch { /* ignore */ } })
        .catch(() => { /* ignore */ });
      scannerRef.current = null;
    }
    onClose?.();
  };

  /* ── 플래시(torch) 토글 ── */
  const toggleTorch = async () => {
    const sc = scannerRef.current;
    if (!sc) return;
    const next = !torchOn;
    try {
      await sc.applyVideoConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch { /* 미지원 폰은 무시 */ }
  };

  /* ── 탭 초점 (네이티브 카메라처럼 누른 지점에 초점) ── */
  const handleTapFocus = async (e) => {
    const sc = scannerRef.current;
    if (!sc) return;
    const caps = capsRef.current || {};
    const fm = caps.focusMode || [];

    // 탭 위치 시각 표시
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    setFocusRing({ x: px, y: py });
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => setFocusRing(null), 1200);

    const advanced = [];
    // 누른 지점으로 초점 좌표 지정 (지원 폰만)
    if (caps.pointsOfInterest) {
      advanced.push({ pointsOfInterest: [{ x: px / rect.width, y: py / rect.height }] });
    }
    try {
      // single-shot 지원 시: 한 번 초점 재실행 (탭 초점과 동일 동작)
      if (fm.includes('single-shot')) {
        if (advanced.length) await sc.applyVideoConstraints({ advanced });
        await sc.applyVideoConstraints({ advanced: [...advanced, { focusMode: 'single-shot' }] });
        // 잠시 후 연속 초점 복귀 (지원 시)
        if (fm.includes('continuous')) {
          setTimeout(() => {
            sc.applyVideoConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
          }, 1500);
        }
      } else if (fm.includes('continuous')) {
        // manual→continuous 토글로 AF 재실행 강제
        if (fm.includes('manual')) {
          await sc.applyVideoConstraints({ advanced: [...advanced, { focusMode: 'manual' }] });
        }
        await sc.applyVideoConstraints({ advanced: [...advanced, { focusMode: 'continuous' }] });
      } else if (advanced.length) {
        await sc.applyVideoConstraints({ advanced });
      }
    } catch { /* 미지원 폰은 무시 */ }
  };

  /* ── 줌 조절 ── */
  const applyZoom = async (z) => {
    const sc = scannerRef.current;
    const caps = capsRef.current || {};
    if (!sc || !caps.zoom) return;
    const min = caps.zoom.min ?? 1;
    const max = caps.zoom.max ?? 1;
    const next = Math.min(max, Math.max(min, z));
    try {
      await sc.applyVideoConstraints({ advanced: [{ zoom: next }] });
      setZoom(next);
      savePref({ zoom: next });  // 폰별 줌 기억
    } catch { /* 미지원 폰은 무시 */ }
  };

  /* ── 사진으로 스캔 (네이티브 카메라 촬영 → 이미지 디코드) ──
     실시간 초점이 안 맞는 폰 대응: 네이티브 카메라는 탭 초점이 됨 */
  const pickPhoto = () => fileInputRef.current?.click();

  const onPhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // 같은 파일 재선택 허용
    if (!file) return;
    setPhotoMsg('');
    setDecoding(true);
    try {
      const fileScanner = new Html5Qrcode('file-scan-region', {
        verbose: false,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
      let barcode = '';
      try {
        const decoded = await fileScanner.scanFile(file, false);
        barcode = (decoded || '').trim();
      } finally {
        try { await fileScanner.clear(); } catch { /* ignore */ }
      }
      if (barcode) {
        scannedRef.current = true;
        savePref({ mode: 'photo' });  // 사진으로 성공 → 이 폰은 사진 기억
        const sc = scannerRef.current;
        if (sc) {
          try { await sc.stop(); sc.clear(); } catch { /* ignore */ }
          scannerRef.current = null;
        }
        onScan?.(barcode);
      } else {
        setPhotoMsg('사진에서 바코드를 찾지 못했어요. 바코드가 화면에 크고 선명하게 나오도록 다시 찍어주세요.');
      }
    } catch {
      setPhotoMsg('사진에서 바코드를 찾지 못했어요. 더 가까이·선명하게 다시 찍어주세요.');
    } finally {
      setDecoding(false);
    }
  };

  // 줌 증감 단위 (트랙 step 우선, 없으면 범위의 1/10)
  const zoomStep = (() => {
    const z = capsRef.current?.zoom;
    if (z && typeof z.step === 'number' && z.step > 0) return z.step;
    if (z && typeof z.max === 'number') return Math.max(0.1, (z.max - (z.min ?? 1)) / 10);
    return 0.5;
  })();

  if (!show) return null;

  return (
    <div ref={overlayRef} style={st.overlay}>
      {/* 헤더 */}
      <div style={st.header}>
        <button type="button" style={st.closeBtn} onClick={handleCancel}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <span style={st.title}>{title}</span>
        <div style={{ width: 40 }} />
      </div>

      {/* 모드 토글 (실시간 / 사진) — 폰별 마지막 선택 저장 */}
      <div style={st.modeBar}>
        <button type="button"
          style={{ ...st.modeBtn, ...(mode === 'live' ? st.modeBtnActive : null) }}
          onClick={() => switchMode('live')}>실시간 스캔</button>
        <button type="button"
          style={{ ...st.modeBtn, ...(mode === 'photo' ? st.modeBtnActive : null) }}
          onClick={() => switchMode('photo')}>사진으로 스캔</button>
      </div>

      {mode === 'live' ? (
        <>
          {/* 카메라 영역 (탭하면 그 지점에 초점) */}
          <div style={st.scannerWrap} onClick={!error && !starting ? handleTapFocus : undefined}>
            <div id={SCANNER_ELEM_ID} style={st.scannerRegion} />

            {/* 탭 초점 링 */}
            {focusRing && (
              <div style={{ ...st.focusRing, left: focusRing.x, top: focusRing.y }} />
            )}

            {starting && !error && (
              <div style={st.statusMsg}>
                <div style={st.spinner} />
                <div style={{ marginTop: 10, fontSize: 13 }}>카메라를 여는 중...</div>
                <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
              </div>
            )}

            {error && (
              <div style={st.statusMsg}>
                <div style={{ fontSize: 36, marginBottom: 10 }}>⚠️</div>
                <div style={{ fontSize: 13, lineHeight: 1.5, textAlign: 'center', padding: '0 24px' }}>
                  {error}
                </div>
                <button type="button" style={{ ...st.photoBtn, marginTop: 16 }} onClick={() => switchMode('photo')}>
                  사진으로 스캔하기
                </button>
              </div>
            )}
          </div>

          {/* 하단 컨트롤 (줌/플래시) */}
          {!error && !starting && (zoomSupported || torchSupported) && (
            <div style={st.controlBar}>
              {zoomSupported && (
                <div style={st.zoomBox}>
                  <button type="button" style={st.zoomBtn} onClick={() => applyZoom(zoom - zoomStep)}>−</button>
                  <span style={st.zoomLabel}>{zoom.toFixed(1)}×</span>
                  <button type="button" style={st.zoomBtn} onClick={() => applyZoom(zoom + zoomStep)}>＋</button>
                </div>
              )}
              {torchSupported && (
                <button type="button" style={{ ...st.torchBtn, ...(torchOn ? st.torchBtnOn : null) }} onClick={toggleTorch}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill={torchOn ? '#111' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                  {torchOn ? '플래시 끄기' : '플래시 켜기'}
                </button>
              )}
            </div>
          )}

          {/* 안내 문구 */}
          <div style={st.hint}>
            {focusCtrlSupported
              ? <>{square ? 'QR' : '바코드'}를 사각형 안에 가득 차게 가까이 비춘 뒤, <b>화면을 한 번 탭</b>해 초점을 맞춰주세요.</>
              : <>초점이 안 맞으면 위 <b>[사진으로 스캔]</b> 탭으로 직접 촬영하세요. (10~15cm 또렷하게)</>}
          </div>
        </>
      ) : (
        <>
          {/* 사진 모드 — 네이티브 카메라로 촬영 */}
          <div style={st.photoWrap}>
            <div style={{ fontSize: 56 }}>📷</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 8 }}>사진으로 {square ? 'QR' : '바코드'}를 촬영하세요</div>
            <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 6, lineHeight: 1.6, textAlign: 'center', padding: '0 28px' }}>
              아래 버튼을 누르면 카메라가 열립니다.<br />
              {square ? 'QR' : '바코드'}가 <b style={{ color: '#fff' }}>화면에 크고 또렷하게</b> 나오도록 찍어주세요.
            </div>
            <button type="button" style={st.photoCaptureBtn} onClick={pickPhoto}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              사진 촬영
            </button>
            {photoMsg && <div style={{ ...st.photoMsg, background: 'transparent', marginTop: 14 }}>{photoMsg}</div>}
          </div>
        </>
      )}

      {/* 사진 촬영용 숨김 input (네이티브 카메라 후면) */}
      <input
        ref={fileInputRef} type="file" accept="image/*" capture="environment"
        onChange={onPhotoSelected} style={{ display: 'none' }}
      />
      {/* 사진 디코드용 숨김 영역 */}
      <div id="file-scan-region" style={{ display: 'none' }} />

      {/* 사진 디코드 중 */}
      {decoding && (
        <div style={st.decodingOverlay}>
          <div style={st.spinner} />
          <div style={{ marginTop: 10, fontSize: 13, color: '#fff' }}>사진에서 {square ? 'QR' : '바코드'}를 찾는 중...</div>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      )}

      {/* html5-qrcode 내부 video를 영역에 맞게 표시 */}
      <style>{`
        #${SCANNER_ELEM_ID} video {
          object-fit: cover !important;
          width: 100% !important;
          height: 100% !important;
        }
        @keyframes focusPulse {
          0% { transform: scale(1.4); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
};

export default BarcodeScanner;

const st = {
  overlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: '#000', zIndex: 9999,
    display: 'flex', flexDirection: 'column',
    touchAction: 'none',  // 핀치(페이지) 확대 방지
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 12px',
    paddingTop: 'calc(10px + env(safe-area-inset-top))',
    background: 'rgba(0,0,0,0.85)', color: '#fff', flexShrink: 0,
  },
  closeBtn: {
    width: 40, height: 40, borderRadius: 10,
    background: 'rgba(255,255,255,0.15)', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: '#fff', cursor: 'pointer', padding: 0,
  },
  title: { fontSize: 16, fontWeight: 700, color: '#fff' },
  modeBar: {
    display: 'flex', gap: 0, padding: '0 12px 8px',
    background: 'rgba(0,0,0,0.85)', flexShrink: 0,
  },
  modeBtn: {
    flex: 1, padding: '9px 0', border: '1px solid rgba(255,255,255,0.25)',
    background: 'transparent', color: '#cbd5e1', fontSize: 13, fontWeight: 600,
    cursor: 'pointer',
  },
  modeBtnActive: {
    background: BRAND, color: '#fff', border: `1px solid ${BRAND}`,
  },
  scannerWrap: {
    flex: 1, position: 'relative', overflow: 'hidden',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  photoWrap: {
    flex: 1, display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', color: '#fff',
    padding: '0 16px',
  },
  photoCaptureBtn: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginTop: 24, padding: '14px 28px', borderRadius: 30, border: 'none',
    background: BRAND, color: '#fff', fontSize: 16, fontWeight: 700, cursor: 'pointer',
    boxShadow: '0 4px 14px rgba(0,200,150,0.4)',
  },
  scannerRegion: {
    width: '100%', height: '100%', position: 'absolute', top: 0, left: 0,
    /* video가 영역을 꽉 채우도록 */
    overflow: 'hidden',
  },
  statusMsg: {
    position: 'relative', zIndex: 1, color: '#fff',
    display: 'flex', flexDirection: 'column', alignItems: 'center',
  },
  spinner: {
    width: 36, height: 36, borderRadius: '50%',
    border: '3px solid rgba(255,255,255,0.25)', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },
  hint: {
    textAlign: 'center', color: '#fff', fontSize: 13, lineHeight: 1.5,
    padding: '12px 16px',
    paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
    background: 'rgba(0,0,0,0.85)', flexShrink: 0,
  },
  focusRing: {
    position: 'absolute', width: 72, height: 72,
    marginLeft: -36, marginTop: -36,
    border: '2px solid #fbbf24', borderRadius: '50%',
    boxShadow: '0 0 0 1px rgba(0,0,0,0.3)', pointerEvents: 'none', zIndex: 3,
    animation: 'focusPulse 0.4s ease-out',
  },
  controlBar: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
    padding: '10px 16px', background: 'rgba(0,0,0,0.85)', flexShrink: 0,
  },
  zoomBox: {
    display: 'flex', alignItems: 'center', gap: 10,
    background: 'rgba(255,255,255,0.12)', borderRadius: 22, padding: '4px 6px',
  },
  zoomBtn: {
    width: 34, height: 34, borderRadius: 17, border: 'none',
    background: 'rgba(255,255,255,0.18)', color: '#fff', fontSize: 20, fontWeight: 700,
    lineHeight: 1, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  zoomLabel: {
    color: '#fff', fontSize: 13, fontWeight: 600, minWidth: 34, textAlign: 'center',
  },
  torchBtn: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    padding: '8px 16px', borderRadius: 22, border: '1px solid rgba(255,255,255,0.4)',
    background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 13, fontWeight: 600,
    cursor: 'pointer', flexShrink: 0,
  },
  torchBtnOn: {
    background: '#fbbf24', color: '#111', border: '1px solid #fbbf24',
  },
  photoBtn: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    padding: '8px 16px', borderRadius: 22, border: 'none',
    background: BRAND, color: '#fff', fontSize: 13, fontWeight: 700,
    cursor: 'pointer', flexShrink: 0,
  },
  photoMsg: {
    textAlign: 'center', color: '#fde68a', fontSize: 12.5, lineHeight: 1.5,
    padding: '8px 16px', background: 'rgba(0,0,0,0.85)', flexShrink: 0,
  },
  decodingOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.7)', zIndex: 10,
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
  },
};
