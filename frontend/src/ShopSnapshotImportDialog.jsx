/**
 * 매장 설정 가져오기 팝업 - 공용 (ShopSnapshotImportDialog.jsx)
 *
 * 매장이 인증 DB 로 올려 둔 설정(매장본 스냅샷)을 본사 테이블로 옮겨 적는 팝업의 틀.
 *   POS 등록       [매장 POS 가져오기]     → ShopPosImportDialog
 *   상품 PLU 관리 > POS별 분류 설정 [매장 POS 가져오기] → ShopPosImportDialog (같은 팝업)
 *   프린터상품 등록 [매장 프린터 가져오기]  → ShopPrinterImportDialog
 * 매장 찾기(사업자번호·분할번호·매장코드 확인)와 선택·확인 흐름은 같고,
 * 무엇을 가져오는지(컬럼·문구·API)만 spec 으로 받는다.
 *
 * 이 작업은 읽기 방향뿐이다. 매장 설정을 바꾸지 않는다.
 * 서버도 같은 공용 모듈을 쓴다: backend/master_data/accdt_snapshot_db.py
 *
 * spec
 *   title, notice(JSX), unit('대'), idKey, nameKey, idsField,
 *   previewUrl, importUrl, menuId, gridId, excelName,
 *   columns   : 선택 체크박스 뒤에 붙을 컬럼 (STATE_COL 을 섞어 쓴다)
 *   mapRow    : 그리드 표시용 가공 (선택)
 *   extraBody : props => 가져오기 요청에 더할 값 (선택)
 *   text      : { pick, empty, sameHint, confirmHead(n), loadErr, tail, footer }
 */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import { INPUT_STYLE } from './ClearableInput';

const STATE_COLOR = { new: '#2563eb', diff: '#b45309', same: '#9ca3af' };

/** 상태(신규/변경/동일) 컬럼 - spec.columns 에 섞어 쓴다 */
export const STATE_COL = {
  key: 'state_nm', label: '상태', width: 55, align: 'center',
  cellStyle: row => ({ color: STATE_COLOR[row.state] || '#374151', fontWeight: 600 }),
};

/** 화면 툴바에 두는 [매장 ○○ 가져오기] 버튼. 여러 화면이 같은 모양을 쓴다. */
export function ShopImportButton({ disabled, onClick, style, title, children }) {
  return (
    <>
      <button type="button" className="shop-import-btn" disabled={disabled} onClick={onClick}
        style={style} title={title}>
        {children}
      </button>
      <style>{`
        .shop-import-btn { height: 26px; padding: 0 10px; font-size: 12px; font-weight: 600;
          color: #2563eb; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 4px;
          cursor: pointer; white-space: nowrap; }
        .shop-import-btn:hover:not(:disabled) { background: #dbeafe; border-color: #60a5fa; }
        .shop-import-btn:disabled { opacity: .45; cursor: not-allowed; }
      `}</style>
    </>
  );
}

