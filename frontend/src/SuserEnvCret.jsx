/**
 * 매장급여체계 설정 (SuserEnvCret.jsx)
 * PB w_suser_env_cret 변환
 *
 * 구조: 단일 레코드 폼 (매장별 급여 환경 설정)
 * - 매장 선택 후 급여 관련 환경 값 조회/저장
 * - 10개 섹션으로 구성: 급여 정산기간, 출퇴근 인정기준, 주휴수당, 연장근로수당,
 *   야간근로수당, 휴일근로수당, 연차유급휴가, 비과세수당, 4대보험, 소득세
 */
import React, { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import InfoTip from './InfoTip';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_suser_env';

/* ── 출퇴근 인정기준 드롭다운 옵션 ── */
const OPT_ROUND = [
  { value: '0',  label: '실근무' },
  { value: '10', label: '10분단위' },
  { value: '30', label: '30분단위' },
  { value: '60', label: '60분단위' },
  { value: '90', label: '정규시간' },
];

/* ── 절사방향 ── */
const OPT_TRD_DIR = [
  { value: 'E', label: '사업주유리' },
  { value: 'W', label: '근로자유리' },
];

/* ── 토글 스위치 (Y/N) ── */
const ToggleSwitch = ({ value, onChange, label }) => {
  const isOn = value === 'Y';
  return (
    <button type="button"
      onClick={() => onChange(isOn ? 'N' : 'Y')}
      style={{
        position: 'relative', width: 44, height: 22, borderRadius: 11, border: 'none',
        background: isOn ? '#16a34a' : '#d1d5db', cursor: 'pointer',
        transition: 'background .2s', flexShrink: 0, padding: 0,
      }}>
      <span style={{
        position: 'absolute', top: 2, left: isOn ? 24 : 2,
        width: 18, height: 18, borderRadius: '50%', background: '#fff',
        boxShadow: '0 1px 3px rgba(0,0,0,.2)', transition: 'left .2s',
      }} />
      {label && (
        <span style={{
          position: 'absolute', top: '50%', transform: 'translateY(-50%)',
          left: isOn ? 5 : undefined, right: isOn ? undefined : 5,
          fontSize: 9, fontWeight: 700, color: '#fff', userSelect: 'none',
        }}>{isOn ? 'ON' : 'OFF'}</span>
      )}
    </button>
  );
};

/* ── 기본값 ── */
const DEFAULTS = {
  SUE_WK_AMT_FM_DT: 1,
  SUE_WK_AMT_TO_DT: 0,   // 0 = 말일
  /* 출퇴근 인정기준 - 시급(T)/일급(D)/주급(W)/월급(M) × 출근/퇴근 */
  SUE_WK_T_IN_ST: '0',  SUE_WK_T_OUT_ST: '0',
  SUE_WK_D_IN_ST: '0',  SUE_WK_D_OUT_ST: '0',
  SUE_WK_W_IN_ST: '0',  SUE_WK_W_OUT_ST: '0',
  SUE_WK_M_IN_ST: '0',  SUE_WK_M_OUT_ST: '0',
  SUE_WK_TRD_DIR: 'E',
  SUE_MONTH_TO_HR: 209,
  /* 주휴수당 */
  SUE_WHDAY_USE_YN: 'N',
  SUE_WHDAY_BASE_HR: 15,
  /* 연장근로수당 */
  SUE_OT_USE_YN: 'N',
  SUE_OT_RATE: 150,
  SUE_OT_DAY_MM: 8,
  SUE_OT_WEEK_MM: 40,
  /* 야간근로수당 */
  SUE_NIGHT_USE_YN: 'N',
  SUE_NIGHT_RATE: 150,
  SUE_NIGHT_FM_TM: '2200',
  SUE_NIGHT_TO_TM: '0600',
  /* 휴일근로수당 */
  SUE_HDAY_USE_YN: 'N',
  SUE_HDAY_RATE: 150,
  SUE_HDAY_OT_RATE: 200,
  /* 연차유급휴가 */
  SUE_ANNUAL_USE_YN: 'N',
  SUE_ANNUAL_BASE_DAY: 80,
  SUE_ANNUAL_PAY_YN: 'N',
  /* 비과세수당 */
  SUE_MEAL_AMT: 200000,
  SUE_TRNSP_AMT: 200000,
  /* 4대보험 */
  SUE_INS_NP_YN: 'Y',   SUE_INS_NP_RATE: 4.5,
  SUE_INS_HI_YN: 'Y',   SUE_INS_HI_RATE: 3.545,
  SUE_INS_LTC_RATE: 12.81,
  SUE_INS_EI_YN: 'Y',   SUE_INS_EI_RATE: 0.9,
  SUE_INS_WC_YN: 'Y',   SUE_INS_WC_RATE: 0.7,
  /* 소득세 */
  SUE_TAX_USE_YN: 'Y',
};

/* ── InfoTip 도움말 텍스트 ── */
const TIPS = {
  period: [
    '[급여 정산기간]',
    '매월 급여를 산정하는 **시작일~종료일**을 설정합니다.',
    '',
    '**시작일**: 정산 시작 일자 (예: {#60a5fa}1{/}일 또는 {#60a5fa}16{/}일)',
    '**종료일**: 정산 마감 일자 (예: {#60a5fa}15{/}일 또는 {#60a5fa}31{/}일)',
    '',
    '예시) 1일~말일 → 매월 1일부터 말일까지 근무분 정산',
    '예시) 16일~15일 → 전월 16일부터 당월 15일까지 정산',
  ].join('\n'),

  attendance: [
    '[출퇴근 인정기준]',
    '근무시간 산정 시 출퇴근 시각을 **어떤 단위로 절사/올림**할지 설정합니다.',
    '',
    '**급여유형별**: 시급(H), 일급(D), 월급(M), 기타(E) 각각 설정 가능',
    '**출근(IN)**: 출근 시각을 올림/절사하여 인정',
    '**퇴근(OUT)**: 퇴근 시각을 절사/올림하여 인정',
    '',
    '[옵션 설명]',
    '**실근무**: 실제 출퇴근 시각 그대로 인정',
    '**10분단위**: 10분 단위로 절사/올림 (예: 9:07→{#4ade80}9:10{/} 또는 {#f87171}9:00{/})',
    '**30분단위**: 30분 단위로 절사/올림',
    '**60분단위**: 1시간 단위로 절사/올림',
    '**정규시간**: 스케줄 정규 시간으로 강제 인정',
    '',
    '[절사방향]',
    '**사업주유리(E)**: 출근 올림, 퇴근 절사 (근무시간 ↓)',
    '**근로자유리(W)**: 출근 절사, 퇴근 올림 (근무시간 ↑)',
    '',
    '[환산시간]',
    '월급 → 시급 환산 시 사용하는 월 기준시간',
    '근로기준법 기본값: **{#60a5fa}209시간{/}** (주 40시간 + 주휴 8시간 × 4.345주)',
  ].join('\n'),

  weekly_holiday: [
    '[주휴수당]',
    '1주 소정근로시간이 **{#60a5fa}15시간 이상{/}**인 근로자에게 지급하는 유급 휴일 수당입니다.',
    '',
    '**사용여부**: 주휴수당 자동 계산 활성화',
    '**기준시간**: 주 소정근로 기준시간 (기본 {#60a5fa}15시간{/})',
    '',
    '[계산 방식]',
    '주 소정근로시간 ≥ 기준시간 → **1일분 통상임금** 추가 지급',
    '시급제: 주휴수당 = **시급 × (주 소정근로시간 / 5일)**',
    '',
    '{#fbbf24}⚠ 결근·지각이 있으면 주휴수당이 감액 또는 미지급될 수 있음{/}',
  ].join('\n'),

  overtime: [
    '[연장근로수당]',
    '법정근로시간(1일 {#60a5fa}8시간{/}, 1주 {#60a5fa}40시간{/})을 초과한 근무에 대해 **통상임금의 {#4ade80}50%{/}** 이상을 가산하여 지급합니다.',
    '',
    '**사용여부**: 연장근로수당 자동 계산 활성화',
    '**가산율(%)**: 기본 {#60a5fa}150%{/} (통상임금 100% + 가산 50%)',
    '**일 기준시간**: 1일 법정근로시간 (기본 {#60a5fa}8시간{/})',
    '**주 기준시간**: 1주 법정근로시간 (기본 {#60a5fa}40시간{/})',
    '',
    '[계산 방식]',
    '연장수당 = **(실근무시간 - 기준시간) × 시급 × (가산율 / 100)**',
    '',
    '예) 일 10시간 근무, 시급 10,000원, 가산율 150%:',
    '연장 2시간 × 10,000 × {#4ade80}1.5{/} = {#4ade80}30,000원{/}',
    '',
    '{#fbbf24}⚠ 5인 미만 사업장은 연장근로 가산수당 의무 없음{/}',
  ].join('\n'),

  night: [
    '[야간근로수당]',
    '**{#60a5fa}22:00 ~ 06:00{/}** 사이의 근무에 대해 통상임금의 **{#4ade80}50%{/}** 이상을 가산하여 지급합니다.',
    '',
    '**사용여부**: 야간근로수당 자동 계산 활성화',
    '**가산율(%)**: 기본 {#60a5fa}150%{/} (통상임금 100% + 가산 50%)',
    '**시작시각**: 야간근로 시작 시각 (기본 {#60a5fa}22:00{/})',
    '**종료시각**: 야간근로 종료 시각 (기본 {#60a5fa}06:00{/})',
    '',
    '[계산 방식]',
    '야간수당 = **야간근무시간 × 시급 × 0.5** (가산분만)',
    '',
    '예) 22:00~02:00 근무 (4시간), 시급 10,000원:',
    '야간가산 = 4 × 10,000 × {#4ade80}0.5{/} = {#4ade80}20,000원{/}',
    '(기본급 + 야간가산 = 40,000 + 20,000 = 60,000원)',
    '',
    '{#fbbf24}⚠ 연장근로와 야간근로가 겹치면 각각 가산 (최대 200%){/}',
  ].join('\n'),

  holiday: [
    '[휴일근로수당]',
    '법정공휴일·약정휴일에 근무할 경우 가산하여 지급하는 수당입니다.',
    '',
    '**사용여부**: 휴일근로수당 자동 계산 활성화',
    '**가산율(%)**: 8시간 이내 휴일근로 (기본 {#60a5fa}150%{/})',
    '**연장가산율(%)**: 8시간 초과 휴일근로 (기본 {#60a5fa}200%{/})',
    '',
    '[계산 방식]',
    '8시간 이내: **시급 × 근무시간 × (가산율 / 100)**',
    '8시간 초과: **시급 × 초과시간 × (연장가산율 / 100)**',
    '',
    '예) 휴일 10시간 근무, 시급 10,000원:',
    '8시간: 8 × 10,000 × {#4ade80}1.5{/} = {#4ade80}120,000원{/}',
    '초과 2시간: 2 × 10,000 × {#4ade80}2.0{/} = {#4ade80}40,000원{/}',
    '합계: {#4ade80}160,000원{/}',
    '',
    '{#fbbf24}⚠ 5인 미만 사업장은 휴일근로 가산수당 의무 없음{/}',
  ].join('\n'),

  annual: [
    '[연차유급휴가]',
    '1년간 **80% 이상 출근**한 근로자에게 **{#60a5fa}15일{/}**의 유급휴가를 부여합니다.',
    '',
    '**사용여부**: 연차 자동 관리 활성화',
    '**출근율 기준(%)**: 연차 발생 최소 출근율 (기본 {#60a5fa}80%{/})',
    '**미사용수당 지급**: 퇴직·정산 시 미사용 연차에 대해 수당 지급 여부',
    '',
    '[연차 부여 기준]',
    '1년 미만 근무: 1개월 개근 시 **{#60a5fa}1일{/}** (최대 11일)',
    '1년 이상 근무: 80% 이상 출근 시 **{#60a5fa}15일{/}**',
    '3년 이상 근무: 2년마다 **{#60a5fa}+1일{/}** (최대 25일)',
    '',
    '[미사용수당 계산]',
    '미사용 연차수당 = **통상임금 일급 × 미사용 일수**',
  ].join('\n'),

  taxfree: [
    '[비과세수당]',
    '근로소득세가 면제되는 수당 항목입니다.',
    '',
    '**식대**: 월 **{#4ade80}20만원{/}** 이하 비과세',
    '**교통비**: 월 **{#4ade80}20만원{/}** 이하 비과세',
    '',
    '비과세 한도를 초과하는 금액은 **과세소득**에 포함됩니다.',
    '',
    '{#fbbf24}⚠ 2024년 기준, 식대 비과세 한도 20만원{/}',
    '{#60a5fa}ℹ 설정한 금액은 급여 계산 시 자동으로 비과세 처리됩니다{/}',
  ].join('\n'),

  insurance: [
    '[4대보험]',
    '국민연금(NP), 건강보험(HI), 장기요양보험(LTC), 고용보험(EI), 산재보험(WC)의 사업주 부담분 설정입니다.',
    '',
    '[국민연금 (NP)]',
    '**사용여부**: 국민연금 적용 여부',
    '**요율(%)**: 근로자 부담 비율 (기본 {#60a5fa}4.5%{/}, 사업주 동일)',
    '',
    '[건강보험 (HI)]',
    '**사용여부**: 건강보험 적용 여부',
    '**요율(%)**: 근로자 부담 비율 (기본 {#60a5fa}3.545%{/})',
    '',
    '[장기요양보험 (LTC)]',
    '**요율(%)**: 건강보험료의 비율 (기본 {#60a5fa}12.81%{/})',
    '{#9ca3af}장기요양보험료 = 건강보험료 × LTC 요율{/}',
    '',
    '[고용보험 (EI)]',
    '**사용여부**: 고용보험 적용 여부',
    '**요율(%)**: 근로자 부담 비율 (기본 {#60a5fa}0.9%{/})',
    '',
    '[산재보험 (WC)]',
    '**사용여부**: 산재보험 적용 여부',
    '**요율(%)**: 사업주 전액 부담 (기본 {#60a5fa}0.7%{/})',
    '{#fbbf24}⚠ 산재보험은 사업주가 전액 부담, 근로자 부담 없음{/}',
  ].join('\n'),

  tax: [
    '[소득세]',
    '근로소득에 대한 **간이세액 원천징수** 적용 여부를 설정합니다.',
    '',
    '**사용여부**: 소득세 자동 계산 및 원천징수 활성화',
    '',
    '[원천징수 방식]',
    '간이세액표 기준으로 **매월 소득세 + 지방소득세(10%)** 원천징수',
    '',
    '{#60a5fa}ℹ 월 급여가 과세 최저한 미만이면 원천징수 없음{/}',
    '{#fbbf24}⚠ 일용근로자는 별도 세율 적용 (6% 원천징수){/}',
  ].join('\n'),
};

/* ── 공통 입력 스타일 ── */
const inputStyle = {
  height: 30, fontSize: 13, border: '1px solid #d1d5db', borderRadius: 4,
  padding: '2px 8px', boxSizing: 'border-box', outline: 'none', color: '#1f2937',
};
const selectStyle = {
  ...inputStyle, padding: '2px 6px', background: '#fff', cursor: 'pointer',
};
const numInputStyle = { ...inputStyle, width: 90, textAlign: 'right' };
const timeInputStyle = { ...inputStyle, width: 90 };
const wideNumInputStyle = { ...inputStyle, width: 120, textAlign: 'right' };

/* ── FormRow: 라벨 + 입력 한 줄 ── */
const FormRow = ({ label, children, tip }) => (
  <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6, gap: 8 }}>
    <label style={{ width: 160, fontSize: 13, fontWeight: 500, color: '#374151', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 2 }}>
      {label}{tip && <InfoTip text={tip} />}
    </label>
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6 }}>{children}</div>
  </div>
);

