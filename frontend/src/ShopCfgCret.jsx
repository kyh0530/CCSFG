/**
 * ShopCfgCret - 매장 POS 설정 등록 (m_shop_cfg_cret)
 *
 * 한 화면에서 드롭다운으로 설정 종류를 고른다 (매장 옵션 / 태블릿 / 키오스크).
 * 종류마다 메뉴를 만들지 않는다 — 매장을 고르는 수고를 반복시키지 않기 위함이다.
 *
 * 대리점이 webCC 에서 매장의 POS 옵션을 만들고, 현장의 CubeStation 이 내려받는다.
 * 데이터는 센터 업무 DB가 아니라 전 매장 공용 인증 DB(CUBE_ACCDT)에 있다 —
 * 중앙 매출연동을 쓰지 않는 매장은 센터 DB에 아예 없기 때문이다.
 *
 * 한 매장의 한 종류에 행이 둘이다.
 *   매장본  지금 매장이 쓰고 있는 값 (CubeStation 이 개점·마감에 올림)
 *   배포본  내려보낼 값 (여기서 만든다)
 * 화면 오른쪽에 매장 현재 값을 함께 보여줘 무엇을 바꿔 내려보내는지 눈으로 확인한다.
 *
 * ⚠ 항목 정의는 백엔드(shop_cfg/cfg_schema.py)가 유일한 원본이다.
 *   화면에 항목을 하드코딩하지 않고 /schema 로 받아 그린다.
 * ⚠ 탭이 설정 종류 셋을 공유하므로 폼 데이터는 이 컴포넌트가 단독 소유한다.
 *   탭마다 상태를 따로 두면 나중 저장이 앞 저장을 덮는다.
 *
 * 표로 다루는 설정(프린터 / 출력물 양식 / 화면 버튼)은 CubeStation 과 같은 화면 구성으로 그린다.
 *   ShopCfgPrinterPanel · ShopCfgPrintFormPanel · ShopCfgComponentPanel
 *   행 데이터(rows)는 여기서 단독 소유하고 패널은 고친 결과를 onRowsChange 로 돌려준다.
 *   패널이 쓰는 표시용 키(_uid, _dirty, _new …)는 저장·변경 비교 때 걷어낸다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import LoadingOverlay from './LoadingOverlay';
import ShopCfgCopyDialog from './ShopCfgCopyDialog';
import ShopCfgOptionTable from './ShopCfgOptionTable';
import ShopCfgShopDialog from './ShopCfgShopDialog';
import ShopCfgToolsDialog from './ShopCfgToolsDialog';
import ShopCfgPrinterPanel, { checkPrinterRows } from './ShopCfgPrinterPanel';
import ShopCfgPrintFormPanel from './ShopCfgPrintFormPanel';
import ShopCfgComponentPanel from './ShopCfgComponentPanel';
import { apiFetchRaw } from './fetchUtils';
import { isCcUser } from './ccUser';

const SEL_KEY = 'webcc.shopCfg.accdtId';   // 설정 화면끼리 고른 매장을 공유한다

/* 표로 다루는 설정 → 화면 패널 / 저장 전 확인 */
const GRID_PANELS = {
  PRINTER: ShopCfgPrinterPanel,
  PRINT_FORM: ShopCfgPrintFormPanel,
  COMPONENT: ShopCfgComponentPanel,
};
const GRID_CHECKS = { PRINTER: checkPrinterRows };

/* 화면 표시용 키(_ 로 시작)를 뺀 저장용 행 */
const stripRow = (r) => {
  const o = {};
  Object.keys(r).forEach(k => { if (!k.startsWith('_')) o[k] = r[k]; });
  return o;
};

