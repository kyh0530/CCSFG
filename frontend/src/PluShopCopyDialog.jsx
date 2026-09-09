/**
 * 타매장 PLU 복사 (PluShopCopyDialog.jsx)
 *
 * 상품 PLU 관리(GoodsEasyCret) 화면에서 띄우는 2단계 대화상자.
 *   1단계 : 원본매장 / 받을매장 선택        → [비교하기]
 *   2단계 : 무엇이 바뀌는지 미리 확인       → [전송]
 *
 * 되돌릴 수 없는 작업(받을매장 PLU분류 전체 교체)이 들어 있어서
 * 비교 단계를 건너뛰고 바로 실행할 수 없도록 만들었다.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import { INPUT_STYLE } from './ClearableInput';

const API = '/api/goods-easy-cret';
const MENU_ID = 'goods_easy_cret';

/* ── 미리보기 탭별 그리드 컬럼 ── */
const INSERT_COLS = [
  { key: 'gd_id',       label: '상품ID',   width: 85 },
  { key: 'gd_nm',       label: '상품명',   width: 220 },
  { key: 'gd_uc',       label: '단가',     width: 90, type: 'num', noSum: true },
  { key: 'gdmr_nm',     label: '소분류',   width: 150 },
  { key: 'kind_new_yn', label: '분류신규', width: 70, align: 'center' },
];
const CHANGE_COLS = [
  { key: 'gd_id',     label: '상품ID',       width: 85 },
  { key: 'chg_kind',  label: '바뀌는 항목',  width: 130 },
  { key: 'dst_gd_nm', label: '현재 상품명',  width: 190 },
  { key: 'src_gd_nm', label: '바꿀 상품명',  width: 190 },
  { key: 'dst_gd_uc', label: '현재 단가',    width: 90, type: 'num', noSum: true },
  { key: 'src_gd_uc', label: '바꿀 단가',    width: 90, type: 'num', noSum: true },
  { key: 'chg_cols',  label: '상세',         width: 260 },
];
const KIND_COLS = [
  { key: 'level_nm',  label: '구분',     width: 70, align: 'center' },
  { key: 'kind_id',   label: '분류ID',   width: 90 },
  { key: 'kind_nm',   label: '분류명',   width: 200 },
  { key: 'parent_nm', label: '상위분류', width: 160 },
  { key: 'action',    label: '처리',     width: 280 },
];
const TF_COLS = [
  { key: 'gdtmr_id',      label: '분류ID',     width: 90 },
  { key: 'gdtmr_nm',      label: 'PLU분류명',  width: 220 },
  { key: 'plu_cnt',       label: '상품수',     width: 80, type: 'num', noSum: true },
  { key: 'dst_exists_yn', label: '받을매장 보유', width: 110, align: 'center' },
];

const TABS = [
  { key: 'insert', label: '새로 등록할 상품' },
  { key: 'change', label: '바뀌는 상품' },
  { key: 'kind',   label: '분류' },
  { key: 'tf',     label: 'PLU분류 교체' },
];

/* 실행 옵션 – 미리보기에서 항목별로 확인받는다 */
const OPTION_DEFS = [
  { key: 'insert_goods', label: '상품 신규등록',        cnt: 'insert_cnt' },
  { key: 'update_nm',    label: '상품명 변경',          cnt: 'nm_cnt' },
  { key: 'update_uc',    label: '단가 변경',            cnt: 'uc_cnt' },
  { key: 'update_disp',  label: 'PLU 구성 변경',         cnt: 'disp_cnt' },
  { key: 'revive_live',  label: '사용여부 변경',        cnt: 'revive_cnt' },
  { key: 'sync_kind',    label: '분류 신규등록및수정', cnt: 'kind_total' },
];

const DEFAULT_OPTS = {
  insert_goods: true, update_nm: true, update_uc: true,
  update_disp: true, revive_live: true, sync_kind: true,
};

const Stat = ({ label, value, color }) => (
  <div style={st.statCard}>
    <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500 }}>{label}</div>
    <div style={{ fontSize: 17, fontWeight: 700, color, letterSpacing: -0.5 }}>{value}</div>
  </div>
);

