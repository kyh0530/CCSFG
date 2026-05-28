/**
 * BarcodeRuleEditor – 상품 바코드 자동생성 규칙 관리 (ID_ENV / IDE_NO=1)
 *
 * 규칙 포맷: [시작값] + [순번(바코드 자릿수)] + [난수]
 *   ex) 시작값=38, 바코드 자릿수=6, 난수=3 → 38 + 000001 + 234 = 11자리
 *
 * 이 화면은 규칙 저장만 담당. 실제 상품 등록 시 적용은 별도 구현.
 * Row가 없으면 WebCC 기본값(38 / 6 / 3) 사용.
 *
 * Props:
 *   - h_id, s_id, b_id, shop_id : 저장 스코프 (필수 h_id/s_id/shop_id)
 */
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import JsBarcode from 'jsbarcode';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import Toast from './Toast';

const DEFAULT_RULE = {
  start_value: 38,
  barcode_length: 6,
  random_length: 3,
  year_format: '',
  memo: '',
};

/* ── 생산연도 포맷 옵션 ── */
const YEAR_FORMAT_OPTIONS = [
  { value: '',          label: '사용 안함' },
  { value: 'YYYYMMDD',  label: 'YYYYMMDD (8자)' },
  { value: 'YYMMDD',    label: 'YYMMDD (6자)' },
  { value: 'YMMDD',     label: 'YMMDD (5자)' },
  { value: 'YDDMM',     label: 'YDDMM (5자)' },
  { value: 'YYYYMM',    label: 'YYYYMM (6자)' },
  { value: 'YYMM',      label: 'YYMM (4자)' },
  { value: 'YYYY',      label: 'YYYY (4자)' },
  { value: 'YY',        label: 'YY (2자)' },
  { value: 'MMDD',      label: 'MMDD (4자)' },
];

const pad = (n, len) => String(n).padStart(len, '0');
const randomDigits = (len) => {
  if (!len || len <= 0) return '';
  let s = '';
  for (let i = 0; i < len; i += 1) s += Math.floor(Math.random() * 10);
  return s;
};

/** 포맷 토큰(YYYY/YY/Y/MM/DD) 치환 — 긴 토큰 우선 */
const renderYearFormat = (fmt, d = new Date()) => {
  if (!fmt) return '';
  const YYYY = String(d.getFullYear());
  const YY   = YYYY.slice(-2);
  const Y    = YYYY.slice(-1);
  const MM   = String(d.getMonth() + 1).padStart(2, '0');
  const DD   = String(d.getDate()).padStart(2, '0');
  // 긴 토큰부터 치환 (Y보다 YY가 먼저, YY보다 YYYY가 먼저)
  return fmt
    .replace(/YYYY/g, YYYY)
    .replace(/YY/g, YY)
    .replace(/Y/g, Y)
    .replace(/MM/g, MM)
    .replace(/DD/g, DD);
};

/** 토큰 치환 후 길이 (숫자만 남을 때의 자릿수) */
const yearFormatLength = (fmt) => renderYearFormat(fmt).length;

const buildExample = (rule) => {
  if (!rule) return '';
  const start = String(rule.start_value ?? '');
  const year = renderYearFormat(rule.year_format || '');
  const serial = pad(1, rule.barcode_length || 0);
  const rand = randomDigits(rule.random_length || 0);
  return `${start}${year}${serial}${rand}`;
};

