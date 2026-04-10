/**
 * 급여 정산 (SuserSalaryCret.jsx)
 *
 * 구조: 단일 DataGrid (계산 + 확정 + 재정산 흐름)
 *
 * 흐름:
 *   1) 매장 + 기간 선택 → "계산" 클릭 → 서버에서 급여 계산 결과 조회 (미저장)
 *   2) 보너스(SUS_COM_AMT) 셀 편집 → 총지급액/실수령액 자동 재계산
 *   3) "확정" 클릭 → ConfirmDialog → POST confirm → DB 저장
 *   4) 이미 확정된 데이터 조회 시 → "재정산" 버튼 → reopen → 재계산 가능
 *
 * API 엔드포인트:
 *   GET  /api/suser-salary/calculate  → 급여 계산 결과 (미저장)
 *   POST /api/suser-salary/confirm    → 확정 (저장)
 *   POST /api/suser-salary/reopen     → 재정산 (확정 해제)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_suser_salary';

/* ── 급여구분 포맷 ── */
const WK_ST_MAP = { M: '월급', W: '주급', D: '일급', T: '시급' };

/* ── 그리드 컬럼 정의 ── */
const COLUMNS = [
  { key: 'SUSER_NM', label: '직원명', width: 80 },
  { key: 'SUD_WK_ST', label: '급여구분', width: 60, format: v => WK_ST_MAP[v] || v },
  { key: 'SUS_ATC_CNT', label: '출근', width: 45, type: 'num', noSum: true },
  { key: 'SUS_WORK_TM', label: '근무(분)', width: 65, type: 'num' },
  // 지급
  { key: 'SUS_AMT', label: '기본급', width: 85, type: 'num' },
  { key: 'SUS_ADD_AMT', label: '연장수당', width: 75, type: 'num' },
  { key: 'SUS_NIGHT_AMT', label: '야간수당', width: 75, type: 'num' },
  { key: 'SUS_HDAY_AMT', label: '휴일수당', width: 75, type: 'num' },
  { key: 'SUS_WHDAY_AMT', label: '주휴수당', width: 75, type: 'num' },
  { key: 'SUS_ANNUAL_AMT', label: '연차수당', width: 75, type: 'num' },
  { key: 'SUS_COM_AMT', label: '보너스', width: 75, type: 'num', editable: true },
  { key: 'SUS_MEAL_AMT', label: '식대', width: 65, type: 'num' },
  { key: 'SUS_TRNSP_AMT', label: '교통비', width: 65, type: 'num' },
  { key: 'SUS_SUM_AMT', label: '총지급액', width: 90, type: 'num', highlight: true },
  // 공제
  { key: 'SUS_INS_NP_AMT', label: '국민연금', width: 70, type: 'num' },
  { key: 'SUS_INS_HI_AMT', label: '건강보험', width: 70, type: 'num' },
  { key: 'SUS_INS_LTC_AMT', label: '장기요양', width: 65, type: 'num' },
  { key: 'SUS_INS_EI_AMT', label: '고용보험', width: 65, type: 'num' },
  { key: 'SUS_TAX_AMT', label: '소득세', width: 65, type: 'num' },
  { key: 'SUS_TAX_LOCAL_AMT', label: '지방세', width: 60, type: 'num' },
  { key: 'SUS_DEDUCT_AMT', label: '공제합계', width: 80, type: 'num' },
  // 실수령
  { key: 'SUS_NET_AMT', label: '실수령액', width: 90, type: 'num', highlight: true },
];

/* ── 총지급액 계산 (보너스 변경 시 호출) ── */
const calcSumAmt = (row) => {
  return (Number(row.SUS_AMT) || 0)
    + (Number(row.SUS_ADD_AMT) || 0)
    + (Number(row.SUS_NIGHT_AMT) || 0)
    + (Number(row.SUS_HDAY_AMT) || 0)
    + (Number(row.SUS_WHDAY_AMT) || 0)
    + (Number(row.SUS_ANNUAL_AMT) || 0)
    + (Number(row.SUS_COM_AMT) || 0)
    + (Number(row.SUS_MEAL_AMT) || 0)
    + (Number(row.SUS_TRNSP_AMT) || 0);
};

