/**
 * 클릭형 도움말 팝오버 (HelpPopover.jsx)
 *
 *  - 작은 ? 마크를 누르면 바로 아래에 도움말 상자가 열린다. 바깥 클릭 / ESC / 마크 다시 클릭으로 닫힘.
 *  - InfoTip(마우스를 올리면 뜨는 툴팁)과 달리 손으로 눌러 여는 방식이라
 *    내용이 길거나 목록·강조가 필요한 안내에 쓴다. 마우스가 없는 태블릿에서도 열 수 있다.
 *  - 부모가 overflow:hidden 이어도 잘리지 않게 body 포털 + position:fixed 로 띄운다
 *    (GoodsAddFctCret 의 SortHelpPopover 와 같은 방식).
 *
 * 사용:
 *   <HelpPopover title="POS별 분류 노출 도움말" width={440}>
 *     <div style={HelpPopover.H}>소제목</div>
 *     <ul style={HelpPopover.UL}><li>내용</li></ul>
 *   </HelpPopover>
 *   label="도움말" 을 주면 마크 앞에 글자를 함께 보여준다.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';

const HelpPopover = ({ title, width = 420, label, children }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 60, left: 8 });
  const btnRef = useRef(null);

  /* 마크 바로 아래, 화면 밖으로 나가지 않게 좌우 보정 */
  const place = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
    setPos({ top: r.bottom + 6, left });
  }, [width]);

  const toggle = useCallback(() => {
    if (!open) place();
    setOpen(o => !o);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  return (
    <>
      <button type="button" ref={btnRef} onClick={toggle} aria-label={title || '도움말'}
        style={{ ...st.btn, ...(open ? st.btnOn : {}) }}>
        {label && <span style={{ fontSize: 11, color: '#6b7280' }}>{label}</span>}
        <span style={{ ...st.mark, ...(open ? st.markOn : {}) }}>?</span>
      </button>
      {open && createPortal(
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
          <div role="dialog" aria-label={title} style={{ ...st.box, top: pos.top, left: pos.left, width }}>
            <div style={st.head}>
              <span style={{ fontWeight: 700, fontSize: 13, color: '#111827' }}>{title}</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="닫기" style={st.close}>✕</button>
            </div>
            {children}
          </div>
        </>,
        document.body,
      )}
    </>
  );
};

/* 본문에서 쓰는 소제목 / 목록 스타일 (화면마다 다시 정의하지 않도록 함께 내보낸다) */
HelpPopover.H  = { fontWeight: 700, color: '#111827', margin: '10px 0 4px' };
HelpPopover.H0 = { fontWeight: 700, color: '#111827', margin: '0 0 4px' };
HelpPopover.UL = { margin: 0, paddingLeft: 17 };

const st = {
  btn: {
    display: 'inline-flex', alignItems: 'center', gap: 3, padding: 0, margin: 0,
    border: 'none', background: 'transparent', cursor: 'pointer', lineHeight: 1,
  },
  btnOn: {},
  mark: {
    width: 15, height: 15, borderRadius: '50%', background: '#e5e7eb',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 10, fontWeight: 700, color: '#6b7280', lineHeight: 1,
    border: '1px solid transparent',
  },
  markOn: { background: '#eff6ff', color: '#2563eb', borderColor: '#2563eb' },
  box: {
    position: 'fixed', zIndex: 9999,
    background: '#fff', border: '1px solid #d1d5db', borderRadius: 8,
    boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '10px 14px 12px',
    fontSize: 12, color: '#374151', lineHeight: 1.7, textAlign: 'left',
    maxHeight: 'calc(100vh - 80px)', overflowY: 'auto',
  },
  head: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 4, paddingBottom: 6, borderBottom: '1px solid #f3f4f6',
  },
  close: {
    border: 'none', background: 'transparent', cursor: 'pointer',
    fontSize: 12, color: '#9ca3af', padding: '0 2px', lineHeight: 1,
  },
};

export default HelpPopover;
