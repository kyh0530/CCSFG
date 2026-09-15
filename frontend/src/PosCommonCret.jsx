/**
 * PosCommonCret - POS 공용 마스터 (m_pos_common_cret)
 *
 * 프린터 기종과 기능 카탈로그는 운영 중인 모든 POS 가 같은 목록을 쓴다.
 * 매장별로 둘 이유가 없어 인증 DB(CUBE_ACCDT)에 한 벌만 두고 전 매장이 같은 것을 받아간다.
 *
 * 전 매장에 영향을 주므로 CC 마스터만 접근한다.
 * 씨앗은 손으로 넣지 않는다 — 기준 매장 한 곳의 CubeStation 이 /api/shop-cfg/upload 로
 * 한 번 올리면 여기 초안으로 들어오고, 확인 후 배포한다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_pos_common_cret';

export default function PosCommonCret({ user, onClose }) {
  const [meta, setMeta] = useState([]);
  const [kind, setKind] = useState('');
  const [data, setData] = useState([]);
  const [info, setInfo] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const showMsg = useCallback((m, t = 'info') => { setAlertMsg(m); setAlertType(t); }, []);

  const uidRef = useRef(0);
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const spec = useMemo(() => meta.find(m => m.kind === kind) || null, [meta, kind]);

  /* 컬럼 정의도 백엔드가 준다 — 화면에 하드코딩하지 않는다 */
  const columns = useMemo(() => {
    if (!spec) return [];
    return spec.columns.map(c => ({
      key: c.key,
      label: c.label,
      width: c.width || 110,
      type: c.type === 'num' ? 'num' : undefined,
      noSum: true,
      editable: !c.readonly,
    }));
  }, [spec]);

  useEffect(() => {
    (async () => {
      try {
        const d = await apiFetchRaw('/api/pos-common-cret/meta', null, {});
        setMeta(d?.kinds || []);
        if (d?.kinds?.length) setKind(d.kinds[0].kind);
      } catch (e) {
        showMsg(`정의를 불러오지 못했습니다: ${e.message}`, 'error');
      }
    })();
  }, [showMsg]);

  const doSearch = useCallback(async (k) => {
    const target = k || kind;
    if (!target) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/pos-common-cret/list',
        { kind: target }, { signal: ctrl.signal });
      if (!d) return;
      setData((d.rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setInfo(d);
      setDirty(false);
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg(`조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [kind, showMsg]);

  useEffect(() => { if (kind) doSearch(kind); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchKind = (k) => {
    if (k === kind) return;
    if (dirty) {
      setConfirmDlg({
        show: true, type: 'warning',
        message: '저장하지 않은 변경이 있습니다. 다른 목록으로 이동할까요?',
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); setKind(k); },
      });
      return;
    }
    setKind(k);
  };

  /* 필터가 없는 화면이라 인덱스와 원본이 어긋나지 않지만,
     등록 화면 공통 규칙대로 _uid 로 원본을 찾는다 */
  const dataRef = useRef(data);
  dataRef.current = data;
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = dataRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => (r._uid === target._uid ? { ...r, [key]: value } : r)));
    setDirty(true);
  }, []);

  const doNew = () => {
    if (!spec) return;
    const row = { _uid: ++uidRef.current, live_yn: 'Y' };
    spec.columns.forEach(c => { if (!(c.key in row)) row[c.key] = ''; });
    setData(prev => [...prev, row]);
    setDirty(true);
  };

  const doSave = async () => {
    if (!spec) return;
    setLoading(true);
    try {
      const rows = data.map(({ _uid, ...r }) => r);   // eslint-disable-line no-unused-vars
      const d = await apiFetchRaw('/api/pos-common-cret/save', null, {
        method: 'POST', body: JSON.stringify({ kind, rows }),
      });
      setDirty(false);
      await doSearch(kind);
      showMsg(d?.changed ? `저장했습니다 (${d.rows}건). 전 매장에 내려보내려면 [배포]를 누르세요.`
                         : '바뀐 내용이 없습니다.', d?.changed ? 'success' : 'info');
    } catch (e) {
      showMsg(`저장 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  };

  const doPublish = () => {
    if (dirty) { showMsg('저장하지 않은 변경이 있습니다. 먼저 저장하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'warning',
      message: `${spec?.label} 목록을 전 매장에 내려보낼까요?\n모든 매장의 POS 가 다음 확인 때 이 목록으로 바뀝니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/pos-common-cret/publish', null, {
            method: 'POST', body: JSON.stringify({ kind }),
          });
          await doSearch(kind);
          showMsg('배포했습니다.', 'success');
        } catch (e) {
          showMsg(`배포 오류: ${e.message}`, 'error');
        } finally { setLoading(false); }
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
                  overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '6px 10px', borderBottom: '1px solid #e5e7eb',
                    background: '#f8f9fb', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', background: '#ede9fe',
                         padding: '2px 8px', borderRadius: 10 }}>CUBE_ACCDT 공통</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>POS 공용 마스터</span>
          <span style={{ fontSize: 11, color: '#6b7280' }}>전 매장이 같은 목록을 씁니다</span>
          {dirty && (
            <span style={{ fontSize: 10, fontWeight: 700, color: '#b45309',
                           background: '#fef3c7', padding: '2px 7px', borderRadius: 8 }}>
              저장 안 됨
            </span>
          )}
          {!dirty && info?.apply_st === 'DRAFT' && info?.exists && (
            <span style={{ fontSize: 10, fontWeight: 700, color: '#b45309',
                           background: '#fef3c7', padding: '2px 7px', borderRadius: 8 }}>
              배포 대기
            </span>
          )}
          {!dirty && info?.apply_st === 'READY' && (
            <span style={{ fontSize: 10, fontWeight: 700, color: '#047857',
                           background: '#d1fae5', padding: '2px 7px', borderRadius: 8 }}>
              배포됨 v{info.ver}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="toolbar-btn new" onClick={doNew}>행 추가</button>
          <button type="button" className="toolbar-btn search" onClick={() => doSearch()}>조회</button>
          <button type="button" className="toolbar-btn save" onClick={doSave}>저장</button>
          <button type="button" className="toolbar-btn" onClick={doPublish}>배포</button>
          <button type="button" className="toolbar-btn close" onClick={onClose}>닫기</button>
        </div>
      </div>

      <div className="tab-header" style={{ flexShrink: 0 }}>
        {meta.map(m => (
          <button key={m.kind} type="button"
            className={`tab-btn${kind === m.kind ? ' active' : ''}`}
            onClick={() => switchKind(m.kind)}>{m.label}</button>
        ))}
      </div>

      {spec?.tip && (
        <div style={{ padding: '6px 12px', fontSize: 11, color: '#4b5563',
                      background: '#f9fafb', borderBottom: '1px solid #e5e7eb', flexShrink: 0 }}>
          {spec.tip}
          {!info?.exists && searched && (
            <span style={{ color: '#b45309', marginLeft: 8 }}>
              아직 목록이 없습니다. 기준 매장의 CubeStation 이 한 번 올리면 여기 초안으로 들어옵니다.
            </span>
          )}
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={kind || 'dw_1'}
          columns={columns}
          data={data}
          onCellChange={handleCellChange}
          excelName={spec?.label || 'POS공용마스터'}
          emptyMessage={searched ? '등록된 내용이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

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