/* ── 도움말 섹션 데이터 ── */
const HELP_SECTIONS = [
  {
    title: '급여 정산 흐름',
    icon: '📋',
    items: [
      { label: '1. 계산', desc: '선택한 기간의 근태 데이터를 기반으로 급여를 자동 계산합니다.' },
      { label: '2. 보너스 수정', desc: '보너스 컬럼을 직접 편집하면 총지급액·실수령액이 자동 재계산됩니다.' },
      { label: '3. 확정', desc: '계산된 급여를 DB에 저장합니다. 확정 후에는 수정할 수 없습니다.' },
      { label: '4. 재정산', desc: '이미 확정된 급여를 해제하고 다시 계산할 수 있습니다.' },
    ],
  },
  {
    title: '지급 항목',
    icon: '💰',
    items: [
      { label: '기본급', desc: '급여구분(월/주/일/시)에 따라 계산', color: '#2563eb' },
      { label: '연장수당', desc: '1일 8시간 또는 주 40시간 초과 근무분 × 통상시급 × 1.5배 (근로기준법 제56조)', color: '#16a34a' },
      { label: '야간수당', desc: '22:00~06:00 근무분 × 통상시급 × 1.5배', color: '#16a34a' },
      { label: '휴일수당', desc: '휴무일 근무: 8h이내 1.5배, 8h초과 2배', color: '#16a34a' },
      { label: '주휴수당', desc: '1주 15시간 이상 근무 시 지급 — (주 근무시간/40) × 8h × 시급 (근로기준법 제55조)', color: '#16a34a' },
      { label: '연차수당', desc: '미사용 연차 × 1일 통상임금 (근로기준법 제60조)', color: '#16a34a' },
      { label: '보너스', desc: '수동 입력 (성과급, 인센티브 등)', color: '#8b5cf6' },
      { label: '식대·교통비', desc: '매장급여체계 설정 기준 자동 반영 (비과세)', color: '#6b7280' },
    ],
  },
  {
    title: '공제 항목',
    icon: '📊',
    items: [
      { label: '국민연금', desc: '과세급여 × 4.5% (근로자 부담분)', color: '#dc2626' },
      { label: '건강보험', desc: '과세급여 × 3.545%', color: '#dc2626' },
      { label: '장기요양보험', desc: '건강보험료 × 12.81%', color: '#dc2626' },
      { label: '고용보험', desc: '과세급여 × 0.9%', color: '#dc2626' },
      { label: '소득세', desc: '국세청 간이세액표 기준 (부양가족수에 따라 차등)', color: '#dc2626' },
      { label: '지방소득세', desc: '소득세 × 10%', color: '#dc2626' },
    ],
  },
  {
    title: '실수령액 계산',
    icon: '✅',
    items: [
      { label: '총지급액', desc: '기본급 + 연장수당 + 야간수당 + 휴일수당 + 주휴수당 + 연차수당 + 보너스 + 식대 + 교통비', color: '#16a34a' },
      { label: '공제합계', desc: '4대보험(국민연금+건강+장기요양+고용) + 소득세 + 지방소득세', color: '#dc2626' },
      { label: '실수령액', desc: '총지급액 - 공제합계', color: '#2563eb' },
    ],
  },
  {
    title: '월급제 시급 환산 (고용노동부 기준)',
    icon: '📐',
    items: [
      { label: '통상시급', desc: '월급 ÷ 209시간', color: '#2563eb' },
      { label: '209시간', desc: '(주40시간 + 주휴8시간) × 365일 ÷ 7일 ÷ 12개월', color: '#6b7280' },
      { label: '예시', desc: '월급 250만원 → 시급 = 2,500,000 ÷ 209 ≈ 11,962원', color: '#8b5cf6' },
    ],
  },
];