const ShopSnapshotImportDialog = ({ spec, show, h_id, s_id, b_id, shop_id, onClose, onDone }) => {
  const { idKey, nameKey, unit, text } = spec;

  const [info, setInfo] = useState(null);      // 서버 응답 (후보·행·안내문)
  const [rows, setRows] = useState([]);        // 체크 상태를 붙인 행
  const [accdtId, setAccdtId] = useState('');  // 후보가 여럿일 때 고른 매장
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [closeAfterAlert, setCloseAfterAlert] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const runningRef = useRef(false);
  const ctrlRef = useRef(null);

  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* ── 매장이 올린 목록 조회 ── */
  const load = useCallback(async (pickAccdtId = '') => {
    if (!h_id || !s_id || !shop_id) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw(spec.previewUrl,
        { h_id, s_id, shop_id, accdt_id: pickAccdtId || '' }, { signal: ctrl.signal });
      if (!d) return;
      setInfo(d);
      setAccdtId(d.accdt_id || pickAccdtId || '');
      // 본사에 없거나 값이 다른 것만 기본 체크
      setRows((d.rows || []).map((r, i) => ({
        ...r, _uid: i + 1, _sel: r.state === 'same' ? 'N' : 'Y',
      })));
    } catch (e) {
      if (e.name !== 'AbortError') showMsg(`${text.loadErr}: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [h_id, s_id, shop_id, spec.previewUrl, text.loadErr, showMsg]);

  useEffect(() => {
    if (!show) return;
    setInfo(null); setRows([]); setAccdtId(''); setCloseAfterAlert(false);
    load('');
  }, [show, load]);

  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = rowsRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setRows(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value } : r));
  }, []);

  const setAll = useCallback((value) => {
    setRows(prev => prev.map(r => ({ ...r, _sel: value })));
  }, []);

  const selected = useMemo(() => rows.filter(r => r._sel === 'Y'), [rows]);

  const columns = useMemo(() => [
    { key: '_sel', label: '선택', width: 45, align: 'center', type: 'checkbox' },
    ...spec.columns,
  ], [spec.columns]);

  const gridRows = useMemo(
    () => (spec.mapRow ? rows.map(spec.mapRow) : rows),
    [rows, spec.mapRow]);

  /* ── 가져오기 ── */
  const doImport = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setLoading('가져오는 중입니다...');
    try {
      const res = await apiFetchRaw(spec.importUrl, null, {
        method: 'POST',
        body: JSON.stringify({
          h_id, s_id, shop_id,
          accdt_id: accdtId,
          [spec.idsField]: selected.map(r => r[idKey]),
          // 매장코드가 다른 매장을 그래도 가져올 때만 켠다 (서버가 한 번 더 막는다)
          force: info?.match_st === 'other',
          ...(spec.extraBody ? spec.extraBody({ b_id }) : {}),
        }),
      });
      showMsg(`가져오기 완료\n새로 등록 ${numFmt(res?.inserted || 0)}${unit} · `
        + `수정 ${numFmt(res?.updated || 0)}${unit}`, 'success');
      setCloseAfterAlert(true);
      onDone?.();
    } catch (e) {
      showMsg(`가져오기 오류: ${e.message}`, 'error');
    } finally {
      runningRef.current = false;
      setLoading(false);
    }
  }, [h_id, s_id, shop_id, b_id, accdtId, selected, info, spec, idKey, unit, onDone, showMsg]);

  const askImport = useCallback(() => {
    if (!selected.length) { showMsg(text.pick, 'warning'); return; }
    const risky = info?.match_st === 'other';
    const lines = [text.confirmHead(selected.length), ''];
    selected.slice(0, 10).forEach(r => {
      lines.push(`· ${r[idKey]} ${r[nameKey] || ''} (${r.state === 'new' ? '새로 등록' : '이름·설정 갱신'})`);
    });
    if (selected.length > 10) lines.push(`... 외 ${selected.length - 10}${unit}`);
    lines.push('', text.tail);
    if (risky) {
      lines.push('', `주의: 고른 매장의 매장코드는 [${info?.pick_shop_cc_id || ''}] 로`,
        '지금 보고 있는 매장과 다릅니다. 같은 사업자번호의 다른 매장일 수 있습니다.');
    }
    lines.push('', '진행하시겠습니까?');
    setConfirmDlg({
      show: true, type: risky ? 'warning' : 'confirm', message: lines.join('\n'),
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); doImport(); },
    });
  }, [selected, info, idKey, nameKey, unit, text, doImport, showMsg]);

  const handleClose = useCallback(() => {
    if (runningRef.current) return;
    ctrlRef.current?.abort();
    onClose?.();
  }, [onClose]);

  if (!show) return null;

  const candidates = info?.candidates || [];
  const needPick = candidates.length > 1 && !info?.rows?.length;

  return (
    <div style={st.overlay} onClick={handleClose}>
      <div style={st.panel} onClick={e => e.stopPropagation()}>
        <div style={st.header}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>{spec.title}</span>
          {info?.shop_nm && (
            <span style={{ fontSize: 12, color: '#6b7280' }}>
              {info.shop_nm} {info.biz_no ? `· ${info.biz_no}` : ''}
              {info.mod_dt ? ` · 매장이 올린 시각 ${String(info.mod_dt).slice(0, 19).replace('T', ' ')}` : ''}
            </span>
          )}
        </div>

        <div style={st.notice}>
          {spec.notice}
          <br />
          사업자번호가 같은 매장이 여럿일 수 있어 <b>분할번호와 매장코드</b>까지 맞춰 고릅니다.
        </div>

        {/* 후보가 여럿일 때: 어느 매장인지 고른다 */}
        {candidates.length > 1 && (
          <div style={st.pickBar}>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>가져올 매장</span>
            <select style={{ ...INPUT_STYLE, width: 460, maxWidth: '100%' }} value={accdtId}
              onChange={e => { setAccdtId(e.target.value); load(e.target.value); }}>
              <option value="">선택하세요</option>
              {candidates.map(c => (
                <option key={c.accdt_id} value={c.accdt_id}>
                  {`${c.biz_no || ''}-${c.split_no ?? 0} · ${c.shop_nm || ''}`}
                  {` · 매장코드 ${c.shop_cc_id || '미확인'}`}
                  {c.match_st === 'match' ? ' (이 매장)'
                    : c.match_st === 'other' ? ' (다른 매장)' : ''}
                  {c.same_brand === 'Y' ? '' : ' · 다른 브랜드'}
                </option>
              ))}
            </select>
          </div>
        )}

        {info?.message && (
          <div style={st.warnBar}>{info.message}</div>
        )}

        {info?.match_st === 'match' && (
          <div style={st.okBar}>
            매장코드까지 일치하는 매장입니다. ({info.pick_shop_cc_id})
          </div>
        )}

        {!needPick && rows.length > 0 && (
          <div style={st.selBar}>
            <button type="button" style={st.miniBtn} onClick={() => setAll('Y')}>전체 선택</button>
            <button type="button" style={st.miniBtn} onClick={() => setAll('N')}>전체 해제</button>
            <span style={{ fontSize: 11, color: '#6b7280' }}>
              {numFmt(selected.length)} / {numFmt(rows.length)}{unit} 선택
            </span>
            <span style={{ fontSize: 11, color: '#9ca3af' }}>
              상태가 <b style={{ color: STATE_COLOR.same }}>동일</b>인 {text.sameHint} 기본적으로 빼 둡니다.
            </span>
          </div>
        )}

        <div style={{ flex: 1, minHeight: 200, overflow: 'hidden', padding: '0 8px 6px' }}>
          <DataGrid menuId={spec.menuId} gridId={spec.gridId} columns={columns}
            data={gridRows} onCellChange={handleCellChange} showFooter={false}
            excelName={spec.excelName}
            emptyMessage={info ? text.empty : '조회 중입니다.'} />
        </div>

        <div style={st.footer}>
          <div style={{ fontSize: 11, color: '#9ca3af' }}>{text.footer}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={st.ghostBtn} onClick={handleClose}>닫기</button>
            <button type="button" style={st.primaryBtn}
              disabled={!selected.length || !accdtId}
              onClick={askImport}>가져오기</button>
          </div>
        </div>

        <LoadingOverlay show={!!loading}
          message={typeof loading === 'string' ? loading : '조회 중...'} />
      </div>

      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
        onClose={() => {
          setAlertMsg('');
          if (closeAfterAlert) { setCloseAfterAlert(false); onClose?.(); }
        }} />
    </div>
  );
};

const st = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 1000,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  panel: {
    position: 'relative', background: '#fff', borderRadius: 10,
    width: 'min(900px, 95vw)', height: 'min(680px, 90vh)',
    display: 'flex', flexDirection: 'column', overflow: 'hidden',
    boxShadow: '0 10px 40px rgba(0,0,0,.3)',
  },
  header: {
    padding: '12px 16px', borderBottom: '1px solid #eee',
    display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, flexWrap: 'wrap',
  },
  notice: {
    margin: '10px 16px 6px', fontSize: 12, color: '#374151', lineHeight: 1.6, flexShrink: 0,
    background: '#f8fafc', border: '1px solid #e5e7eb', borderRadius: 6, padding: '8px 12px',
  },
  okBar: {
    margin: '0 16px 6px', padding: '6px 10px', borderRadius: 6,
    background: '#f0fdf4', border: '1px solid #bbf7d0',
    fontSize: 11.5, color: '#166534', flexShrink: 0,
  },
  warnBar: {
    margin: '0 16px 6px', padding: '7px 10px', borderRadius: 6,
    background: '#fffbeb', border: '1px solid #fde68a',
    fontSize: 11.5, color: '#92400e', lineHeight: 1.6, flexShrink: 0,
  },
  pickBar: {
    display: 'flex', alignItems: 'center', gap: 8, padding: '2px 16px 6px', flexShrink: 0,
  },
  selBar: {
    display: 'flex', alignItems: 'center', gap: 8, padding: '2px 16px 8px',
    flexShrink: 0, flexWrap: 'wrap',
  },
  miniBtn: {
    height: 22, padding: '0 8px', fontSize: 11, borderRadius: 4, cursor: 'pointer',
    border: '1px solid #d1d5db', background: '#fff', color: '#374151',
  },
  footer: {
    padding: '10px 16px', borderTop: '1px solid #eee', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  primaryBtn: {
    height: 32, border: 'none', background: '#2563eb', color: '#fff', borderRadius: 6,
    padding: '0 18px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
  },
  ghostBtn: {
    height: 32, border: '1px solid #d1d5db', background: '#fff', color: '#374151',
    borderRadius: 6, padding: '0 14px', fontSize: 12.5, cursor: 'pointer',
  },
};

export default ShopSnapshotImportDialog;
