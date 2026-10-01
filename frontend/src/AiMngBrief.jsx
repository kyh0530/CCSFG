/**
 * AiMngBrief - AI 관리 > 브리핑 단락 탭 (AI 매출 브리핑 단락 마스터 보기·고치기)
 *
 * 단락 = 브리핑에 들어가는 이야기 한 토막 (예: 하루 매출, 한가한 시간대 제안). 웹서버 MariaDB ai_brief_section.
 *   · 고칠 수 있는 것 : 이름 · 사용 · 나가는 시점 · 업종 · 발동 조건 값 · 집계 파라미터 · 우선순위 · 표시 순서 ·
 *                      재발동 금지 일수 · 최소 영업 일수 · 말투 · 기본 문구 · 메모
 *   · 보기만          : 코드 · 분석/제안 · 대상 · 집계 함수 · 발동 종류 (코드와 짝이라 바꾸면 동작이 깨진다)
 * 저장하면 다음에 만드는 브리핑부터 바로 적용 (이미 만든 브리핑은 그대로).
 * 백엔드: /api/ai-mng/brief-section/list · save (CC 마스터만)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import { apiFetchRaw } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_ai_mng';
const TYPE_NM = { A: '분석', S: '제안' };
const TARGET_NM = { S: '매장', H: '본사', B: '공통' };
const NO_VALUE_TRIGGERS = ['DAILY', 'MONTH_FIRST'];
const fmtDt = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');

const COLS = [
  { key: 'section_nm', label: '단락', width: 140 },
  { key: 'type_nm', label: '종류', width: 46, align: 'center' },
  { key: 'target_nm', label: '대상', width: 46, align: 'center' },
  { key: 'biz_nm', label: '업종', width: 72, align: 'center' },
  { key: 'slot_nm', label: '나가는 시점', width: 200 },
  { key: 'trigger_nm', label: '발동', width: 64, align: 'center' },
  { key: 'trigger_value', label: '조건', width: 150 },
  { key: 'priority', label: '우선', width: 46, align: 'right' },
  { key: 'cooldown_nm', label: '재발동 금지', width: 76, align: 'right' },
  { key: 'use_nm', label: '사용', width: 60, align: 'center' },
  { key: 'section_cd', label: '코드', width: 140 },
];

const Row = ({ label, children, hint }) => (
  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 7, fontSize: 12 }}>
    <span style={{ width: 96, color: '#374151', flexShrink: 0, paddingTop: 5 }}>{label}</span>
    <span style={{ flex: 1, minWidth: 0 }}>
      {children}
      {hint && <div style={{ color: '#9ca3af', fontSize: 11, marginTop: 2, lineHeight: 1.4 }}>{hint}</div>}
    </span>
  </label>
);

const Info = ({ label, children }) => (
  <div style={{ display: 'flex', gap: 8, fontSize: 12, marginBottom: 3 }}>
    <span style={{ width: 96, color: '#9ca3af', flexShrink: 0 }}>{label}</span>
    <span style={{ color: '#374151' }}>{children}</span>
  </div>
);

export default function AiMngBrief({ onMsg, confirm, setLoading, refreshKey }) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ slots: [], biz_types: [], triggers: {} });
  const [flt, setFlt] = useState({ slot: '', type: '', target: '', use: '', kw: '' });
  const [form, setForm] = useState(null);
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const slotNm = useMemo(() => Object.fromEntries(meta.slots.map(s => [s.slot_cd, s.slot_nm])), [meta.slots]);
  const bizNm = useMemo(() => Object.fromEntries(meta.biz_types.map(b => [b.biz_type, b.biz_nm])), [meta.biz_types]);

  const load = useCallback(async (keepCd) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/ai-mng/brief-section/list', null, { signal: ctrl.signal });
      setRows(d?.rows || []);
      setMeta({ slots: d?.slots || [], biz_types: d?.biz_types || [], triggers: d?.triggers || {} });
      if (keepCd) {
        const r = (d?.rows || []).find(x => x.section_cd === keepCd);
        setForm(r ? { ...r } : null);
      }
    } catch (e) {
      if (e.name !== 'AbortError') onMsg(`조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [onMsg, setLoading]);

  useEffect(() => { load(); }, [load, refreshKey]);

  // 화면 표시용 이름 + 필터
  const view = useMemo(() => {
    const kw = flt.kw.trim().toLowerCase();
    return rows
      .filter(r => !flt.slot || (r.brief_slot || '').split(',').map(x => x.trim()).includes(flt.slot))
      .filter(r => !flt.type || r.section_type === flt.type)
      .filter(r => !flt.target || r.target_type === flt.target)
      .filter(r => !flt.use || (r.use_yn || 'Y') === flt.use)
      .filter(r => !kw || `${r.section_nm} ${r.section_cd}`.toLowerCase().includes(kw))
      .map(r => ({
        ...r,
        type_nm: TYPE_NM[r.section_type] || r.section_type,
        target_nm: TARGET_NM[r.target_type] || r.target_type,
        biz_nm: r.biz_type ? (bizNm[r.biz_type] || r.biz_type) : '전 업종',
        slot_nm: (r.brief_slot || '').split(',').map(x => slotNm[x.trim()] || x.trim()).filter(Boolean).join(' · '),
        trigger_nm: meta.triggers[r.trigger_type]?.nm || r.trigger_type,
        cooldown_nm: Number(r.cooldown_days) > 0 ? `${r.cooldown_days}일` : '',
        use_nm: (r.use_yn || 'Y') === 'Y' ? '사용' : '사용 안 함',
      }));
  }, [rows, flt, slotNm, bizNm, meta.triggers]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const formSlots = (form?.brief_slot || '').split(',').map(x => x.trim()).filter(Boolean);
  const toggleSlot = (cd) => {
    const next = formSlots.includes(cd) ? formSlots.filter(x => x !== cd) : [...formSlots, cd];
    set('brief_slot', meta.slots.map(s => s.slot_cd).filter(x => next.includes(x)).join(','));
  };

  const save = () => confirm(
    `단락 [${form.section_nm}]을 저장할까요?\n다음에 만드는 브리핑부터 바로 적용됩니다. (이미 만든 브리핑은 그대로)`
      + (form.use_yn === 'N' ? '\n⚠ 사용 안 함으로 두면 이 단락은 브리핑에서 빠집니다.' : ''),
    async () => {
      setLoading(true);
      try {
        const body = {};
        ['section_cd', 'section_nm', 'use_yn', 'brief_slot', 'biz_type', 'trigger_value', 'data_params', 'priority',
          'sort_ord', 'cooldown_days', 'min_hist_days', 'tone_hint', 'msg_template', 'memo'].forEach(k => { body[k] = form[k] ?? ''; });
        await apiFetchRaw('/api/ai-mng/brief-section/save', null, { method: 'POST', body: JSON.stringify(body) });
        onMsg('저장했습니다.', 'success');
        await load(form.section_cd);
      } catch (e) { onMsg(`단락 저장 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
    }, form?.use_yn === 'N' ? 'warning' : 'confirm');

  const trig = form ? meta.triggers[form.trigger_type] : null;
  const noValue = form && NO_VALUE_TRIGGERS.includes(form.trigger_type);
  const sel = (k, opts, w = 140) => (
    <select value={flt[k]} onChange={e => setFlt(f => ({ ...f, [k]: e.target.value }))} style={{ ...INPUT_STYLE, width: w }}>
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: '8px 14px', fontSize: 12, color: '#374151' }}>
      {/* 필터 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6, flexShrink: 0 }}>
        {sel('slot', [['', '모든 시점'], ...meta.slots.map(s => [s.slot_cd, s.slot_nm])], 110)}
        {sel('type', [['', '분석·제안'], ['A', '분석'], ['S', '제안']], 90)}
        {sel('target', [['', '모든 대상'], ['S', '매장'], ['H', '본사'], ['B', '공통']], 90)}
        {sel('use', [['', '사용 전체'], ['Y', '사용'], ['N', '사용 안 함']], 100)}
        <ClearableInput value={flt.kw} onChange={e => setFlt(f => ({ ...f, kw: e.target.value }))}
          onClear={() => setFlt(f => ({ ...f, kw: '' }))} placeholder="단락 이름·코드" className="placeholder-faint"
          style={{ ...INPUT_STYLE, width: 150 }} />
        <span style={{ color: '#6b7280' }}>{view.length}개 / 전체 {rows.length}개</span>
        <span style={{ color: '#9ca3af', marginLeft: 'auto' }}>
          줄을 누르면 오른쪽에서 고칩니다. 저장하면 다음 브리핑부터 바로 적용됩니다.
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          <DataGrid menuId={MENU_ID} gridId="brief_section" columns={COLS} data={view} showFooter={false}
                    cancelField="use_yn" onRowClick={(r) => setForm({ ...rows.find(x => x.section_cd === r.section_cd) })}
                    emptyMessage="단락이 없습니다. 공통 DB 에 브리핑 단락 스크립트를 먼저 실행하세요." />
        </div>

        {/* 고치기 */}
        <div style={{ width: 460, flexShrink: 0, overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 6,
                      padding: '10px 12px', background: '#fff' }}>
          {!form && (
            <div style={{ color: '#6b7280', lineHeight: 1.7 }}>
              <b style={{ color: '#111827' }}>브리핑 단락</b><br />
              브리핑은 단락 여러 개를 골라 이어 붙여 만듭니다. 시점마다 <b>분석</b>은 우선순위가 높은(숫자가 작은) 것부터,
              <b> 제안</b>은 업종 전용을 먼저 고르고, 조건이 맞고 데이터가 있는 단락만 나갑니다.<br /><br />
              · <b>나가는 시점</b>: 영업 시작·중간 보고·마감 보고·일일 보고 중 어디에 넣을지<br />
              · <b>발동 조건</b>: 이 조건일 때만 나감 (예: 매출이 몇 % 넘게 줄면)<br />
              · <b>재발동 금지</b>: 같은 제안을 며칠 동안 다시 하지 않음<br />
              · <b>기본 문구</b>: 제안 단락은 AI 가 전하는 제안, 분석 단락은 AI 를 못 쓸 때 쓰는 글<br /><br />
              왼쪽 표에서 단락을 누르세요.
            </div>
          )}
          {form && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <b style={{ fontSize: 14, color: '#111827' }}>{form.section_nm}</b>
                <span style={{ fontSize: 10, color: '#6b7280', background: '#f3f4f6', padding: '1px 6px', borderRadius: 8 }}>
                  {form.section_cd}
                </span>
              </div>
              <div style={{ background: '#f9fafb', borderRadius: 6, padding: '6px 8px', marginBottom: 10 }}>
                <Info label="종류 · 대상">{TYPE_NM[form.section_type]} 단락 · {TARGET_NM[form.target_type]}용</Info>
                <Info label="집계 함수">{form.data_query}</Info>
                <Info label="발동 종류">{trig?.nm || form.trigger_type}</Info>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>위 칸은 프로그램과 짝이라 여기서 바꾸지 않습니다.</div>
              </div>

              <Row label="단락 이름">
                <ClearableInput value={form.section_nm || ''} onChange={e => set('section_nm', e.target.value)}
                  onClear={() => set('section_nm', '')} style={{ ...INPUT_STYLE, width: 320 }} />
              </Row>
              <Row label="사용">
                <select value={form.use_yn || 'Y'} onChange={e => set('use_yn', e.target.value)} style={{ ...INPUT_STYLE, width: 120 }}>
                  <option value="Y">사용</option><option value="N">사용 안 함</option>
                </select>
              </Row>
              <Row label="나가는 시점" hint="여러 개 고를 수 있습니다">
                <span style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 4 }}>
                  {meta.slots.map(s => (
                    <label key={s.slot_cd} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }}>
                      <input type="checkbox" checked={formSlots.includes(s.slot_cd)} onChange={() => toggleSlot(s.slot_cd)} />
                      {s.slot_nm}
                    </label>
                  ))}
                </span>
              </Row>
              <Row label="업종" hint="업종을 정하면 그 업종을 고른 매장에만 나갑니다">
                <select value={form.biz_type || ''} onChange={e => set('biz_type', e.target.value)} style={{ ...INPUT_STYLE, width: 160 }}>
                  <option value="">전 업종</option>
                  {meta.biz_types.map(b => <option key={b.biz_type} value={b.biz_type}>{b.biz_nm}</option>)}
                </select>
              </Row>
              <Row label="발동 조건" hint={trig?.hint}>
                {noValue
                  ? <span style={{ display: 'inline-block', paddingTop: 5, color: '#6b7280' }}>조건 없음</span>
                  : <ClearableInput value={form.trigger_value || ''} onChange={e => set('trigger_value', e.target.value)}
                      onClear={() => set('trigger_value', '')} style={{ ...INPUT_STYLE, width: 320 }} />}
              </Row>
              <Row label="집계 파라미터" hint='비우면 기본값. JSON 형식 예) {"top_n": 3}'>
                <ClearableInput value={form.data_params || ''} onChange={e => set('data_params', e.target.value)}
                  onClear={() => set('data_params', '')} placeholder="기본값" className="placeholder-faint"
                  style={{ ...INPUT_STYLE, width: 320 }} />
              </Row>
              <Row label="우선순위" hint="숫자가 작을수록 먼저 고릅니다 · 표시 순서는 브리핑 안에서 말하는 순서">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="number" min={0} value={form.priority ?? ''} onChange={e => set('priority', e.target.value)}
                         style={{ ...INPUT_STYLE, width: 70 }} />
                  <span style={{ color: '#6b7280' }}>표시 순서</span>
                  <input type="number" min={0} value={form.sort_ord ?? ''} onChange={e => set('sort_ord', e.target.value)}
                         style={{ ...INPUT_STYLE, width: 70 }} />
                </span>
              </Row>
              <Row label="재발동 금지" hint="한 번 나간 뒤 이 일수 동안 다시 안 나감 (0 = 없음) · 영업 일수가 모자란 매장은 제외 (비교 데이터 부족)">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="number" min={0} value={form.cooldown_days ?? 0} onChange={e => set('cooldown_days', e.target.value)}
                         style={{ ...INPUT_STYLE, width: 70 }} /> 일
                  <span style={{ color: '#6b7280', marginLeft: 6 }}>최소 영업</span>
                  <input type="number" min={0} value={form.min_hist_days ?? 0} onChange={e => set('min_hist_days', e.target.value)}
                         style={{ ...INPUT_STYLE, width: 70 }} /> 일
                </span>
              </Row>
              <Row label="말투" hint="AI 가 이 단락을 말할 때의 느낌 (예: 격려하는 톤)">
                <ClearableInput value={form.tone_hint || ''} onChange={e => set('tone_hint', e.target.value)}
                  onClear={() => set('tone_hint', '')} placeholder="비우면 기본 말투" className="placeholder-faint"
                  style={{ ...INPUT_STYLE, width: 320 }} />
              </Row>
              <Row label="기본 문구"
                   hint={form.section_type === 'S'
                     ? 'AI 가 근거 다음에 전하는 제안입니다. {say} 같은 중괄호 변수는 그날 데이터로 바뀝니다.'
                     : 'AI 를 못 쓸 때(한도 소진 등) 이 글로 조립합니다. 비우면 단락 내용 그대로.'}>
                <textarea value={form.msg_template || ''} onChange={e => set('msg_template', e.target.value)} rows={3}
                          maxLength={500} className="placeholder-faint"
                          style={{ ...INPUT_STYLE, width: '100%', height: 'auto', padding: '4px 6px', resize: 'vertical',
                                   lineHeight: 1.5, boxSizing: 'border-box' }} />
              </Row>
              <Row label="메모">
                <ClearableInput value={form.memo || ''} onChange={e => set('memo', e.target.value)}
                  onClear={() => set('memo', '')} style={{ ...INPUT_STYLE, width: 320 }} />
              </Row>
              {form.mod_dt && (
                <div style={{ fontSize: 11, color: '#9ca3af', margin: '0 0 8px 104px' }}>
                  마지막 수정 {fmtDt(form.mod_dt)}{form.mod_usrid ? ` · ${form.mod_usrid}` : ''}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, marginLeft: 104 }}>
                <button type="button" className="toolbar-btn save" onClick={save}
                        disabled={!form.section_nm?.trim() || !formSlots.length}>저장</button>
                <button type="button" className="toolbar-btn close" onClick={() => setForm(null)}>닫기</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
