import { useState, useEffect, useRef } from 'react';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import PwaInstallBanner from './PwaInstallBanner';

const API_BASE = '/api';

/**
 * LoginMobile – 모바일 전용 로그인 화면
 *
 * Props:
 *   - onSuccess(user) : 로그인 성공 시 user 객체 전달
 */
const LoginMobile = ({ onSuccess }) => {
  // 근태 전용 로그인 모드 (출퇴근 직원용)
  // attendMode: false = 일반 로그인, true = 근태 진입 (매장ID 단계)
  // attendShopOk: 매장 옵션 확인 통과 (직원ID/비번 단계로 진입)
  const [attendMode, setAttendMode] = useState(() => localStorage.getItem('webcc_attend_mode') === 'Y');
  const [attendShopId, setAttendShopId] = useState(() => localStorage.getItem('webcc_attend_shop') || '');
  const [attendShopOk, setAttendShopOk] = useState(false);
  const [attendShopNm, setAttendShopNm] = useState('');
  const [attendChecking, setAttendChecking] = useState(false);

  const [saveId, setSaveId] = useState(() => localStorage.getItem('webcc_save_id') === 'Y');
  const [savePw, setSavePw] = useState(() => localStorage.getItem('webcc_save_pw') === 'Y');
  const [formData, setFormData] = useState(() => {
    const savedId = localStorage.getItem('webcc_save_id') === 'Y' ? (localStorage.getItem('webcc_userid') || '') : '';
    const savedPw = localStorage.getItem('webcc_save_pw') === 'Y' ? (localStorage.getItem('webcc_userpw') || '') : '';
    return { suser_id: savedId, suser_sct_pw: savedPw };
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [mounted, setMounted] = useState(false);

  // 비밀번호 변경 모달
  const [showChangePw, setShowChangePw] = useState(false);
  const [changePwData, setChangePwData] = useState({ new_password: '', new_password_confirm: '' });
  const [changePwLoading, setChangePwLoading] = useState(false);
  const [changePwError, setChangePwError] = useState(null);

  // AlertDialog
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const pwRef = useRef(null);

  useEffect(() => { setMounted(true); }, []);

  const handleSaveIdChange = (checked) => {
    setSaveId(checked);
    if (!checked) {
      setSavePw(false);
      localStorage.removeItem('webcc_userid');
      localStorage.removeItem('webcc_userpw');
      localStorage.setItem('webcc_save_id', 'N');
      localStorage.setItem('webcc_save_pw', 'N');
    }
  };

  const handleSavePwChange = (checked) => {
    setSavePw(checked);
    if (checked) setSaveId(true);
    if (!checked) {
      localStorage.removeItem('webcc_userpw');
      localStorage.setItem('webcc_save_pw', 'N');
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'suser_id' && /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(value)) {
      setError('영문으로 전환 후 입력해주세요.');
      return;
    }
    setFormData(prev => ({
      ...prev,
      [name]: name === 'suser_id' ? value.toUpperCase() : value,
    }));
    setError(null);
  };

  // 근태 모드 진입/이탈
  const enterAttendMode = () => {
    setAttendMode(true);
    setAttendShopOk(false);
    setAttendShopNm('');
    setError(null);
    // 비번은 모드 변경 시 초기화 (다른 계정 입력)
    setFormData(prev => ({ ...prev, suser_sct_pw: '' }));
  };
  const leaveAttendMode = () => {
    setAttendMode(false);
    setAttendShopOk(false);
    setAttendShopNm('');
    setError(null);
  };
  // 매장ID 옵션 확인 → 통과 시 직원ID/비번 단계로 진입
  const handleCheckShop = async () => {
    const s = attendShopId.trim().toUpperCase();
    if (!s) { setError('매장ID를 입력하세요.'); return; }
    setError(null);
    setAttendChecking(true);
    try {
      const params = new URLSearchParams({ shop_id: s });
      const res = await apiFetchRaw(`${API_BASE}/auth/shop-attend-check?${params}`);
      if (res?.usable) {
        setAttendShopOk(true);
        setAttendShopNm(res.shop_nm || '');
      } else {
        setError(res?.reason || '매장 확인 실패');
      }
    } catch (err) {
      setError(err?.message ?? '매장 확인 오류');
    } finally {
      setAttendChecking(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(null);

    // 근태 모드 + 매장 옵션 미확인 → 옵션 체크부터
    if (attendMode && !attendShopOk) {
      await handleCheckShop();
      return;
    }

    setLoading(true);
    try {
      const url = attendMode ? `${API_BASE}/auth/suser-login` : `${API_BASE}/auth/login`;
      const body = attendMode
        ? {
            shop_id: attendShopId.trim().toUpperCase(),
            if_id: formData.suser_id.trim(),        // 사번 (대소문자 보존)
            password: formData.suser_sct_pw,
          }
        : {
            username: formData.suser_id.trim(),
            password: formData.suser_sct_pw,
          };
      const data = await apiFetchRaw(url, null, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      // 모드/매장ID/ID/PW 저장
      localStorage.setItem('webcc_attend_mode', attendMode ? 'Y' : 'N');
      if (attendMode) {
        localStorage.setItem('webcc_attend_shop', attendShopId.trim().toUpperCase());
      }
      localStorage.setItem('webcc_save_id', saveId ? 'Y' : 'N');
      localStorage.setItem('webcc_save_pw', savePw ? 'Y' : 'N');
      if (saveId) {
        localStorage.setItem('webcc_userid', formData.suser_id.trim());
      } else {
        localStorage.removeItem('webcc_userid');
      }
      if (savePw) {
        localStorage.setItem('webcc_userpw', formData.suser_sct_pw);
      } else {
        localStorage.removeItem('webcc_userpw');
      }
      if (onSuccess) onSuccess(data.user || data);
    } catch (err) {
      setError(err?.message ?? '로그인 오류');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenChangePw = async () => {
    if (!formData.suser_id.trim()) {
      setError('아이디를 먼저 입력하세요.');
      return;
    }
    if (!formData.suser_sct_pw) {
      setError('현재 비밀번호를 먼저 입력하세요.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await apiFetchRaw(`${API_BASE}/auth/verify-password`, null, {
        method: 'POST',
        body: JSON.stringify({
          username: formData.suser_id.trim(),
          password: formData.suser_sct_pw,
        }),
      });
    } catch (err) {
      setError(err?.message ?? '비밀번호가 정확하지 않습니다.');
      return;
    } finally {
      setLoading(false);
    }
    setChangePwData({ new_password: '', new_password_confirm: '' });
    setChangePwError(null);
    setShowChangePw(true);
  };

  const handleChangePw = async (e) => {
    e.preventDefault();
    setChangePwError(null);
    if (!changePwData.new_password.trim()) {
      setChangePwError('새 비밀번호를 입력하세요.');
      return;
    }
    if (changePwData.new_password !== changePwData.new_password_confirm) {
      setChangePwError('새 비밀번호가 일치하지 않습니다.');
      return;
    }
    setChangePwLoading(true);
    try {
      await apiFetchRaw(`${API_BASE}/auth/change-password`, null, {
        method: 'POST',
        body: JSON.stringify({
          username: formData.suser_id.trim(),
          current_password: formData.suser_sct_pw,
          new_password: changePwData.new_password,
        }),
      });
      setFormData(prev => ({ ...prev, suser_sct_pw: '' }));
      setShowChangePw(false);
      showMsg('비밀번호가 변경되었습니다.\n새 비밀번호로 로그인하세요.', 'success');
    } catch (err) {
      setChangePwError(err?.message ?? '비밀번호 변경 오류');
    } finally {
      setChangePwLoading(false);
    }
  };

  return (
    <div style={st.root}>
      {/* PWA 설치 배너 — 미설치 상태에서만 표시 (상단 고정, 닫기 불가) */}
      <div style={st.pwaBannerWrap}>
        <PwaInstallBanner dismissible={false} />
      </div>

      {/* 배경 장식 */}
      <div style={st.bgCircle1} />
      <div style={st.bgCircle2} />

      <div style={{ ...st.container, opacity: mounted ? 1 : 0, transform: mounted ? 'translateY(0)' : 'translateY(20px)' }}>
        {/* 로고 */}
        <div style={st.logoArea}>
          <div style={st.logoIcon}>CC</div>
          <div style={st.logoTitle}>cube<span style={{ color: '#34d399' }}>Center</span></div>
          <div style={st.logoSub}>MOBILE</div>
        </div>

        {/* 로그인 카드 */}
        <div style={st.card}>
          <form onSubmit={handleLogin}>
            {/* 근태 모드 진입 시 상단 배지 */}
            {attendMode && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '8px 12px', marginBottom: 14,
                background: '#ecfdf5', border: '1px solid #a7f3d0',
                borderRadius: 10,
              }}>
                <span style={{ fontSize: 16 }}>⏰</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#065f46' }}>
                    직원 출퇴근 {attendShopOk && attendShopNm ? `· ${attendShopNm}` : ''}
                  </div>
                  <div style={{ fontSize: 10, color: '#6b7280', marginTop: 1 }}>
                    {attendShopOk ? '직원ID와 비밀번호를 입력하세요' : '먼저 매장ID를 확인하세요'}
                  </div>
                </div>
                <button type="button" onClick={leaveAttendMode}
                  style={{ background: 'transparent', border: 'none', color: '#065f46',
                           fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }}>
                  취소
                </button>
              </div>
            )}

            {/* 근태 모드: 매장ID 입력 (옵션 확인 단계) */}
            {attendMode && (
              <div style={st.inputGroup}>
                <label style={st.label}>매장ID</label>
                <div style={st.inputWrap}>
                  <svg style={st.inputIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" />
                  </svg>
                  <input
                    type="text" style={{ ...st.input, paddingRight: attendShopOk ? 70 : 12 }}
                    value={attendShopId}
                    onChange={(e) => {
                      setAttendShopId(e.target.value.toUpperCase());
                      if (attendShopOk) { setAttendShopOk(false); setAttendShopNm(''); }
                    }}
                    placeholder="매장ID를 입력하세요"
                    autoComplete="off"
                    required
                    readOnly={attendShopOk}
                  />
                  {attendShopOk && (
                    <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                                   fontSize: 11, color: '#10b981', fontWeight: 700 }}>
                      ✓ 확인됨
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* 직원ID/비번 — 일반 로그인 또는 매장ID 확인 후에만 표시 */}
            {(!attendMode || attendShopOk) && (
              <>
                <div style={st.inputGroup}>
                  <label style={st.label}>{attendMode ? '사번' : '아이디'}</label>
                  <div style={st.inputWrap}>
                    <svg style={st.inputIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                    </svg>
                    <input
                      type="text" name="suser_id" style={st.input}
                      value={formData.suser_id} onChange={handleChange}
                      placeholder={attendMode ? '사번을 입력하세요' : '아이디를 입력하세요'}
                      required autoComplete="username"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); pwRef.current?.focus(); } }}
                    />
                  </div>
                </div>

                <div style={st.inputGroup}>
                  <label style={st.label}>비밀번호</label>
                  <div style={st.inputWrap}>
                    <svg style={st.inputIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <input
                      ref={pwRef}
                      type="password" name="suser_sct_pw" style={st.input}
                      value={formData.suser_sct_pw} onChange={handleChange}
                      placeholder="비밀번호를 입력하세요" required autoComplete="current-password"
                    />
                  </div>
                </div>
              </>
            )}

            {/* 저장 옵션 — 일반 로그인일 때만 노출 (근태는 매번 입력) */}
            {!attendMode && (
              <div style={st.saveRow}>
                <label style={st.checkLabel} onClick={() => handleSaveIdChange(!saveId)}>
                  <span style={{ ...st.checkBox, ...(saveId ? st.checkBoxOn : {}) }}>
                    {saveId && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
                  </span>
                  <span>ID 저장</span>
                </label>
                <label style={st.checkLabel} onClick={() => handleSavePwChange(!savePw)}>
                  <span style={{ ...st.checkBox, ...(savePw ? st.checkBoxOn : {}) }}>
                    {savePw && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
                  </span>
                  <span>비밀번호 저장</span>
                </label>
              </div>
            )}

            {/* 에러 메시지 */}
            {error && (
              <div style={st.errorBox}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
                </svg>
                <span style={{ fontSize: 13, color: '#ef4444', flex: 1 }}>{error}</span>
              </div>
            )}

            <button type="submit" style={st.loginBtn} disabled={loading || attendChecking}>
              {(loading || attendChecking) ? (
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <span style={st.spinner} />
                  {attendChecking ? '매장 확인 중...' : '인증 중...'}
                </span>
              ) : (attendMode && !attendShopOk ? '매장 확인' : (attendMode ? '출퇴근 로그인' : 'LOGIN'))}
            </button>

            {/* 비밀번호 변경 — 일반 로그인일 때만 */}
            {!attendMode && (
              <button type="button" style={st.changePwBtn} onClick={handleOpenChangePw}>
                비밀번호 변경
              </button>
            )}
          </form>
        </div>

        {/* 하단: 근태 진입 링크 (일반 로그인일 때만, 작게) */}
        {!attendMode && (
          <div style={{ textAlign: 'center', marginTop: 12 }}>
            <button type="button" onClick={enterAttendMode}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer',
                       fontSize: 12, color: '#6b7280', padding: '6px 12px',
                       textDecoration: 'underline', textUnderlineOffset: 3 }}>
              ⏰ 직원 출퇴근
            </button>
          </div>
        )}

        {/* 하단 정보 */}
        <div style={st.footer}>
          <span>webCC Mobile v1.0</span>
          <span>CUBETECH</span>
        </div>
      </div>

      {/* 비밀번호 변경 모달 */}
      {showChangePw && (
        <div style={st.modalOverlay} onClick={() => setShowChangePw(false)}>
          <div style={st.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={st.modalHeader}>
              <span style={st.modalTitle}>비밀번호 변경</span>
              <button type="button" style={st.modalCloseBtn} onClick={() => setShowChangePw(false)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div style={st.modalUserInfo}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#00c896" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
              </svg>
              <span style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>{formData.suser_id}</span>
            </div>

            <form onSubmit={handleChangePw}>
              <div style={{ marginBottom: 14 }}>
                <label style={st.label}>새 비밀번호</label>
                <input
                  type="password" style={st.modalInput}
                  value={changePwData.new_password}
                  onChange={(e) => { setChangePwData(prev => ({ ...prev, new_password: e.target.value })); setChangePwError(null); }}
                  placeholder="새 비밀번호를 입력하세요" required autoFocus
                />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={st.label}>새 비밀번호 확인</label>
                <input
                  type="password" style={st.modalInput}
                  value={changePwData.new_password_confirm}
                  onChange={(e) => { setChangePwData(prev => ({ ...prev, new_password_confirm: e.target.value })); setChangePwError(null); }}
                  placeholder="새 비밀번호를 다시 입력하세요" required
                />
              </div>

              {changePwError && (
                <div style={{ ...st.errorBox, marginBottom: 14 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                  <span style={{ fontSize: 13, color: '#ef4444', flex: 1 }}>{changePwError}</span>
                </div>
              )}

              <button type="submit" style={st.loginBtn} disabled={changePwLoading}>
                {changePwLoading ? (
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <span style={st.spinner} />
                    변경 중...
                  </span>
                ) : '비밀번호 변경'}
              </button>
            </form>
          </div>
        </div>
      )}

      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />

      <style>{`
        @keyframes loginSpin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
};

export default LoginMobile;

/* ════════════════════════════════════════════
   스타일 – 그린 테마 (모바일 앱 브랜드 #00c896 기반)
════════════════════════════════════════════ */
const BRAND = '#00c896';

const st = {
  root: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    minHeight: '100dvh', position: 'relative', overflow: 'hidden',
    background: 'linear-gradient(160deg, #0a1f1a 0%, #0d2818 30%, #0a1a14 60%, #081612 100%)',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
    padding: '0 20px',
  },
  pwaBannerWrap: {
    position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
  },
  bgCircle1: {
    position: 'absolute', top: '-15%', right: '-20%',
    width: 400, height: 400, borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(0,200,150,0.12) 0%, transparent 65%)',
    pointerEvents: 'none',
  },
  bgCircle2: {
    position: 'absolute', bottom: '-10%', left: '-20%',
    width: 350, height: 350, borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(52,211,153,0.08) 0%, transparent 65%)',
    pointerEvents: 'none',
  },
  container: {
    position: 'relative', zIndex: 1, width: '100%', maxWidth: 380,
    transition: 'all 0.5s cubic-bezier(0.16, 1, 0.3, 1)',
  },

  /* 로고 */
  logoArea: { textAlign: 'center', marginBottom: 28 },
  logoIcon: {
    width: 56, height: 56, margin: '0 auto 12px', borderRadius: 16,
    background: 'linear-gradient(135deg, #00c896, #059669)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: 800, fontSize: 17, color: '#fff', letterSpacing: -0.5,
    boxShadow: '0 6px 24px rgba(0, 200, 150, 0.35)',
  },
  logoTitle: { fontSize: 24, fontWeight: 800, color: '#fff', letterSpacing: -0.5 },
  logoSub: {
    fontSize: 11, color: 'rgba(52,211,153,0.5)', letterSpacing: 4,
    textTransform: 'uppercase', marginTop: 4, fontWeight: 600,
  },

  /* 카드 */
  card: {
    background: 'rgba(255,255,255,0.05)', borderRadius: 20,
    padding: '28px 22px 22px',
    border: '1px solid rgba(52,211,153,0.1)',
    backdropFilter: 'blur(16px)',
    boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
  },

  /* 입력 */
  inputGroup: { marginBottom: 16 },
  label: {
    display: 'block', fontSize: 12, fontWeight: 600,
    color: 'rgba(52,211,153,0.6)', marginBottom: 6, letterSpacing: 0.5,
  },
  inputWrap: { position: 'relative', display: 'flex', alignItems: 'center' },
  inputIcon: {
    position: 'absolute', left: 14, width: 16, height: 16,
    color: 'rgba(52,211,153,0.35)', pointerEvents: 'none',
  },
  input: {
    width: '100%', padding: '14px 14px 14px 42px',
    background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(52,211,153,0.12)',
    borderRadius: 12, color: '#fff', fontSize: 15, outline: 'none',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
    WebkitAppearance: 'none',
  },

  /* 체크박스 */
  saveRow: {
    display: 'flex', alignItems: 'center', gap: 16, marginBottom: 18,
  },
  checkLabel: {
    display: 'flex', alignItems: 'center', gap: 8,
    fontSize: 13, color: 'rgba(255,255,255,0.45)', cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent', userSelect: 'none',
  },
  checkBox: {
    width: 20, height: 20, borderRadius: 5,
    border: '1.5px solid rgba(52,211,153,0.2)',
    background: 'rgba(255,255,255,0.04)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0, transition: 'all 0.15s ease',
  },
  checkBoxOn: {
    background: BRAND, borderColor: BRAND,
  },

  /* 에러 */
  errorBox: {
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '10px 12px', marginBottom: 14,
    background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)',
    borderRadius: 10,
  },

  /* 버튼 */
  loginBtn: {
    width: '100%', padding: '14px 0',
    background: 'linear-gradient(135deg, #00c896, #059669)', color: '#fff',
    border: 'none', borderRadius: 12,
    fontSize: 15, fontWeight: 700, cursor: 'pointer',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
    boxShadow: '0 4px 16px rgba(0, 200, 150, 0.3)',
  },
  changePwBtn: {
    width: '100%', padding: '12px 0', marginTop: 8,
    background: 'transparent', color: 'rgba(52,211,153,0.4)',
    border: '1px solid rgba(52,211,153,0.12)', borderRadius: 12,
    fontSize: 13, fontWeight: 500, cursor: 'pointer',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
  },
  spinner: {
    display: 'inline-block', width: 16, height: 16, borderRadius: '50%',
    border: '2px solid rgba(255,255,255,0.2)', borderTopColor: '#fff',
    animation: 'loginSpin 0.6s linear infinite',
  },

  /* 하단 */
  footer: {
    display: 'flex', justifyContent: 'space-between', marginTop: 20,
    padding: '0 4px',
    fontSize: 10, color: 'rgba(52,211,153,0.2)', letterSpacing: 0.5,
  },

  /* 비밀번호 변경 모달 */
  modalOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
    display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
    zIndex: 10000, padding: '0 0 0',
  },
  modalCard: {
    background: 'linear-gradient(180deg, #122a22, #0e1f19)', borderRadius: '20px 20px 0 0',
    padding: '24px 22px', paddingBottom: 'calc(24px + env(safe-area-inset-bottom))',
    width: '100%', maxWidth: 480,
    border: '1px solid rgba(52,211,153,0.12)',
    boxShadow: '0 -8px 32px rgba(0,0,0,0.4)',
  },
  modalHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: { fontSize: 17, fontWeight: 700, color: '#fff' },
  modalCloseBtn: {
    width: 32, height: 32, borderRadius: 8,
    background: 'rgba(52,211,153,0.1)', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: 'rgba(255,255,255,0.5)', padding: 0,
  },
  modalUserInfo: {
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '10px 12px', marginBottom: 18,
    background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.1)',
    borderRadius: 10,
  },
  modalInput: {
    width: '100%', padding: '14px',
    background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(52,211,153,0.12)',
    borderRadius: 12, color: '#fff', fontSize: 15, outline: 'none',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
    WebkitAppearance: 'none',
  },
};
