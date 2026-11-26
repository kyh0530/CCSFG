/**
 * Login.jsx – CCSFG 로그인
 * 디자인: docs/design/ccsfg-design-v2.html 로그인 B안 (확정 2026-10-13) / 스타일: Login.css
 *
 * webCC 로그인에서 가져온 기능: 아이디·비밀번호 로그인(/api/auth/login), 아이디 저장, 비밀번호 변경
 * [CCSFG] 뺀 기능
 *   - 비밀번호 저장: 비밀번호가 브라우저(localStorage)에 평문으로 남아 매장 공용 PC에서 위험 → 남아 있던 값도 지운다
 *   - 모바일 접속 QR · PWA 설치 안내: 모바일은 CCSFG 범위 밖
 */
import { useState, useEffect } from 'react'
import { apiFetchRaw } from './fetchUtils'
import { friendlyError, errorCode } from './errorText'
import loginBg from './assets/login-bg.svg'
import './Login.css'

const API_BASE = '/api'

const Login = ({ onSuccess }) => {
  const [saveId, setSaveId] = useState(() => localStorage.getItem('ccsfg_save_id') === 'Y')
  const [formData, setFormData] = useState(() => ({
    suser_id: localStorage.getItem('ccsfg_save_id') === 'Y' ? (localStorage.getItem('ccsfg_userid') || '') : '',
    suser_sct_pw: '',
  }))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [mounted, setMounted] = useState(false)

  // 비밀번호 변경 모달
  const [showChangePw, setShowChangePw] = useState(false)
  const [changePwData, setChangePwData] = useState({ new_password: '', new_password_confirm: '' })
  const [changePwLoading, setChangePwLoading] = useState(false)
  const [changePwError, setChangePwError] = useState(null)
  const [changePwSuccess, setChangePwSuccess] = useState(null)

  useEffect(() => {
    setMounted(true)
    // webCC 시절 저장된 비밀번호 제거 (옛 키 webcc_* 포함)
    ;['webcc_userpw', 'webcc_save_pw', 'ccsfg_userpw', 'ccsfg_save_pw'].forEach(k => localStorage.removeItem(k))
  }, [])

  const handleSaveIdChange = (checked) => {
    setSaveId(checked)
    if (!checked) {
      localStorage.removeItem('ccsfg_userid')
      localStorage.setItem('ccsfg_save_id', 'N')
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
      localStorage.setItem('ccsfg_save_id', saveId ? 'Y' : 'N')
      if (saveId) {
        localStorage.setItem('ccsfg_userid', formData.suser_id.trim())
      } else {
        localStorage.removeItem('ccsfg_userid')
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

  return (
    <div className="lg-root">
      {/* 왼쪽: 회사·사업 방향 (문구 출처: gosfg.co.kr 메인 소개 단락·사업 영역) */}
      <div className="lg-left">
        <img className="lg-art" src={loginBg} alt="" />
        <div className="lg-top">
          <span className="lg-wordmark">SFG</span><span className="lg-group">SHINHWA FOOD GROUP</span>
        </div>
        <div className="lg-copy">
          <div className="lg-rule"><i /><span>FINE DINING · HOSPITALITY</span><i /></div>
          <h2>고객과 함께<br />성장하는 기업</h2>
          <p>외식 서비스 분야에서 고객의 입맛을 가장 잘 아는 기업,<br />
            제조·유통, 호텔·연회까지 고객 라이프스타일 전반으로 영역을 넓혀 갑니다.</p>
        </div>
        <div className="lg-biz">
          <div><b>외식 서비스</b><span>한식 · 일식 · 중식 · 돈블랑 · 카페&amp;베이커리</span></div>
          <div><b>호텔 · 연회</b><span>호텔 · 연수원 · 연회</span></div>
          <div><b>제조 · 유통</b><span>귀한선물세트 · 기프트카드</span></div>
        </div>
      </div>

      {/* 오른쪽: 로그인 카드 */}
      <div className="lg-right">
        <form className={`lg-card ${mounted ? 'mounted' : ''}`} onSubmit={handleLogin}>
          <div className="lg-orn"><i /><span>◇</span><i /></div>
          <div className="lg-sys">CUBE-CENTER</div>
          <h1>매장관리 시스템</h1>

          <div className="lg-field">
            <label htmlFor="lg-id">아이디</label>
            <input id="lg-id" type="text" name="suser_id" value={formData.suser_id} onChange={handleChange}
              placeholder="아이디를 입력하세요" required autoComplete="username" autoFocus={!formData.suser_id} />
          </div>
          <div className="lg-field">
            <label htmlFor="lg-pw">비밀번호</label>
            <input id="lg-pw" type="password" name="suser_sct_pw" value={formData.suser_sct_pw} onChange={handleChange}
              placeholder="비밀번호를 입력하세요" required autoComplete="current-password" autoFocus={!!formData.suser_id} />
          </div>

          <div className="lg-opts">
            <label><input type="checkbox" checked={saveId} onChange={(e) => handleSaveIdChange(e.target.checked)} /> 아이디 저장</label>
            <button type="button" className="lg-link" onClick={handleOpenChangePw}>비밀번호 변경</button>
          </div>

          {/* [2026-11-19] 오류 원문(HTTP 502 등)은 쉬운 문장으로, 코드는 아래에 작게 — 관리자에게 알려 줄 수 있게 (errorText.js) */}
          {error && (
            <div className="lg-err" role="alert">
              {friendlyError(error).text}
              {errorCode(error) && <div className="lg-err-code">오류 코드: {errorCode(error)}</div>}
            </div>
          )}

          <button type="submit" className="lg-btn" disabled={loading}>
            {loading ? (<><span className="lg-spin" />확인 중</>) : '로그인'}
          </button>

          <div className="lg-brands">
            <div className="lg-orn small"><i /><span>BRANDS</span><i /></div>
            천지연 · 송도갈비 · 긴자 · 우설화 · 하인선생<br />돈블랑 · 바다쏭 · 송도불고기 · 블루가든 · 서현궁
          </div>
        </form>
        <div className="lg-foot">© 신화푸드그룹 · Cube-Center Web · 권장 Chrome / Edge, 1280×800 이상</div>
      </div>

      {showChangePw && (
        <div className="lg-modal" onClick={() => setShowChangePw(false)}>
          <form className="lg-card" onClick={(e) => e.stopPropagation()} onSubmit={handleChangePw}>
            <button type="button" className="lg-modal-close" onClick={() => setShowChangePw(false)} aria-label="닫기">×</button>
            <div className="lg-orn"><i /><span>◇</span><i /></div>
            <h1>비밀번호 변경</h1>
            <div className="lg-user">{formData.suser_id}</div>
            <div className="lg-field">
              <label htmlFor="lg-npw">새 비밀번호</label>
              <input id="lg-npw" type="password" value={changePwData.new_password} autoFocus required
                onChange={(e) => { setChangePwData({ ...changePwData, new_password: e.target.value }); setChangePwError(null) }}
                placeholder="새 비밀번호를 입력하세요" />
            </div>
            <div className="lg-field">
              <label htmlFor="lg-npw2">새 비밀번호 확인</label>
              <input id="lg-npw2" type="password" value={changePwData.new_password_confirm} required
                onChange={(e) => { setChangePwData({ ...changePwData, new_password_confirm: e.target.value }); setChangePwError(null) }}
                placeholder="새 비밀번호를 다시 입력하세요" />
            </div>
            {changePwError && <div className="lg-err" role="alert">{changePwError}</div>}
            {changePwSuccess && <div className="lg-ok">{changePwSuccess}</div>}
            <button type="submit" className="lg-btn" disabled={changePwLoading}>
              {changePwLoading ? (<><span className="lg-spin" />변경 중</>) : '변경'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

export default Login
