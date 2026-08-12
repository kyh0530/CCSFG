/**
 * ScaleBarcodeEditor – 저울 바코드 설정 (ID_ENV / IDE_ST='G')
 *
 * 이식 원본: CubeStation `frontend/src/pages/IdEnvCret.jsx` (PB w_id_env_cret)
 * 차이점: CubeStation 은 매장 로컬 1행 편집이지만, 여기는 본사(CC)에서
 *         (h_id, s_id, shop_id) 스코프로 세팅한다. 저장한 값은 CubeStation
 *         master_sync 가 매장 id_env 로 내려주고, POS 가 저울 바코드를 해석한다.
 *
 * 저울이 출력한 바코드에는 상품코드·금액·단가·수량이 '자릿수'로 박혀 있다.
 * 그 자릿수 정의가 이 화면의 값이며, 상품의 단가체계(GD_UC_ST)가
 *   'W' 저울단가       → 수량(중량) = 바코드 금액 ÷ 단가
 *   'H' 중량금액단가   → 수량·단가·금액을 바코드에서 각각
 * 로 해석된다.
 *
 * Props: h_id, s_id, b_id, shop_id
 * 저장은 화면 안에 버튼을 두지 않고 useImperativeHandle 로 부모(LabelPrint)의
 * 상단 툴바 [저장] 버튼에 노출한다. (SuserWorkMon 과 같은 패턴)
 */
import {
  useState, useEffect, useRef, useMemo, useCallback,
  forwardRef, useImperativeHandle,
} from 'react';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

/* 자릿수 행 정의 — [키, 라벨, 시작컬럼, 종료컬럼, 색상, 설명] */
const ROWS = [
  { key: 'A', name: '상품코드 자리', fm: 'IDE_FM_ID',     to: 'IDE_TO_ID',     color: '#dc2626',
    desc: '바코드에서 상품을 구분하는 번호가 들어있는 위치' },
  { key: 'B', name: '금액 자리',     fm: 'IDE_FM_AMT',    to: 'IDE_TO_AMT',    color: '#2563eb',
    desc: '저울이 찍은 판매금액 위치. 시작과 종료가 같으면 금액을 쓰지 않습니다' },
  { key: 'C', name: '단가 자리',     fm: 'IDE_FM_UC',     to: 'IDE_TO_UC',     color: '#16a34a',
    desc: '상품의 단가 체계가 [중량금액단가]일 때만 사용합니다' },
  { key: 'D', name: '수량(중량) 자리', fm: 'IDE_FM_QTY',  to: 'IDE_TO_QTY',    color: '#d97706',
    desc: '상품의 단가 체계가 [중량금액단가]일 때만 사용합니다' },
  { key: 'E', name: '유효기한 자리', fm: 'IDE_FM_EXPIRY', to: 'IDE_TO_EXPIRY', color: '#7c3aed',
    desc: '저울 라벨에 유효기한이 찍히는 위치. 쓰지 않으면 0' },
];

const PREFIX_COLOR = '#334155';

