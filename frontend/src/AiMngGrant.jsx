/**
 * AiMngGrant - AI 관리 > 예외·한도 탭
 * AI 사용 허용은 기본적으로 매장별 "AI 기능 사용" 체크(인증 DB)로 정해진다. 여기는 예외만 둔다.
 *   허용 : 사업자번호가 없어 인증 DB 와 연결이 안 되는 매장 등을 직접 허용
 *   차단 : 체크돼 있어도 막기 (남용 등)
 *   한도 : 특정 매장·브랜드·본사만 월 한도를 바꾸기 (-1 = 무제한)
 * 브랜드·매장 칸의 * 는 "전체"다 (매장 코드 ALL 은 브랜드 공통 상품을 뜻하므로 따로 구분).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import { SingleDatePicker } from './DateRangePicker';
import { apiFetchRaw } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_ai_mng';
const fmtD = (v) => (v ? String(v).slice(0, 10) : '');
const COLS = [
  { key: 'grant_kd_nm', label: '구분', width: 60, align: 'center' },
  { key: 'feature_cd', label: '기능', width: 110 },
  { key: 'cc_id', label: '센터', width: 60, align: 'center' },
  { key: 'h_id', label: '본사', width: 70 },
  { key: 's_id', label: '브랜드', width: 70 },
  { key: 'shop_id', label: '매장', width: 70 },
  { key: 'limit_nm', label: '월 한도', width: 80, align: 'right' },
  { key: 'fm_dt', label: '시작', width: 90, format: fmtD },
  { key: 'to_dt', label: '끝', width: 90, format: fmtD },
  { key: 'memo', label: '메모', width: 220 },
  { key: 'mod_usrid', label: '수정', width: 70 },
];
// 로컬 날짜 (toISOString 은 UTC 라 한국 새벽에 하루 전 날짜가 나온다)
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymd(new Date());
const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const EMPTY = { grant_id: null, feature_cd: '*', cc_id: '', h_id: '', s_id: '*', shop_id: '*', grant_kd: 'ALLOW',
                monthly_limit: '', fm_dt: '', to_dt: '', memo: '' };

const Row = ({ label, children, hint }) => (
  <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 12 }}>
    <span style={{ width: 90, color: '#374151', flexShrink: 0 }}>{label}</span>
    {children}
    {hint && <span style={{ color: '#9ca3af', fontSize: 11 }}>{hint}</span>}
  </label>
);

export default function AiMngGrant({ onMsg, confirm, setLoading, refreshKey }) {
  const [rows, setRows] = useState([]);
  const [features, setFeatures] = useState([]);
  const [form, setForm] = useState(null);
  const [useTerm, setUseTerm] = useState(false);
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const load = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const opts = { signal: ctrl.signal };
      const [g, f] = await Promise.all([
        apiFetchRaw('/api/ai-mng/grant/list', null, opts),
        apiFetchRaw('/api/ai-mng/feature/list', null, opts),
      ]);
      setRows((g?.rows || []).map(r => ({
        ...r, grant_kd_nm: r.grant_kd === 'DENY' ? '차단' : '허용',
        limit_nm: r.monthly_limit == null ? '기본' : r.monthly_limit < 0 ? '무제한' : String(r.monthly_limit),
      })));
      setFeatures(f?.rows || []);
    } catch (e) {
      if (e.name !== 'AbortError') onMsg(`조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [onMsg, setLoading]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const edit = (r) => {
    setForm({ ...EMPTY, ...r, monthly_limit: r.monthly_limit ?? '', fm_dt: fmtD(r.fm_dt), to_dt: fmtD(r.to_dt) });
    setUseTerm(!!(r.fm_dt || r.to_dt));
  };

  const save = () => {
    if (!form.cc_id.trim() || !form.h_id.trim()) { onMsg('센터와 본사를 넣으세요.', 'warning'); return; }
    const body = { ...form, fm_dt: useTerm ? form.fm_dt || today() : '', to_dt: useTerm ? form.to_dt || '' : '' };
    confirm(`${form.grant_kd === 'DENY' ? '차단' : '허용'} 설정을 저장할까요?`, async () => {
      setLoading(true);
      try {
        await apiFetchRaw('/api/ai-mng/grant/save', null, { method: 'POST', body: JSON.stringify(body) });
        onMsg('저장했습니다. 바로 적용됩니다.', 'success');
        setForm(null);
        await load();
      } catch (e) { onMsg(`저장 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
    });
  };

  const del = () => confirm('이 예외를 지울까요?', async () => {
    setLoading(true);
    try {
      await apiFetchRaw('/api/ai-mng/grant/delete', null, { method: 'POST', body: JSON.stringify({ grant_id: form.grant_id }) });
      onMsg('지웠습니다.', 'success');
      setForm(null);
      await load();
    } catch (e) { onMsg(`삭제 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
  }, 'error');

  const up = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value.toUpperCase().trim() }));

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '6px 10px', display: 'flex', gap: 8, alignItems: 'center', borderBottom: '1px solid #eef0f3' }}>
          <button type="button" className="toolbar-btn new" onClick={() => { setForm({ ...EMPTY }); setUseTerm(false); }}>신규</button>
          <span style={{ fontSize: 11, color: '#9ca3af' }}>
            기본은 매장별 "AI 기능 사용" 체크(인증 사이트 · 매장 POS 설정 &gt; 도구)로 정해지고, 여기는 예외만 둡니다.
          </span>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <DataGrid menuId={MENU_ID} gridId="grant" columns={COLS} data={rows} showFooter={false}
                    onRowClick={edit} emptyMessage="등록된 예외가 없습니다." />
        </div>
      </div>

      {form && (
        <div style={{ width: 380, borderLeft: '1px solid #e5e7eb', padding: '10px 14px', overflow: 'auto' }}>
          <b style={{ fontSize: 13 }}>{form.grant_id ? '예외 고치기' : '예외 추가'}</b>
          <div style={{ marginTop: 10 }}>
            <Row label="구분">
              <select value={form.grant_kd} onChange={e => setForm(f => ({ ...f, grant_kd: e.target.value }))}
                      style={{ ...INPUT_STYLE, width: 120 }}>
                <option value="ALLOW">허용</option>
                <option value="DENY">차단</option>
              </select>
            </Row>
            <Row label="기능">
              <select value={form.feature_cd} onChange={e => setForm(f => ({ ...f, feature_cd: e.target.value }))}
                      style={{ ...INPUT_STYLE, width: 180 }}>
                <option value="*">모든 AI 기능</option>
                {features.map(f => <option key={f.feature_cd} value={f.feature_cd}>{f.feature_nm}</option>)}
              </select>
            </Row>
            <Row label="센터" hint="CC1 / CC2 / CCG / CCHM">
              <ClearableInput value={form.cc_id} onChange={up('cc_id')} onClear={() => setForm(f => ({ ...f, cc_id: '' }))}
                style={{ ...INPUT_STYLE, width: 90 }} />
            </Row>
            <Row label="본사">
              <ClearableInput value={form.h_id} onChange={up('h_id')} onClear={() => setForm(f => ({ ...f, h_id: '' }))}
                style={{ ...INPUT_STYLE, width: 90 }} />
            </Row>
            <Row label="브랜드" hint="* = 전체">
              <ClearableInput value={form.s_id} onChange={up('s_id')} onClear={() => setForm(f => ({ ...f, s_id: '*' }))}
                style={{ ...INPUT_STYLE, width: 90 }} />
            </Row>
            <Row label="매장" hint="* = 전체, ALL = 브랜드 공통">
              <ClearableInput value={form.shop_id} onChange={up('shop_id')} onClear={() => setForm(f => ({ ...f, shop_id: '*' }))}
                style={{ ...INPUT_STYLE, width: 90 }} />
            </Row>
            <Row label="월 한도" hint="비우면 기본, -1 = 무제한 · 금액 한도 기능은 원 단위">
              <input type="number" value={form.monthly_limit} style={{ ...INPUT_STYLE, width: 90 }}
                     onChange={e => setForm(f => ({ ...f, monthly_limit: e.target.value }))} />
            </Row>
            <Row label="기간 지정">
              <input type="checkbox" checked={useTerm} onChange={e => {
                setUseTerm(e.target.checked);
                if (e.target.checked && !form.fm_dt) setForm(f => ({ ...f, fm_dt: today(), to_dt: plusDays(30) }));
              }} />
            </Row>
            {useTerm && (
              <>
                <Row label="시작일"><SingleDatePicker value={form.fm_dt || today()} onChange={v => setForm(f => ({ ...f, fm_dt: v }))} /></Row>
                <Row label="끝일"><SingleDatePicker value={form.to_dt || plusDays(30)} onChange={v => setForm(f => ({ ...f, to_dt: v }))} /></Row>
              </>
            )}
            <Row label="메모">
              <ClearableInput value={form.memo || ''} onChange={e => setForm(f => ({ ...f, memo: e.target.value }))}
                onClear={() => setForm(f => ({ ...f, memo: '' }))} placeholder="예) 시범 매장, 남용으로 차단"
                className="placeholder-faint" style={{ ...INPUT_STYLE, width: 240 }} />
            </Row>
            <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
              <button type="button" className="toolbar-btn save" onClick={save}>저장</button>
              {form.grant_id && <button type="button" className="toolbar-btn delete" onClick={del}>삭제</button>}
              <button type="button" className="toolbar-btn close" onClick={() => setForm(null)}>닫기</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
