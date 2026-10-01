import { useState, useEffect, useRef } from 'react'
import { apiFetchRaw } from './fetchUtils'

const API_BASE = '/api'

/* 모바일 접속 주소 — 접속한 서버 그대로 /webcc-mobile/ (개발 PC localhost 는 휴대폰이 못 가므로 운영 주소)
   www 없는 cube-tech.co.kr 로 들어와도 모바일은 www 주소로 보낸다 */
const getMobileUrl = () => {
  const { protocol, hostname, port } = window.location
  if (hostname === 'localhost' || hostname === '127.0.0.1') return 'https://www.cube-tech.co.kr/webcc-mobile/'
  const host = hostname === 'cube-tech.co.kr' ? 'www.cube-tech.co.kr' : hostname
  return `${protocol}//${host}${port ? `:${port}` : ''}/webcc-mobile/`
}

const Login = ({ onSuccess }) => {
  // localStorage에서 저장된 값 복원
  const [saveId, setSaveId] = useState(() => localStorage.getItem('webcc_save_id') === 'Y')
  const [savePw, setSavePw] = useState(() => localStorage.getItem('webcc_save_pw') === 'Y')
  const [formData, setFormData] = useState(() => {
    const savedId = localStorage.getItem('webcc_save_id') === 'Y' ? (localStorage.getItem('webcc_userid') || '') : ''
    const savedPw = localStorage.getItem('webcc_save_pw') === 'Y' ? (localStorage.getItem('webcc_userpw') || '') : ''
    return { suser_id: savedId, suser_sct_pw: savedPw }
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [mounted, setMounted] = useState(false)
  const [idFocused, setIdFocused] = useState(false)
  const [pwFocused, setPwFocused] = useState(false)
  const [currentTime, setCurrentTime] = useState(new Date())

  // 비밀번호 변경 모달
  const [showChangePw, setShowChangePw] = useState(false)
  const [changePwData, setChangePwData] = useState({ new_password: '', new_password_confirm: '' })
  const [changePwLoading, setChangePwLoading] = useState(false)
  const [changePwError, setChangePwError] = useState(null)
  const [changePwSuccess, setChangePwSuccess] = useState(null)

  // PWA 설치 안내 (모바일에서만)
  const [showPwaBanner, setShowPwaBanner] = useState(false)
  const [isIos, setIsIos] = useState(false)
  const [showIosGuide, setShowIosGuide] = useState(false)
  const deferredPromptRef = useRef(null)

  // 모바일 접속 QR (qrcode 동적 import — 실패 시 QR 만 숨김)
  const [mobileQr, setMobileQr] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const mod = await import('qrcode')
        const QRCode = mod.default ?? mod
        const dataUrl = await QRCode.toDataURL(getMobileUrl(), {
          width: 192, margin: 0, errorCorrectionLevel: 'M',
          color: { dark: '#111827', light: '#ffffff' },
        })
        if (!cancelled) setMobileQr(dataUrl)
      } catch (e) {
        console.error('모바일 접속 QR 생성 실패:', e)
      }
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    setMounted(true)
    const timer = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  // PWA 설치 배너 초기화 (모바일 + 미설치 상태에서만)
  useEffect(() => {
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    if (!mobile) return
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
    if (isStandalone) return
    if (sessionStorage.getItem('webcc_pwa_dismiss') === 'Y') return

    const ua = navigator.userAgent
    const iosDevice = /iPhone|iPad|iPod/.test(ua) && !window.MSStream
    setIsIos(iosDevice)

    if (iosDevice) {
      const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS/.test(ua)
      if (isSafari) setShowPwaBanner(true)
      return
    }

    const handler = (e) => { e.preventDefault(); deferredPromptRef.current = e; setShowPwaBanner(true) }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleSaveIdChange = (checked) => {
    setSaveId(checked)
    if (!checked) {
      setSavePw(false)
      localStorage.removeItem('webcc_userid')
      localStorage.removeItem('webcc_userpw')
      localStorage.setItem('webcc_save_id', 'N')
      localStorage.setItem('webcc_save_pw', 'N')
    }
  }

  const handleSavePwChange = (checked) => {
    setSavePw(checked)
    if (checked) setSaveId(true)  // 비번 저장하면 ID 저장도 자동 ON
    if (!checked) {
      localStorage.removeItem('webcc_userpw')
      localStorage.setItem('webcc_save_pw', 'N')
    }
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    if (name === 'suser_id' && /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(value)) {
      setError('영문으로 전환 후 입력해주세요.')
      return
    }
    setFormData({
      ...formData,
      [name]: name === 'suser_id' ? value.toUpperCase() : value,
    })
    setError(null)
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const data = await apiFetchRaw(`${API_BASE}/auth/login`, null, {
        method: 'POST',
        body: JSON.stringify({
          username: formData.suser_id.trim(),
          password: formData.suser_sct_pw,
        }),
      })
      // 로그인 성공 → ID/PW 저장 처리
      localStorage.setItem('webcc_save_id', saveId ? 'Y' : 'N')
      localStorage.setItem('webcc_save_pw', savePw ? 'Y' : 'N')
      if (saveId) {
        localStorage.setItem('webcc_userid', formData.suser_id.trim())
      } else {
        localStorage.removeItem('webcc_userid')
      }
      if (savePw) {
        localStorage.setItem('webcc_userpw', formData.suser_sct_pw)
      } else {
        localStorage.removeItem('webcc_userpw')
      }

      if (onSuccess) onSuccess(data.user || data)
    } catch (err) {
      setError(err?.message ?? '로그인 오류')
    } finally {
      setLoading(false)
    }
  }

  const handleOpenChangePw = async () => {
    if (!formData.suser_id.trim()) {
      setError('아이디를 먼저 입력하세요.')
      return
    }
    if (!formData.suser_sct_pw) {
      setError('현재 비밀번호를 먼저 입력하세요.')
      return
    }

    setError(null)
    setLoading(true)
    try {
      await apiFetchRaw(`${API_BASE}/auth/verify-password`, null, {
        method: 'POST',
        body: JSON.stringify({
          username: formData.suser_id.trim(),
          password: formData.suser_sct_pw,
        }),
      })
    } catch (err) {
      setError(err?.message ?? '비밀번호가 정확하지 않습니다.')
      return
    } finally {
      setLoading(false)
    }

    setChangePwData({ new_password: '', new_password_confirm: '' })
    setChangePwError(null)
    setChangePwSuccess(null)
    setShowChangePw(true)
  }

  const handleChangePw = async (e) => {
    e.preventDefault()
    setChangePwError(null)
    setChangePwSuccess(null)

    if (!changePwData.new_password.trim()) {
      setChangePwError('새 비밀번호를 입력하세요.')
      return
    }
    if (changePwData.new_password !== changePwData.new_password_confirm) {
      setChangePwError('새 비밀번호가 일치하지 않습니다.')
      return
    }

    setChangePwLoading(true)
    try {
      await apiFetchRaw(`${API_BASE}/auth/change-password`, null, {
        method: 'POST',
        body: JSON.stringify({
          username: formData.suser_id.trim(),
          current_password: formData.suser_sct_pw,
          new_password: changePwData.new_password,
        }),
      })
      setChangePwSuccess('비밀번호가 변경되었습니다.')
      setFormData({ ...formData, suser_sct_pw: '' })
      setTimeout(() => setShowChangePw(false), 1500)
    } catch (err) {
      setChangePwError(err?.message ?? '비밀번호 변경 오류')
    } finally {
      setChangePwLoading(false)
    }
  }

  const formatTime = (d) => {
    return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  }
  const formatDate = (d) => {
    return d.toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');

        * { margin: 0; padding: 0; box-sizing: border-box; }

        .login-root {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #f5f7fb;
          font-family: 'IBM Plex Sans KR', sans-serif;
          position: relative;
          overflow: hidden;
        }
        .login-root::before {
          content: '';
          position: absolute;
          top: -50%;
          left: -50%;
          width: 200%;
          height: 200%;
          background:
            radial-gradient(ellipse at 20% 50%, rgba(26, 109, 255, 0.06) 0%, transparent 50%),
            radial-gradient(ellipse at 80% 20%, rgba(0, 200, 150, 0.06) 0%, transparent 50%),
            radial-gradient(ellipse at 50% 80%, rgba(100, 60, 180, 0.03) 0%, transparent 50%);
          animation: bgShift 20s ease-in-out infinite alternate;
        }
        @keyframes bgShift {
          0% { transform: translate(0, 0) rotate(0deg); }
          100% { transform: translate(-2%, -1%) rotate(1deg); }
        }
        .grid-overlay {
          position: absolute;
          inset: 0;
          background-image: 
            linear-gradient(rgba(15,23,42,0.03) 1px, transparent 1px),
            linear-gradient(90deg, rgba(15,23,42,0.03) 1px, transparent 1px);
          background-size: 60px 60px;
          pointer-events: none;
        }
        .login-container {
          position: relative;
          z-index: 1;
          width: 100%;
          max-width: 420px;
          padding: 0 1.5rem;
          opacity: 0;
          transform: translateY(20px);
          transition: all 0.6s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .login-container.mounted {
          opacity: 1;
          transform: translateY(0);
        }
        .status-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 1.5rem;
          padding: 0 0.25rem;
        }
        .status-dot {
          width: 6px; height: 6px; border-radius: 50%;
          background: #00c896;
          box-shadow: 0 0 8px rgba(0, 200, 150, 0.5);
          animation: pulse 2s ease-in-out infinite;
        }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
        .status-text, .status-time {
          font-family: 'JetBrains Mono', monospace;
          font-size: 0.7rem;
          color: #64748b;
          letter-spacing: 0.05em;
        }
        .login-card {
          background: #fff;
          border: 1px solid #e5e7eb;
          border-radius: 16px;
          padding: 2.5rem 2rem 2rem;
          box-shadow: 0 10px 30px rgba(15,23,42,0.08), 0 1px 3px rgba(15,23,42,0.05);
        }
        .logo-area { text-align: center; margin-bottom: 2rem; }
        .logo-icon {
          display: block; width: 48px; height: 48px; margin: 0 auto 1rem;
          filter: drop-shadow(0 4px 10px rgba(31, 95, 209, 0.25));
        }
        .logo-title { font-size: 1.35rem; font-weight: 700; color: #111827; }
        .logo-title span { color: #00b386; }
        .logo-subtitle {
          font-family: 'JetBrains Mono', monospace; font-size: 0.65rem;
          color: #94a3b8; letter-spacing: 0.15em; text-transform: uppercase; margin-top: 0.35rem;
        }
        .input-group { margin-bottom: 1.25rem; position: relative; }
        .input-label {
          display: block; font-size: 0.7rem; font-weight: 500;
          color: #64748b; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 0.5rem;
        }
        .input-wrapper { position: relative; display: flex; align-items: center; }
        .input-icon {
          position: absolute; left: 14px; width: 16px; height: 16px;
          color: #94a3b8; pointer-events: none; transition: color 0.2s;
        }
        .input-icon.focused { color: #00b386; }
        .login-input {
          width: 100%; padding: 0.8rem 0.9rem 0.8rem 2.6rem;
          background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;
          color: #111827; font-family: 'JetBrains Mono', monospace; font-size: 0.9rem; outline: none; transition: all 0.25s ease;
        }
        .login-input::placeholder {
          color: #cbd5e1; font-family: 'IBM Plex Sans KR', sans-serif; font-size: 0.8rem;
        }
        .login-input:focus {
          border-color: rgba(0, 179, 134, 0.6); background: #fff;
          box-shadow: 0 0 0 3px rgba(0, 200, 150, 0.12);
        }
        .error-msg {
          display: flex; align-items: center; gap: 0.4rem; padding: 0.6rem 0.8rem;
          background: #fef2f2; border: 1px solid #fecaca;
          border-radius: 8px; margin-bottom: 1.25rem; animation: errorIn 0.3s ease;
        }
        @keyframes errorIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
        .error-msg svg { width: 14px; height: 14px; color: #ef4444; flex-shrink: 0; }
        .error-msg span { font-size: 0.78rem; color: #b91c1c; line-height: 1.3; }
        .btn-login {
          width: 100%; padding: 0.85rem 1rem;
          background: linear-gradient(135deg, #1a6dff, #0052cc); color: #fff; border: none; border-radius: 10px;
          font-family: 'IBM Plex Sans KR', sans-serif; font-size: 0.9rem; font-weight: 600;
          cursor: pointer; transition: all 0.25s ease; position: relative; overflow: hidden;
        }
        .btn-login::before {
          content: ''; position: absolute; inset: 0;
          background: linear-gradient(135deg, transparent, rgba(255,255,255,0.1)); opacity: 0; transition: opacity 0.25s;
        }
        .btn-login:hover:not(:disabled)::before { opacity: 1; }
        .btn-login:hover:not(:disabled) { box-shadow: 0 4px 20px rgba(26, 109, 255, 0.35); transform: translateY(-1px); }
        .btn-login:active:not(:disabled) { transform: translateY(0); }
        .btn-login:disabled { opacity: 0.6; cursor: not-allowed; }
        .btn-secondary {
          width: 100%; padding: 0.7rem 1rem; background: transparent;
          color: #64748b; border: 1px solid #e2e8f0; border-radius: 10px;
          font-family: 'IBM Plex Sans KR', sans-serif; font-size: 0.8rem; font-weight: 500;
          cursor: pointer; transition: all 0.25s ease; margin-top: 0.6rem;
        }
        .btn-secondary:hover { color: #334155; border-color: #cbd5e1; background: #f8fafc; }
        .save-options {
          display: flex; align-items: center; gap: 1rem;
          margin-bottom: 1.25rem; padding: 0 0.1rem;
        }
        .save-check {
          display: flex; align-items: center; gap: 0.4rem; cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .save-check input { display: none; }
        .check-box {
          width: 16px; height: 16px; border-radius: 4px;
          border: 1px solid #cbd5e1; background: #fff;
          position: relative; transition: all 0.2s ease; flex-shrink: 0;
        }
        .save-check input:checked + .check-box {
          background: rgba(0, 200, 150, 0.12); border-color: #00b386;
        }
        .save-check input:checked + .check-box::after {
          content: ''; position: absolute;
          left: 4.5px; top: 1.5px; width: 5px; height: 9px;
          border: solid #00a87e; border-width: 0 2px 2px 0;
          transform: rotate(45deg);
        }
        .check-label {
          font-size: 0.75rem; color: #64748b;
          font-family: 'IBM Plex Sans KR', sans-serif; user-select: none;
        }
        .save-check:hover .check-label { color: #334155; }
        .save-check:hover .check-box { border-color: #94a3b8; }
        .footer {
          display: flex; align-items: center; justify-content: space-between;
          margin-top: 1.5rem; padding-top: 1.25rem; border-top: 1px solid #f1f5f9;
        }
        .footer-left, .footer-right {
          font-family: 'JetBrains Mono', monospace; font-size: 0.6rem; color: #94a3b8;
        }
        .spinner {
          display: inline-block; width: 16px; height: 16px;
          border: 2px solid rgba(255,255,255,0.2); border-top-color: #fff; border-radius: 50%;
          animation: spin 0.6s linear infinite; margin-right: 0.5rem; vertical-align: middle;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        .modal-overlay {
          position: fixed; inset: 0; z-index: 100;
          background: rgba(15, 23, 42, 0.35); backdrop-filter: blur(4px);
          display: flex; align-items: center; justify-content: center; padding: 1rem;
          animation: fadeIn 0.2s ease;
        }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        .modal-card {
          background: #fff;
          border: 1px solid #e5e7eb; border-radius: 16px; padding: 2rem;
          width: 100%; max-width: 380px; box-shadow: 0 12px 40px rgba(15,23,42,0.18);
          animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes slideUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        .modal-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.25rem; }
        .modal-title { font-size: 1.05rem; font-weight: 600; color: #111827; }
        .modal-close {
          background: none; border: none; cursor: pointer; padding: 0.25rem; border-radius: 6px; transition: background 0.2s;
        }
        .modal-close:hover { background: #f1f5f9; }
        .modal-close svg { width: 18px; height: 18px; color: #94a3b8; }
        .modal-user-info {
          display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem 0.8rem;
          background: #f8fafc; border: 1px solid #e2e8f0;
          border-radius: 8px; margin-bottom: 1.25rem;
        }
        .modal-user-info svg { color: #00b386; flex-shrink: 0; }
        .modal-user-info span {
          font-family: 'JetBrains Mono', monospace; font-size: 0.85rem; color: #334155;
        }
        .modal-input {
          width: 100%; padding: 0.8rem 0.9rem;
          background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;
          color: #111827; font-family: 'JetBrains Mono', monospace; font-size: 0.9rem; outline: none; transition: all 0.25s ease;
        }
        .modal-input::placeholder {
          color: #cbd5e1; font-family: 'IBM Plex Sans KR', sans-serif; font-size: 0.8rem;
        }
        .modal-input:focus {
          border-color: rgba(0, 179, 134, 0.6); background: #fff;
          box-shadow: 0 0 0 3px rgba(0, 200, 150, 0.12);
        }
        .success-msg {
          display: flex; align-items: center; gap: 0.4rem; padding: 0.6rem 0.8rem;
          background: #ecfdf5; border: 1px solid #a7f3d0;
          border-radius: 8px; margin-bottom: 1.25rem; animation: errorIn 0.3s ease;
        }
        .success-msg svg { width: 14px; height: 14px; color: #059669; flex-shrink: 0; }
        .success-msg span { font-size: 0.78rem; color: #047857; line-height: 1.3; }

        /* 모바일 접속 QR (화면 우측 하단, 좁은 화면에서는 숨김) */
        .mobile-qr {
          position: absolute; right: 24px; bottom: 24px; z-index: 1;
          display: flex; flex-direction: column; align-items: center; gap: 6px;
          padding: 10px 10px 8px;
          background: #fff; border: 1px solid #e5e7eb; border-radius: 12px;
          box-shadow: 0 6px 20px rgba(15,23,42,0.07);
          opacity: 0; transition: opacity 0.6s ease 0.3s;
        }
        .mobile-qr.mounted { opacity: 1; }
        .mobile-qr img { display: block; width: 88px; height: 88px; }
        .mobile-qr-title {
          display: flex; align-items: center; gap: 4px;
          font-size: 0.7rem; font-weight: 600; color: #334155;
        }
        .mobile-qr-title svg { width: 12px; height: 12px; color: #00b386; }
        .mobile-qr-desc { font-size: 0.6rem; color: #94a3b8; margin-top: -4px; }
        @media (max-width: 820px) { .mobile-qr { display: none; } }

        /* PWA 설치 배너 (PC에서는 숨김) */
        .pwa-banner { display: none; }
        .ios-guide-overlay { display: none; }

        @media (max-width: 480px) {
          .login-root { align-items: flex-start; padding-top: 10vh; }
          .login-container { padding: 0 1rem; }
          .login-card { padding: 2rem 1.5rem 1.5rem; border-radius: 12px; }
          .logo-icon { width: 40px; height: 40px; }
          .logo-title { font-size: 1.2rem; }
          .logo-area { margin-bottom: 1.5rem; }
          .login-input { padding: 0.75rem 0.8rem 0.75rem 2.4rem; font-size: 1rem; }
          .btn-login { padding: 0.8rem 1rem; font-size: 0.95rem; }
          .status-bar { flex-direction: column; align-items: flex-start; gap: 0.25rem; margin-bottom: 1rem; }

          /* PWA 설치 배너 */
          .pwa-banner {
            display: flex; align-items: center; justify-content: space-between;
            margin-top: 12px; padding: 12px 14px;
            background: #fff;
            border: 1px solid rgba(0, 200, 150, 0.35); border-radius: 12px;
            box-shadow: 0 4px 16px rgba(15,23,42,0.06);
            animation: slideUp 0.3s ease;
          }
          .pwa-banner-left { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; }
          .pwa-banner-icon {
            width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
            background: linear-gradient(135deg, #1a6dff, #00c896);
            display: flex; align-items: center; justify-content: center;
          }
          .pwa-banner-title { font-size: 12px; font-weight: 700; color: #111827; }
          .pwa-banner-desc { font-size: 10px; color: #64748b; margin-top: 1px; line-height: 1.3; }
          .pwa-banner-btns { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
          .pwa-install-btn {
            padding: 7px 14px; border-radius: 8px; border: none;
            background: #00c896; font-size: 12px; font-weight: 700; color: #fff; cursor: pointer;
          }
          .pwa-dismiss-btn {
            width: 28px; height: 28px; border-radius: 6px; border: none; padding: 0;
            background: transparent; color: #94a3b8; cursor: pointer;
            display: flex; align-items: center; justify-content: center;
          }

          /* iOS 설치 가이드 */
          .ios-guide-overlay {
            display: flex; position: fixed; inset: 0; z-index: 200;
            background: rgba(0,0,0,0.6); align-items: flex-end; justify-content: center;
            padding: 0 16px 24px; animation: fadeIn 0.2s ease;
          }
          .ios-guide-card {
            background: #fff; border-radius: 20px; padding: 24px 20px 20px;
            width: 100%; max-width: 360px;
            box-shadow: 0 -4px 32px rgba(0,0,0,0.2); animation: slideUp 0.3s ease;
          }
          .ios-guide-title {
            font-size: 17px; font-weight: 800; color: #111827;
            text-align: center; margin-bottom: 20px;
            font-family: 'IBM Plex Sans KR', sans-serif;
          }
          .ios-guide-step {
            display: flex; align-items: flex-start; gap: 10px;
            margin-bottom: 14px; font-size: 14px; color: #374151; line-height: 1.5;
            font-family: 'IBM Plex Sans KR', sans-serif;
          }
          .ios-step-num {
            width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
            background: rgba(0,200,150,0.1); color: #00c896;
            font-size: 12px; font-weight: 700;
            display: flex; align-items: center; justify-content: center;
          }
          .ios-guide-close {
            width: 100%; padding: 12px 0; border-radius: 12px; border: none;
            background: #00c896; font-size: 15px; font-weight: 700; color: #fff;
            cursor: pointer; margin-top: 8px;
            font-family: 'IBM Plex Sans KR', sans-serif;
          }
        }
        @media (max-height: 600px) {
          .login-root { align-items: flex-start; padding-top: 2vh; }
          .logo-area { margin-bottom: 1rem; }
          .input-group { margin-bottom: 0.75rem; }
        }
      `}</style>

      <div className="login-root">
        <div className="grid-overlay" />
        <div className={`login-container ${mounted ? 'mounted' : ''}`}>
          <div className="status-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div className="status-dot" />
              <span className="status-text">SYSTEM ONLINE</span>
            </div>
            <div>
              <span className="status-time">{formatDate(currentTime)}</span>
              <span className="status-time" style={{ marginLeft: '0.75rem' }}>{formatTime(currentTime)}</span>
            </div>
          </div>

          <div className="login-card">
            <div className="logo-area">
              <img className="logo-icon" src="/webcc/favicon.ico?v=2" alt="cubeCenter" />
              <div className="logo-title">cube<span>Center</span></div>
              <div className="logo-subtitle">POS Server Control</div>
            </div>

            <form onSubmit={handleLogin}>
              <div className="input-group">
                <label className="input-label">User ID</label>
                <div className="input-wrapper">
                  <svg className={`input-icon ${idFocused ? 'focused' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                  </svg>
                  <input type="text" name="suser_id" className="login-input" value={formData.suser_id}
                    onChange={handleChange} onFocus={() => setIdFocused(true)} onBlur={() => setIdFocused(false)}
                    placeholder="아이디를 입력하세요" required autoComplete="username" />
                </div>
              </div>

              <div className="input-group">
                <label className="input-label">Password</label>
                <div className="input-wrapper">
                  <svg className={`input-icon ${pwFocused ? 'focused' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <input type="password" name="suser_sct_pw" className="login-input" value={formData.suser_sct_pw}
                    onChange={handleChange} onFocus={() => setPwFocused(true)} onBlur={() => setPwFocused(false)}
                    placeholder="비밀번호를 입력하세요" required autoComplete="current-password" />
                </div>
              </div>

              <div className="save-options">
                <label className="save-check">
                  <input type="checkbox" checked={saveId} onChange={(e) => handleSaveIdChange(e.target.checked)} />
                  <span className="check-box" />
                  <span className="check-label">ID 저장</span>
                </label>
                <label className="save-check">
                  <input type="checkbox" checked={savePw} onChange={(e) => handleSavePwChange(e.target.checked)} />
                  <span className="check-box" />
                  <span className="check-label">비밀번호 저장</span>
                </label>
              </div>

              {error && (
                <div className="error-msg">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" className="btn-login" disabled={loading}>
                {loading ? (<><span className="spinner" />인증 중...</>) : 'LOGIN'}
              </button>

              <button type="button" className="btn-secondary" onClick={handleOpenChangePw}>
                비밀번호 변경
              </button>
            </form>

            <div className="footer">
              <span className="footer-left">webCC v1.3.1</span>
              <span className="footer-right">CUBETECH</span>
            </div>
          </div>

          {/* PWA 설치 안내 (모바일에서만 표시) */}
          {showPwaBanner && (
            <div className="pwa-banner">
              <div className="pwa-banner-left">
                <div className="pwa-banner-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
                    stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                </div>
                <div>
                  <div className="pwa-banner-title">앱으로 설치하기</div>
                  <div className="pwa-banner-desc">홈 화면에 추가하면 더 빠르게 접속할 수 있습니다.</div>
                </div>
              </div>
              <div className="pwa-banner-btns">
                <button type="button" className="pwa-install-btn" onClick={async () => {
                  if (isIos) { setShowIosGuide(true); return }
                  const prompt = deferredPromptRef.current
                  if (!prompt) return
                  prompt.prompt()
                  const { outcome } = await prompt.userChoice
                  if (outcome === 'accepted') setShowPwaBanner(false)
                  deferredPromptRef.current = null
                }}>설치</button>
                <button type="button" className="pwa-dismiss-btn" onClick={() => {
                  setShowPwaBanner(false); setShowIosGuide(false)
                  sessionStorage.setItem('webcc_pwa_dismiss', 'Y')
                }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          {/* iOS Safari 설치 가이드 */}
          {showIosGuide && (
            <div className="ios-guide-overlay" onClick={() => setShowIosGuide(false)}>
              <div className="ios-guide-card" onClick={(e) => e.stopPropagation()}>
                <div className="ios-guide-title">홈 화면에 추가하는 방법</div>
                <div className="ios-guide-step">
                  <span className="ios-step-num">1</span>
                  <span>하단 Safari 공유 버튼
                    <svg style={{ verticalAlign: 'middle', margin: '0 2px' }} width="16" height="16" viewBox="0 0 24 24" fill="none"
                      stroke="#1a6dff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8" />
                      <polyline points="16 6 12 2 8 6" />
                      <line x1="12" y1="2" x2="12" y2="15" />
                    </svg>
                    을 탭하세요.
                  </span>
                </div>
                <div className="ios-guide-step">
                  <span className="ios-step-num">2</span>
                  <span><strong>"홈 화면에 추가"</strong>를 선택하세요.</span>
                </div>
                <div className="ios-guide-step">
                  <span className="ios-step-num">3</span>
                  <span>우측 상단 <strong>"추가"</strong>를 탭하면 완료!</span>
                </div>
                <button type="button" className="ios-guide-close" onClick={() => setShowIosGuide(false)}>확인</button>
              </div>
            </div>
          )}
        </div>

        {/* 모바일 접속 QR */}
        {mobileQr && (
          <div className={`mobile-qr ${mounted ? 'mounted' : ''}`} title={getMobileUrl()}>
            <img src={mobileQr} alt="모바일 접속 QR" />
            <div className="mobile-qr-title">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="5" y="2" width="14" height="20" rx="2" ry="2" /><line x1="12" y1="18" x2="12.01" y2="18" />
              </svg>
              모바일 접속
            </div>
            <div className="mobile-qr-desc">휴대폰 카메라로 스캔</div>
          </div>
        )}
      </div>

      {showChangePw && (
        <div className="modal-overlay" onClick={() => setShowChangePw(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">비밀번호 변경</h3>
              <button className="modal-close" onClick={() => setShowChangePw(false)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="modal-user-info">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
              </svg>
              <span>{formData.suser_id}</span>
            </div>

            <form onSubmit={handleChangePw}>
              <div className="input-group">
                <label className="input-label">새 비밀번호</label>
                <input type="password" className="modal-input" value={changePwData.new_password}
                  onChange={(e) => { setChangePwData({ ...changePwData, new_password: e.target.value }); setChangePwError(null) }}
                  placeholder="새 비밀번호를 입력하세요" required autoFocus />
              </div>
              <div className="input-group">
                <label className="input-label">새 비밀번호 확인</label>
                <input type="password" className="modal-input" value={changePwData.new_password_confirm}
                  onChange={(e) => { setChangePwData({ ...changePwData, new_password_confirm: e.target.value }); setChangePwError(null) }}
                  placeholder="새 비밀번호를 다시 입력하세요" required />
              </div>

              {changePwError && (
                <div className="error-msg">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                  <span>{changePwError}</span>
                </div>
              )}

              {changePwSuccess && (
                <div className="success-msg">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                  <span>{changePwSuccess}</span>
                </div>
              )}

              <button type="submit" className="btn-login" disabled={changePwLoading}>
                {changePwLoading ? (<><span className="spinner" />변경 중...</>) : '비밀번호 변경'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

export default Login