const BarcodeRuleEditor = ({ h_id, s_id, b_id, shop_id }) => {
  const [rule, setRule] = useState({ ...DEFAULT_RULE });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [existed, setExisted] = useState(false);

  const [alertState, setAlertState] = useState({ msg: '', type: 'info' });
  const [toast, setToast] = useState(null);
  const showAlert = (msg, type = 'info') => setAlertState({ msg, type });

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  // 바코드 SVG 렌더
  const barcodeRef = useRef(null);

  // 규칙 로드
  useEffect(() => {
    if (!h_id || !s_id || !shop_id) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    (async () => {
      try {
        const d = await apiFetchRaw('/api/barcode-rule/get',
          { h_id, s_id, shop_id }, { signal: ctrl.signal });
        if (d) {
          setRule({
            start_value:    Number(d.IDE_FM_AMT ?? d.ide_fm_amt ?? DEFAULT_RULE.start_value),
            barcode_length: Number(d.IDE_TO_AMT ?? d.ide_to_amt ?? DEFAULT_RULE.barcode_length),
            random_length:  Number(d.IDE_CP     ?? d.ide_cp     ?? DEFAULT_RULE.random_length),
            year_format:    String(d.IDE_AVB_ID ?? d.ide_avb_id ?? '').toUpperCase(),
            memo:           d.MEMO ?? d.memo ?? '',
          });
          setExisted(true);
        } else {
          setRule({ ...DEFAULT_RULE });
          setExisted(false);
        }
      } catch (e) {
        if (e.name === 'AbortError') return;
        showAlert('규칙 조회 오류: ' + e.message, 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [h_id, s_id, shop_id]);

  const update = (key, val) => setRule(prev => ({ ...prev, [key]: val }));

  const example = useMemo(() => buildExample(rule), [rule]);

  // 미리보기 바코드 렌더 (가변 길이라 CODE128 사용)
  useEffect(() => {
    const el = barcodeRef.current;
    if (!el) return;
    // 기존 내용 제거
    while (el.firstChild) el.firstChild.remove();
    if (!example) return;
    try {
      JsBarcode(el, example, {
        format: 'CODE128',
        width: 1.6,
        height: 48,
        displayValue: true,
        fontSize: 12,
        margin: 4,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch { /* 렌더 실패 시 비움 */ }
  }, [example]);
  const totalLen = useMemo(() => {
    const s = String(rule.start_value ?? '').length;
    const y = yearFormatLength(rule.year_format || '');
    return s + y + (rule.barcode_length || 0) + (rule.random_length || 0);
  }, [rule]);

  const handleSave = useCallback(async () => {
    if (!h_id || !s_id || !shop_id) { showAlert('브랜드·매장을 선택하세요.', 'warning'); return; }

    const sv = Math.floor(Number(rule.start_value) || 0);
    const bl = Math.floor(Number(rule.barcode_length) || 0);
    const rl = Math.floor(Number(rule.random_length) || 0);

    if (sv < 0 || sv > 32767) { showAlert('시작값은 0 ~ 32767 사이여야 합니다.', 'warning'); return; }
    if (bl < 5 || bl > 10)    { showAlert('바코드 자릿수는 5 ~ 10 사이여야 합니다.', 'warning'); return; }
    if (rl < 0 || rl > 6)     { showAlert('난수 자릿수는 0 ~ 6 사이여야 합니다.', 'warning'); return; }

    setSaving(true);
    try {
      const saved = await apiFetchRaw('/api/barcode-rule/save', null, {
        method: 'POST',
        body: JSON.stringify({
          h_id, s_id, b_id: b_id || '', shop_id,
          start_value: sv,
          barcode_length: bl,
          random_length: rl,
          year_format: (rule.year_format || '').toUpperCase(),
          memo: rule.memo || '',
        }),
      });
      if (saved) {
        setRule({
          start_value:    Number(saved.IDE_FM_AMT ?? saved.ide_fm_amt ?? sv),
          barcode_length: Number(saved.IDE_TO_AMT ?? saved.ide_to_amt ?? bl),
          random_length:  Number(saved.IDE_CP     ?? saved.ide_cp     ?? rl),
          year_format:    String(saved.IDE_AVB_ID ?? saved.ide_avb_id ?? rule.year_format ?? '').toUpperCase(),
          memo:           saved.MEMO ?? saved.memo ?? rule.memo ?? '',
        });
        setExisted(true);
      }
      setToast({ msg: '저장되었습니다.', type: 'success' });
    } catch (e) {
      showAlert('저장 오류: ' + e.message, 'error');
    } finally {
      setSaving(false);
    }
  }, [rule, h_id, s_id, b_id, shop_id]);

  if (!h_id || !s_id || !shop_id) {
    return (
      <div style={{ padding: 40, color: '#6b7280', fontSize: 13, textAlign: 'center' }}>
        상단 툴바에서 브랜드·매장을 먼저 선택하세요.
      </div>
    );
  }

  const scopeLabel = shop_id === 'ALL' ? '브랜드 공통' : `매장 ${shop_id}`;

  return (
    <div style={{
      flex: 1, minHeight: 0, overflow: 'auto',
      background: '#f3f4f6', padding: 16,
    }}>
      <div style={{
        maxWidth: 720, margin: '0 auto',
        background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
        padding: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>🏷️ 상품 바코드 자동생성 규칙</span>
          <span style={{ fontSize: 11, color: '#9ca3af' }}>{scopeLabel}</span>
          <div style={{ flex: 1 }} />
          <span style={{
            fontSize: 11, fontWeight: 600,
            padding: '3px 8px', borderRadius: 10,
            background: existed ? '#dcfce7' : '#fef3c7',
            color: existed ? '#166534' : '#92400e',
          }}>
            {existed ? '저장된 규칙' : '미저장 (기본값 사용 중)'}
          </span>
        </div>

        {/* 큰 안내 배너 */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 14,
          padding: '16px 20px',
          background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
          border: '2px solid #f59e0b',
          borderRadius: 10,
          marginBottom: 18,
          boxShadow: '0 2px 8px rgba(245, 158, 11, 0.15)',
        }}>
          <div style={{ fontSize: 32, lineHeight: 1 }}>📢</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#78350f', marginBottom: 4 }}>
              이 기능을 사용하지 않아도 바코드는 자동 생성됩니다.
            </div>
            <div style={{ fontSize: 13, color: '#92400e', lineHeight: 1.5 }}>
              커스텀 바코드 체계가 필요한 경우에만 이 화면에서 규칙을 수정하세요.
              저장된 규칙이 없으면 WebCC 기본값(시작값 38 · 순번 6자리 · 난수 3자리)이 적용됩니다.
            </div>
          </div>
        </div>

        <div style={{
          background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 6,
          padding: '10px 12px', fontSize: 12, color: '#1e3a8a', marginBottom: 16,
          lineHeight: 1.6,
        }}>
          <b>※ 바코드 자동생성 구조</b><br />
          [시작값] + [생산연도(선택)] + [순번(바코드 자릿수)] + [난수] &nbsp;=&nbsp; 총 <b>{totalLen}자리</b><br />
          규칙을 저장하지 않으면 WebCC 기본값(38 / 6 / 3 / 생산연도 사용안함)이 사용됩니다.
        </div>

        {loading && (
          <div style={{ fontSize: 12, color: '#9ca3af', padding: 10 }}>불러오는 중…</div>
        )}

        {/* 입력 폼 */}
        <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: '12px 14px', alignItems: 'center' }}>
          <label style={lblStyle}>자동생성 시작값</label>
          <div>
            <input
              type="number" min={0} max={32767}
              value={rule.start_value}
              onChange={(e) => update('start_value', Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              className="no-spin"
              style={{ ...inpStyle, width: 120, textAlign: 'center' }}
            />
            <span style={hintStyle}>&nbsp; 숫자, 0 ~ 32767 (보통 2자리)</span>
          </div>

          <label style={lblStyle}>생산연도</label>
          <div>
            <select
              value={rule.year_format || ''}
              onChange={(e) => update('year_format', e.target.value)}
              style={{ ...inpStyle, width: 180 }}
            >
              {YEAR_FORMAT_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <span style={hintStyle}>
              &nbsp; 기본값 사용안함. 선택 시 오늘 날짜 기준으로 포함
              {rule.year_format ? ` (현재: ${renderYearFormat(rule.year_format)})` : ''}
            </span>
          </div>

          <label style={lblStyle}>바코드 자릿수</label>
          <div>
            <select
              value={rule.barcode_length}
              onChange={(e) => update('barcode_length', Number(e.target.value))}
              style={{ ...inpStyle, width: 120 }}
            >
              {[5, 6, 7, 8, 9, 10].map(n => (
                <option key={n} value={n}>{n}자리</option>
              ))}
            </select>
            <span style={hintStyle}>&nbsp; 자동증가 자릿수</span>
          </div>

          <label style={lblStyle}>난수 자릿수</label>
          <div>
            <select
              value={rule.random_length}
              onChange={(e) => update('random_length', Number(e.target.value))}
              style={{ ...inpStyle, width: 120 }}
            >
              {[0, 1, 2, 3, 4, 5, 6].map(n => (
                <option key={n} value={n}>{n}자리</option>
              ))}
            </select>
            <span style={hintStyle}>&nbsp; 0이면 난수 미사용</span>
          </div>

          <label style={lblStyle}>메모</label>
          <div>
            <textarea
              value={rule.memo || ''}
              onChange={(e) => update('memo', e.target.value)}
              rows={2}
              style={{ ...inpStyle, width: '100%', maxWidth: 480, resize: 'vertical', minHeight: 44 }}
              placeholder="규칙 메모 (선택)" className="placeholder-faint"
            />
          </div>
        </div>

        {/* 미리보기 */}
        <div style={{
          marginTop: 20, padding: 14,
          background: '#fafafa', border: '1px dashed #d1d5db', borderRadius: 8,
          display: 'flex', alignItems: 'center', gap: 20,
        }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <div style={{ fontSize: 12, color: '#6b7280' }}>미리보기 (예시)</div>
              <span style={{
                fontSize: 11, fontWeight: 700,
                padding: '2px 8px', borderRadius: 10,
                background: '#1e40af', color: '#fff',
                letterSpacing: 0.2,
              }}>
                총 {totalLen}자리
              </span>
            </div>
            <div style={{
              fontFamily: "'Consolas', 'Menlo', monospace",
              fontSize: 22, fontWeight: 700,
              color: '#111', letterSpacing: 1,
              wordBreak: 'break-all',
            }}>
              {example || '—'}
            </div>
            <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>
              시작값 {String(rule.start_value ?? '').length}자
              {rule.year_format ? ` + 생산연도 ${yearFormatLength(rule.year_format)}자(${rule.year_format})` : ''}
              {' '}+ 순번 {rule.barcode_length}자 + 난수 {rule.random_length}자
              &nbsp;=&nbsp; <b style={{ color: '#1e3a8a' }}>{totalLen}자리</b>
            </div>
          </div>
          <div style={{
            background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6,
            padding: '8px 10px', flexShrink: 0,
          }}>
            <svg ref={barcodeRef} style={{ display: 'block', maxWidth: 280 }} />
          </div>
        </div>

        {/* 저장 */}
        <div style={{ display: 'flex', gap: 8, marginTop: 20, justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            style={{
              padding: '9px 22px', fontSize: 13, fontWeight: 700,
              background: '#2563eb', color: '#fff', border: 'none',
              borderRadius: 6,
              cursor: (saving || loading) ? 'not-allowed' : 'pointer',
              opacity: (saving || loading) ? 0.6 : 1,
            }}
          >
            {saving ? '저장 중…' : '💾 저장'}
          </button>
        </div>
      </div>

      <AlertDialog
        show={!!alertState.msg} message={alertState.msg} type={alertState.type}
        onClose={() => setAlertState({ msg: '', type: 'info' })}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
};

const lblStyle = { fontSize: 12, fontWeight: 600, color: '#374151' };
const inpStyle = {
  height: 28, padding: '0 8px', fontSize: 12,
  border: '1px solid #d1d5db', borderRadius: 4,
};
const hintStyle = { fontSize: 11, color: '#9ca3af' };

export default BarcodeRuleEditor;
