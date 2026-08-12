/**
 * InfoTip – 공통 툴팁 컴포넌트
 * position: fixed + getBoundingClientRect() 사용 (absolute 금지 - 부모 overflow에 잘림)
 * createPortal(document.body) 필수 — 조상에 transform/animation(예: fadeUp)이 있으면
 *   그 조상이 fixed의 containing block이 되어 툴팁이 뷰포트가 아닌 카드 기준으로 배치됨(=화면 밖).
 *   포털로 body에 렌더해 항상 뷰포트 기준 고정.
 * zIndex: 9999
 * 뷰포트 경계 내 자동 배치 (위/아래 flip + maxHeight 스크롤)
 */
import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';

const parseInline = (text) => {
  // 1차: {#color}...{/} 색상 마크업 처리
  const colorParts = [];
  const colorRegex = /\{(#[0-9a-fA-F]{3,8})\}(.+?)\{\/\}/g;
  let lastIdx = 0;
  let match;
  while ((match = colorRegex.exec(text)) !== null) {
    if (match.index > lastIdx) colorParts.push({ type: 'text', value: text.slice(lastIdx, match.index) });
    colorParts.push({ type: 'color', color: match[1], value: match[2] });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) colorParts.push({ type: 'text', value: text.slice(lastIdx) });
  if (!colorParts.length) colorParts.push({ type: 'text', value: text });

  // 2차: 각 파트에서 **bold** 처리
  const result = [];
  let ki = 0;
  for (const part of colorParts) {
    if (part.type === 'color') {
      // 색상 파트 내부의 **bold** 처리
      const boldRegex = /\*\*(.+?)\*\*/g;
      let bLast = 0;
      let bMatch;
      const inner = [];
      while ((bMatch = boldRegex.exec(part.value)) !== null) {
        if (bMatch.index > bLast) inner.push(part.value.slice(bLast, bMatch.index));
        inner.push(<b key={`b${ki++}`} style={{ fontWeight:700 }}>{bMatch[1]}</b>);
        bLast = bMatch.index + bMatch[0].length;
      }
      if (bLast < part.value.length) inner.push(part.value.slice(bLast));
      result.push(<span key={`c${ki++}`} style={{ color: part.color, fontWeight: 600 }}>{inner.length ? inner : part.value}</span>);
    } else {
      // 일반 텍스트의 **bold** 처리
      const boldRegex = /\*\*(.+?)\*\*/g;
      let bLast = 0;
      let bMatch;
      while ((bMatch = boldRegex.exec(part.value)) !== null) {
        if (bMatch.index > bLast) result.push(part.value.slice(bLast, bMatch.index));
        result.push(<b key={`b${ki++}`} style={{ color: '#fff', fontWeight: 700 }}>{bMatch[1]}</b>);
        bLast = bMatch.index + bMatch[0].length;
      }
      if (bLast < part.value.length) result.push(part.value.slice(bLast));
    }
  }
  return result.length ? result : text;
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

      // left가 뷰포트 밖으로 넘어가지 않도록 clamp (툴팁 실제 반너비 기준)
      const halfW = (customWidth || 280) / 2;
      const rawLeft = rect.left + rect.width / 2;
      const left = Math.max(halfW + margin, Math.min(rawLeft, window.innerWidth - halfW - margin));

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
      {show && createPortal(
        <div style={{
          position:'fixed', top: pos.top, left: pos.left,
          transform: pos.flip ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          background:'#1f2937', color:'#d1d5db', fontSize:11, lineHeight:'1.6',
          padding:'10px 14px', borderRadius:8, whiteSpace:'pre-line',
          width: customWidth || 280, maxWidth: customWidth ? customWidth + 100 : 380,
          overflow: 'visible',  // 툴팁은 스크롤바 없이 내용에 맞춰 표시 (flip으로 넓은 쪽 배치)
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
        </div>,
        document.body
      )}
    </span>
  );
};

export default InfoTip;
