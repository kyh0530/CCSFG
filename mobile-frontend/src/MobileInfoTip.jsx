/**
 * MobileInfoTip.jsx – 모바일 공용 도움말 툴팁 (?)
 *
 * PC 의 InfoTip.jsx 와 같은 리치 텍스트 마크업을 쓴다.
 *   [헤더]            골드색 볼드 (섹션 구분)
 *   **텍스트**        흰색 볼드
 *   {#4ade80}텍스트{/}  지정 색상
 *
 * 터치 기기를 고려해 마우스 오버와 탭 양쪽으로 열린다.
 * position:fixed + zIndex 9999 라 카드가 overflow:hidden 이어도 잘리지 않는다.
 * (부모 카드에는 overflow:'visible' 을 주는 것이 안전하다)
 *
 * ※ 기존 화면들은 저마다 같은 InfoTip 을 복사해 두고 있다. 신규 화면은 이 파일을 쓴다.
 */
import { useState, useRef } from 'react';

/* ── 리치텍스트 파서 ── */
const parseInline = (text) => {
  const parts = [];
  const regex = /\*\*(.+?)\*\*|\{(#[0-9a-fA-F]{3,8})\}(.+?)\{\/\}/g;
  let lastIdx = 0, match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    if (match[1]) parts.push(<b key={match.index} style={{ color:'#fff', fontWeight:700 }}>{match[1]}</b>);
    else if (match[2] && match[3]) parts.push(<span key={match.index} style={{ color:match[2], fontWeight:600 }}>{match[3]}</span>);
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts.length ? parts : text;
};

const parseRichText = (text) => {
  if (!text) return null;
  return text.split('\n').map((line, li) => {
    const hdr = line.match(/^\[(.+?)\](.*)$/);
    if (hdr) return (
      <div key={li} style={{ marginTop: li > 0 ? 6 : 0, marginBottom: 2 }}>
        <span style={{ color:'#fbbf24', fontWeight:700, fontSize:11.5 }}>{hdr[1]}</span>
        {hdr[2] && <span>{parseInline(hdr[2])}</span>}
      </div>
    );
    return <div key={li}>{parseInline(line)}</div>;
  });
};

/* ── InfoTip (모바일 터치) ── */
const InfoTip = ({ text }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });
  const ref = useRef(null);
  const open = () => {
    if (ref.current) {
      const r = ref.current.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const above = r.top > 96;
      setPos({ top: above ? r.top - 8 : r.bottom + 8, left: Math.min(Math.max(cx, 130), window.innerWidth - 130), below: !above });
    }
    setShow(true);
  };
  const close = () => setShow(false);
  return (
    <span ref={ref} style={{ display:'inline-flex', alignItems:'center', marginLeft:4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={e => { e.stopPropagation(); show ? close() : open(); }}>
      <span style={{
        width:14, height:14, borderRadius:'50%', background:'#e5e7eb',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        fontSize:9, fontWeight:700, color:'#6b7280', cursor:'help', lineHeight:1,
      }}>?</span>
      {show && (
        <div style={{
          position:'fixed', top:pos.top, left:pos.left,
          transform: pos.below ? 'translate(-50%,0)' : 'translate(-50%,-100%)',
          background:'#1f2937', color:'#f9fafb', fontSize:11, lineHeight:'1.5',
          padding:'8px 12px', borderRadius:8, whiteSpace:'pre-line', width:240,
          boxShadow:'0 4px 16px rgba(0,0,0,.3)', zIndex:9999, fontWeight:400,
          pointerEvents:'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position:'absolute',
            ...(pos.below
              ? { bottom:'100%', borderBottom:'5px solid #1f2937', borderTop:'none' }
              : { top:'100%', borderTop:'5px solid #1f2937', borderBottom:'none' }),
            left:'50%', transform:'translateX(-50%)',
            width:0, height:0, borderLeft:'5px solid transparent', borderRight:'5px solid transparent',
          }} />
        </div>
      )}
    </span>
  );
};

export default InfoTip;