/* ── 도움말 모달 ── */
function HelpModal({ show, onClose }) {
  if (!show) return null;
  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.4)', zIndex: 10000,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }} onClick={onClose}>
      <div style={{
        background: '#fff', borderRadius: 12, width: 620, maxHeight: '85vh',
        overflow: 'auto', padding: '24px 28px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
      }} onClick={e => e.stopPropagation()}>
        {/* 헤더 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#111827' }}>
            급여 정산 도움말
          </div>
          <button type="button" onClick={onClose} style={{
            background: 'none', border: 'none', fontSize: 22, color: '#9ca3af',
            cursor: 'pointer', padding: '0 4px', lineHeight: 1,
          }}>&times;</button>
        </div>

        {/* 섹션 반복 */}
        {HELP_SECTIONS.map((sec, si) => (
          <div key={si} style={{
            background: '#f9fafb', borderRadius: 8, padding: '14px 16px',
            marginBottom: si < HELP_SECTIONS.length - 1 ? 12 : 0,
            border: '1px solid #f3f4f6',
          }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#1f2937', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>{sec.icon}</span> {sec.title}
            </div>
            {sec.items.map((item, ii) => (
              <div key={ii} style={{ display: 'flex', gap: 8, marginBottom: ii < sec.items.length - 1 ? 7 : 0, fontSize: 13, lineHeight: 1.5 }}>
                <span style={{
                  fontWeight: 600, color: item.color || '#374151', minWidth: 90, flexShrink: 0,
                }}>{item.label}</span>
                <span style={{ color: '#4b5563' }}>{item.desc}</span>
              </div>
            ))}
          </div>
        ))}

        {/* 하단 닫기 */}
        <div style={{ textAlign: 'center', marginTop: 18 }}>
          <button type="button" onClick={onClose} style={{
            height: 34, padding: '0 28px', fontSize: 13, fontWeight: 600,
            background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6,
            cursor: 'pointer',
          }}>닫기</button>
        </div>
      </div>
    </div>
  );
}


