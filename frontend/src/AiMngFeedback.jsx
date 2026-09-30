/**
 * AiMngFeedback - AI 관리 > 수정 피드백 탭
 * 사장님이 AI 번역을 상품등록 화면에서 직접 고쳐 저장한 기록.
 *   · 고친 번역은 이미 그 브랜드 안에서는 자동 재사용된다 (브랜드 저장본)
 *   · [모든 매장 공용으로 올리기] → 관리자 검수본이 되어 모든 매장이 같은 메뉴명에 이 번역을 쓴다
 *   · [무시] → 목록에서만 치움 (그 브랜드 저장본은 그대로)
 * 자주 고쳐지는 유형은 프롬프트 탭에서 지시문을 고치는 근거가 된다 (프롬프트 버전별 수정률은 통계 탭).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import { apiFetchRaw } from './fetchUtils';
import { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_ai_mng';
const KD_LABEL = { NAME: '상품명', DESC: '상품설명', MINOR: '분류명' };
const LANG_LABEL = { en: '영어', zh: '중국어', ja: '일본어' };
const ST_LABEL = { NEW: '새로 들어옴', APPLIED: '공용으로 올림', IGNORED: '무시' };
const fmtDt = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');

const COLS = [
  { key: 'sel', label: '선택', width: 45, align: 'center', type: 'checkbox' },
  { key: 'fb_dt', label: '일시', width: 115, format: fmtDt },
  { key: 'kind_nm', label: '대상', width: 90 },
  { key: 'src_text', label: '원문', width: 160 },
  { key: 'ai_text', label: 'AI 번역', width: 180 },
  { key: 'user_text', label: '사장님 수정', width: 180 },
  { key: 'ver_nm', label: '프롬프트', width: 70, align: 'center' },
  { key: 'shop', label: '매장', width: 120 },
  { key: 'user_id', label: '수정자', width: 80 },
  { key: 'st_nm', label: '처리', width: 90 },
];

export default function AiMngFeedback({ onMsg, confirm, setLoading, refreshKey }) {
  const [reviewSt, setReviewSt] = useState('NEW');
  const [rows, setRows] = useState([]);
  const [searched, setSearched] = useState(false);
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const load = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/ai-mng/feedback/list', { review_st: reviewSt }, { signal: ctrl.signal });
      setRows((d?.rows || []).map(r => {
        const [kd, lang] = String(r.sub_key || '').split(':');
        return {
          ...r, sel: 'N',
          kind_nm: `${KD_LABEL[kd] || kd} ${LANG_LABEL[lang] || lang || ''}`.trim(),
          ver_nm: r.prompt_ver == null ? '' : r.prompt_ver === 0 ? '기본' : `v${r.prompt_ver}`,
          shop: [r.cc_id, r.h_id, r.s_id, r.shop_id].filter(Boolean).join('-'),
          st_nm: ST_LABEL[r.review_st] || r.review_st,
        };
      }));
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') onMsg(`조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [reviewSt, onMsg, setLoading]);

  useEffect(() => { load(); }, [reviewSt, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const onCellChange = useCallback((idx, key, value) => {
    if (key !== 'sel') return;
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, sel: value } : r)));
  }, []);

  const picked = rows.filter(r => r.sel === 'Y');

  const review = (action) => {
    if (!picked.length) { onMsg('처리할 항목을 선택하세요.', 'warning'); return; }
    const msg = action === 'apply'
      ? `${picked.length}건을 모든 매장 공용 번역으로 올릴까요?\n같은 메뉴명은 모든 매장에서 이 번역을 쓰게 됩니다.`
      : `${picked.length}건을 무시할까요?`;
    confirm(msg, async () => {
      setLoading(true);
      try {
        await apiFetchRaw('/api/ai-mng/feedback/review', null, {
          method: 'POST', body: JSON.stringify({ fb_ids: picked.map(r => r.fb_id), action }),
        });
        onMsg('처리했습니다.', 'success');
        await load();
      } catch (e) { onMsg(`처리 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
    });
  };

  const toggleAll = () => {
    const all = rows.length > 0 && rows.every(r => r.sel === 'Y');
    setRows(prev => prev.map(r => ({ ...r, sel: all ? 'N' : 'Y' })));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{ padding: '6px 10px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap',
                    borderBottom: '1px solid #eef0f3' }}>
        <select value={reviewSt} onChange={e => setReviewSt(e.target.value)} style={{ ...INPUT_STYLE, width: 130 }}>
          <option value="NEW">새로 들어옴</option>
          <option value="APPLIED">공용으로 올림</option>
          <option value="IGNORED">무시</option>
          <option value="">전체</option>
        </select>
        <button type="button" className="toolbar-btn search" onClick={toggleAll}>전체 선택/해제</button>
        <button type="button" className="toolbar-btn save" onClick={() => review('apply')}>모든 매장 공용으로 올리기</button>
        <button type="button" className="toolbar-btn delete" onClick={() => review('ignore')}>무시</button>
        <span style={{ fontSize: 11, color: '#9ca3af' }}>고친 번역은 이미 그 브랜드 안에서는 자동으로 다시 쓰입니다.</span>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <DataGrid
          menuId={MENU_ID} gridId="feedback" columns={COLS} data={rows} showFooter={false}
          onCellChange={onCellChange} excelName="AI번역_수정피드백"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>
    </div>
  );
}
