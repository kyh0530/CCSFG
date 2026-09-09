/**
 * SuserWorkMonImport – 근무표 일괄등록 (엑셀 업로드)
 *
 * 직원 근무표 관리(월간 캘린더)에서 [엑셀 전환]으로 내려받은 파일을 외부에서 작성한 뒤
 * 다시 올려 여러 직원의 한 달치를 한 번에 반영한다.
 *
 * 인식하는 표 모양 (내려받은 파일과 동일)
 *   직원        | 1(월) | 2(화) | ... | 근무일 | 총시간 | 직원ID
 *   홍길동 (정) | 오픈  |       | ... |   20   |  160   | 0001
 *
 *  - 직원 행은 직원ID가 있으면 그것으로, 없으면 직원명으로 찾는다
 *  - 칸의 값은 시프트 약어나 이름 (팔레트에 보이는 그 이름)
 *  - '근무자', '시간합' 같은 합계 행과 요약 열은 자동으로 건너뛴다
 *
 * 적용하면 화면에만 반영되고, 최종 저장은 상단 [저장] 버튼에서 한다.
 */
import React, { useState, useCallback, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';

/* 비교용 정규화 — 공백 제거 + 소문자 */
const norm = (v) => String(v ?? '').replace(/\s+/g, '').toLowerCase();

/* '홍길동 (정)' → '홍길동' */
const stripEmpSt = (nm) => String(nm ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();

/* 합계 행 등 직원이 아닌 행 */
const SKIP_NAMES = new Set(['근무자', '시간합', '합계', '계', '근무일', '총시간', '직원', '직원명', '성명', '이름']);

/* 표(2차원 배열)를 근무표 변경 목록으로 해석 */
const parseTable = (aoa, { shifts, staff, daysInMonth }) => {
  const warnings = [];
  const result = { rows: [], warnings, headerRow: -1 };

  if (!aoa || aoa.length === 0) {
    warnings.push('읽을 내용이 없습니다.');
    return result;
  }

  /* ── 1) 머리글 행 찾기: 1, 2, 3 ... 처럼 날짜가 이어지는 행 ── */
  let headerRow = -1, dayCols = null, idCol = -1, nameCol = -1;
  const limit = Math.min(aoa.length, 15);
  for (let r = 0; r < limit; r++) {
    const row = aoa[r] || [];
    const cols = [];
    for (let c = 0; c < row.length; c++) {
      const m = String(row[c] ?? '').trim().match(/^(\d{1,2})/);
      if (!m) continue;
      const d = parseInt(m[1], 10);
      if (d >= 1 && d <= 31) cols.push({ c, d });
    }
    // 날짜가 1부터 차례로 7개 이상 이어져야 머리글로 인정
    if (cols.length >= 7 && cols[0].d === 1) {
      let ok = true;
      for (let i = 1; i < cols.length; i++) {
        if (cols[i].d !== cols[i - 1].d + 1) { ok = false; break; }
      }
      if (ok) { headerRow = r; dayCols = cols; break; }
    }
  }

  if (headerRow < 0) {
    warnings.push('날짜(1, 2, 3 ...) 머리글을 찾지 못했습니다. 화면에서 [엑셀 전환]으로 내려받은 파일 모양 그대로 올려주세요.');
    return result;
  }
  result.headerRow = headerRow;

  const header = aoa[headerRow] || [];
  for (let c = 0; c < header.length; c++) {
    const h = norm(header[c]);
    if (!h) continue;
    if (idCol < 0 && (h === '직원id' || h === 'suser_id' || h === '사번')) idCol = c;
    if (nameCol < 0 && (h === '직원' || h === '직원명' || h === '성명' || h === '이름')) nameCol = c;
  }
  if (nameCol < 0) nameCol = 0;

  /* ── 2) 찾아보기용 색인 ── */
  const staffById = new Map();
  const staffByName = new Map();     // 이름 → 직원 배열 (동명이인 판별용)
  for (const s of staff) {
    staffById.set(norm(s.SUSER_ID), s);
    // 엑셀이 '0001'을 숫자 1로 바꿔 저장하는 경우가 있어 앞의 0을 뗀 값으로도 찾을 수 있게 둔다
    const digits = String(s.SUSER_ID ?? '').replace(/^0+/, '');
    if (digits && !staffById.has(digits)) staffById.set(digits, s);
    const key = norm(stripEmpSt(s.SUSER_NM));
    if (!staffByName.has(key)) staffByName.set(key, []);
    staffByName.get(key).push(s);
  }

  const shiftByKey = new Map();
  for (const sh of shifts) {
    for (const k of [sh.SUWS_PRT_NM, sh.SUWS_NM, sh.SUWS_ID]) {
      const key = norm(k);
      if (key && !shiftByKey.has(key)) shiftByKey.set(key, sh);
    }
  }

  /* ── 3) 직원 행 해석 ── */
  const unknownShift = new Set();
  const unknownStaff = new Set();
  const seen = new Set();

  for (let r = headerRow + 1; r < aoa.length; r++) {
    const row = aoa[r] || [];
    const rawName = String(row[nameCol] ?? '').trim();
    const rawId = idCol >= 0 ? String(row[idCol] ?? '').trim() : '';
    if (!rawName && !rawId) continue;
    if (SKIP_NAMES.has(stripEmpSt(rawName))) continue;

    let emp = rawId ? (staffById.get(norm(rawId))
                      || staffById.get(String(rawId).replace(/^0+/, ''))) : null;
    if (!emp) {
      const cand = staffByName.get(norm(stripEmpSt(rawName))) || [];
      if (cand.length === 1) {
        emp = cand[0];
      } else if (cand.length > 1) {
        unknownStaff.add(`${rawName} (같은 이름이 ${cand.length}명입니다. 내려받은 파일의 직원ID 열을 남겨주세요)`);
        continue;
      } else {
        if (rawName) unknownStaff.add(rawName);
        continue;
      }
    }
    if (seen.has(emp.SUSER_ID)) continue;   // 같은 직원이 두 줄이면 첫 줄만
    seen.add(emp.SUSER_ID);

    for (const { c, d } of dayCols) {
      if (d > daysInMonth) continue;
      const text = String(row[c] ?? '').trim();
      if (!text) {
        result.rows.push({ suserId: emp.SUSER_ID, suserNm: emp.SUSER_NM, day: d, shift: null });
        continue;
      }
      const sh = shiftByKey.get(norm(text));
      if (!sh) { unknownShift.add(text); continue; }
      result.rows.push({ suserId: emp.SUSER_ID, suserNm: emp.SUSER_NM, day: d, shift: sh });
    }
  }

  if (unknownStaff.size > 0) {
    const list = [...unknownStaff];
    warnings.push(`직원을 찾지 못해 건너뛴 행: ${list.slice(0, 10).join(', ')}${list.length > 10 ? ` 외 ${list.length - 10}건` : ''}`);
  }
  if (unknownShift.size > 0) {
    const list = [...unknownShift];
    warnings.push(`등록된 시프트에 없는 값이라 건너뛴 칸: ${list.slice(0, 10).join(', ')}${list.length > 10 ? ` 외 ${list.length - 10}건` : ''}`);
  }
  if (result.rows.length === 0 && warnings.length === 0) {
    warnings.push('적용할 내용을 찾지 못했습니다.');
  }
  return result;
};

const box = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 10000,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  panel: {
    background: '#fff', borderRadius: 10, width: 720, maxWidth: '92vw',
    maxHeight: '88vh', display: 'flex', flexDirection: 'column',
    boxShadow: '0 10px 40px rgba(0,0,0,0.25)',
  },
  head: {
    padding: '12px 16px', borderBottom: '1px solid #e5e7eb',
    fontSize: 14, fontWeight: 700, color: '#111827',
    display: 'flex', alignItems: 'center', gap: 6,
  },
  body: { padding: '14px 16px', overflowY: 'auto', flex: 1 },
  foot: {
    padding: '10px 16px', borderTop: '1px solid #e5e7eb',
    display: 'flex', justifyContent: 'flex-end', gap: 8,
  },
  btn: {
    height: 30, padding: '0 14px', fontSize: 12, fontWeight: 600,
    border: '1px solid #d1d5db', background: '#fff', color: '#374151',
    borderRadius: 6, cursor: 'pointer',
  },
  btnMain: {
    height: 30, padding: '0 16px', fontSize: 12, fontWeight: 700,
    border: 'none', background: '#1d4ed8', color: '#fff',
    borderRadius: 6, cursor: 'pointer',
  },
  drop: (on) => ({
    border: `2px dashed ${on ? '#1d4ed8' : '#d1d5db'}`,
    background: on ? '#eff6ff' : '#f9fafb',
    borderRadius: 8, padding: '18px 12px', textAlign: 'center',
    fontSize: 12, color: '#6b7280', cursor: 'pointer',
  }),
  guide: {
    background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e40af',
    borderRadius: 6, padding: '8px 12px', fontSize: 12, lineHeight: 1.6,
  },
  warn: {
    background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e',
    borderRadius: 6, padding: '8px 12px', fontSize: 12, lineHeight: 1.6, marginTop: 8,
  },
  statBox: { display: 'flex', gap: 8, marginTop: 10 },
  stat: (color) => ({
    flex: 1, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
    padding: '8px 10px', textAlign: 'center', borderTop: `3px solid ${color}`,
  }),
};

export default function SuserWorkMonImport({
  show, shifts = [], staff = [], year, month, daysInMonth, onApply, onClose,
}) {
  const [parsed, setParsed] = useState(null);
  const [srcName, setSrcName] = useState('');
  const [clearEmpty, setClearEmpty] = useState(true);
  const [dropOn, setDropOn] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  const reset = useCallback(() => {
    setParsed(null); setSrcName(''); setError('');
  }, []);

  const handleAoa = useCallback((aoa, name) => {
    try {
      const r = parseTable(aoa, { shifts, staff, daysInMonth });
      setParsed(r);
      setSrcName(name);
      setError('');
    } catch (e) {
      setError('파일을 읽지 못했습니다: ' + e.message);
      setParsed(null);
    }
  }, [shifts, staff, daysInMonth]);

  const readFile = useCallback(async (file) => {
    if (!file) return;
    const nm = (file.name || '').toLowerCase();
    if (!/\.(xlsx|xls)$/.test(nm)) {
      setError('엑셀 파일(.xlsx, .xls)만 올릴 수 있습니다.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
      handleAoa(aoa, file.name);
    } catch (e) {
      setError('파일을 읽지 못했습니다: ' + e.message);
    }
  }, [handleAoa]);

  /* 적용 대상 — 빈칸 처리 옵션 반영 */
  const target = useMemo(() => {
    if (!parsed) return { list: [], assign: 0, clear: 0, empCnt: 0, byEmp: [] };
    const list = clearEmpty ? parsed.rows : parsed.rows.filter(r => r.shift);
    const assign = list.filter(r => r.shift).length;
    const clear = list.length - assign;
    const m = new Map();
    for (const r of list) {
      if (!m.has(r.suserId)) m.set(r.suserId, { nm: r.suserNm, a: 0, c: 0 });
      const e = m.get(r.suserId);
      if (r.shift) e.a++; else e.c++;
    }
    return { list, assign, clear, empCnt: m.size, byEmp: [...m.values()] };
  }, [parsed, clearEmpty]);

  if (!show) return null;

  const shiftNames = shifts.slice(0, 4).map(s => s.SUWS_PRT_NM || s.SUWS_NM).join(', ');

  return (
    <div style={box.overlay} onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div style={box.panel}>
        <div style={box.head}>
          📥 근무표 일괄등록
          <span style={{ fontSize: 12, fontWeight: 500, color: '#6b7280' }}>
            {year}년 {month}월
          </span>
        </div>

        <div style={box.body}>
          <div style={box.guide}>
            화면에서 <b>[엑셀 전환]</b>으로 내려받은 파일에 시프트 이름을 채워 넣고 그대로 올리면 됩니다.
            칸에는 {shiftNames ? <b>{shiftNames}</b> : '시프트 이름'} 처럼
            화면 위쪽 배정 단추에 보이는 이름을 적습니다.
            현재 보고 있는 <b>{year}년 {month}월</b>에 적용됩니다.
          </div>

          {/* 파일 올리기 */}
          <div
            style={{ ...box.drop(dropOn), marginTop: 10 }}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDropOn(true); }}
            onDragLeave={() => setDropOn(false)}
            onDrop={(e) => { e.preventDefault(); setDropOn(false); readFile(e.dataTransfer.files?.[0]); }}
          >
            <div style={{ fontSize: 20, marginBottom: 4 }}>📄</div>
            엑셀 파일을 여기에 끌어다 놓거나 클릭해서 선택하세요 (.xlsx)
            {srcName && <div style={{ marginTop: 6, color: '#1d4ed8', fontWeight: 600 }}>{srcName}</div>}
          </div>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }}
            onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }} />

          {error && (
            <div style={{ ...box.warn, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' }}>
              {error}
            </div>
          )}

          {/* 결과 미리보기 */}
          {parsed && (
            <div style={{ marginTop: 14, borderTop: '1px solid #e5e7eb', paddingTop: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#374151', cursor: 'pointer' }}>
                <input type="checkbox" checked={clearEmpty} onChange={(e) => setClearEmpty(e.target.checked)} />
                <span>파일에서 <b>빈칸</b>인 날짜는 배정을 <b>해제</b>합니다 (체크를 풀면 빈칸은 그대로 둡니다)</span>
              </label>

              <div style={box.statBox}>
                <div style={box.stat('#1d4ed8')}>
                  <div style={{ fontSize: 10, color: '#9ca3af' }}>배정</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{target.assign}</div>
                </div>
                <div style={box.stat('#dc2626')}>
                  <div style={{ fontSize: 10, color: '#9ca3af' }}>해제</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{target.clear}</div>
                </div>
                <div style={box.stat('#16a34a')}>
                  <div style={{ fontSize: 10, color: '#9ca3af' }}>직원</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{target.empCnt}</div>
                </div>
              </div>

              {parsed.warnings.map((w, i) => <div key={i} style={box.warn}>⚠ {w}</div>)}

              {target.byEmp.length > 0 && (
                <div style={{ marginTop: 10, maxHeight: 150, overflowY: 'auto', border: '1px solid #e5e7eb', borderRadius: 6 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        <th style={{ textAlign: 'left', padding: '5px 10px', color: '#6b7280', fontWeight: 600 }}>직원</th>
                        <th style={{ textAlign: 'right', padding: '5px 10px', color: '#6b7280', fontWeight: 600 }}>배정</th>
                        <th style={{ textAlign: 'right', padding: '5px 10px', color: '#6b7280', fontWeight: 600 }}>해제</th>
                      </tr>
                    </thead>
                    <tbody>
                      {target.byEmp.map((e, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '4px 10px' }}>{e.nm}</td>
                          <td style={{ padding: '4px 10px', textAlign: 'right' }}>{e.a}</td>
                          <td style={{ padding: '4px 10px', textAlign: 'right', color: e.c ? '#dc2626' : '#9ca3af' }}>{e.c}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ marginTop: 8, fontSize: 11, color: '#6b7280' }}>
                적용하면 화면에 먼저 반영됩니다. 확인 후 위쪽 <b>[저장]</b> 단추를 눌러야 최종 저장됩니다.
                이미 출근을 찍은 날은 기록이 지워지지 않습니다.
              </div>
            </div>
          )}
        </div>

        <div style={box.foot}>
          {parsed && <button type="button" style={box.btn} onClick={reset}>다시 선택</button>}
          <button type="button" style={box.btn} onClick={onClose}>취소</button>
          <button type="button"
            style={{ ...box.btnMain, opacity: target.list.length ? 1 : 0.45, cursor: target.list.length ? 'pointer' : 'default' }}
            disabled={!target.list.length}
            onClick={() => { onApply?.(target.list); onClose?.(); }}>
            화면에 적용 ({target.list.length}건)
          </button>
        </div>
      </div>
    </div>
  );
}
