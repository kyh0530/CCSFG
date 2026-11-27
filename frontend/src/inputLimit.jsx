/**
 * inputLimit.jsx – 입력 길이 한도 (DB varchar 바이트 기준) 공용  [CCSFG]
 *
 * 센터 DB 문자 칸은 varchar(바이트) — 한글 등 영문 외 글자는 2바이트(cp949), 영문·숫자·기호는 1바이트.
 * 한도를 넘기면 DB 가 '데이터 잘림' 오류로 저장 전체를 거부하므로, 화면에서 미리 막고 남은 길이를 보여 준다.
 * 서버도 같은 기준으로 한 번 더 막는다 (backend common_db.check_varchar_bytes).
 *
 *  - byteLen(s)              : 바이트 수
 *  - limitBytes(s, max)      : 한도까지만 잘라 줌 (입력 중 초과 차단)
 *  - limitText(max)          : '한글 5자(영문·숫자 10자)까지'
 *  - <ByteHint value max />  : 입력칸 아래 안내 '한글 5자(영문·숫자 10자)까지 · 6/10'
 * 사용: BsnFreeform.jsx(메모·도레 정보), MemoCretDialog.jsx(PB w_memo_cret 공용 — 영업일보·취소 분석), DataGrid.jsx(col.maxBytes), BsnSvcCrgTermRtv.jsx(지급 메모)
 */
import React from 'react';

export const byteLen = (s) => {
  let n = 0;
  for (const ch of String(s ?? '')) n += ch.charCodeAt(0) < 128 ? 1 : 2;
  return n;
};

export const limitBytes = (s, max) => {
  if (!max) return s;
  let n = 0; let out = '';
  for (const ch of String(s ?? '')) {
    const w = ch.charCodeAt(0) < 128 ? 1 : 2;
    if (n + w > max) break;
    n += w; out += ch;
  }
  return out;
};

export const limitText = (max) => `한글 ${Math.floor(max / 2)}자(영문·숫자 ${max}자)까지`;

export const ByteHint = ({ value, max, style }) => {
  const n = byteLen(value);
  const near = n >= max * 0.9;
  return (
    <div style={{ fontSize: 11, color: near ? '#b45309' : '#9ca3af', marginTop: 3, ...style }}>
      {limitText(max)} 입력할 수 있습니다 · {n}/{max}
    </div>
  );
};
