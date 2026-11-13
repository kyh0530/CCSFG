/**
 * IfFtpDialog – 첨부 파일관리 공용 창  [CCSFG 2026-11-09]
 *
 * PB 원본: w_if_ftp_cret ('첨부 파일관리' — 여러 화면이 같이 쓰는 창). 한 건에 파일 5개: [올리기]·[내려받기]·[미리보기]·[삭제]
 *  - 서버: backend/if_ftp_router.py (/api/if-ftp) · if_ftp_db.py (FTP '{본사}/{종류}', IF_FTP, 그 건의 IFF_NO)
 *  - props: show · kind(종류, 예 'EXPENSE_ENTRY') · target({ h_id, s_id, shop_id, dt, no, id } — 그 건의 키, 종류별 키는 if_ftp_db.KINDS) · title(창 위 이름)
 *  - 서버가 can_read=false 로 주면(일용직 — 근태 관리자 아님) 미리보기·내려받기·삭제 버튼을 막는다 (PB wf_security)
 *           onClose(changed, info) — 올리기·지우기를 했으면 changed=true, info = { iff_no, files } (화면이 '첨부파일' 칸을 고치게)
 *  - 저장 안 된 새 줄은 부르지 않는다 (PB '내역 저장 후 파일 등록이 가능합니다.') — 서버도 막음
 *  - 미리보기: 브라우저가 열 수 있는 파일(그림·PDF 등)은 새 탭, 아니면 내려받기
 * 사용: ExpenseEntryCret (입출금 내역 등록) · DepartmentEntryCret (기안 관리: 고정비 DEPARTMENT_FIXED·기안 DEPARTMENT_ENTRY)
 *       · ShopCret (매장 등록 SHOP) · SuaCret (일용직 관리 SUSER_ARBEIT·SUSER_WORK) · ExpenseEntryShopRtv (매장별 입출금 분석 EXPENSE_ENTRY)
 */
import React, { useEffect, useRef, useState } from 'react';
import { apiFetchRaw } from './fetchUtils';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';

const S = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(15,23,42,.35)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  box: { width: 'min(620px, 94vw)', background: '#fff', borderRadius: 10, boxShadow: '0 12px 40px rgba(0,0,0,.25)', overflow: 'hidden',
    fontFamily: "'Malgun Gothic','맑은 고딕',sans-serif", position: 'relative' },
  head: { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid #e5e7eb', background: '#f8fafc', fontSize: 14, fontWeight: 700 },
  btn: { height: 26, padding: '0 10px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', cursor: 'pointer', whiteSpace: 'nowrap' },
  row: { display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderBottom: '1px solid #f1f5f9', fontSize: 12 },
  name: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.3 },
};
const VIEWABLE = /\.(pdf|png|jpe?g|gif|bmp|webp|txt)$/i;

