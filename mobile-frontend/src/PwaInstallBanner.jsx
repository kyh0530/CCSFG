import { useState, useEffect, useRef } from 'react';

/**
 * PWA 설치 안내 배너
 *
 * - Android: beforeinstallprompt 이벤트로 네이티브 설치 프롬프트 호출
 * - iOS Safari: "홈 화면에 추가" 수동 안내
 * - 이미 설치(standalone)된 경우 표시 안함
 * - 닫기 시 세션 동안 숨김 (sessionStorage)
 */
const PwaInstallBanner = ({ dismissible = true }) => {
  const [show, setShow] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [showBenefits, setShowBenefits] = useState(false);
  const deferredPromptRef = useRef(null);

  useEffect(() => {
    // 이미 설치된 상태면 표시 안함
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (isStandalone) return;

    // 이전에 닫기한 경우 세션 동안 숨김 (dismissible=false면 무시 → 항상 표시)
    if (dismissible && sessionStorage.getItem('webcc_pwa_dismiss') === 'Y') return;

    // iOS 감지 (beforeinstallprompt 미지원)
    const ua = navigator.userAgent;
    const iosDevice = /iPhone|iPad|iPod/.test(ua) && !window.MSStream;
    setIsIos(iosDevice);

    if (iosDevice) {
      // iOS Safari에서만 표시 (Chrome/Firefox on iOS는 PWA 설치 불가)
      const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS/.test(ua);
      if (isSafari) setShow(true);
      return;
    }

    // Android/Chrome: beforeinstallprompt 이벤트 대기
    const handler = (e) => {
      e.preventDefault();
      deferredPromptRef.current = e;
      setShow(true);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, [dismissible]);

  const handleInstall = async () => {
    if (isIos) {
      setShowIosGuide(true);
      return;
    }
    const prompt = deferredPromptRef.current;
    if (!prompt) return;
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') {
      setShow(false);
    }
    deferredPromptRef.current = null;
  };

  const handleDismiss = () => {
    setShow(false);
    setShowIosGuide(false);
    sessionStorage.setItem('webcc_pwa_dismiss', 'Y');
  };

  if (!show) return null;

  return (
    <>
      {/* 설치 배너 */}
      <div style={st.banner}>
        <div style={st.bannerIcon}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
            stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        </div>
        <div style={st.bannerText}>
          <div style={st.bannerTitle}>전용 앱으로 등록하세요</div>
          <div style={st.bannerDesc}>
            주소창 없이 깔끔하게, 자동업데이트, 실시간 푸시 알림까지 지원합니다.
          </div>
        </div>
        <button
          type="button" style={st.infoBtn}
          onClick={() => setShowBenefits(true)}
          aria-label="앱 설치 장점 보기"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
        </button>
        <button type="button" style={st.installBtn} onClick={handleInstall}>
          설치
        </button>
        {dismissible && (
          <button type="button" style={st.dismissBtn} onClick={handleDismiss}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>

      {/* 앱 설치 장점 안내 오버레이 */}
      {showBenefits && (
        <div style={st.guideOverlay} onClick={() => setShowBenefits(false)}>
          <div style={st.guideCard} onClick={(e) => e.stopPropagation()}>
            <div style={st.guideTitle}>📱 앱으로 설치하면 이런 게 좋아요</div>

            <div style={st.benefitItem}>
              <div style={st.benefitIcon}>🚀</div>
              <div style={st.benefitText}>
                <strong>빠르고 부드러운 실행</strong><br />
                캐싱된 화면이 즉시 열려 매장에서 매번 로딩 기다리지 않아도 됩니다.
              </div>
            </div>

            <div style={st.benefitItem}>
              <div style={st.benefitIcon}>📱</div>
              <div style={st.benefitText}>
                <strong>주소창 없는 전체 화면</strong><br />
                앱처럼 깔끔하게 실행되고, 이 설치 안내 배너도 더 이상 안 뜹니다.
              </div>
            </div>

            <div style={st.benefitItem}>
              <div style={st.benefitIcon}>🔔</div>
              <div style={st.benefitText}>
                <strong>실시간 푸시 알림</strong><br />
                매출·재고·결재 등 중요 알림을 즉시 받을 수 있습니다.
              </div>
            </div>

            <div style={st.benefitItem}>
              <div style={st.benefitIcon}>🛡️</div>
              <div style={st.benefitText}>
                <strong>더 안정적인 동작</strong><br />
                네트워크가 잠깐 끊겨도 화면이 살아 있고, 새 버전은 자동 업데이트됩니다.
              </div>
            </div>

            <div style={st.benefitItem}>
              <div style={st.benefitIcon}>⚡</div>
              <div style={st.benefitText}>
                <strong>한 번 탭으로 바로 실행</strong><br />
                홈 화면 아이콘으로 브라우저 거치지 않고 단번에 진입합니다.
              </div>
            </div>

            <button type="button" style={st.guideCloseBtn} onClick={() => setShowBenefits(false)}>
              확인
            </button>
          </div>
        </div>
      )}

      {/* iOS 수동 설치 가이드 오버레이 */}
      {showIosGuide && (
        <div style={st.guideOverlay} onClick={() => setShowIosGuide(false)}>
          <div style={st.guideCard} onClick={(e) => e.stopPropagation()}>
            <div style={st.guideTitle}>홈 화면에 추가하는 방법</div>

            <div style={st.guideStep}>
              <div style={st.stepNum}>1</div>
              <div style={st.stepText}>
                하단 Safari 공유 버튼
                <span style={st.shareIcon}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                    stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8" />
                    <polyline points="16 6 12 2 8 6" />
                    <line x1="12" y1="2" x2="12" y2="15" />
                  </svg>
                </span>
                을 탭하세요.
              </div>
            </div>

            <div style={st.guideStep}>
              <div style={st.stepNum}>2</div>
              <div style={st.stepText}>
                <strong>"홈 화면에 추가"</strong>를 선택하세요.
              </div>
            </div>

            <div style={st.guideStep}>
              <div style={st.stepNum}>3</div>
              <div style={st.stepText}>
                우측 상단 <strong>"추가"</strong>를 탭하면 완료!
              </div>
            </div>

            {/* 화살표: 하단 공유 버튼 위치 가리킴 */}
            <div style={st.guideArrow}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none"
                stroke="#9ca3af" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <polyline points="19 12 12 19 5 12" />
              </svg>
              <span style={{ fontSize: 11, color: '#9ca3af' }}>
                Safari 하단 공유 버튼
              </span>
            </div>

            <button type="button" style={st.guideCloseBtn} onClick={() => setShowIosGuide(false)}>
              확인
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default PwaInstallBanner;

/* ── 스타일 ── */
const BRAND = '#00c896';

const st = {
  /* 배너 */
  banner: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '10px 12px',
    background: 'linear-gradient(135deg, #1a3a4a 0%, #0f2937 100%)',
    borderBottom: `2px solid ${BRAND}`,
    flexShrink: 0,
    animation: 'slideDown 0.3s ease',
  },
  bannerIcon: {
    width: 36, height: 36, borderRadius: 10,
    background: BRAND, flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  bannerText: { flex: 1, minWidth: 0 },
  bannerTitle: {
    fontSize: 13, fontWeight: 700, color: '#fff',
  },
  bannerDesc: {
    fontSize: 11, color: 'rgba(255,255,255,0.65)', marginTop: 1,
    lineHeight: 1.3,
  },
  installBtn: {
    padding: '7px 14px', borderRadius: 8,
    background: BRAND, border: 'none',
    fontSize: 12, fontWeight: 700, color: '#fff',
    cursor: 'pointer', flexShrink: 0,
    whiteSpace: 'nowrap',
  },
  infoBtn: {
    width: 28, height: 28, borderRadius: 6,
    background: 'rgba(255,255,255,0.08)', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: 'rgba(255,255,255,0.75)',
    flexShrink: 0, padding: 0,
  },
  dismissBtn: {
    width: 28, height: 28, borderRadius: 6,
    background: 'transparent', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: 'rgba(255,255,255,0.4)',
    flexShrink: 0, padding: 0,
  },

  /* iOS 가이드 오버레이 */
  guideOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.6)', zIndex: 10000,
    display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
    padding: '0 16px 24px',
  },
  guideCard: {
    background: '#fff', borderRadius: 20, padding: '24px 20px 20px',
    width: '100%', maxWidth: 360,
    boxShadow: '0 -4px 32px rgba(0,0,0,0.2)',
    animation: 'slideUp 0.3s ease',
  },
  guideTitle: {
    fontSize: 17, fontWeight: 800, color: '#111827',
    textAlign: 'center', marginBottom: 20,
  },
  guideStep: {
    display: 'flex', alignItems: 'flex-start', gap: 12,
    marginBottom: 16,
  },
  stepNum: {
    width: 26, height: 26, borderRadius: '50%',
    background: `${BRAND}18`, color: BRAND,
    fontSize: 13, fontWeight: 700,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  stepText: {
    fontSize: 14, color: '#374151', lineHeight: 1.5,
    paddingTop: 2,
  },
  shareIcon: {
    display: 'inline-flex', verticalAlign: 'middle',
    margin: '0 2px',
  },
  guideArrow: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    margin: '12px 0 16px', gap: 4,
  },
  guideCloseBtn: {
    width: '100%', padding: '12px 0', borderRadius: 12,
    background: BRAND, border: 'none',
    fontSize: 15, fontWeight: 700, color: '#fff',
    cursor: 'pointer',
  },

  /* 장점 안내 카드 */
  benefitItem: {
    display: 'flex', alignItems: 'flex-start', gap: 12,
    marginBottom: 14,
  },
  benefitIcon: {
    width: 36, height: 36, borderRadius: 10,
    background: `${BRAND}14`,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 18, flexShrink: 0,
  },
  benefitText: {
    flex: 1, fontSize: 13, color: '#374151', lineHeight: 1.5,
    paddingTop: 2,
  },
};
