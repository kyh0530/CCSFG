/**
 * CategorySelectDialog – 상품 분류(대/중/소) 선택 팝업
 *
 * 동작:
 *   · 열리면 대/중/소 **전체 목록**을 한 번에 로드
 *   · 대분류 클릭 → 그 대분류의 중분류만 / 해당 중분류들의 소분류만 남음
 *   · 중분류 클릭 → 그 중분류의 소분류만 남음
 *   · 이미 선택된 행을 **더블클릭**하면 선택 취소 (해당 단계 + 하위 필터 해제)
 *   · [확인] → 가장 깊은 선택 레벨로 onSelect 호출
 *   · [선택 해제] → 선택 완전 해제 (상위로 onClear)
 *
 * Props:
 *   - show
 *   - h_id, s_id, shop_id
 *   - onSelect : ({ level, gdh_id, gdh_nm, gdmj_id, gdmj_nm, gdmr_id, gdmr_nm }) => void
 *   - onClose
 *   - onClear
 */
import { useState, useEffect, useMemo, useRef } from 'react';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

const colStyle = {
  flex: 1, minWidth: 0,
  display: 'flex', flexDirection: 'column',
  border: '1px solid #d1d5db', borderRadius: 6,
  background: '#fff', overflow: 'hidden',
};
const headerStyle = {
  padding: '6px 10px', fontSize: 12, fontWeight: 700,
  background: '#f3f4f6', borderBottom: '1px solid #e5e7eb', color: '#374151',
};
const listStyle = { flex: 1, minHeight: 0, overflowY: 'auto' };
const rowBase = {
  padding: '5px 10px', fontSize: 12, cursor: 'pointer',
  borderBottom: '1px solid #f3f4f6',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  userSelect: 'none',
};
const rowSelected = { background: '#dbeafe', color: '#1d4ed8', fontWeight: 700 };
const emptyStyle = { padding: '14px 10px', fontSize: 11, color: '#9ca3af', textAlign: 'center' };