const DEFAULT_ENV = {
  IDE_FM_ID: 0, IDE_TO_ID: 0,
  IDE_FM_AMT: 0, IDE_TO_AMT: 0,
  IDE_FM_UC: 0, IDE_TO_UC: 0,
  IDE_FM_QTY: 0, IDE_TO_QTY: 0,
  IDE_FM_EXPIRY: 0, IDE_TO_EXPIRY: 0,
  IDE_PRE_FIX: '',
  IDE_FM_PRE_FIX: 1,
  IDE_CP: 0,
  IDE_AVB_ID: '',
  LIVE_YN: 'Y',
  MEMO: '',
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** PB mid(s, start, len) — 1-based, 범위 밖이면 '' */
const mid = (s, start, len) => {
  if (!s || start < 1 || len < 1) return '';
  return s.substring(start - 1, start - 1 + len);
};

/** PB dec(s) — 숫자가 아니면 0 */
const dec = (s) => {
  const t = (s || '').trim();
  if (!t) return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
};

/** API 응답 row → 화면 상태 (대·소문자 컬럼 모두 수용) */
const rowToEnv = (row) => {
  const next = { ...DEFAULT_ENV };
  for (const k of Object.keys(DEFAULT_ENV)) {
    const v = row[k] ?? row[k.toLowerCase()];
    if (v === null || v === undefined) continue;
    next[k] = typeof DEFAULT_ENV[k] === 'number' ? num(v) : String(v);
  }
  // PB f_pos_env.srf:959 — PRE-FIX 시작자리 0 은 1 로 본다
  if (!next.IDE_FM_PRE_FIX) next.IDE_FM_PRE_FIX = 1;
  return next;
};

const rangeLen = (env, row) => {
  const fm = num(env[row.fm]);
  const to = num(env[row.to]);
  if (fm <= 0 || to <= 0 || to < fm) return 0;
  return to - fm + 1;
};

const ScaleBarcodeEditor = forwardRef(function ScaleBarcodeEditor(
  { h_id, s_id, b_id, shop_id }, ref,
) {
  const [env, setEnv] = useState({ ...DEFAULT_ENV });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [existed, setExisted] = useState(false);
  const [sample, setSample] = useState('');

  const [alertState, setAlertState] = useState({ msg: '', type: 'info' });
  const showAlert = (msg, type = 'info') => setAlertState({ msg, type });

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* 설정 로드 */
  useEffect(() => {
    if (!h_id || !s_id || !shop_id) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    (async () => {
      try {
        const d = await apiFetchRaw('/api/scale-env/get',
          { h_id, s_id, shop_id }, { signal: ctrl.signal });
        if (d) {
          setEnv(rowToEnv(d));
          setExisted(true);
        } else {
          setEnv({ ...DEFAULT_ENV });
          setExisted(false);
        }
      } catch (e) {
        if (e.name === 'AbortError') return;
        showAlert('저울 바코드 설정 조회 오류: ' + e.message, 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [h_id, s_id, shop_id]);

  const update = (key, val) => setEnv(prev => ({ ...prev, [key]: val }));
  const updateNum = (key, val) => {
    if (val === '') { update(key, 0); return; }
    const n = Math.floor(Number(val));
    if (Number.isNaN(n)) return;
    update(key, Math.max(0, Math.min(99, n)));
  };

  /* ── 자릿수 맵 (위치 1..N 이 어떤 영역인지) ──
     PB _mid 가 1-based 로 자르는 것과 동일한 기준. 겹치면 중복으로 표시한다. */
  const posMap = useMemo(() => {
    const prefix = String(env.IDE_PRE_FIX || '');
    const fmPre = num(env.IDE_FM_PRE_FIX) || 1;
    const ends = [
      num(env.IDE_CP),
      ...ROWS.map(r => num(env[r.to])),
      prefix ? fmPre + prefix.length - 1 : 0,
    ];
    const total = Math.max(0, ...ends);
    if (!total) return { total: 0, cells: [], dupCount: 0 };

    const cells = [];
    let dupCount = 0;
    for (let p = 1; p <= total; p += 1) {
      const owners = ROWS.filter(r => {
        const fm = num(env[r.fm]);
        const to = num(env[r.to]);
        return fm > 0 && to >= fm && p >= fm && p <= to;
      });
      const inPrefix = !!prefix && p >= fmPre && p < fmPre + prefix.length;
      if (owners.length > 1) dupCount += 1;
      cells.push({
        pos: p,
        owners,
        inPrefix,
        prefixChar: inPrefix ? prefix[p - fmPre] : '',
        overflow: num(env.IDE_CP) > 0 && p > num(env.IDE_CP),
      });
    }
    return { total, cells, dupCount };
  }, [env]);

  /* ── 샘플 바코드 해석 (백엔드 parse_scale_barcode 와 동일 로직) ── */
  const decoded = useMemo(() => {
    const code = (sample || '').trim();
    if (!code) return null;

    const ideCp = num(env.IDE_CP);
    if (ideCp > 0 && code.length !== ideCp && code.length !== 13) {
      return { ok: false, reason: `길이 ${code.length}자 — 설정(${ideCp}자)·EAN-13 어느 쪽도 아니라 저울 해석 대상이 아닙니다.` };
    }

    const fmAmt = num(env.IDE_FM_AMT), toAmt = num(env.IDE_TO_AMT);
    const out = {
      ok: true,
      isScale: true,
      code:   mid(code, num(env.IDE_FM_ID), num(env.IDE_TO_ID) - num(env.IDE_FM_ID) + 1),
      price:  fmAmt === toAmt ? 0 : dec(mid(code, fmAmt, toAmt - fmAmt + 1)),
      uc:     dec(mid(code, num(env.IDE_FM_UC), num(env.IDE_TO_UC) - num(env.IDE_FM_UC) + 1)),
      qty:    dec(mid(code, num(env.IDE_FM_QTY), num(env.IDE_TO_QTY) - num(env.IDE_FM_QTY) + 1)),
      expiry: mid(code, num(env.IDE_FM_EXPIRY), num(env.IDE_TO_EXPIRY) - num(env.IDE_FM_EXPIRY) + 1),
      reason: '',
    };

    // 관리 예외 바코드 — prefix 일치 시 저울 해석 제외
    const avb = String(env.IDE_AVB_ID || '').trim();
    if (avb) {
      for (const raw of avb.split(';')) {
        const token = raw.trim();
        if (!token) continue;
        if (code.slice(0, token.length) === token) {
          out.isScale = false;
          out.code = code;
          out.reason = `관리 예외 바코드 '${token}' 로 시작 — 일반 상품 바코드로 조회합니다.`;
          return out;
        }
      }
    }

    // 저울회사 PRE-FIX — 미설정이면 저울 해석 안 함
    const prefix = String(env.IDE_PRE_FIX || '');
    if (!prefix) {
      out.isScale = false;
      out.code = code;
      out.reason = '저울 PRE-FIX 가 비어 있어 저울 해석을 하지 않습니다.';
      return out;
    }
    const fmPre = num(env.IDE_FM_PRE_FIX) || 1;
    if (mid(code, fmPre, prefix.length) !== prefix) {
      out.isScale = false;
      out.code = code;
      out.reason = `${fmPre}번째 자리부터가 PRE-FIX '${prefix}' 와 달라 저울 바코드가 아닙니다.`;
      return out;
    }
    return out;
  }, [sample, env]);

  const handleSave = useCallback(async () => {
    if (!h_id || !s_id || !shop_id) { showAlert('브랜드·매장을 선택하세요.', 'warning'); return; }

    for (const r of ROWS) {
      const fm = num(env[r.fm]);
      const to = num(env[r.to]);
      if (to < fm) { showAlert(`${r.name}: 종료(${to})가 시작(${fm})보다 작습니다.`, 'warning'); return; }
    }
    if (String(env.IDE_PRE_FIX || '').length > 10) {
      showAlert('저울 PRE-FIX 는 10자 이내여야 합니다.', 'warning'); return;
    }
    if (String(env.IDE_AVB_ID || '').length > 100) {
      showAlert('관리 예외 바코드는 100자 이내여야 합니다.', 'warning'); return;
    }

    setSaving(true);
    try {
      const saved = await apiFetchRaw('/api/scale-env/save', null, {
        method: 'POST',
        body: JSON.stringify({
          h_id, s_id, b_id: b_id || '', shop_id,
          IDE_FM_ID: num(env.IDE_FM_ID), IDE_TO_ID: num(env.IDE_TO_ID),
          IDE_FM_AMT: num(env.IDE_FM_AMT), IDE_TO_AMT: num(env.IDE_TO_AMT),
          IDE_FM_UC: num(env.IDE_FM_UC), IDE_TO_UC: num(env.IDE_TO_UC),
          IDE_FM_QTY: num(env.IDE_FM_QTY), IDE_TO_QTY: num(env.IDE_TO_QTY),
          IDE_FM_EXPIRY: num(env.IDE_FM_EXPIRY), IDE_TO_EXPIRY: num(env.IDE_TO_EXPIRY),
          IDE_PRE_FIX: String(env.IDE_PRE_FIX || ''),
          IDE_FM_PRE_FIX: num(env.IDE_FM_PRE_FIX) || 1,
          IDE_CP: num(env.IDE_CP),
          IDE_AVB_ID: String(env.IDE_AVB_ID || ''),
          LIVE_YN: env.LIVE_YN === 'N' ? 'N' : 'Y',
          MEMO: env.MEMO || '',
        }),
      });
      if (saved) {
        setEnv(rowToEnv(saved));
        setExisted(true);
      }
      showAlert('저장되었습니다.', 'success');
    } catch (e) {
      showAlert('저장 오류: ' + e.message, 'error');
    } finally {
      setSaving(false);
    }
  }, [env, h_id, s_id, b_id, shop_id]);

  // 상단 툴바 [저장] 버튼에 노출
  useImperativeHandle(ref, () => ({ doSave: handleSave }), [handleSave]);

  if (!h_id || !s_id || !shop_id) {
    return (
      <div style={{ padding: 40, color: '#6b7280', fontSize: 13, textAlign: 'center' }}>
        상단 툴바에서 브랜드·매장을 먼저 선택하세요.
      </div>
    );
  }

  const scopeLabel = shop_id === 'ALL' ? '브랜드 공통' : `매장 ${shop_id}`;
  const disabled = env.LIVE_YN === 'N';

  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#f3f4f6', padding: 16 }}>
      <div style={{
        maxWidth: 860, margin: '0 auto',
        background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: 20,
      }}>
        {/* 헤더 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>⚖️ 저울 바코드 설정</span>
          <span style={{ fontSize: 11, color: '#9ca3af' }}>{scopeLabel}</span>
          <div style={{ flex: 1 }} />
          <label style={{
            display: 'flex', alignItems: 'center', gap: 6,
            fontSize: 12, fontWeight: 600, color: '#374151', cursor: 'pointer',
          }}>
            <input
              type="checkbox"
              checked={env.LIVE_YN !== 'N'}
              onChange={(e) => update('LIVE_YN', e.target.checked ? 'Y' : 'N')}
            />
            사용
          </label>
          <span style={{
            fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 10,
            background: existed ? '#dcfce7' : '#fef3c7',
            color: existed ? '#166534' : '#92400e',
          }}>
            {existed ? '저장된 설정' : '미저장'}
          </span>
          {saving && (
            <span style={{ fontSize: 11, fontWeight: 600, color: '#2563eb' }}>저장 중…</span>
          )}
        </div>

        {/* POS 수신 방식 안내 (ID_ENV 는 SHOP.DN_GOODS = 상품수신 구분으로 내려간다) */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '8px 12px', marginBottom: 12,
          background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 6,
          fontSize: 12, color: '#334155', lineHeight: 1.5,
        }}>
          <span style={{ fontSize: 14 }}>📡</span>
          <span>
            WebCC 설정은 <b>상품수신방식</b>
            <span style={{ color: '#64748b' }}>[매장관리 - 매장등록 - 다운로드 설정 - 상품수신]</span>
            을 설정하면 <b>CDPOS</b>에 수신됩니다.
          </span>
        </div>

        {/* 안내 */}
        <div style={{
          display: 'flex', alignItems: 'flex-start', gap: 12,
          padding: '14px 18px',
          background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
          border: '1px solid #93c5fd', borderRadius: 10, marginBottom: 16,
        }}>
          <div style={{ fontSize: 26, lineHeight: 1 }}>⚖️</div>
          <div style={{ minWidth: 0, flex: 1, fontSize: 12.5, color: '#1e3a8a', lineHeight: 1.6 }}>
            저울이 뽑아준 바코드에는 <b>상품코드·금액·단가·수량</b>이 <b>몇 번째 자리에 몇 자리</b>씩
            들어가는 규칙으로 찍혀 있습니다. 그 규칙을 여기에 적어두면 매장 POS가 같은 자리를 잘라서 읽습니다.<br />
            상품등록에서 <b>단가 체계</b>를 <b>[저울단가]</b>로 정한 상품은 무게를
            <span style={{ whiteSpace: 'nowrap' }}> (바코드 금액 ÷ 단가)</span>로 계산하고,
            <b> [중량금액단가]</b>로 정한 상품은 수량·단가·금액을 모두 바코드에서 그대로 가져옵니다.
            <span style={{ color: '#b45309' }}> 오른쪽 위 [사용] 체크를 끄면 매장에서 저울 바코드를 읽지 않습니다.</span>
          </div>
        </div>

        {loading && <div style={{ fontSize: 12, color: '#9ca3af', padding: 10 }}>불러오는 중…</div>}

        {/* PRE-FIX / 전체 자릿수 */}
        <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <div style={lblStyle}>저울 구분 번호 (PRE-FIX)</div>
            <input
              value={env.IDE_PRE_FIX ?? ''}
              maxLength={10}
              onChange={(e) => update('IDE_PRE_FIX', e.target.value)}
              placeholder="예) 20" className="placeholder-faint"
              style={{ ...inpStyle, width: 90, textAlign: 'center', fontWeight: 700 }}
            />
            <div style={hintStyle}>저울 바코드 앞에 항상 붙는 고정 숫자<br />비워두면 저울 바코드로 보지 않습니다</div>
          </div>
          <div>
            <div style={lblStyle}>구분 번호 시작 자리</div>
            <input
              type="number" min={1} max={99}
              value={env.IDE_FM_PRE_FIX ?? 1}
              onChange={(e) => updateNum('IDE_FM_PRE_FIX', e.target.value)}
              className="no-spin"
              style={{ ...inpStyle, width: 90, textAlign: 'center' }}
            />
            <div style={hintStyle}>구분 번호가 바코드의 몇 번째 자리부터<br />시작하는지 (보통 1)</div>
          </div>
          <div>
            <div style={lblStyle}>바코드 전체 자릿수</div>
            <input
              type="number" min={0} max={99}
              value={env.IDE_CP ?? 0}
              onChange={(e) => updateNum('IDE_CP', e.target.value)}
              className="no-spin"
              style={{ ...inpStyle, width: 90, textAlign: 'center' }}
            />
            <div style={hintStyle}>저울 바코드의 총 길이. 0으로 두면<br />길이를 확인하지 않습니다 (13자리는 항상 통과)</div>
          </div>
        </div>

        {/* 자릿수 테이블 */}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 16 }}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: 28 }} />
              <th style={{ ...thStyle, textAlign: 'left', paddingLeft: 8 }}>구분</th>
              <th style={{ ...thStyle, width: 70 }}>시작</th>
              <th style={{ ...thStyle, width: 20 }} />
              <th style={{ ...thStyle, width: 70 }}>종료</th>
              <th style={{ ...thStyle, width: 64 }}>자리</th>
              <th style={{ ...thStyle, textAlign: 'left', paddingLeft: 8 }}>설명</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(row => {
              const len = rangeLen(env, row);
              return (
                <tr key={row.key}>
                  <td style={{ ...tdStyle, fontWeight: 800, color: row.color, textAlign: 'center' }}>{row.key}</td>
                  <td style={{ ...tdStyle, textAlign: 'left', paddingLeft: 8, fontWeight: 600, color: '#334155' }}>
                    {row.name}
                  </td>
                  <td style={tdStyle}>
                    <input type="number" min={0} max={99} value={env[row.fm] ?? 0}
                      onChange={(e) => updateNum(row.fm, e.target.value)}
                      className="no-spin" style={{ ...inpStyle, width: 56, textAlign: 'center' }} />
                  </td>
                  <td style={{ ...tdStyle, color: '#94a3b8', fontWeight: 600 }}>~</td>
                  <td style={tdStyle}>
                    <input type="number" min={0} max={99} value={env[row.to] ?? 0}
                      onChange={(e) => updateNum(row.to, e.target.value)}
                      className="no-spin" style={{ ...inpStyle, width: 56, textAlign: 'center' }} />
                  </td>
                  <td style={{ ...tdStyle, fontWeight: 600, color: len > 0 ? '#1e293b' : '#cbd5e1' }}>
                    {len}자리
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'left', paddingLeft: 8, fontSize: 11, color: '#94a3b8' }}>
                    {row.desc}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* 자릿수 맵 */}
        <div style={{
          background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8,
          padding: '12px 14px', marginBottom: 16,
          opacity: disabled ? 0.55 : 1,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>자릿수 맵</span>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>
              위치별로 어떤 값이 들어가는지 (1번 자리부터)
            </span>
            <div style={{ flex: 1 }} />
            {posMap.dupCount > 0 && (
              <span style={{
                fontSize: 11, fontWeight: 700, color: '#b91c1c',
                background: '#fee2e2', border: '1px solid #fecaca',
                borderRadius: 10, padding: '2px 8px',
              }}>
                ⚠ 겹치는 자리 {posMap.dupCount}곳
              </span>
            )}
          </div>

          {posMap.total === 0 ? (
            <div style={{ fontSize: 12, color: '#9ca3af', padding: '8px 2px' }}>
              자릿수를 입력하면 맵이 표시됩니다.
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
              {posMap.cells.map(c => {
                const dup = c.owners.length > 1;
                const owner = c.owners[0];
                const bg = dup ? '#fee2e2' : owner ? '#fff' : '#f1f5f9';
                const bd = dup ? '#ef4444' : owner ? owner.color : '#e2e8f0';
                return (
                  <div key={c.pos} title={
                    (dup ? '겹침: ' : '') +
                    (c.owners.map(o => o.name).join(', ') || '미사용') +
                    (c.inPrefix ? ` / PRE-FIX '${c.prefixChar}'` : '') +
                    (c.overflow ? ' / 전체 자릿수 초과' : '')
                  } style={{
                    width: 30, textAlign: 'center',
                    border: `1px solid ${bd}`, borderRadius: 4,
                    background: bg,
                    padding: '2px 0',
                    boxShadow: c.inPrefix ? `inset 0 -3px 0 ${PREFIX_COLOR}` : 'none',
                    outline: c.overflow ? '1px dashed #f59e0b' : 'none',
                  }}>
                    <div style={{ fontSize: 9, color: '#94a3b8', lineHeight: 1.3 }}>{c.pos}</div>
                    <div style={{
                      fontSize: 13, fontWeight: 800, lineHeight: 1.3,
                      fontFamily: "'Consolas','Menlo',monospace",
                      color: dup ? '#b91c1c' : owner ? owner.color : '#cbd5e1',
                    }}>
                      {dup ? '!' : (owner ? owner.key : (c.inPrefix ? c.prefixChar : '·'))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 범례 */}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 10, fontSize: 11, color: '#64748b' }}>
            {ROWS.map(r => (
              <span key={r.key}>
                <b style={{ color: r.color }}>{r.key}</b> {r.name}
              </span>
            ))}
            <span><b style={{ color: PREFIX_COLOR }}>▁</b> PRE-FIX 위치</span>
          </div>
        </div>

        {/* 샘플 바코드 해석 */}
        <div style={{
          background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8,
          padding: '12px 14px', marginBottom: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>🔎 샘플 바코드 확인</span>
            <input
              value={sample}
              onChange={(e) => setSample(e.target.value.replace(/\s/g, ''))}
              placeholder="저울 바코드를 입력·스캔해 보세요" className="placeholder-faint"
              style={{ ...inpStyle, flex: 1, maxWidth: 320, fontFamily: "'Consolas','Menlo',monospace" }}
            />
            {sample && (
              <button type="button" onClick={() => setSample('')} style={clearBtnStyle}>지우기</button>
            )}
          </div>

          {!sample && (
            <div style={{ fontSize: 11, color: '#9ca3af' }}>
              입력한 값을 매장 POS 와 같은 규칙으로 잘라서 보여줍니다. (저장 없이 확인만)
            </div>
          )}

          {sample && decoded && !decoded.ok && (
            <div style={{ fontSize: 12, color: '#b91c1c', background: '#fef2f2',
                          border: '1px solid #fecaca', borderRadius: 6, padding: '8px 10px' }}>
              ❌ {decoded.reason}
            </div>
          )}

          {sample && decoded && decoded.ok && (
            <div>
              {!decoded.isScale && (
                <div style={{ fontSize: 12, color: '#92400e', background: '#fffbeb',
                              border: '1px solid #fde68a', borderRadius: 6,
                              padding: '8px 10px', marginBottom: 8 }}>
                  ⚠ {decoded.reason}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                {[
                  ['상품코드', decoded.code || '—', ROWS[0].color],
                  ['금액', decoded.price || 0, ROWS[1].color],
                  ['단가', decoded.uc || 0, ROWS[2].color],
                  ['수량(중량)', decoded.qty || 0, ROWS[3].color],
                  ['유효기한', decoded.expiry || '—', ROWS[4].color],
                ].map(([label, val, color]) => (
                  <div key={label} style={{
                    border: '1px solid #e5e7eb', borderRadius: 6, padding: '6px 10px', background: '#fafafa',
                  }}>
                    <div style={{ fontSize: 10, color: '#9ca3af', marginBottom: 2 }}>{label}</div>
                    <div style={{
                      fontSize: 15, fontWeight: 700, color,
                      fontFamily: "'Consolas','Menlo',monospace", wordBreak: 'break-all',
                    }}>{String(val)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 관리 예외 바코드 */}
        <div style={{
          background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8,
          padding: '12px 14px', marginBottom: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'baseline', marginBottom: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#92400e' }}>관리 예외 바코드</span>
            <span style={{ fontSize: 11, color: '#b45309', marginLeft: 8 }}>
              ';' 로 구분 · 이 값으로 시작하면 저울 해석에서 제외 &nbsp;예) 880;890;ABC
            </span>
          </div>
          <input
            value={env.IDE_AVB_ID ?? ''}
            maxLength={100}
            onChange={(e) => update('IDE_AVB_ID', e.target.value)}
            placeholder="예) 880;890" className="placeholder-faint"
            style={{
              ...inpStyle, width: '100%', boxSizing: 'border-box',
              border: '1px solid #fde68a', background: '#fff',
            }}
          />
        </div>

        {/* 메모 */}
        <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: '10px 14px', alignItems: 'start' }}>
          <label style={{ ...lblStyle, marginTop: 6 }}>메모</label>
          <textarea
            value={env.MEMO || ''}
            onChange={(e) => update('MEMO', e.target.value)}
            rows={2} maxLength={200}
            placeholder="저울 기종·설정 근거 등 (선택)" className="placeholder-faint"
            style={{ ...inpStyle, width: '100%', maxWidth: 520, height: 'auto',
                     resize: 'vertical', minHeight: 44, padding: '6px 8px', boxSizing: 'border-box' }}
          />
        </div>

      </div>

      <AlertDialog
        show={!!alertState.msg} message={alertState.msg} type={alertState.type}
        onClose={() => setAlertState({ msg: '', type: 'info' })}
      />
    </div>
  );
});

/* ── 스타일 ── */
const lblStyle = { fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 };
const inpStyle = {
  height: 28, padding: '0 8px', fontSize: 12,
  border: '1px solid #d1d5db', borderRadius: 4, background: '#fff',
};
const hintStyle = { fontSize: 11, color: '#9ca3af', marginTop: 3 };
const thStyle = {
  fontSize: 12, fontWeight: 600, color: '#64748b', padding: '8px 6px',
  borderBottom: '2px solid #cbd5e1', textAlign: 'center',
};
const tdStyle = {
  padding: '7px 6px', borderBottom: '1px solid #e2e8f0',
  textAlign: 'center', fontSize: 12,
};
const clearBtnStyle = {
  height: 26, padding: '0 10px', fontSize: 11, fontWeight: 600,
  border: '1px solid #d1d5db', background: '#fff', color: '#6b7280',
  borderRadius: 3, cursor: 'pointer',
};

export default ScaleBarcodeEditor;
