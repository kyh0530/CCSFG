/**
 * DdlChangeMng - DB 변경관리(DDL 등록)
 * CC 슈퍼 관리자(개발자) 전용. 사이드바 메뉴로는 등록하지 않고, DashboardHQ.jsx의
 * "DDL 관리" 버튼 → Mdi.jsx의 PAGE_MAP['m_ddl_change_mng']로 openSheet 직접 호출해서 연다.
 * h_id/s_id/shop_id 없음 (CUBE_ACCDT 공통).
 *
 * 흐름: 등록(DRAFT) → 승인(APPROVED)/반려(REJECTED) → 승인 건만 대상 서버(센터 DB) 선택 후
 * [적용] → 백엔드가 선택한 센터에 직접 접속해 DDL 실행, 서버별 성공/실패를 기록.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';
import './page-common.css';

const MENU_ID = 'm_ddl_change_mng';

const STATUS_LABEL = { DRAFT: '등록', APPROVED: '승인', REJECTED: '반려' };
const STATUS_COLOR = { DRAFT: '#6b7280', APPROVED: '#16a34a', REJECTED: '#dc2626' };
const EXEC_LABEL = { PENDING: '진행중', SUCCESS: '성공', FAILED: '실패' };
const EXEC_COLOR = { PENDING: '#d97706', SUCCESS: '#16a34a', FAILED: '#dc2626' };

const fmtDt = (v) => v ? String(v).replace('T', ' ').substring(0, 19) : '';

const StatusBadge = ({ status }) => (
  <span style={{
    display: 'inline-block', padding: '1px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700,
    color: '#fff', background: STATUS_COLOR[status] || '#9ca3af',
  }}>
    {STATUS_LABEL[status] || status || ''}
  </span>
);

const LIST_COLS = [
  { key: 'status', label: '상태', width: 60, align: 'center', format: (v) => STATUS_LABEL[v] || v || '' },
  { key: 'title', label: '제목', width: 200 },
  { key: 'target_table', label: '대상테이블', width: 120 },
  { key: 'req_usrid', label: '등록자', width: 80 },
  { key: 'req_dt', label: '등록일', width: 130, format: fmtDt },
  { key: 'appr_usrid', label: '승인자', width: 80 },
  { key: 'appr_dt', label: '승인일', width: 130, format: fmtDt },
];

const EMPTY_FORM = { title: '', target_table: '', ddl_sql: '', rollback_sql: '', reason: '' };

const taStyle = {
  width: '100%', fontFamily: "'Consolas','D2Coding',monospace", fontSize: 12,
  border: '1px solid #d1d5db', borderRadius: 3, padding: 6, resize: 'vertical', boxSizing: 'border-box',
};

const Field = ({ label, children }) => (
  <div style={{ marginBottom: 10 }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: '#374151', marginBottom: 3 }}>{label}</div>
    {children}
  </div>
);

const DdlChangeMng = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const applyCtrlRef = useRef(null);
  useEffect(() => () => applyCtrlRef.current?.abort(), []);

  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [list, setList] = useState([]);
  const [servers, setServers] = useState([]);

  const [selectedSeq, setSelectedSeq] = useState(null);
  const [detail, setDetail] = useState(null);   // 서버에서 받은 원본 상세(servers 포함)
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [applyServers, setApplyServers] = useState([]);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: undefined, onOk: null });

  /* ── 목록 조회 ── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/ddl-change-mng/list', { status: statusFilter });
      if (!data) return;
      setList(Array.isArray(data) ? data : []);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, apiFetch]);

  useEffect(() => { doSearch(); }, [statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 대상 서버 목록 (최초 1회) ── */
  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch('/api/ddl-change-mng/servers');
        if (data) setServers(Array.isArray(data) ? data : []);
      } catch (e) {
        console.error('서버 목록 조회 오류:', e);
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 상세 조회 ── */
  const loadDetail = useCallback(async (seq) => {
    try {
      const data = await apiFetch('/api/ddl-change-mng/detail', { seq });
      if (!data) return;
      setDetail(data);
      setForm({
        title: data.title || '', target_table: data.target_table || '',
        ddl_sql: data.ddl_sql || '', rollback_sql: data.rollback_sql || '', reason: data.reason || '',
      });
      setSelectedSeq(seq);
      setIsNew(false);
      setApplyServers([]);
    } catch (e) {
      showMsg('상세 조회 오류: ' + e.message, 'error');
    }
  }, [apiFetch]);

  const handleRowClick = (row) => { if (row?.seq) loadDetail(row.seq); };

  /* ── 신규 ── */
  const doNew = () => {
    setIsNew(true);
    setSelectedSeq(null);
    setDetail(null);
    setForm(EMPTY_FORM);
    setApplyServers([]);
  };

  /* ── 저장(등록/수정) ── */
  const doSave = async () => {
    if (!form.title.trim()) { showMsg('제목을 입력하세요.', 'warning'); return; }
    if (!form.ddl_sql.trim()) { showMsg('DDL SQL을 입력하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const body = { ...form, seq: isNew ? undefined : selectedSeq };
      const result = await apiFetch('/api/ddl-change-mng/save', null, {
        method: 'POST', body: JSON.stringify(body),
      });
      if (!result) return;
      showMsg('저장되었습니다.', 'success');
      await doSearch();
      await loadDetail(result.seq || selectedSeq);
    } catch (e) {
      showMsg('저장 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 승인/반려 ── */
  const doApprove = () => {
    if (!selectedSeq) return;
    setConfirmDlg({
      show: true, message: `"${form.title}" 건을 승인하시겠습니까?\n승인 후 대상 서버를 선택해 적용할 수 있습니다.`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        try {
          await apiFetch('/api/ddl-change-mng/approve', null, {
            method: 'POST', body: JSON.stringify({ seq: selectedSeq }),
          });
          showMsg('승인되었습니다.', 'success');
          await doSearch();
          await loadDetail(selectedSeq);
        } catch (e) {
          showMsg('승인 오류: ' + e.message, 'error');
        }
      },
    });
  };

  const doReject = () => {
    if (!selectedSeq) return;
    setConfirmDlg({
      show: true, type: 'warning', message: `"${form.title}" 건을 반려하시겠습니까?\n반려 후에는 상태를 되돌릴 수 없습니다.`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        try {
          await apiFetch('/api/ddl-change-mng/reject', null, {
            method: 'POST', body: JSON.stringify({ seq: selectedSeq }),
          });
          showMsg('반려되었습니다.', 'success');
          await doSearch();
          await loadDetail(selectedSeq);
        } catch (e) {
          showMsg('반려 오류: ' + e.message, 'error');
        }
      },
    });
  };

  /* ── 적용(선택 서버에 실제 DDL 실행) ── */
  const toggleApplyServer = (cc_id) => {
    setApplyServers(prev => prev.includes(cc_id) ? prev.filter(v => v !== cc_id) : [...prev, cc_id]);
  };

  const doApply = () => {
    if (!selectedSeq) return;
    if (applyServers.length === 0) { showMsg('적용할 서버를 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'warning',
      message: `다음 서버에 DDL을 실제로 실행합니다:\n\n${applyServers.join(', ')}\n\n` +
        `[대상 DDL 미리보기]\n${form.ddl_sql.slice(0, 300)}${form.ddl_sql.length > 300 ? '\n...(생략)' : ''}\n\n` +
        `되돌릴 수 없습니다. 진행하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const results = await apiFetch('/api/ddl-change-mng/apply', null, {
            method: 'POST', body: JSON.stringify({ seq: selectedSeq, cc_ids: applyServers }),
          });
          if (!results) return;
          const okCnt = results.filter(r => r.exec_status === 'SUCCESS').length;
          const failCnt = results.length - okCnt;
          showMsg(
            `적용 완료: 성공 ${okCnt}건${failCnt ? `, 실패 ${failCnt}건 (상세는 서버 목록 참고)` : ''}`,
            failCnt ? 'warning' : 'success',
          );
          await loadDetail(selectedSeq);
        } catch (e) {
          showMsg('적용 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const status = detail?.status;
  const canEdit = isNew || status === 'DRAFT';
  const dtlByCcId = {};
  (detail?.servers || []).forEach(s => { dtlByCcId[s.cc_id] = s; });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* 상단 툴바 (브랜드/매장 없음, CUBE_ACCDT 공통) */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '6px 10px', borderBottom: '1px solid #e5e7eb', background: '#f8f9fb', flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            fontSize: 10, fontWeight: 700, color: '#7c3aed', background: '#ede9fe',
            padding: '2px 8px', borderRadius: 10,
          }}>CUBE_ACCDT 공통</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>DB 변경관리 (DDL)</span>
          <select
            value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            style={{ ...INPUT_STYLE, height: 24, marginLeft: 8 }}
          >
            <option value="">전체 상태</option>
            <option value="DRAFT">등록(DRAFT)</option>
            <option value="APPROVED">승인(APPROVED)</option>
            <option value="REJECTED">반려(REJECTED)</option>
          </select>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={doNew} className="toolbar-btn new">신규</button>
          <button type="button" onClick={doSearch} className="toolbar-btn search">조회</button>
          <button type="button" onClick={onClose} className="toolbar-btn close">닫기</button>
        </div>
      </div>

      {/* 본문: 좌측 목록 + 우측 상세 */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <div style={{ width: '38%', minWidth: 300, overflow: 'hidden', flexShrink: 0 }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={LIST_COLS}
            data={list}
            onRowClick={handleRowClick}
            excelName="DB변경관리"
            emptyMessage="조회 버튼을 눌러 데이터를 조회하세요."
            showFooter={false}
          />
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '10px 14px', background: '#fff', borderLeft: '1px solid #e5e7eb' }}>
          {!isNew && !detail ? (
            <div style={{ textAlign: 'center', color: '#9ca3af', marginTop: 60, fontSize: 12 }}>
              좌측에서 항목을 선택하거나 [신규]를 눌러 DDL을 등록하세요
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{isNew ? '신규 등록' : `#${selectedSeq}`}</span>
                {!isNew && <StatusBadge status={status} />}
              </div>

              <Field label="제목">
                <ClearableInput
                  value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  onClear={() => setForm(f => ({ ...f, title: '' }))}
                  placeholder="예: goods 테이블 GD_DESC_ENG 컬럼 추가" className="placeholder-faint"
                  style={{ ...INPUT_STYLE, width: '100%' }} disabled={!canEdit}
                />
              </Field>

              <Field label="대상 테이블 (참고용)">
                <ClearableInput
                  value={form.target_table} onChange={e => setForm(f => ({ ...f, target_table: e.target.value }))}
                  onClear={() => setForm(f => ({ ...f, target_table: '' }))}
                  placeholder="예: GOODS" className="placeholder-faint"
                  style={{ ...INPUT_STYLE, width: '100%' }} disabled={!canEdit}
                />
              </Field>

              <Field label="DDL SQL (배치 구분은 단독 줄에 GO)">
                <textarea
                  value={form.ddl_sql} onChange={e => setForm(f => ({ ...f, ddl_sql: e.target.value }))}
                  rows={10} style={taStyle} disabled={!canEdit}
                  placeholder={"ALTER TABLE GOODS ADD GD_DESC_ENG NVARCHAR(500) NULL;\nGO"}
                />
              </Field>

              <Field label="롤백 SQL (선택, 참고용)">
                <textarea
                  value={form.rollback_sql} onChange={e => setForm(f => ({ ...f, rollback_sql: e.target.value }))}
                  rows={4} style={taStyle} disabled={!canEdit}
                />
              </Field>

              <Field label="사유/배경">
                <textarea
                  value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))}
                  rows={3} style={{ ...taStyle, fontFamily: 'inherit' }} disabled={!canEdit}
                />
              </Field>

              {canEdit && (
                <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
                  <button type="button" className="toolbar-btn save" onClick={doSave}>저장</button>
                </div>
              )}

              {!isNew && status === 'DRAFT' && (
                <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
                  <button type="button" className="toolbar-btn save" onClick={doApprove}>승인</button>
                  <button type="button" className="toolbar-btn delete" onClick={doReject}>반려</button>
                </div>
              )}

              {!isNew && status === 'APPROVED' && (
                <div style={{ border: '1px solid #e5e7eb', borderRadius: 4, padding: 10, marginTop: 4 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>적용 대상 서버 선택</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
                    {servers.map(s => {
                      const dtl = dtlByCcId[s.cc_id];
                      return (
                        <label key={s.cc_id} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                          <input
                            type="checkbox" checked={applyServers.includes(s.cc_id)}
                            onChange={() => toggleApplyServer(s.cc_id)}
                          />
                          {s.cc_id}
                          {dtl && (
                            <span style={{
                              fontSize: 10, fontWeight: 700, color: '#fff', borderRadius: 8,
                              padding: '0 6px', background: EXEC_COLOR[dtl.exec_status] || '#9ca3af',
                            }} title={dtl.exec_msg || ''}>
                              {EXEC_LABEL[dtl.exec_status] || dtl.exec_status}
                            </span>
                          )}
                        </label>
                      );
                    })}
                    {servers.length === 0 && <span style={{ fontSize: 11, color: '#9ca3af' }}>설정된 서버가 없습니다.</span>}
                  </div>
                  <button type="button" className="toolbar-btn save" onClick={doApply}>적용</button>
                </div>
              )}

              {!isNew && (detail?.servers || []).length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>서버별 적용 이력</div>
                  <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#f3f4f6' }}>
                        <th style={{ textAlign: 'left', padding: 4, border: '1px solid #e5e7eb' }}>서버</th>
                        <th style={{ textAlign: 'left', padding: 4, border: '1px solid #e5e7eb' }}>결과</th>
                        <th style={{ textAlign: 'left', padding: 4, border: '1px solid #e5e7eb' }}>실행자</th>
                        <th style={{ textAlign: 'left', padding: 4, border: '1px solid #e5e7eb' }}>실행일시</th>
                        <th style={{ textAlign: 'left', padding: 4, border: '1px solid #e5e7eb' }}>메시지</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.servers.map(s => (
                        <tr key={s.cc_id}>
                          <td style={{ padding: 4, border: '1px solid #e5e7eb' }}>{s.cc_id}</td>
                          <td style={{ padding: 4, border: '1px solid #e5e7eb', color: EXEC_COLOR[s.exec_status] }}>
                            {EXEC_LABEL[s.exec_status] || s.exec_status}
                          </td>
                          <td style={{ padding: 4, border: '1px solid #e5e7eb' }}>{s.exec_usrid}</td>
                          <td style={{ padding: 4, border: '1px solid #e5e7eb' }}>{fmtDt(s.exec_dt)}</td>
                          <td style={{ padding: 4, border: '1px solid #e5e7eb' }}>{s.exec_msg}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DdlChangeMng;