const PluShopCopyDialog = ({ show, h_id, s_id, b_id, curShopId, onClose, onDone }) => {
  const [step, setStep]         = useState('select');   // select | preview
  const [shopList, setShopList] = useState([]);
  const [srcShop, setSrcShop]   = useState('');
  const [dstShop, setDstShop]   = useState('');
  const [pv, setPv]             = useState(null);
  const [tab, setTab]           = useState('insert');
  const [opts, setOpts]         = useState(DEFAULT_OPTS);
  const [loading, setLoading]   = useState(false);
  const [running, setRunning]   = useState(false);
  const [alertMsg, setAlertMsg]   = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const runningRef = useRef(false);   // setState 는 비동기라 중복 클릭 차단은 ref 로
  const ctrlRef    = useRef(null);    // 매장목록·미리보기 전용 (실행은 취소하지 않는다)

  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);

  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* ── 열릴 때 초기화 + 매장 목록 로드 ── */
  useEffect(() => {
    if (!show) return;
    setStep('select');
    setPv(null);
    setTab('insert');
    setOpts(DEFAULT_OPTS);
    setSrcShop('');
    setDstShop(curShopId && curShopId !== 'ALL' ? curShopId : '');

    if (!h_id || !s_id) { setShopList([]); return; }
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    apiFetchRaw(`${API}/shop-sel`, { h_id, s_id, b_id: b_id && b_id !== 'ALL' ? b_id : '' },
      { signal: ctrl.signal })
      .then(list => setShopList(list || []))
      .catch(e => { if (e.name !== 'AbortError') showMsg(`매장 목록 조회 오류: ${e.message}`, 'error'); })
      .finally(() => setLoading(false));
  }, [show, h_id, s_id, b_id, curShopId, showMsg]);

  /* ── 1단계 → 2단계: 차이 비교 ── */
  const doPreview = useCallback(async () => {
    if (!srcShop) { showMsg('원본 매장을 선택하세요.', 'warning'); return; }
    if (!dstShop) { showMsg('받을 매장을 선택하세요.', 'warning'); return; }
    if (srcShop === dstShop) { showMsg('원본 매장과 받을 매장이 같습니다.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading('바뀔 내용을 비교하는 중입니다...');
    try {
      const d = await apiFetchRaw(`${API}/copy-preview`,
        { h_id, s_id, src_shop_id: srcShop, dst_shop_id: dstShop },
        { signal: ctrl.signal });
      if (!d) return;
      setPv(d);
      setOpts({ ...DEFAULT_OPTS, sync_kind: true });
      setTab(d.summary?.insert_cnt ? 'insert' : (d.summary?.change_cnt ? 'change' : 'tf'));
      setStep('preview');
    } catch (e) {
      if (e.name !== 'AbortError') showMsg(`비교 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [srcShop, dstShop, h_id, s_id, showMsg]);

  /* ── 전송(실행) ──
     실행은 일부러 중도 취소를 막는다. fetch 를 취소해도 서버 작업은 멈추지 않아
     "서버는 반영됐는데 화면은 모르는" 상태가 되기 때문. */
  const runExecute = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    setLoading('복사하는 중입니다. 창을 닫지 마세요...');
    try {
      const r = await apiFetchRaw(`${API}/copy-execute`, null, {
        method: 'POST',
        body: JSON.stringify({
          h_id, s_id, src_shop_id: srcShop, dst_shop_id: dstShop, ...opts,
        }),
      });
      const parts = [
        `새로 등록 ${numFmt(r?.inserted || 0)}건`,
        `수정 ${numFmt(r?.updated || 0)}건`,
      ];
      if (r?.transform_skipped_yn === 'Y') parts.push('PLU분류는 원본에 없어 그대로 두었습니다');
      else parts.push(`PLU분류 ${numFmt(r?.tf_minor_inserted || 0)}개 · 상품버튼 ${numFmt(r?.tf_inserted || 0)}건 교체`);
      if (r?.tf_skipped) parts.push(`상품이 없어 건너뛴 버튼 ${numFmt(r.tf_skipped)}건`);
      showMsg(`복사 완료\n${parts.join('\n')}`, 'success');
      onDone?.(dstShop);
      // 반영 결과를 바로 볼 수 있게 비교를 다시 돌린다 (제대로 됐다면 '변화 없음' 만 남는다)
      doPreview();
    } catch (e) {
      showMsg(`복사 오류: ${e.message}\n\n같은 조건으로 다시 실행해도 중복 등록되지 않습니다.`, 'error');
    } finally {
      runningRef.current = false;
      setRunning(false);
      setLoading(false);
    }
  }, [h_id, s_id, srcShop, dstShop, opts, onDone, showMsg, doPreview]);

  const askExecute = useCallback(() => {
    const s = pv?.summary || {};
    const lines = [`[${pv?.src_shop_nm}] → [${pv?.dst_shop_nm}]`, ''];
    if (opts.insert_goods && s.insert_cnt) lines.push(`· 상품 ${numFmt(s.insert_cnt)}건을 새로 등록합니다.`);
    const updCnt = (opts.update_nm ? s.nm_cnt : 0) + (opts.update_uc ? s.uc_cnt : 0)
                 + (opts.update_disp ? s.disp_cnt : 0) + (opts.revive_live ? s.revive_cnt : 0);
    if (updCnt) lines.push(`· 이미 있는 상품을 원본에 맞춰 수정합니다.`);
    if (opts.sync_kind && (s.kind_new_minor || s.kind_new_major || s.kind_new_higher || s.kind_upd_minor))
      lines.push(`· 분류를 만들고 화면설정을 맞춥니다.`);
    if (pv?.skip_transform) {
      lines.push(`· 원본에 PLU분류가 없어 받을매장 PLU분류는 그대로 둡니다.`);
    } else {
      lines.push('');
      lines.push(`⚠ 받을매장의 PLU분류 ${numFmt(s.dst_tf_minor || 0)}개 · 상품버튼 ${numFmt(s.dst_tf || 0)}건을`);
      lines.push(`   모두 지우고 원본 것으로 바꿉니다. 되돌릴 수 없습니다.`);
    }
    lines.push('');
    lines.push('진행하시겠습니까?');
    setConfirmDlg({
      show: true, type: 'warning', message: lines.join('\n'),
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); runExecute(); },
    });
  }, [pv, opts, runExecute]);

  const handleClose = useCallback(() => {
    if (runningRef.current) return;
    ctrlRef.current?.abort();
    onClose?.();
  }, [onClose]);

  /* ── 탭별 데이터/컬럼 ── */
  const tabView = useMemo(() => {
    if (!pv) return { cols: INSERT_COLS, rows: [], gridId: 'dw_copy_insert', name: '복사대상' };
    switch (tab) {
      case 'change': return { cols: CHANGE_COLS, rows: pv.change_rows || [], gridId: 'dw_copy_change', name: '바뀌는상품' };
      case 'kind':   return { cols: KIND_COLS,   rows: pv.kind_rows   || [], gridId: 'dw_copy_kind',   name: '분류' };
      case 'tf':     return { cols: TF_COLS,     rows: pv.tf_rows     || [], gridId: 'dw_copy_tf',     name: 'PLU분류' };
      default:       return { cols: INSERT_COLS, rows: pv.insert_rows || [], gridId: 'dw_copy_insert', name: '새로등록할상품' };
    }
  }, [pv, tab]);

  const optCounts = useMemo(() => {
    const s = pv?.summary || {};
    return {
      ...s,
      kind_total: (s.kind_new_higher || 0) + (s.kind_new_major || 0)
                + (s.kind_new_minor || 0) + (s.kind_upd_minor || 0),
    };
  }, [pv]);

  const tabCount = useCallback((key) => {
    const s = pv?.summary || {};
    if (key === 'insert') return s.insert_cnt || 0;
    if (key === 'change') return s.change_cnt || 0;
    if (key === 'kind')   return optCounts.kind_total || 0;
    return s.src_tf_minor || 0;
  }, [pv, optCounts]);

  if (!show) return null;

  const dstOptions = shopList.filter(s => s.shop_id !== 'ALL');

  return (
    <div style={st.overlay} onClick={handleClose}>
      <div style={st.panel} onClick={e => e.stopPropagation()}>
        {/* 헤더 */}
        <div style={st.header}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>📋 타매장 PLU 복사</span>
          {step === 'preview' && (
            <span style={{ fontSize: 12, color: '#6b7280' }}>
              {pv?.src_shop_nm} <b style={{ color: '#2563eb' }}>▶</b> {pv?.dst_shop_nm}
            </span>
          )}
        </div>

        {/* ───── 1단계: 매장 선택 ───── */}
        {step === 'select' && (
          <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={st.row}>
              <label style={st.label}>원본 매장</label>
              <select style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }}
                value={srcShop} onChange={e => setSrcShop(e.target.value)}>
                <option value="">선택하세요</option>
                <option value="ALL">전체(ALL) — 본사 기준</option>
                {shopList.filter(s => s.shop_id !== 'ALL').map(s => (
                  <option key={s.shop_id} value={s.shop_id} disabled={s.shop_id === dstShop}>
                    {s.shop_nm} ({s.shop_id})
                  </option>
                ))}
              </select>
            </div>
            <div style={st.row}>
              <label style={st.label}>받을 매장</label>
              <select style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }}
                value={dstShop} onChange={e => setDstShop(e.target.value)}>
                <option value="">선택하세요</option>
                {dstOptions.map(s => (
                  <option key={s.shop_id} value={s.shop_id} disabled={s.shop_id === srcShop}>
                    {s.shop_nm} ({s.shop_id})
                  </option>
                ))}
              </select>
            </div>

            <div style={st.notice}>
              원본 매장의 <b>PLU분류 버튼에 올라간 상품</b>을 받을 매장으로 옮깁니다.<br />
              받을 매장에 없는 상품은 새로 만들고, 이미 있는 상품은 상품명·단가·화면표시
              속성을 원본에 맞춥니다. 재고·부가옵션·프린터 설정은 그대로 둡니다.
            </div>
            <div style={st.warn}>
              ⚠ 받을 매장의 <b>PLU분류는 전부 지우고</b> 원본 것으로 바꿉니다.
              무엇이 바뀌는지는 다음 화면에서 먼저 확인할 수 있습니다.
            </div>
          </div>
        )}

        {/* ───── 2단계: 미리보기 ───── */}
        {step === 'preview' && pv && (
          <>
            <div style={st.statRow}>
              <Stat label="상품 신규등록" value={numFmt(pv.summary.insert_cnt)} color="#2563eb" />
              <Stat label="상품명 변경" value={numFmt(pv.summary.nm_cnt)}     color="#7c3aed" />
              <Stat label="단가 변경"   value={numFmt(pv.summary.uc_cnt)}     color="#dc2626" />
              <Stat label="PLU 구성 변경" value={numFmt(pv.summary.disp_cnt)} color="#0891b2" />
              <Stat label="사용여부 변경" value={numFmt(pv.summary.revive_cnt)} color="#ea580c" />
              <Stat label="분류 등록·수정" value={numFmt(optCounts.kind_total)}  color="#059669" />
              <Stat label="PLU분류 교체"
                value={`${numFmt(pv.summary.dst_tf_minor)}→${numFmt(pv.summary.src_tf_minor)}`}
                color="#b45309" />
              <Stat label="변화 없음"   value={numFmt(pv.summary.same_cnt)}   color="#9ca3af" />
            </div>

            {(pv.warnings || []).length > 0 && (
              <div style={st.warnBar}>
                {pv.warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}
              </div>
            )}

            {/* 실행 옵션 – 항목별 확인 */}
            <div style={st.optRow}>
              {OPTION_DEFS.map(o => {
                const n = optCounts[o.cnt] || 0;
                return (
                  <label key={o.key} style={{ ...st.optLabel, opacity: n ? 1 : 0.45 }}>
                    <input type="checkbox" checked={!!opts[o.key]} disabled={!n}
                      onChange={e => setOpts(p => ({ ...p, [o.key]: e.target.checked }))} />
                    {o.label} <b style={{ color: n ? '#2563eb' : '#9ca3af' }}>{numFmt(n)}</b>건
                  </label>
                );
              })}
              {!pv.skip_transform && (
                <span style={{ ...st.optLabel, color: '#b45309', fontWeight: 600 }}>
                  PLU분류 전체 교체 (해제 불가)
                </span>
              )}
            </div>

            {!opts.insert_goods && pv.summary.insert_cnt > 0 && (
              <div style={st.warnBar}>
                ⚠ 상품을 등록하지 않으면 그 상품의 PLU 버튼은 받을 매장 POS 화면에 나오지 않습니다.
              </div>
            )}

            {/* 탭 */}
            <div style={st.tabRow}>
              {TABS.map(t => (
                <button key={t.key} type="button"
                  style={{ ...st.tab, ...(tab === t.key ? st.tabOn : {}) }}
                  onClick={() => setTab(t.key)}>
                  {t.label} <b>{numFmt(tabCount(t.key))}</b>
                </button>
              ))}
              {(tab === 'insert' || tab === 'change')
                && pv.truncated?.[tab === 'insert' ? 'insert_rows' : 'change_rows'] && (
                <span style={{ fontSize: 11, color: '#b45309', alignSelf: 'center', marginLeft: 8 }}>
                  많아서 일부만 보여줍니다 (전체 건수는 위 요약 참고)
                </span>
              )}
            </div>

            <div style={{ flex: 1, minHeight: 220, overflow: 'hidden', padding: '0 8px 6px' }}>
              <DataGrid menuId={MENU_ID} gridId={tabView.gridId} columns={tabView.cols}
                data={tabView.rows} showFooter={false} excelName={tabView.name}
                emptyMessage="해당하는 항목이 없습니다." />
            </div>
          </>
        )}

        {/* 하단 버튼 */}
        <div style={st.footer}>
          <div style={{ fontSize: 11, color: '#9ca3af' }}>
            {step === 'preview' && '전송을 누르면 위에서 체크한 항목이 받을 매장에 저장됩니다.'}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {step === 'preview' && (
              <button type="button" style={st.ghostBtn} disabled={running}
                onClick={() => setStep('select')}>◀ 이전</button>
            )}
            <button type="button" style={st.ghostBtn} disabled={running}
              onClick={handleClose}>닫기</button>
            {step === 'select' ? (
              <button type="button" style={st.primaryBtn}
                disabled={!srcShop || !dstShop || srcShop === dstShop}
                onClick={doPreview}>비교하기 ▶</button>
            ) : (
              <button type="button" style={st.sendBtn} disabled={running || !pv?.can_execute}
                onClick={askExecute}>📤 전송</button>
            )}
          </div>
        </div>

        <LoadingOverlay show={!!loading}
          message={typeof loading === 'string' ? loading : '조회 중...'} />
      </div>

      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
        onClose={() => setAlertMsg('')} />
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
    width: 'min(1080px, 95vw)', maxHeight: '88vh',
    display: 'flex', flexDirection: 'column', overflow: 'hidden',
    boxShadow: '0 10px 40px rgba(0,0,0,.3)',
  },
  header: {
    padding: '12px 16px', borderBottom: '1px solid #eee',
    display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
  },
  row: { display: 'flex', alignItems: 'center', gap: 10 },
  label: { width: 78, fontSize: 12, fontWeight: 600, color: '#374151', flexShrink: 0 },
  notice: {
    fontSize: 12, color: '#374151', lineHeight: 1.6,
    background: '#f8fafc', border: '1px solid #e5e7eb', borderRadius: 6, padding: '10px 12px',
  },
  warn: {
    fontSize: 12, color: '#92400e', lineHeight: 1.6,
    background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: '10px 12px',
  },
  statRow: {
    display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 8,
    padding: '10px 16px 6px', flexShrink: 0,
  },
  statCard: {
    background: '#fff', border: '1px solid rgba(0,0,0,.06)', borderRadius: 8,
    padding: '8px 10px', boxShadow: '0 1px 3px rgba(0,0,0,.05)',
  },
  warnBar: {
    margin: '0 16px 6px', padding: '7px 10px', borderRadius: 6,
    background: '#fffbeb', border: '1px solid #fde68a',
    fontSize: 11.5, color: '#92400e', lineHeight: 1.6, flexShrink: 0,
  },
  optRow: {
    display: 'flex', flexWrap: 'wrap', gap: '4px 16px', padding: '4px 16px 8px',
    borderBottom: '1px solid #f0f0f0', flexShrink: 0,
  },
  optLabel: {
    fontSize: 12, color: '#374151', display: 'inline-flex', alignItems: 'center', gap: 4,
    cursor: 'pointer', userSelect: 'none',
  },
  tabRow: { display: 'flex', gap: 4, padding: '8px 12px 6px', flexShrink: 0 },
  tab: {
    height: 26, padding: '0 12px', fontSize: 12, borderRadius: 6, cursor: 'pointer',
    border: '1px solid #d1d5db', background: '#fff', color: '#6b7280',
  },
  tabOn: { background: '#eff6ff', color: '#2563eb', borderColor: '#2563eb', fontWeight: 600 },
  footer: {
    padding: '10px 16px', borderTop: '1px solid #eee', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  primaryBtn: {
    height: 32, border: 'none', background: '#2563eb', color: '#fff', borderRadius: 6,
    padding: '0 18px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
  },
  sendBtn: {
    height: 32, border: 'none', background: '#b45309', color: '#fff', borderRadius: 6,
    padding: '0 20px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
  },
  ghostBtn: {
    height: 32, border: '1px solid #d1d5db', background: '#fff', color: '#374151',
    borderRadius: 6, padding: '0 14px', fontSize: 12.5, cursor: 'pointer',
  },
};

export default PluShopCopyDialog;
