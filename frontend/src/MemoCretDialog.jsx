/**
 * MemoCretDialog.jsx – PB w_memo_cret(제목 · 내역 입력) 공용 창  [CCSFG 2026-11-26]
 *
 *  <MemoCretDialog title value max rows hint note busy onOk={(text) => …} onCancel />
 *   - max : DB varchar 바이트 한도 → limitBytes 로 막고 ByteHint 로 안내 (§25)
 *   - hint: 칸 위 작은 글('내역' 옆), note: 칸 아래 안내
 * 사용: BsnFreeform.jsx(영업일보 메모), BsnCclTermAnalysis.jsx(취소 양식 취소 상세사유)
 */
import React, { useState, useEffect, useRef } from 'react';
import { ByteHint, limitBytes } from './inputLimit';

const MemoCretDialog = ({ title, value = '', max, rows = 3, hint = '', note = '', busy = false, okLabel = '확인', onOk, onCancel }) => {
  const [text, setText] = useState(max ? limitBytes(value ?? '', max) : (value ?? ''));
  const ref = useRef(null);
  useEffect(() => { ref.current?.select(); }, []);
  return (
    <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', width: 460, maxWidth: '96vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', borderRadius: 4, boxShadow: '0 10px 30px rgba(0,0,0,.2)' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', fontWeight: 700 }}>{title}</div>
        <div style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 6 }}>내역{hint ? ` ${hint}` : ''}</div>
          <textarea ref={ref} value={text} rows={rows} onChange={(e) => setText(max ? limitBytes(e.target.value, max) : e.target.value)}
            style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, padding: 8, border: '1px solid #ccc', borderRadius: 3 }} />
          {max ? <ByteHint value={text} max={max} /> : null}
          {note ? <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 6 }}>{note}</div> : null}
        </div>
        <div style={{ padding: '10px 16px', borderTop: '1px solid #e5e7eb', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="tbtn" style={{ padding: '6px 14px' }} onClick={onCancel}>닫기</button>
          <button type="button" className="tbtn go" disabled={busy} onClick={() => onOk(text)}
            style={{ padding: '6px 14px', background: 'var(--sfg-primary, #184221)', color: '#fff', border: 'none' }}>{okLabel}</button>
        </div>
      </div>
    </div>
  );
};

export default MemoCretDialog;