/* ── Section: 섹션 카드 (색상 accent bar) ── */
const Section = ({ title, tip, icon, color = '#6b7280', children, dimmed }) => (
  <div style={{
    background: '#fff', borderRadius: 10, padding: '0 18px 14px', marginBottom: 12,
    border: '1px solid rgba(0,0,0,.06)', position: 'relative', overflow: 'hidden',
    boxShadow: '0 1px 3px rgba(0,0,0,.04)',
    ...(dimmed ? { opacity: 0.5, pointerEvents: 'none' } : {}),
  }}>
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: color }} />
    <div style={{ fontSize: 14, fontWeight: 700, color: '#1f2937', padding: '14px 0 10px',
                  display: 'flex', alignItems: 'center', gap: 6 }}>
      {icon && <span style={{ fontSize: 15 }}>{icon}</span>}
      <span style={{ color }}>{title}</span>
      {tip && <InfoTip text={tip} />}
    </div>
    {children}
  </div>
);

/* ── SectionWithToggle: USE_YN 토글 포함 섹션 ── */
const SectionWithToggle = ({ title, tip, icon, color = '#6b7280', useKey, envData, onChange, children }) => {
  const isOff = (envData[useKey] || 'N') === 'N';
  return (
    <div style={{
      background: '#fff', borderRadius: 10, padding: '0 18px 14px', marginBottom: 12,
      border: '1px solid rgba(0,0,0,.06)', position: 'relative', overflow: 'hidden',
      boxShadow: '0 1px 3px rgba(0,0,0,.04)',
    }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3,
                    background: isOff ? '#d1d5db' : color, transition: 'background .2s' }} />
      <div style={{ fontSize: 14, fontWeight: 700, color: '#1f2937', padding: '14px 0 10px',
                    display: 'flex', alignItems: 'center', gap: 6 }}>
        {icon && <span style={{ fontSize: 15 }}>{icon}</span>}
        <span style={{ color: isOff ? '#9ca3af' : color, transition: 'color .2s' }}>{title}</span>
        {tip && <InfoTip text={tip} />}
        <ToggleSwitch value={envData[useKey] || 'N'} onChange={v => onChange(useKey, v)} label />
      </div>
      <div style={isOff ? { opacity: 0.4, pointerEvents: 'none', transition: 'opacity .2s' } : { transition: 'opacity .2s' }}>
        {children}
      </div>
    </div>
  );
};


