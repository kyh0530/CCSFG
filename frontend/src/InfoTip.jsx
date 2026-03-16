/**
 * InfoTip – 공통 툴팁 컴포넌트
 * position: fixed + getBoundingClientRect() 사용 (absolute 금지 - 부모 overflow에 잘림)
 * zIndex: 9999
 * 뷰포트 경계 내 자동 배치 (위/아래 flip + maxHeight 스크롤)
 */
import React, { useState, useRef } from 'react';

const parseInline = (text) => {
  const parts = [];
  const regex = /\*\*(.+?)\*\*|\{(#[0-9a-fA-F]{3,8})\}(.+?)\{\/\}/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    if (match[1]) {
      parts.push(<b key={match.index} style={{ color:'#fff', fontWeight:700 }}>{match[1]}</b>);
    } else if (match[2] && match[3]) {
      parts.push(<span key={match.index} style={{ color:match[2], fontWeight:600 }}>{match[3]}</span>);
    }
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts.length ? parts : text;
};

const parseRichText = (text) => {
  if (!text) return null;
  const lines = text.split('\n');
  return lines.map((line, li) => {
    const hdrMatch = line.match(/^\[(.+?)\](.*)$/);
    if (hdrMatch) {
      return (
        <div key={li} style={{ marginTop: li > 0 ? 6 : 0, marginBottom: 2 }}>
          <span style={{ color:'#fbbf24', fontWeight:700, fontSize:11.5 }}>{hdrMatch[1]}</span>
          {hdrMatch[2] && <span>{parseInline(hdrMatch[2])}</span>}
        </div>
      );
    }
    return <div key={li}>{parseInline(line)}</div>;
  });
};

const InfoTip = ({ text, width: customWidth }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, flip: false, maxH: 400 });
  const ref = useRef(null);

  const handleEnter = () => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const vh = window.innerHeight;
      const spaceAbove = rect.top;
      const spaceBelow = vh - rect.bottom;
      const margin = 16; // 뷰포트 가장자리 여백

      // 아래 공간이 더 넓으면 아래로, 아니면 위로
      const flip = spaceBelow > spaceAbove;

      // left가 뷰포트 밖으로 넘어가지 않도록 clamp
      const rawLeft = rect.left + rect.width / 2;
      const left = Math.max(150, Math.min(rawLeft, window.innerWidth - 150));

      if (flip) {
        const maxH = Math.min(spaceBelow - margin, 400);
        setPos({ top: rect.bottom + 8, left, flip: true, maxH });
      } else {
        const maxH = Math.min(spaceAbove - margin, 400);
        setPos({ top: rect.top - 8, left, flip: false, maxH });
      }
    }
    setShow(true);
  };

  return (
    <span ref={ref} style={{ display:'inline-flex', alignItems:'center', marginLeft:4 }}
          onMouseEnter={handleEnter} onMouseLeave={() => setShow(false)}>
      <span style={{
        width:14, height:14, borderRadius:'50%', background:'#e5e7eb',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        fontSize:9, fontWeight:700, color:'#6b7280', cursor:'help', lineHeight:1,
      }}>?</span>
      {show && (
        <div style={{
          position:'fixed', top: pos.top, left: pos.left,
          transform: pos.flip ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          background:'#1f2937', color:'#d1d5db', fontSize:11, lineHeight:'1.6',
          padding:'10px 14px', borderRadius:8, whiteSpace:'pre-line',
          width: customWidth || 280, maxWidth: customWidth ? customWidth + 100 : 380,
          boxShadow:'0 4px 16px rgba(0,0,0,.2)', zIndex:9999, fontWeight:400,
          pointerEvents:'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position:'absolute',
            ...(pos.flip
              ? { bottom:'100%', left:'50%', transform:'translateX(-50%)',
                  width:0, height:0, borderLeft:'5px solid transparent',
                  borderRight:'5px solid transparent', borderBottom:'5px solid #1f2937' }
              : { top:'100%', left:'50%', transform:'translateX(-50%)',
                  width:0, height:0, borderLeft:'5px solid transparent',
                  borderRight:'5px solid transparent', borderTop:'5px solid #1f2937' }
            ),
          }} />
        </div>
      )}
    </span>
  );
};

export default InfoTip;