export default function SuserSalaryCret({ user, onClose }) {
  const { apiFetch } = useAbort();

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [dates, setDates] = useState(getDefaultDates());
  const [confirmed, setConfirmed] = useState(false);   // 확정 상태 여부
  const [suserId, setSuserId] = useState('');           // 직원 필터 (선택)

  const uidRef = useRef(0);
  const filteredRef = useRef([]);

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [showHelp, setShowHelp] = useState(false);

  /* ── filteredRef 항상 최신 유지 ── */
  useEffect(() => { filteredRef.current = data; }, [data]);

  /* ── 계산 (Calculate) ── */
  const doCalculate = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }

    setLoading(true);
    try {
      const result = await apiFetch('/api/suser-salary/calculate', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id,
        from_dt: dates.fromDate, to_dt: dates.toDate,
        suser_id: suserId || '',
      });
      if (!result) return;

      const rows = (result.rows || result || []).map(r => ({
        ...r,
        _uid: ++uidRef.current,
      }));
      setData(rows);
      setSearched(true);
      setConfirmed(result.confirmed === true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('계산 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, suserId, apiFetch, showMsg]);

  /* ── 셀 변경 (보너스 편집 → 재계산) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target) return;

    setData(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;

      const updated = { ...r, [key]: value, _dirty: true };

      // 보너스 변경 시 총지급액·실수령액 재계산
      if (key === 'SUS_COM_AMT') {
        const newSum = calcSumAmt(updated);
        updated.SUS_SUM_AMT = newSum;
        updated.SUS_NET_AMT = newSum - (Number(updated.SUS_DEDUCT_AMT) || 0);
      }

      return updated;
    }));
  }, []);

  /* ── 확정 (Confirm) ── */
  const doConfirm = useCallback(() => {
    if (data.length === 0) { showMsg('계산된 데이터가 없습니다.', 'warning'); return; }
    if (confirmed) { showMsg('이미 확정된 급여입니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dates.fromDate} ~ ${dates.toDate} 기간 급여를 확정하시겠습니까?\n확정 후에는 수정할 수 없습니다.`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const payload = {
            h_id: filters.h_id, s_id: filters.s_id,
            shop_id: filters.shop_id,
            sus_dt: dates.toDate,
            rows: data.map(r => {
              const { _uid, _dirty, ...rest } = r;
              return rest;
            }),
          };

          const result = await apiFetch('/api/suser-salary/confirm', null, {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          if (!result) return;

          showMsg(`급여 확정 완료: ${data.length}건`, 'success');
          setConfirmed(true);
          // dirty 플래그 제거
          setData(prev => prev.map(r => ({ ...r, _dirty: false })));
        } catch (e) {
          if (e.name !== 'AbortError') showMsg('확정 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, confirmed, dates, filters, apiFetch, showMsg]);

  /* ── 재정산 (Reopen) ── */
  const doReopen = useCallback(() => {
    if (!confirmed) { showMsg('확정된 급여가 아닙니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      type: 'warning',
      message: '확정된 급여를 해제하고 재정산하시겠습니까?\n기존 확정 데이터가 해제됩니다.',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const payload = {
            h_id: filters.h_id, s_id: filters.s_id,
            shop_id: filters.shop_id,
            sus_dt: dates.toDate,
            suser_id: suserId || '',
            sus_no: data[0]?.SUS_NO || '',
          };

          const result = await apiFetch('/api/suser-salary/reopen', null, {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          if (!result) return;

          showMsg('재정산 처리 완료. 다시 계산해주세요.', 'success');
          setConfirmed(false);
          setData([]);
          setSearched(false);
        } catch (e) {
          if (e.name !== 'AbortError') showMsg('재정산 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [confirmed, data, dates, filters, suserId, apiFetch, showMsg]);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'search': doCalculate(); break;
      case 'close': onClose?.(); break;
      default: break;
    }
  }, [doCalculate, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* 도구모음 (2줄 레이아웃) */}
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, close: true }}
          onButton={handleButton}
        >
          {/* 2열: 기간 + 직원 필터 + 계산/확정/재정산 버튼 */}
          <DateRangePicker
            fromDate={dates.fromDate} toDate={dates.toDate}
            onChange={setDates} label="정산기간"
          />

          <span className="filter-label">직원</span>
          <input type="text" value={suserId} onChange={e => setSuserId(e.target.value)}
            placeholder="직원ID (비우면 전체)"
            style={{ height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 6px', width: 130 }}
          />

          <button type="button" onClick={doCalculate}
            style={{
              height: 28, padding: '0 14px', fontSize: 12, fontWeight: 600,
              background: '#16a34a', color: '#fff', border: 'none', borderRadius: 4,
              cursor: 'pointer',
            }}>
            계산
          </button>

          <button type="button" onClick={doConfirm}
            disabled={data.length === 0 || confirmed}
            style={{
              height: 28, padding: '0 14px', fontSize: 12, fontWeight: 600,
              background: data.length > 0 && !confirmed ? '#2563eb' : '#9ca3af',
              color: '#fff', border: 'none', borderRadius: 4,
              cursor: data.length > 0 && !confirmed ? 'pointer' : 'not-allowed',
            }}>
            확정
          </button>

          {confirmed && (
            <button type="button" onClick={doReopen}
              style={{
                height: 28, padding: '0 14px', fontSize: 12, fontWeight: 600,
                background: '#dc2626', color: '#fff', border: 'none', borderRadius: 4,
                cursor: 'pointer',
              }}>
              재정산
            </button>
          )}

          {confirmed && (
            <span style={{ fontSize: 11, color: '#16a34a', fontWeight: 600, marginLeft: 4 }}>
              확정됨
            </span>
          )}
        </PageToolbar>
      </div>

      {/* 타이틀 + 도움말 버튼 */}
      <div style={{ padding: '6px 16px 0', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
                    paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 0 }}>
        <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827',
                     display: 'flex', alignItems: 'center', gap: 6 }}>
          급여 정산
          <button type="button" onClick={() => setShowHelp(true)} style={{
            height: 24, padding: '0 10px', fontSize: 11, fontWeight: 600,
            background: '#f3f4f6', color: '#4b5563', border: '1px solid #d1d5db',
            borderRadius: 4, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 3,
          }}>
            <span style={{ fontSize: 13 }}>?</span> 도움말
          </button>
          <span style={{ fontSize: 12, fontWeight: 400, color: '#9ca3af', marginLeft: 8, letterSpacing: 0 }}>
            Salary Settlement
          </span>
        </div>
        {searched && data.length > 0 && (
          <div style={{ fontSize: 11, color: '#6b7280' }}>
            {dates.fromDate} ~ {dates.toDate} | {data.length}명
            {confirmed ? ' | 확정 완료' : ' | 미확정'}
          </div>
        )}
      </div>

      {/* 그리드 영역 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          showFooter
          onCellChange={handleCellChange}
          excelName="급여정산"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '기간을 선택하고 계산 버튼을 눌러주세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
        onClose={() => setAlertMsg('')} />
      <HelpModal show={showHelp} onClose={() => setShowHelp(false)} />
    </div>
  );
}