export default function SuserEnvCret({ user, onClose }) {
  const { apiFetch } = useAbort();

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [envData, setEnvData] = useState({});
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const showMsg = useCallback((msg, type = 'info') => {
    setAlertMsg(msg); setAlertType(type);
  }, []);

  /* ── 필드 변경 핸들러 ── */
  const handleChange = useCallback((key, value) => {
    setEnvData(prev => ({ ...prev, [key]: value, _dirty: true }));
  }, []);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const result = await apiFetch('/api/suser-env/get', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      });
      if (!result) return;
      // 데이터가 없으면 기본값 세팅
      if (!result || Object.keys(result).length === 0) {
        setEnvData({ ...DEFAULTS });
        showMsg('설정 데이터가 없습니다. 기본값으로 초기화되었습니다.', 'info');
      } else {
        setEnvData(result);
      }
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, apiFetch, showMsg]);

  /* ── 브랜드/매장 변경 시 자동 조회 ── */
  const initialLoadRef = useRef(true);
  useEffect(() => {
    if (initialLoadRef.current) { initialLoadRef.current = false; return; }
    if (filters.s_id && filters.shop_id && filters.shop_id !== 'ALL') doSearch();
  }, [filters.s_id, filters.shop_id]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!searched) { showMsg('먼저 조회를 수행하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: '급여체계 설정을 저장하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const { _dirty, ...saveData } = envData;
          const res = await apiFetchRaw('/api/suser-env/save', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id,
              s_id: filters.s_id,
              shop_id: filters.shop_id,
              data: saveData,
            }),
          });
          if (res) {
            showMsg('저장 완료', 'success');
            setEnvData(prev => ({ ...prev, _dirty: false }));
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [filters, envData, searched, showMsg]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((btn) => {
    switch (btn) {
      case 'search': doSearch(); break;
      case 'save':   doSave(); break;
      case 'close':  onClose?.(); break;
    }
  }, [doSearch, doSave, onClose]);

  /* ── 급여유형 라벨 (DB 컬럼: SUE_WK_{key}_IN_ST / SUE_WK_{key}_OUT_ST) ── */
  const payTypes = [
    { key: 'T', label: '시급' },
    { key: 'D', label: '일급' },
    { key: 'W', label: '주급' },
    { key: 'M', label: '월급' },
  ];

  /* ── 렌더 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ search: true, save: true, close: true }}
        onButton={onButton}
      />

      {/* ── 본문 스크롤 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px', background: '#f3f4f6' }}>
        {!searched ? (
          <div style={{ color: '#9ca3af', textAlign: 'center', marginTop: 80, fontSize: 14 }}>
            매장을 선택한 후 조회 버튼을 눌러 급여체계 설정을 불러오세요.
          </div>
        ) : (
          <div style={{ maxWidth: 860, margin: '0 auto' }}>

            {/* ───────── 1. 급여 정산기간 ───────── */}
            <Section title="급여 정산기간" tip={TIPS.period} icon="📅" color="#3b82f6">
              <FormRow label="정산 시작일">
                <select value={envData.SUE_WK_AMT_FM_DT ?? 1} style={{ ...selectStyle, width: 100 }}
                  onChange={e => handleChange('SUE_WK_AMT_FM_DT', Number(e.target.value))}>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                    <option key={d} value={d}>{d}일</option>
                  ))}
                </select>
              </FormRow>
              <FormRow label="정산 종료일">
                <select value={envData.SUE_WK_AMT_TO_DT ?? 0} style={{ ...selectStyle, width: 100 }}
                  onChange={e => handleChange('SUE_WK_AMT_TO_DT', Number(e.target.value))}>
                  <option value={0}>말일</option>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                    <option key={d} value={d}>{d}일</option>
                  ))}
                </select>
              </FormRow>
            </Section>

            {/* ───────── 2. 출퇴근 인정기준 ───────── */}
            <Section title="출퇴근 인정기준" tip={TIPS.attendance} icon="⏱" color="#6366f1">
              {/* 급여유형별 출근/퇴근 드롭다운 */}
              <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr 1fr', gap: '6px 10px', marginBottom: 10, alignItems: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#6b7280' }}></div>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textAlign: 'center' }}>출근 (IN)</div>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textAlign: 'center' }}>퇴근 (OUT)</div>
                {payTypes.map(pt => (
                  <React.Fragment key={pt.key}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: '#374151' }}>{pt.label}</div>
                    <select value={envData[`SUE_WK_${pt.key}_IN_ST`] ?? '0'} style={selectStyle}
                      onChange={e => handleChange(`SUE_WK_${pt.key}_IN_ST`, e.target.value)}>
                      {OPT_ROUND.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <select value={envData[`SUE_WK_${pt.key}_OUT_ST`] ?? '0'} style={selectStyle}
                      onChange={e => handleChange(`SUE_WK_${pt.key}_OUT_ST`, e.target.value)}>
                      {OPT_ROUND.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </React.Fragment>
                ))}
              </div>
              <FormRow label="절사방향">
                <select value={envData.SUE_WK_TRD_DIR ?? 'E'} style={{ ...selectStyle, width: 140 }}
                  onChange={e => handleChange('SUE_WK_TRD_DIR', e.target.value)}>
                  {OPT_TRD_DIR.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </FormRow>
              <FormRow label="월 환산시간">
                <input type="number" min={1} max={744} value={envData.SUE_MONTH_TO_HR ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_MONTH_TO_HR', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>시간</span>
              </FormRow>
            </Section>

            {/* ───────── 3. 주휴수당 ───────── */}
            <SectionWithToggle title="주휴수당" tip={TIPS.weekly_holiday} icon="🏖" color="#16a34a"
              useKey="SUE_WHDAY_USE_YN" envData={envData} onChange={handleChange}>
              <FormRow label="주 소정근로 기준시간">
                <input type="number" min={0} max={168} value={envData.SUE_WHDAY_BASE_HR ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_WHDAY_BASE_HR', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>시간</span>
              </FormRow>
            </SectionWithToggle>

            {/* ───────── 4. 연장근로수당 ───────── */}
            <SectionWithToggle title="연장근로수당" tip={TIPS.overtime} icon="⏰" color="#f59e0b"
              useKey="SUE_OT_USE_YN" envData={envData} onChange={handleChange}>
              <FormRow label="가산율">
                <input type="number" min={100} max={300} value={envData.SUE_OT_RATE ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_OT_RATE', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
              </FormRow>
              <FormRow label="일 기준시간">
                <input type="number" min={1} max={24} value={envData.SUE_OT_DAY_MM ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_OT_DAY_MM', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>시간</span>
              </FormRow>
              <FormRow label="주 기준시간">
                <input type="number" min={1} max={168} value={envData.SUE_OT_WEEK_MM ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_OT_WEEK_MM', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>시간</span>
              </FormRow>
            </SectionWithToggle>

            {/* ───────── 5. 야간근로수당 ───────── */}
            <SectionWithToggle title="야간근로수당" tip={TIPS.night} icon="🌙" color="#8b5cf6"
              useKey="SUE_NIGHT_USE_YN" envData={envData} onChange={handleChange}>
              <FormRow label="가산율">
                <input type="number" min={100} max={300} value={envData.SUE_NIGHT_RATE ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_NIGHT_RATE', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
              </FormRow>
              <FormRow label="시작시각">
                <input type="time"
                  value={((envData.SUE_NIGHT_FM_TM || '2200').replace(/(\d{2})(\d{2})/, '$1:$2'))}
                  style={timeInputStyle}
                  onChange={e => handleChange('SUE_NIGHT_FM_TM', e.target.value.replace(':', ''))} />
              </FormRow>
              <FormRow label="종료시각">
                <input type="time"
                  value={((envData.SUE_NIGHT_TO_TM || '0600').replace(/(\d{2})(\d{2})/, '$1:$2'))}
                  style={timeInputStyle}
                  onChange={e => handleChange('SUE_NIGHT_TO_TM', e.target.value.replace(':', ''))} />
              </FormRow>
            </SectionWithToggle>

            {/* ───────── 6. 휴일근로수당 ───────── */}
            <SectionWithToggle title="휴일근로수당" tip={TIPS.holiday} icon="📆" color="#ef4444"
              useKey="SUE_HDAY_USE_YN" envData={envData} onChange={handleChange}>
              <FormRow label="가산율 (8시간 이내)">
                <input type="number" min={100} max={300} value={envData.SUE_HDAY_RATE ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_HDAY_RATE', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
              </FormRow>
              <FormRow label="연장가산율 (8시간 초과)">
                <input type="number" min={100} max={400} value={envData.SUE_HDAY_OT_RATE ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_HDAY_OT_RATE', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
              </FormRow>
            </SectionWithToggle>

            {/* ───────── 7. 연차유급휴가 ───────── */}
            <SectionWithToggle title="연차유급휴가" tip={TIPS.annual} icon="🌴" color="#14b8a6"
              useKey="SUE_ANNUAL_USE_YN" envData={envData} onChange={handleChange}>
              <FormRow label="출근율 기준">
                <input type="number" min={0} max={100} value={envData.SUE_ANNUAL_BASE_DAY ?? ''} style={numInputStyle}
                  onChange={e => handleChange('SUE_ANNUAL_BASE_DAY', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
              </FormRow>
              <FormRow label="미사용수당 지급">
                <ToggleSwitch value={envData.SUE_ANNUAL_PAY_YN ?? 'N'} onChange={v => handleChange('SUE_ANNUAL_PAY_YN', v)} label />
              </FormRow>
            </SectionWithToggle>

            {/* ───────── 8. 비과세수당 ───────── */}
            <Section title="비과세수당" tip={TIPS.taxfree} icon="💵" color="#06b6d4">
              <FormRow label="식대 (월)">
                <input type="number" min={0} value={envData.SUE_MEAL_AMT ?? ''} style={wideNumInputStyle}
                  onChange={e => handleChange('SUE_MEAL_AMT', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>원</span>
              </FormRow>
              <FormRow label="교통비 (월)">
                <input type="number" min={0} value={envData.SUE_TRNSP_AMT ?? ''} style={wideNumInputStyle}
                  onChange={e => handleChange('SUE_TRNSP_AMT', Number(e.target.value))} />
                <span style={{ fontSize: 12, color: '#6b7280' }}>원</span>
              </FormRow>
            </Section>

            {/* ───────── 9. 4대보험 ───────── */}
            <Section title="4대보험" tip={TIPS.insurance} icon="🛡" color="#ec4899">
              {/* 국민연금 */}
              <div style={{ borderBottom: '1px solid #f3f4f6', paddingBottom: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>국민연금 (NP)</div>
                <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                  <FormRow label="사용여부">
                    <ToggleSwitch value={envData.SUE_INS_NP_YN ?? 'Y'} onChange={v => handleChange('SUE_INS_NP_YN', v)} label />
                  </FormRow>
                  <FormRow label="요율">
                    <input type="number" min={0} max={100} step={0.01} value={envData.SUE_INS_NP_RATE ?? ''} style={numInputStyle}
                      disabled={(envData.SUE_INS_NP_YN || 'Y') === 'N'}
                      onChange={e => handleChange('SUE_INS_NP_RATE', Number(e.target.value))} />
                    <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
                  </FormRow>
                </div>
              </div>
              {/* 건강보험 */}
              <div style={{ borderBottom: '1px solid #f3f4f6', paddingBottom: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>건강보험 (HI)</div>
                <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                  <FormRow label="사용여부">
                    <ToggleSwitch value={envData.SUE_INS_HI_YN ?? 'Y'} onChange={v => handleChange('SUE_INS_HI_YN', v)} label />
                  </FormRow>
                  <FormRow label="요율">
                    <input type="number" min={0} max={100} step={0.001} value={envData.SUE_INS_HI_RATE ?? ''} style={numInputStyle}
                      disabled={(envData.SUE_INS_HI_YN || 'Y') === 'N'}
                      onChange={e => handleChange('SUE_INS_HI_RATE', Number(e.target.value))} />
                    <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
                  </FormRow>
                </div>
              </div>
              {/* 장기요양보험 */}
              <div style={{ borderBottom: '1px solid #f3f4f6', paddingBottom: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>장기요양보험 (LTC)</div>
                <FormRow label="요율 (건강보험료 대비)">
                  <input type="number" min={0} max={100} step={0.01} value={envData.SUE_INS_LTC_RATE ?? ''} style={numInputStyle}
                    disabled={(envData.SUE_INS_HI_YN || 'Y') === 'N'}
                    onChange={e => handleChange('SUE_INS_LTC_RATE', Number(e.target.value))} />
                  <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
                </FormRow>
              </div>
              {/* 고용보험 */}
              <div style={{ borderBottom: '1px solid #f3f4f6', paddingBottom: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>고용보험 (EI)</div>
                <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                  <FormRow label="사용여부">
                    <ToggleSwitch value={envData.SUE_INS_EI_YN ?? 'Y'} onChange={v => handleChange('SUE_INS_EI_YN', v)} label />
                  </FormRow>
                  <FormRow label="요율">
                    <input type="number" min={0} max={100} step={0.01} value={envData.SUE_INS_EI_RATE ?? ''} style={numInputStyle}
                      disabled={(envData.SUE_INS_EI_YN || 'Y') === 'N'}
                      onChange={e => handleChange('SUE_INS_EI_RATE', Number(e.target.value))} />
                    <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
                  </FormRow>
                </div>
              </div>
              {/* 산재보험 */}
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>산재보험 (WC)</div>
                <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                  <FormRow label="사용여부">
                    <ToggleSwitch value={envData.SUE_INS_WC_YN ?? 'Y'} onChange={v => handleChange('SUE_INS_WC_YN', v)} label />
                  </FormRow>
                  <FormRow label="요율">
                    <input type="number" min={0} max={100} step={0.01} value={envData.SUE_INS_WC_RATE ?? ''} style={numInputStyle}
                      disabled={(envData.SUE_INS_WC_YN || 'Y') === 'N'}
                      onChange={e => handleChange('SUE_INS_WC_RATE', Number(e.target.value))} />
                    <span style={{ fontSize: 12, color: '#6b7280' }}>%</span>
                  </FormRow>
                </div>
              </div>
            </Section>

            {/* ───────── 10. 소득세 ───────── */}
            <Section title="소득세" tip={TIPS.tax} icon="🏛" color="#f97316">
              <FormRow label="소득세 사용여부">
                <ToggleSwitch value={envData.SUE_TAX_USE_YN ?? 'Y'} onChange={v => handleChange('SUE_TAX_USE_YN', v)} label />
              </FormRow>
            </Section>

          </div>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