const CategorySelectDialog = ({ show, h_id, s_id, shop_id, onSelect, onClose, onClear }) => {
  // 전체 목록
  const [gdhAll,  setGdhAll]  = useState([]);
  const [gdmjAll, setGdmjAll] = useState([]);
  const [gdmrAll, setGdmrAll] = useState([]);

  // 선택
  const [selGdh,  setSelGdh]  = useState(null);    // { gdh_id, gdh_nm }
  const [selGdmj, setSelGdmj] = useState(null);    // { gdmj_id, gdmj_nm, gdh_id }
  const [selGdmr, setSelGdmr] = useState(null);    // { gdmr_id, gdmr_nm, gdmj_id }

  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  // ── 열릴 때 전체 목록 로드 + 선택 초기화 ──
  useEffect(() => {
    if (!show) return;
    setSelGdh(null); setSelGdmj(null); setSelGdmr(null);

    if (!h_id || !s_id) {
      setGdhAll([]); setGdmjAll([]); setGdmrAll([]);
      return;
    }
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    const params = { h_id, s_id, shop_id: shop_id || 'ALL' };

    setLoading(true);
    (async () => {
      try {
        const [gdh, gdmj, gdmr] = await Promise.all([
          apiFetchRaw('/api/goods-cret/gdh',  params, opts),
          apiFetchRaw('/api/goods-cret/gdmj', params, opts),
          apiFetchRaw('/api/goods-cret/gdmr', params, opts),
        ]);
        setGdhAll(gdh || []);
        setGdmjAll(gdmj || []);
        setGdmrAll(gdmr || []);
      } catch (e) {
        if (e.name === 'AbortError') return;
        setAlertMsg('분류 조회 오류: ' + e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [show, h_id, s_id, shop_id]);

  // ── 필터링된 표시 목록 ──
  const gdmjList = useMemo(() => {
    if (!selGdh) return gdmjAll;
    return gdmjAll.filter(m => m.gdh_id === selGdh.gdh_id);
  }, [gdmjAll, selGdh]);

  const gdmrList = useMemo(() => {
    if (selGdmj) {
      return gdmrAll.filter(r => r.gdmj_id === selGdmj.gdmj_id);
    }
    if (selGdh) {
      const majorIds = new Set(
        gdmjAll.filter(m => m.gdh_id === selGdh.gdh_id).map(m => m.gdmj_id)
      );
      return gdmrAll.filter(r => majorIds.has(r.gdmj_id));
    }
    return gdmrAll;
  }, [gdmrAll, gdmjAll, selGdh, selGdmj]);

  // ── 클릭/더블클릭 핸들러 (더블클릭 = 선택 취소) ──
  const pickGdh = (item) => {
    setSelGdh(item);
    // 대분류가 바뀌면 하위 선택 중 범위 밖이면 해제
    if (selGdmj && selGdmj.gdh_id !== item.gdh_id) {
      setSelGdmj(null);
      setSelGdmr(null);
    }
  };
  const unpickGdh = () => {
    setSelGdh(null); setSelGdmj(null); setSelGdmr(null);
  };

  const pickGdmj = (item) => {
    setSelGdmj(item);
    // 중분류에 맞춰 대분류도 자동 맞춤 (사용자가 중분류만 먼저 고른 경우)
    if (!selGdh || selGdh.gdh_id !== item.gdh_id) {
      const parent = gdhAll.find(h => h.gdh_id === item.gdh_id);
      if (parent) setSelGdh(parent);
    }
    if (selGdmr && selGdmr.gdmj_id !== item.gdmj_id) {
      setSelGdmr(null);
    }
  };
  const unpickGdmj = () => {
    setSelGdmj(null); setSelGdmr(null);
  };

  const pickGdmr = (item) => {
    setSelGdmr(item);
    // 상위도 자동 맞춤
    if (!selGdmj || selGdmj.gdmj_id !== item.gdmj_id) {
      const parentMj = gdmjAll.find(m => m.gdmj_id === item.gdmj_id);
      if (parentMj) {
        setSelGdmj(parentMj);
        if (!selGdh || selGdh.gdh_id !== parentMj.gdh_id) {
          const parentH = gdhAll.find(h => h.gdh_id === parentMj.gdh_id);
          if (parentH) setSelGdh(parentH);
        }
      }
    }
  };
  const unpickGdmr = () => setSelGdmr(null);

  // ── 확인 ──
  const handleConfirm = () => {
    if (selGdmr) {
      onSelect?.({
        level: 'gdmr',
        gdh_id:  selGdh?.gdh_id  || '', gdh_nm:  selGdh?.gdh_nm  || '',
        gdmj_id: selGdmj?.gdmj_id || '', gdmj_nm: selGdmj?.gdmj_nm || '',
        gdmr_id: selGdmr.gdmr_id,        gdmr_nm: selGdmr.gdmr_nm,
      });
      return;
    }
    if (selGdmj) {
      onSelect?.({
        level: 'gdmj',
        gdh_id:  selGdh?.gdh_id  || '', gdh_nm:  selGdh?.gdh_nm  || '',
        gdmj_id: selGdmj.gdmj_id,        gdmj_nm: selGdmj.gdmj_nm,
        gdmr_id: '',                     gdmr_nm: '',
      });
      return;
    }
    if (selGdh) {
      onSelect?.({
        level: 'gdh',
        gdh_id: selGdh.gdh_id, gdh_nm: selGdh.gdh_nm,
        gdmj_id: '', gdmj_nm: '',
        gdmr_id: '', gdmr_nm: '',
      });
      return;
    }
    setAlertMsg('분류를 선택하세요.');
  };

  if (!show) return null;

  return (
    <div style={overlayStyle}>
      <div style={dialogStyle}>
        <div style={dlgHeaderStyle}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>📂 상품 분류 선택</span>
          <button type="button" onClick={onClose} style={closeBtnStyle} title="닫기">×</button>
        </div>

        <div style={{ padding: '10px 12px 6px', fontSize: 12, color: '#6b7280' }}>
          · 클릭하면 하위 분류가 필터됩니다. &nbsp;·&nbsp; 이미 선택된 행을 <b>다시 클릭</b>하면 선택이 취소됩니다.
        </div>

        <div style={{ display: 'flex', gap: 8, padding: '0 12px', height: 360 }}>
          {/* 대분류 */}
          <div style={colStyle}>
            <div style={headerStyle}>대분류 ({gdhAll.length})</div>
            <div style={listStyle}>
              {loading && <div style={emptyStyle}>불러오는 중…</div>}
              {!loading && gdhAll.length === 0 && <div style={emptyStyle}>분류 없음</div>}
              {gdhAll.map(item => {
                const isSel = selGdh?.gdh_id === item.gdh_id;
                return (
                  <div
                    key={item.gdh_id}
                    onClick={() => { if (isSel) unpickGdh(); else pickGdh(item); }}
                    style={{ ...rowBase, ...(isSel ? rowSelected : {}) }}
                    title={`${item.gdh_id} · ${item.gdh_nm}`}
                  >
                    {item.gdh_nm}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 중분류 */}
          <div style={colStyle}>
            <div style={headerStyle}>중분류 ({gdmjList.length})</div>
            <div style={listStyle}>
              {!loading && gdmjList.length === 0 && <div style={emptyStyle}>분류 없음</div>}
              {gdmjList.map(item => {
                const isSel = selGdmj?.gdmj_id === item.gdmj_id;
                return (
                  <div
                    key={item.gdmj_id}
                    onClick={() => { if (isSel) unpickGdmj(); else pickGdmj(item); }}
                    style={{ ...rowBase, ...(isSel ? rowSelected : {}) }}
                    title={`${item.gdmj_id} · ${item.gdmj_nm}`}
                  >
                    {item.gdmj_nm}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 소분류 */}
          <div style={colStyle}>
            <div style={headerStyle}>소분류 ({gdmrList.length})</div>
            <div style={listStyle}>
              {!loading && gdmrList.length === 0 && <div style={emptyStyle}>분류 없음</div>}
              {gdmrList.map(item => {
                const isSel = selGdmr?.gdmr_id === item.gdmr_id;
                return (
                  <div
                    key={item.gdmr_id}
                    onClick={() => { if (isSel) unpickGdmr(); else pickGdmr(item); }}
                    style={{ ...rowBase, ...(isSel ? rowSelected : {}) }}
                    title={`${item.gdmr_id} · ${item.gdmr_nm}`}
                  >
                    {item.gdmr_nm}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div style={footerStyle}>
          <button type="button" style={clearBtnStyle} onClick={() => { onClear?.(); onClose?.(); }}>
            선택 해제
          </button>
          <div style={{ flex: 1 }} />
          <button type="button" style={cancelBtnStyle} onClick={onClose}>취소</button>
          <button type="button" style={okBtnStyle} onClick={handleConfirm}>확인</button>
        </div>
      </div>

      <AlertDialog show={!!alertMsg} message={alertMsg} type="warning" onClose={() => setAlertMsg('')} />
    </div>
  );
};

/* ── 스타일 ── */
const overlayStyle = {
  position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
  background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center',
  zIndex: 9500,
};
const dialogStyle = {
  background: '#fff', borderRadius: 10, width: 760, maxWidth: '95vw',
  boxShadow: '0 10px 40px rgba(0,0,0,0.25)',
  display: 'flex', flexDirection: 'column',
};
const dlgHeaderStyle = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  padding: '10px 14px', borderBottom: '1px solid #e5e7eb',
};
const closeBtnStyle = {
  width: 28, height: 28, border: 'none', background: 'transparent', cursor: 'pointer',
  fontSize: 22, color: '#6b7280', lineHeight: 1,
};
const footerStyle = {
  display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderTop: '1px solid #e5e7eb',
};
const okBtnStyle = {
  padding: '7px 20px', fontSize: 13, fontWeight: 700,
  background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer',
};
const cancelBtnStyle = {
  padding: '7px 16px', fontSize: 13, fontWeight: 500,
  background: '#e5e7eb', color: '#374151', border: 'none', borderRadius: 6, cursor: 'pointer',
};
const clearBtnStyle = {
  padding: '7px 14px', fontSize: 12, fontWeight: 500,
  background: '#fff', color: '#6b7280', border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer',
};

export default CategorySelectDialog;
