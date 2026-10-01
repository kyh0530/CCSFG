/**
 * AiMngBriefFeedback - AI 관리 > 피드백 > 매출 브리핑 평가
 * 사장님(본사 담당자)이 모바일에서 남긴 👍/👎 와 선택 메시지 (웹서버 MariaDB ai_brief_feedback, 사람마다 1행).
 *   · 줄을 누르면 오른쪽에 그 브리핑 문장 전체·들어간 단락·만든 방식 — 무엇을 듣고 그렇게 말했는지 보려고
 *   · [확인함] + 관리자 메모. 자주 나오는 지적은 프롬프트 탭·브리핑 단락 탭을 고치는 근거
 * 백엔드: /api/ai-mng/brief-feedback/list · review (CC 마스터만)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import DateRangePicker from './DateRangePicker';
import { apiFetchRaw } from './fetchUtils';
import { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_ai_mng';
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const fmtDt = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');
const FB_NM = { G: '👍 도움됐어요', B: '👎 별로예요' };
const GEN_NM = { A: 'AI 문장', T: '기본 문장(AI 검증 실패)', Q: '기본 문장(사용량 소진)', N: '내용 없음', F: '실패' };
const USR_NM = { S: '매장', U: '매장', H: '본사', A: '관리자' };

const COLS = [
  { key: 'sel', label: '선택', width: 45, align: 'center', type: 'checkbox' },
  { key: 'fb_dt', label: '일시', width: 115, format: fmtDt },
  { key: 'fb_nm', label: '평가', width: 95 },
  { key: 'msg', label: '메시지', width: 300 },
  { key: 'target_nm', label: '매장', width: 130 },
  { key: 'brief_nm', label: '브리핑', width: 130 },
  { key: 'usr_nm', label: '작성자', width: 100 },
  { key: 'review_nm', label: '확인', width: 60, align: 'center' },
  { key: 'review_memo', label: '관리자 메모', width: 200 },
];

const Line = ({ label, children }) => (
  <div style={{ display: 'flex', gap: 8, fontSize: 12, marginBottom: 4 }}>
    <span style={{ width: 70, color: '#9ca3af', flexShrink: 0 }}>{label}</span>
    <span style={{ color: '#374151', minWidth: 0 }}>{children}</span>
  </div>
);

export default function AiMngBriefFeedback({ onMsg, confirm, setLoading, refreshKey }) {
  const [dates, setDates] = useState({ fromDate: daysAgo(29), toDate: ymd(new Date()) });
  const [flt, setFlt] = useState({ st: '', msgOnly: true, newOnly: true });
  const [rows, setRows] = useState([]);
  const [searched, setSearched] = useState(false);
  const [sel, setSel] = useState(null);
  const [memo, setMemo] = useState('');
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const load = useCallback(async (keepId) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/ai-mng/brief-feedback/list', {
        fm: dates.fromDate, to: dates.toDate, feedback_st: flt.st,
        msg_only: flt.msgOnly ? 'Y' : 'N', new_only: flt.newOnly ? 'Y' : 'N',
      }, { signal: ctrl.signal });
      const list = (d?.rows || []).map(r => ({
        ...r, sel: 'N',
        fb_nm: FB_NM[r.feedback_st] || r.feedback_st,
        brief_nm: `${String(r.brief_date || '').slice(5).replace('-', '/')} ${r.slot_nm || ''}`.trim(),
        usr_nm: `${r.usrid}${USR_NM[r.usr_kd] ? ` (${USR_NM[r.usr_kd]})` : ''}`,
        review_nm: r.review_st === 'Y' ? '확인함' : '새로',
      }));
      setRows(list);
      setSearched(true);
      const keep = keepId ? list.find(r => r.fb_id === keepId) : null;
      setSel(keep || null);
      setMemo(keep?.review_memo || '');
    } catch (e) {
      if (e.name !== 'AbortError') onMsg(`조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [dates, flt, onMsg, setLoading]);

  useEffect(() => { load(); }, [dates, flt, refreshKey]);  // eslint-disable-line react-hooks/exhaustive-deps

  const onCellChange = useCallback((idx, key, value) => {
    if (key !== 'sel') return;
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, sel: value } : r)));
  }, []);

  const picked = rows.filter(r => r.sel === 'Y');
  const toggleAll = () => {
    const all = rows.length > 0 && rows.every(r => r.sel === 'Y');
    setRows(prev => prev.map(r => ({ ...r, sel: all ? 'N' : 'Y' })));
  };

  const review = async (ids, st, withMemo) => {
    setLoading(true);
    try {
      await apiFetchRaw('/api/ai-mng/brief-feedback/review', null, {
        method: 'POST', body: JSON.stringify({ fb_ids: ids, review_st: st, ...(withMemo ? { memo } : {}) }),
      });
      onMsg('처리했습니다.', 'success');
      await load(sel?.fb_id);
    } catch (e) { onMsg(`처리 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
  };

  const reviewPicked = () => {
    if (!picked.length) { onMsg('확인할 항목을 선택하세요.', 'warning'); return; }
    confirm(`${picked.length}건을 확인함으로 바꿀까요?`, () => review(picked.map(r => r.fb_id), 'Y', false));
  };

  const cnt = { g: rows.filter(r => r.feedback_st === 'G').length, b: rows.filter(r => r.feedback_st === 'B').length,
                m: rows.filter(r => r.msg).length };
  const chk = (k, label) => (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, whiteSpace: 'nowrap' }}>
      <input type="checkbox" checked={flt[k]} onChange={e => setFlt(f => ({ ...f, [k]: e.target.checked }))} />{label}
    </label>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{ padding: '6px 10px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap',
                    borderBottom: '1px solid #eef0f3' }}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="평가일" />
        <select value={flt.st} onChange={e => setFlt(f => ({ ...f, st: e.target.value }))} style={{ ...INPUT_STYLE, width: 110 }}>
          <option value="">평가 전체</option>
          <option value="B">👎 별로예요</option>
          <option value="G">👍 도움됐어요</option>
        </select>
        {chk('msgOnly', '메시지 있는 것만')}
        {chk('newOnly', '확인 안 한 것만')}
        <button type="button" className="toolbar-btn search" onClick={toggleAll}>전체 선택/해제</button>
        <button type="button" className="toolbar-btn save" onClick={reviewPicked}>선택 확인함</button>
        <span style={{ fontSize: 11, color: '#6b7280' }}>
          {rows.length}건 · 👍 {cnt.g} · 👎 {cnt.b} · 메시지 {cnt.m}
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 10, padding: '6px 10px' }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          <DataGrid
            menuId={MENU_ID} gridId="brief_feedback" columns={COLS} data={rows} showFooter={false}
            onCellChange={onCellChange} excelName="AI매출브리핑_평가"
            onRowClick={(r) => { setSel(r); setMemo(r.review_memo || ''); }}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        </div>

        <div style={{ width: 420, flexShrink: 0, overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 6,
                      padding: '10px 12px', background: '#fff' }}>
          {!sel ? (
            <div style={{ color: '#6b7280', fontSize: 12, lineHeight: 1.7 }}>
              <b style={{ color: '#111827' }}>매출 브리핑 평가</b><br />
              모바일 브리핑에서 남긴 👍/👎 와 메시지입니다. 줄을 누르면 그 브리핑 문장과 들어간 단락이 함께 보여,
              무엇을 듣고 그렇게 말했는지 알 수 있습니다.<br /><br />
              자주 나오는 지적은 <b>프롬프트</b> 탭(말투·길이)이나 <b>브리핑 단락</b> 탭(조건·문구·우선순위)을 고치는 근거로 쓰세요.
            </div>
          ) : (
            <>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#111827', marginBottom: 8 }}>
                {sel.fb_nm} <span style={{ fontSize: 11, fontWeight: 400, color: '#9ca3af' }}>{fmtDt(sel.fb_dt)}</span>
              </div>
              {sel.msg ? (
                <div style={{ background: sel.feedback_st === 'B' ? '#fef2f2' : '#ecfdf5', borderRadius: 6,
                              padding: '8px 10px', fontSize: 13, lineHeight: 1.6, marginBottom: 10, whiteSpace: 'pre-wrap' }}>
                  {sel.msg}
                </div>
              ) : <div style={{ fontSize: 12, color: '#9ca3af', marginBottom: 10 }}>메시지 없이 평가만 남겼습니다.</div>}
              <Line label="매장">{sel.target_nm || '-'} <span style={{ color: '#9ca3af' }}>({[sel.cc_id, sel.h_id, sel.s_id, sel.shop_id].join('-')})</span></Line>
              <Line label="브리핑">{sel.brief_date} {sel.slot_nm}</Line>
              <Line label="작성자">{sel.usr_nm}</Line>
              <Line label="만든 방식">{GEN_NM[sel.gen_st] || sel.gen_st || '-'}{sel.model_id ? ` · ${sel.model_id}` : ''}
                {sel.prompt_ver != null ? ` · 프롬프트 ${sel.prompt_ver === 0 ? '기본' : `v${sel.prompt_ver}`}` : ''}</Line>
              <Line label="단락">
                <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 4 }}>
                  {(sel.section_nms || []).map(n => (
                    <span key={n} style={{ background: '#f3f4f6', borderRadius: 8, padding: '1px 7px', fontSize: 11 }}>{n}</span>
                  ))}
                </span>
              </Line>
              <div style={{ fontSize: 12, color: '#9ca3af', margin: '10px 0 4px' }}>들려준 문장</div>
              <div style={{ background: '#f9fafb', borderRadius: 6, padding: '8px 10px', fontSize: 12.5, lineHeight: 1.7,
                            color: '#374151', whiteSpace: 'pre-wrap' }}>
                {sel.brief_text || '(문장 없음)'}
              </div>
              <div style={{ fontSize: 12, color: '#9ca3af', margin: '12px 0 4px' }}>관리자 메모</div>
              <textarea value={memo} onChange={e => setMemo(e.target.value)} rows={3} maxLength={500}
                        placeholder="예) 객단가 문장이 길다는 지적 — 프롬프트 v2 에서 줄임" className="placeholder-faint"
                        style={{ ...INPUT_STYLE, width: '100%', height: 'auto', padding: '4px 6px', lineHeight: 1.5,
                                 resize: 'vertical', boxSizing: 'border-box' }} />
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button type="button" className="toolbar-btn save" onClick={() => review([sel.fb_id], 'Y', true)}>확인함 · 메모 저장</button>
                {sel.review_st === 'Y' && (
                  <button type="button" className="toolbar-btn search" onClick={() => review([sel.fb_id], 'N', true)}>다시 새로</button>
                )}
                {sel.review_dt && (
                  <span style={{ fontSize: 11, color: '#9ca3af', alignSelf: 'center' }}>
                    {sel.review_usrid} · {fmtDt(sel.review_dt)}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