const IfFtpDialog = ({ show, kind, target, title, onClose }) => {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ text: '', type: 'info' });
  const [confirm, setConfirm] = useState(null);
  const changedRef = useRef(false);
  const fileRef = useRef(null);
  const slotRef = useRef(0);

  const params = { kind, ...(target || {}) };
  const load = async () => {
    try {
      setData(await apiFetchRaw('/api/if-ftp/files', params));
    } catch (e) {
      setMsg({ text: '첨부파일 조회 오류: ' + (e?.message || e), type: 'error' });
    }
  };
  useEffect(() => {
    if (!show) return;
    changedRef.current = false;
    setData(null);
    load();
  }, [show, kind, JSON.stringify(target || {})]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!show) return null;

  const upload = async (file) => {
    const slot = slotRef.current;
    const fd = new FormData();
    Object.entries(params).forEach(([k, v]) => fd.append(k, v ?? ''));
    fd.append('slot', String(slot));
    fd.append('file', file);
    setBusy(`${slot}번 칸에 올리는 중…`);
    try {
      const d = await apiFetchRaw('/api/if-ftp/upload', null, { method: 'POST', body: fd });
      if (d) { setData((p) => ({ ...p, ...d })); changedRef.current = true; }
    } catch (e) {
      setMsg({ text: '파일 올리기 오류: ' + (e?.message || e), type: 'error' });
    } finally {
      setBusy('');
    }
  };
  const getBlob = async (slot, view) => apiFetchRaw('/api/if-ftp/file', { ...params, slot, view: view ? 'true' : 'false' }, { responseType: 'blob' });
  const download = async (slot, name) => {
    setBusy('받는 중…');
    try {
      const b = await getBlob(slot, false);
      const url = URL.createObjectURL(b);
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setMsg({ text: '내려받기 오류: ' + (e?.message || e), type: 'error' });
    } finally {
      setBusy('');
    }
  };
  const preview = async (slot, name) => {
    if (!VIEWABLE.test(name)) { download(slot, name); return; }
    const w = window.open('', '_blank');   // 팝업 차단을 피하려고 누른 즉시 창을 연다
    setBusy('여는 중…');
    try {
      const b = await getBlob(slot, true);
      const url = URL.createObjectURL(b);
      if (w) w.location.href = url; else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (e) {
      if (w) w.close();
      setMsg({ text: '미리보기 오류: ' + (e?.message || e), type: 'error' });
    } finally {
      setBusy('');
    }
  };
  const remove = (slot, name) => setConfirm({
    message: `${name} 파일을 삭제하시겠습니까?`,   // PB 문구
    onOk: async () => {
      setConfirm(null);
      setBusy('지우는 중…');
      try {
        const d = await apiFetchRaw('/api/if-ftp/delete', null, { method: 'POST', body: JSON.stringify({ ...params, slot }) });
        if (d) { setData((p) => ({ ...p, ...d })); changedRef.current = true; setMsg({ text: `${name} 삭제가 완료되었습니다.`, type: 'success' }); }   // PB 문구
      } catch (e) {
        setMsg({ text: '파일 지우기 오류: ' + (e?.message || e), type: 'error' });
      } finally {
        setBusy('');
      }
    },
  });

  const files = data?.files || ['', '', '', '', ''];
  const ready = data && data.ftp_ready !== false;
  // 일용직(SUSER_ARBEIT)처럼 관리자만 열 수 있는 종류 — 서버가 can_read 로 알려줌 (PB wf_security: 내려받기·미리보기·삭제)
  const canRead = data?.can_read !== false;
  const noRead = canRead ? undefined : '권한이 없어 해당 기능을 사용할 수 없습니다. 관리자에게 문의해 주세요.';
  return (
    <div style={S.overlay}>
      <div style={S.box}>
        <div style={S.head}>
          <span style={{ flex: 1 }}>📎 {title ? `${title} ` : ''}첨부 파일관리</span>
          <button type="button" style={S.btn} onClick={() => onClose?.(changedRef.current, data)} disabled={!!busy}>닫기</button>
        </div>
        {data && !ready && (
          <div style={{ padding: '10px 14px', color: '#b91c1c', fontSize: 12 }}>등록된 FTP 정보가 없습니다. FTP 환경 설정을 확인하세요.</div>
        )}
        {[1, 2, 3, 4, 5].map((slot) => {
          const nm = files[slot - 1];
          return (
            <div key={slot} style={S.row}>
              <span style={{ width: 22, color: '#6b7280' }}>{slot}.</span>
              <span style={{ ...S.name, color: nm ? '#111827' : '#cbd5e1' }} title={nm || ''}>{nm || '(비어 있음)'}</span>
              {nm ? (
                <>
                  <button type="button" style={S.btn} disabled={!!busy || !ready || !canRead} title={noRead} onClick={() => preview(slot, nm)}>미리보기</button>
                  <button type="button" style={S.btn} disabled={!!busy || !ready || !canRead} title={noRead} onClick={() => download(slot, nm)}>내려받기</button>
                  <button type="button" style={{ ...S.btn, color: '#b91c1c' }} disabled={!!busy || !ready || !canRead} title={noRead} onClick={() => remove(slot, nm)}>삭제</button>
                </>
              ) : (
                <button type="button" style={S.btn} disabled={!!busy || !ready || !data?.exists}
                  onClick={() => { slotRef.current = slot; fileRef.current?.click(); }}>올리기</button>
              )}
            </div>
          );
        })}
        <div style={{ padding: '8px 14px', fontSize: 11, color: '#6b7280', display: 'flex', gap: 8 }}>
          <span style={{ flex: 1 }}>5개의 파일을 저장할 수 있습니다. (한 파일 50MB 까지)</span>
          {busy && <span style={{ color: '#2563eb' }}>{busy}</span>}
        </div>
        <input ref={fileRef} type="file" style={{ display: 'none' }}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
      </div>
      <ConfirmDialog show={!!confirm} type="error" message={confirm?.message || ''} onConfirm={confirm?.onOk} onCancel={() => setConfirm(null)} />
      <AlertDialog show={!!msg.text} message={msg.text} type={msg.type} onClose={() => setMsg({ text: '', type: 'info' })} />
    </div>
  );
};

export default IfFtpDialog;