export default function ShopCfgCret({ user, onClose, initialGroup }) {
  const [schema, setSchema] = useState(null);
  const [group, setGroup] = useState(initialGroup || 'SHOP_OPT');   // 설정 그룹 (드롭다운) — initialGroup: 처음 열 그룹 ([CCSFG] 화면 디자인 관리 = COMPONENT)
  const [shop, setShop] = useState(null);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState({});
  const [baseForm, setBaseForm] = useState({});    // 마지막 저장 시점 값 (변경 여부 판단)
  const [activeTab, setActiveTab] = useState('receipt');
  const [diffOnly, setDiffOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [rows, setRows] = useState([]);            // 표 모드 (프린터·양식·버튼)
  const [baseRows, setBaseRows] = useState([]);
  const [rowId, setRowId] = useState('');           // POS별 설정: 고른 단말
  const uidRef = useRef(0);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const showMsg = useCallback((msg, type = 'info') => {
    setAlertMsg(msg); setAlertType(type);
  }, []);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const isGrid = schema?.mode === 'grid';

  const dirty = useMemo(
    () => (isGrid
      ? JSON.stringify(rows.map(stripRow)) !== JSON.stringify(baseRows)
      : Object.keys(form).some(k => (form[k] ?? '') !== (baseForm[k] ?? ''))),
    [isGrid, rows, baseRows, form, baseForm],
  );

  /* ── 항목 정의 — 그룹이 바뀌면 다시 받는다 ── */
  useEffect(() => {
    (async () => {
      try {
        const d = await apiFetchRaw('/api/shop-cfg-cret/schema', { group }, {});
        setSchema(d);
        setActiveTab(d?.tabs?.[0]?.key || '');
      } catch (e) {
        showMsg(`항목 정의를 불러오지 못했습니다: ${e.message}`, 'error');
      }
    })();
  }, [group, showMsg]);

  /* ── 매장 상세 ── */
  const loadDetail = useCallback(async (accdtId, gid, rid) => {
    if (!accdtId) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/shop-cfg-cret/detail',
        { accdt_id: accdtId, group: gid || group, row_id: rid ?? rowId },
        { signal: ctrl.signal });
      if (!d) return;
      setDetail(d);
      if (d.mode === 'grid') {
        const list = (d.rows || []).map(r => ({ ...r, _uid: ++uidRef.current }));
        setRows(list);
        setBaseRows(d.rows || []);
      } else {
        setForm(d.form || {});
        setBaseForm(d.form || {});
        if (d.row_id !== undefined) setRowId(d.row_id || '');
      }
    } catch (e) {
      if (e.name !== 'AbortError') showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [showMsg, group, rowId]);

  const selectShop = useCallback((row) => {
    if (!row || row.accdt_id === shop?.accdt_id) return;
    const go = () => {
      setShop(row);
      // 행 전체를 담아둔다 — 다른 설정 화면에서 팝업을 열지 않고도 이어받는다
      try { sessionStorage.setItem(SEL_KEY, JSON.stringify(row)); } catch { /* 무시 */ }
      loadDetail(row.accdt_id);
    };
    if (dirty) {
      setConfirmDlg({
        show: true, type: 'warning',
        message: '저장하지 않은 변경이 있습니다. 다른 매장으로 이동할까요?',
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); go(); },
      });
      return;
    }
    go();
  }, [dirty, loadDetail, shop]);

  /* 화면 진입 — 직전에 고른 매장이 있으면 이어받고, 없으면 선택 팝업을 띄운다 */
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(SEL_KEY) || 'null'); } catch { /* 무시 */ }
    if (saved?.accdt_id) { setShop(saved); loadDetail(saved.accdt_id); }
    else setShopOpen(true);
  }, [loadDetail]);

  /* 그룹을 바꾸면 그 그룹의 값을 다시 읽는다 */
  const switchGroup = (gid) => {
    if (gid === group) return;
    const go = () => {
      setGroup(gid); setRowId('');
      if (shop) loadDetail(shop.accdt_id, gid, '');
    };
    if (dirty) {
      setConfirmDlg({
        show: true, type: 'warning',
        message: '저장하지 않은 변경이 있습니다. 다른 설정으로 이동할까요?',
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); go(); },
      });
      return;
    }
    go();
  };

  const fieldMap = useMemo(() => {
    const m = {};
    (schema?.fields || []).forEach(f => { m[f.key] = f; });
    return m;
  }, [schema]);

  const handleChange = useCallback((key, value) => {
    setForm(prev => {
      if (prev[key] === value) return prev;
      const next = { ...prev, [key]: value };
      // 테마처럼 다른 항목을 함께 바꾸는 값이면 같이 반영한다
      const preset = fieldMap[key]?.derive?.[value];
      if (preset) Object.assign(next, preset);
      return next;
    });
  }, [fieldMap]);

  /* ── 저장 ── */
  /* 잘못 만지면 매장 POS 가 안 도는 항목이 바뀌었으면 한 번 더 묻는다 */
  const changedDangerLabels = () => {
    if (isGrid) return [];
    const keys = detail?.danger_keys || [];
    return keys
      .filter(k => (form[k] ?? '') !== (baseForm[k] ?? ''))
      .map(k => fieldMap[k]?.label || k);
  };

  const doSave = () => {
    if (!shop) { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!detail?.can_save) {
      showMsg('POS별 설정은 매장 POS가 POS 목록을 올린 뒤에 만들 수 있습니다.\n매장에서 개점이나 마감을 한 번 하면 올라옵니다.', 'warning');
      return;
    }
    const problem = isGrid ? (GRID_CHECKS[group]?.(rows) || '') : '';
    if (problem) { showMsg(problem, 'warning'); return; }

    const confirmThen = (message, next) => setConfirmDlg({
      show: true, type: 'warning', message,
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); next(); },
    });
    const risky = changedDangerLabels();
    const afterRisky = () => (risky.length
      ? confirmThen(`주의가 필요한 항목이 바뀌었습니다.\n\n${risky.join('\n')}\n\n이대로 저장할까요?`, runSave)
      : runSave());

    // 매장이 올린 설정이 없는 새 매장 — 매장 현재 값과 비교할 수 없으니 한 번 더 확인한다
    if (!isGrid && detail?.fresh) {
      confirmThen(
        '이 매장은 매장 POS가 올린 설정이 없습니다.\n'
        + '지금 화면의 값(가져온 값과 기본값)이 배포하면 매장에 그대로 적용됩니다.\n\n'
        + '새로 설치하는 매장이 맞으면 저장하세요.\n'
        + '이미 쓰고 있는 매장이면 취소하고, 매장에서 개점이나 마감을 한 번 한 뒤 다시 여세요.',
        afterRisky,
      );
      return;
    }
    afterRisky();
  };

  const runSave = async () => {
    setLoading(true);
    try {
      const body = isGrid
        ? { accdt_id: shop.accdt_id, group, rows: rows.map(stripRow) }
        : { accdt_id: shop.accdt_id, group, form, row_id: rowId };
      const d = await apiFetchRaw('/api/shop-cfg-cret/save', null, {
        method: 'POST', body: JSON.stringify(body),
      });
      if (!isGrid) setBaseForm(form);
      await loadDetail(shop.accdt_id);
      const n = (d?.saved || []).length;
      // 새 매장은 POS 목록을 몰라 POS에 걸리는 항목을 저장하지 않는다 (백엔드 save_detail)
      const skipped = d?.skipped || [];
      const skipNote = skipped.length
        ? `\n\n매장의 POS 목록을 아직 몰라 아래 ${skipped.length}개 항목은 저장하지 않았습니다.\n`
          + `${skipped.slice(0, 5).join(', ')}${skipped.length > 5 ? ' 등' : ''}\n`
          + '매장 POS가 설정을 올린 뒤 다시 저장하세요.'
        : '';
      showMsg((n ? `저장했습니다. 매장에 내려보내려면 [배포]를 누르세요.`
                 : '바뀐 내용이 없습니다.') + skipNote, n ? 'success' : 'info');
    } catch (e) {
      showMsg(`저장 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 배포 ── */
  const doPublish = () => {
    if (!shop) { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (dirty) { showMsg('저장하지 않은 변경이 있습니다. 먼저 저장하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true,
      message: `${shop.shop_nm} 매장으로 설정을 내려보낼까요?\n매장 POS가 다음 확인(최대 5분) 때 받아갑니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading(true);
        try {
          const d = await apiFetchRaw('/api/shop-cfg-cret/publish', null, {
            method: 'POST', body: JSON.stringify({ accdt_id: shop.accdt_id, group }),
          });
          await loadDetail(shop.accdt_id);
          // published = 이번에 새로 '배포 대기'로 올린 건수 (cfg_store.publish)
          if (d?.published > 0) {
            showMsg('배포했습니다. 매장이 받아가면 목록에 적용됨으로 바뀝니다.', 'success');
          } else {
            showMsg('새로 내려보낼 설정이 없습니다.\n'
              + '이미 배포해서 매장이 받아가길 기다리는 중이거나, 이 설정 종류에 저장한 내용이 없습니다.', 'info');
          }
        } catch (e) {
          showMsg(`배포 오류: ${e.message}`, 'error');
        } finally { setLoading(false); }
      },
    });
  };

  /* ── 가져오기 결과 반영 ── */
  const applyCopy = (d) => {
    setCopyOpen(false);
    if (d?.mode === 'grid') {
      setRows((d.rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
    } else if (d?.form) {
      setForm(prev => ({ ...prev, ...d.form }));
    } else {
      return;
    }
    showMsg(`${d.source_label || '원본'}에서 불러왔습니다. 확인 후 저장하세요.`, 'info');
  };

  /* 표로 다루는 설정의 화면 패널 (프린터 / 출력물 양식 / 화면 버튼) */
  const GridPanel = isGrid ? GRID_PANELS[group] : null;

  /* POS별 설정 — 단말을 바꾸면 그 행을 다시 읽는다 */
  const switchRow = (rid) => {
    if (rid === rowId) return;
    const go = () => { setRowId(rid); loadDetail(shop.accdt_id, group, rid); };
    if (dirty) {
      setConfirmDlg({
        show: true, type: 'warning',
        message: '저장하지 않은 변경이 있습니다. 다른 POS 로 이동할까요?',
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); go(); },
      });
      return;
    }
    go();
  };

  const selectRows = detail?.select_rows || [];

  const tabFields = useMemo(
    () => (schema?.fields || []).filter(f => f.tab === activeTab),
    [schema, activeTab],
  );

  const diffCount = detail?.shop_form
    ? (schema?.fields || []).filter(f => (form[f.key] ?? '') !== (detail.shop_form[f.key] ?? '')).length
    : 0;

  /* CC 마스터 판정 — PageToolbar.jsx:69 와 같은 목록 */
  const isCcMaster = isCcUser(user);

  const readyCnt = (detail?.meta || [])
    .filter(m => m.SRC_ST === 'WEBCC' && m.APPLY_ST === 'READY').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
                  overflow: 'hidden', position: 'relative', background: '#fff' }}>
      {/* 상단 툴바 — 브랜드/매장 드롭다운 없음 (인증 DB 기준) */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '6px 10px', borderBottom: '1px solid #e5e7eb',
                    background: '#f8f9fb', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', background: '#ede9fe',
                         padding: '2px 8px', borderRadius: 10 }}>CUBE_ACCDT 공통</span>
          <select value={group} onChange={e => switchGroup(e.target.value)}
            title="설정할 항목을 고르세요"
            style={{ height: 26, fontSize: 13, fontWeight: 700, color: '#111827',
                     border: '1px solid #ccc', borderRadius: 3, padding: '0 6px',
                     background: '#fff', cursor: 'pointer' }}>
            {(schema?.groups || [{ id: 'SHOP_OPT', label: '매장 옵션' }]).map(g => (
              <option key={g.id} value={g.id}>{g.label}</option>
            ))}
          </select>
          <button type="button" onClick={() => setShopOpen(true)} title="매장 선택"
            style={{
              display: 'flex', alignItems: 'center', gap: 5, height: 26, padding: '0 10px',
              fontSize: 12, borderRadius: 3, cursor: 'pointer',
              border: `1px solid ${shop ? '#2563eb' : '#f59e0b'}`,
              background: shop ? '#eff6ff' : '#fffbeb',
              color: shop ? '#1d4ed8' : '#b45309', fontWeight: 600,
            }}>
            🏪 {shop ? shop.shop_nm : '매장 선택'}
            {shop && (
              <span style={{ color: '#9ca3af', fontWeight: 400 }}>
                {shop.biz_no}{shop.split_no > 1 ? `-${shop.split_no}` : ''}
              </span>
            )}
            <span style={{ color: '#9ca3af', fontSize: 10 }}>▾</span>
          </button>
          {dirty && (
            <span style={{ fontSize: 10, fontWeight: 700, color: '#b45309',
                           background: '#fef3c7', padding: '2px 7px', borderRadius: 8 }}>
              저장 안 됨
            </span>
          )}
          {!dirty && readyCnt > 0 && (
            <span style={{ fontSize: 10, fontWeight: 700, color: '#1d4ed8',
                           background: '#dbeafe', padding: '2px 7px', borderRadius: 8 }}>
              배포 대기
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={`toolbar-btn${shop ? '' : ' disabled'}`}
                  onClick={() => setToolsOpen(true)} disabled={!shop}
                  title="배포·적용 이력, 표준 템플릿 저장, 다운로드 토큰">도구</button>
          <button type="button" className={`toolbar-btn${shop ? '' : ' disabled'}`}
                  onClick={() => setCopyOpen(true)} disabled={!shop}>가져오기</button>
          <button type="button" className={`toolbar-btn save${shop ? '' : ' disabled'}`}
                  onClick={doSave} disabled={!shop}>저장</button>
          <button type="button" className={`toolbar-btn search${shop ? '' : ' disabled'}`}
                  onClick={doPublish} disabled={!shop}>배포</button>
          <button type="button" className="toolbar-btn close" onClick={onClose}>닫기</button>
        </div>
      </div>

      {/* 본문 */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          {!shop && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10,
                          alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ color: '#9ca3af', fontSize: 13 }}>먼저 설정할 매장을 고르세요.</div>
              <button type="button" className="toolbar-btn search"
                      onClick={() => setShopOpen(true)}>🏪 매장 선택</button>
            </div>
          )}

          {shop && detail && detail.mode === 'form' && (detail.fresh || !detail.can_save) && (
            <div style={{ margin: 10, padding: '10px 12px', borderRadius: 4,
                          background: '#fffbeb', border: '1px solid #fde68a',
                          fontSize: 12, color: '#92400e', lineHeight: 1.6 }}>
              {detail.can_save ? (
                <>
                  이 매장은 매장 POS가 올린 설정이 아직 없습니다. (새로 설치하는 매장)
                  <br />[가져오기]로 표준 템플릿이나 잘 돌아가는 다른 매장 설정을 불러온 뒤 저장하고 배포하세요.
                  화면의 값이 그대로 매장에 적용되니, 이미 쓰고 있는 매장이면 매장에서 개점이나 마감을 한 번 한 뒤 다시 여세요.
                </>
              ) : (
                <>
                  POS별 설정은 매장 POS가 POS 목록을 올린 뒤에 만들 수 있습니다.
                  <br />매장에서 개점이나 마감을 한 번 하면 올라옵니다. 매장 전체에 걸리는 항목은 [매장 옵션]에서 먼저 저장할 수 있습니다.
                </>
              )}
            </div>
          )}

          {/* 표로 다루는 설정 — CubeStation 과 같은 화면 구성 (프린터 / 출력물 양식 / 화면 버튼) */}
          {shop && schema && isGrid && detail?.mode === 'grid' && detail?.group === group && GridPanel && (
            <GridPanel
              key={`${group}:${shop.accdt_id}`}
              rows={rows}
              shopRows={detail?.shop_rows || []}
              refs={detail?.refs || {}}
              onRowsChange={setRows}
              uidRef={uidRef}
              showMsg={showMsg}
              setConfirmDlg={setConfirmDlg}
            />
          )}

          {shop && schema && !isGrid && (
            <>
              {/* 편집할 단말 고르기 (POS별 설정) */}
              {schema?.row_select && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0,
                              padding: '6px 12px', background: '#f9fafb',
                              borderBottom: '1px solid #e5e7eb' }}>
                  <span style={{ fontSize: 12, color: '#374151' }}>
                    {schema.row_select.label}
                  </span>
                  <select value={rowId} onChange={e => switchRow(e.target.value)}
                          style={{ height: 26, fontSize: 12, border: '1px solid #ccc',
                                   borderRadius: 3, padding: '0 6px', minWidth: 200 }}>
                    {!selectRows.length && <option value="">(등록된 POS 없음)</option>}
                    {selectRows.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.id}{r.name && r.name !== r.id ? ` · ${r.name}` : ''}
                      </option>
                    ))}
                  </select>
                  <span style={{ fontSize: 11, color: '#6b7280' }}>
                    이 단말에만 적용됩니다. 매장 전체에 같이 걸리는 항목은 매장 옵션에 있습니다.
                  </span>
                </div>
              )}

              {/* 탭 */}
              <div className="tab-header" style={{ flexShrink: 0 }}>
                {(schema.tabs || []).map(t => (
                  <button key={t.key} type="button"
                    className={`tab-btn${activeTab === t.key ? ' active' : ''}`}
                    onClick={() => setActiveTab(t.key)}>{t.label}</button>
                ))}
                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center',
                              gap: 8, paddingRight: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4,
                                  fontSize: 11, color: '#374151', cursor: 'pointer' }}>
                    <input type="checkbox" checked={diffOnly}
                           onChange={e => setDiffOnly(e.target.checked)} />
                    매장 값과 다른 항목만
                  </label>
                  <span style={{ fontSize: 11, color: diffCount ? '#d97706' : '#9ca3af' }}>
                    차이 {diffCount}건
                  </span>
                </div>
              </div>

              {/* 옵션표 */}
              <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#fff' }}>
                <div style={{ display: 'flex', padding: '6px 10px', fontSize: 11,
                              color: '#6b7280', borderBottom: '1px solid #e5e7eb',
                              background: '#f9fafb' }}>
                  <span style={{ width: 120 }}>구분</span>
                  <span style={{ width: 240 }}>항목</span>
                  <span style={{ flex: 1 }}>내려보낼 값</span>
                  <span style={{ width: 160 }}>매장 현재 값</span>
                </div>
                <ShopCfgOptionTable
                  fields={tabFields}
                  form={form}
                  shopForm={detail?.shop_form}
                  diffOnly={diffOnly}
                  onChange={handleChange}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <ShopCfgShopDialog
        show={shopOpen} selectedId={shop?.accdt_id}
        onSelect={selectShop} onClose={() => setShopOpen(false)}
      />
      <ShopCfgCopyDialog show={copyOpen} group={group}
                         onClose={() => setCopyOpen(false)} onApply={applyCopy} />
      <ShopCfgToolsDialog
        show={toolsOpen} shop={shop} group={group}
        isCcMaster={isCcMaster} token={detail?.token}
        onClose={() => setToolsOpen(false)}
        onDone={() => shop && loadDetail(shop.accdt_id)}
        onMsg={showMsg}
      />
      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
                   onClose={() => setAlertMsg('')} />
    </div>
  );
}
