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
 *
 * 라이브러리: html5-qrcode
 * HTTPS 필수 (iOS Safari는 HTTPS가 아니면 카메라 권한 자체가 거부됨)
 */
import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { BRAND } from './mobileUtils';

const SCANNER_ELEM_ID = 'barcode-scanner-region';

const BarcodeScanner = ({ show, onScan, onClose, title = '바코드 스캔' }) => {
  const scannerRef = useRef(null);      // Html5Qrcode 인스턴스
  const scannedRef = useRef(false);     // 중복 콜백 방지
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  /* ── 카메라 시작/정리 ── */
  useEffect(() => {
    if (!show) return;

    let cancelled = false;
    scannedRef.current = false;
    setError('');
    setStarting(true);

    const start = async () => {
      try {
        // HTTPS 체크 (localhost 제외)
        if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') {
          throw new Error('HTTPS 환경에서만 카메라를 사용할 수 있습니다.');
        }

        const scanner = new Html5Qrcode(SCANNER_ELEM_ID, { verbose: false });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },  // 후면 카메라
          {
            fps: 10,
            qrbox: (vw, vh) => {
              const w = Math.floor(vw * 0.75);
              return { width: w, height: Math.floor(w * 0.45) };
            },
          },
          (decodedText) => {
            // 성공 콜백 (스캔 1회로 제한)
            if (scannedRef.current) return;
            scannedRef.current = true;
            const barcode = (decodedText || '').trim();
            if (!barcode) return;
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
        }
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
      const sc = scannerRef.current;
      if (sc) {
        sc.stop().then(() => { try { sc.clear(); } catch { /* ignore */ } })
          .catch(() => { /* ignore */ });
        scannerRef.current = null;
      }
    };
  }, [show, onScan]);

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

  if (!show) return null;

  return (
    <div style={st.overlay}>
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

      {/* 카메라 영역 */}
      <div style={st.scannerWrap}>
        <div id={SCANNER_ELEM_ID} style={st.scannerRegion} />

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
          </div>
        )}
      </div>

      {/* 안내 문구 */}
      <div style={st.hint}>
        상품의 바코드를 사각형 안에 비춰주세요.
      </div>

      {/* html5-qrcode 내부 video를 영역에 맞게 표시 */}
      <style>{`
        #${SCANNER_ELEM_ID} video {
          object-fit: cover !important;
          width: 100% !important;
          height: 100% !important;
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
  scannerWrap: {
    flex: 1, position: 'relative', overflow: 'hidden',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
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
    textAlign: 'center', color: '#fff', fontSize: 13,
    padding: '12px 16px',
    paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
    background: 'rgba(0,0,0,0.85)', flexShrink: 0,
  },
};
