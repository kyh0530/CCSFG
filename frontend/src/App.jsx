import { useState, useEffect } from 'react'
import { useAbort } from './fetchUtils'
import ConfirmDialog from './ConfirmDialog'
import AlertDialog from './AlertDialog'
import Login from './Login'
import ServerSelect from './ServerSelect'
import Mdi from './Mdi'
import { clearPrefShop } from './prefShop'
const API_BASE = '/api'

/* 모바일 기기 감지 */
function isMobile() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    || window.innerWidth < 768;
}

/* 로그인 후 모바일이면 /webcc-mobile/ 로 이동
   [CCSFG] 모바일 화면이 없어(범위 밖) 이동하지 않는다 — 좁은 창에서도 PC 화면 그대로 */
const MOBILE_REDIRECT = false;
function redirectIfMobile() {
  if (MOBILE_REDIRECT && isMobile()) {
    window.location.href = '/webcc-mobile/';
    return true;
  }
  return false;
}

function App() {
  const { apiFetch } = useAbort();
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null })
  const [sessionExpired, setSessionExpired] = useState(false)

  // 세션 만료 이벤트 리스너 (fetchUtils에서 401 감지 시 dispatch)
  useEffect(() => {
    const onExpired = () => setSessionExpired(true);
    window.addEventListener('webcc:session-expired', onExpired);
    return () => window.removeEventListener('webcc:session-expired', onExpired);
  }, [])

  useEffect(() => {
    // 모바일 접속이면 로그인 전이라도 바로 mobile-frontend로 이동
    if (redirectIfMobile()) return;

    (async () => {
      try {
        const me = await apiFetch(`${API_BASE}/auth/me`);
        if (!me) return; // aborted
        setUser(me);
      } catch {
        clearPrefShop();   // 세션 없음 → 다음 로그인은 새 로그인이므로 기본 매장 초기화
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    })();
  }, [])

  function handleLoginSuccess(userFromLogin) {
    // 로그인 성공 후 모바일이면 이동
    if (redirectIfMobile()) return;

    // ★ 수정: 로그인 응답값을 직접 쓰지 않고 항상 /api/auth/me 재호출
    // 이유: 로그인 응답의 user 객체가 cc_user 병합 전이거나
    //       Login.jsx에서 {ok, user} 전체가 넘어올 수 있어 h_id 등 누락 가능
    (async () => {
      try {
        const me = await apiFetch(`${API_BASE}/auth/me`);
        if (!me) return; // aborted
        setUser(me);
      } catch {
        // 세션 조회 실패 시 무시
      }
    })();
  }

  function handleLogout() {
    setConfirmDlg({
      show: true,
      message: '로그아웃 하시겠습니까?',
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        (async () => {
          try {
            await apiFetch(`${API_BASE}/auth/logout`, null, { method: 'POST' });
          } catch {
            // 로그아웃 실패해도 클라이언트에서는 세션 해제
          } finally {
            clearPrefShop();   // 대시보드 기본 매장은 이번 로그인 동안만
            setUser(null);
          }
        })();
      },
    });
  }

  const confirmDialog = (
    <ConfirmDialog
      show={confirmDlg.show}
      message={confirmDlg.message}
      onConfirm={confirmDlg.onOk}
      onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
    />
  );

  const sessionExpiredDialog = (
    <AlertDialog
      show={sessionExpired}
      message={'세션이 만료되었습니다.\n다시 로그인해 주세요.'}
      type="warning"
      onClose={() => {
        setSessionExpired(false);
        clearPrefShop();
        setUser(null);
      }}
    />
  );

  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#131a2b', color: '#fff' }}>
        <span>시스템 접속 중...</span>
      </div>
    )
  }

  // 파트너: 서버 선택 필요 (cc_id가 아직 PARTNER인 경우)
  if (user && user.cc_id === 'PARTNER' && user.center_ids?.length) {
    return (
      <ServerSelect
        centerIds={user.center_ids}
        onSelect={async () => {
          // 서버 선택 완료 → /me 재호출로 갱신된 세션 반영
          try {
            const me = await apiFetch(`${API_BASE}/auth/me`);
            if (me) setUser(me);
          } catch { /* ignore */ }
        }}
        onCancel={async () => {
          // 취소 → 로그아웃
          try {
            await apiFetch(`${API_BASE}/auth/logout`, null, { method: 'POST' });
          } catch { /* ignore */ }
          clearPrefShop();
          setUser(null);
        }}
      />
    );
  }

  // 로그인 성공 시 MDI 컴포넌트에 사용자 정보와 로그아웃 함수 전달
  if (user) {
    return <><Mdi user={user} onLogout={handleLogout} />{confirmDialog}{sessionExpiredDialog}</>
  }

  return <><Login onSuccess={handleLoginSuccess} />{sessionExpiredDialog}</>
}

export default App