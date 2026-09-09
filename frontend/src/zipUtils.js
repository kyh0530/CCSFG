/**
 * zipUtils - 브라우저에서 ZIP 파일을 만드는 최소 구현 (store 방식 = 무압축).
 *
 * JSZip 같은 외부 라이브러리를 추가하지 않으려고 직접 작성했다.
 * "텍스트 파일 수십~수백 개를 한 번에 내려받기"(QR 카드 발행 등) 용도에만 쓴다.
 * 압축을 하지 않으므로 수십 MB 이상 바이너리 묶음에는 적합하지 않다.
 *
 * 참고: APPNOTE.TXT 4.3 (local file header / central directory / EOCD, 전부 little-endian)
 */

/* CRC-32 (IEEE 802.3) 테이블 — ZIP 엔트리마다 필요 */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

const crc32 = (bytes) => {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
};

/* DOS 날짜/시간 (1980년 기준, 초는 2초 단위) */
const dosDateTime = (d) => ({
  time: ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF,
  date: (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF,
});

/**
 * 파일 목록을 ZIP Blob 으로 묶는다.
 * @param {Array<{name: string, data: string|Uint8Array}>} files 문자열은 UTF-8로 인코딩된다
 * @param {Date} when 파일 타임스탬프 (기본 현재시각)
 * @returns {Blob} application/zip
 */
export function createZip(files, when = new Date()) {
  const enc = new TextEncoder();
  const { time, date } = dosDateTime(when);

  let localTotal = 0;
  let centralTotal = 0;
  const entries = files.map((f) => {
    const nameBytes = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const e = { nameBytes, data, crc: crc32(data), offset: localTotal };
    localTotal += 30 + nameBytes.length + data.length;
    centralTotal += 46 + nameBytes.length;
    return e;
  });

  const buf = new Uint8Array(localTotal + centralTotal + 22);
  const view = new DataView(buf.buffer);
  let p = 0;
  const u32 = (v) => { view.setUint32(p, v, true); p += 4; };
  const u16 = (v) => { view.setUint16(p, v, true); p += 2; };
  const raw = (b) => { buf.set(b, p); p += b.length; };

  // ── 로컬 파일 헤더 + 데이터 ──
  for (const e of entries) {
    u32(0x04034B50);            // 시그니처
    u16(20);                    // 필요 버전 2.0
    u16(0x0800);                // 플래그 — 파일명 UTF-8
    u16(0);                     // 압축방식 0 = store
    u16(time); u16(date);
    u32(e.crc);
    u32(e.data.length);         // 압축 크기 (무압축이라 원본과 동일)
    u32(e.data.length);         // 원본 크기
    u16(e.nameBytes.length); u16(0);
    raw(e.nameBytes); raw(e.data);
  }

  // ── 중앙 디렉터리 ──
  const cdOffset = p;
  for (const e of entries) {
    u32(0x02014B50);
    u16(20); u16(20);           // 만든 버전 / 필요 버전
    u16(0x0800); u16(0);
    u16(time); u16(date);
    u32(e.crc);
    u32(e.data.length); u32(e.data.length);
    u16(e.nameBytes.length);
    u16(0); u16(0);             // extra / comment 길이
    u16(0); u16(0); u32(0);     // 디스크번호 / 내부속성 / 외부속성
    u32(e.offset);
    raw(e.nameBytes);
  }
  const cdSize = p - cdOffset;

  // ── EOCD ──
  u32(0x06054B50);
  u16(0); u16(0);
  u16(entries.length); u16(entries.length);
  u32(cdSize); u32(cdOffset);
  u16(0);

  return new Blob([buf], { type: 'application/zip' });
}

/** Blob 을 파일로 저장 (a[download] 클릭 후 objectURL 즉시 해제) */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 다운로드가 시작될 시간을 준 뒤 해제 (즉시 revoke 하면 일부 브라우저에서 취소됨)
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
