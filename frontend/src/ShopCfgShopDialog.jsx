/**
 * ShopCfgShopDialog - 매장 선택 팝업 (매장 POS 설정 화면들이 공유)
 *
 * 매장은 화면에 들어와서 한 번 고르면 거의 다시 안 고른다. 그래서 검색창을
 * 화면에 상주시키지 않고 버튼을 눌렀을 때만 띄운다. 본문은 설정표가 전부 쓴다.
 *
 * PageToolbar 의 브랜드·매장 드롭다운은 센터 업무 DB를 보기 때문에 쓸 수 없다.
 * ASP(중앙 매출연동)를 안 쓰는 매장은 거기 없고, 이 흐름의 존재 이유가 그 매장들이다.
 * 그래서 인증 DB(CUBE_ACCDT)의 매장 테이블을 직접 검색한다.
 *
 * 목록은 최근 인증 등록순(SHOP_ACCDT_CRET_DT DESC). 조회 범위는 백엔드가 세션으로 정한다
 * (CCG 등 파트너 전용 서버 계정은 자기 서버 매장만 — cfg_accdt_db.scope_of).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { apiFetchRaw } from './fetchUtils';

const ST_STYLE = {
  NONE:  { label: '미등록', color: '#9ca3af', bg: '#f3f4f6' },
  DRAFT: { label: '초안',   color: '#b45309', bg: '#fef3c7' },
  PUB:   { label: '배포됨', color: '#1d4ed8', bg: '#dbeafe' },
  DONE:  { label: '적용됨', color: '#047857', bg: '#d1fae5' },
};

function StateBadge({ st }) {
  const s = ST_STYLE[st] || ST_STYLE.NONE;
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, color: s.color, background: s.bg,
      padding: '1px 6px', borderRadius: 8, whiteSpace: 'nowrap',
    }}>{s.label}</span>
  );
}

export default function ShopCfgShopDialog({ show, selectedId, onSelect, onClose }) {
  const [bizNo, setBizNo] = useState('');
  const [shopNm, setShopNm] = useState('');
  const [pId, setPId] = useState('');
  const [rows, setRows] = useState([]);
  const [limited, setLimited] = useState(false);
  const [isCc, setIsCc] = useState(false);
  const [notice, setNotice] = useState('');
  const [scopeKind, setScopeKind] = useState('');
  const [unassigned, setUnassigned] = useState(0);   // 아직 소속을 알 수 없어 안 보이는 매장 수
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [pickedId, setPickedId] = useState('');

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const doSearch = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/shop-cfg-cret/shops',
        { biz_no: bizNo, shop_nm: shopNm, p_id: pId }, { signal: ctrl.signal });
      if (!d) return;
      setRows(d.rows || []);
      setLimited(!!d.limited);
      setIsCc(!!d.is_cc_master);
      setNotice(d.scope_notice || '');
      setScopeKind(d.scope_kind || '');
      setUnassigned(d.unassigned_cnt || 0);
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') { setRows([]); setUnassigned(0); setSearched(true); }
    } finally {
      setLoading(false);
    }
  }, [bizNo, shopNm, pId]);

  /* 팝업이 열릴 때 한 번 조회한다 */
  const openedRef = useRef(false);
  useEffect(() => {
    if (!show) { openedRef.current = false; return; }
    if (openedRef.current) return;
    openedRef.current = true;
    setPickedId(selectedId || '');
    doSearch();
  }, [show, doSearch, selectedId]);

  if (!show) return null;

  const onKey = e => { if (e.key === 'Enter') doSearch(); };
  /* 한 번 클릭은 고르기만 한다. 확정은 두 번 클릭이나 [선택] 버튼 */
  const confirmPick = (row) => {
    const r = row || rows.find(x => x.accdt_id === pickedId);
    if (!r) return;
    onSelect?.(r);
    onClose?.();
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9000 }}>
      <div style={{ width: 620, maxHeight: '80vh', background: '#fff', borderRadius: 8,
                    display: 'flex', flexDirection: 'column', overflow: 'hidden',
                    boxShadow: '0 10px 40px rgba(0,0,0,.25)' }}>
        <div style={{ padding: '10px 14px', borderBottom: '1px solid #e5e7eb',
                      fontSize: 13, fontWeight: 700, display: 'flex',
                      alignItems: 'center', gap: 8 }}>
          🏪 매장 선택
          <span style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed',
                         background: '#ede9fe', padding: '2px 8px', borderRadius: 10 }}>
            CUBE_ACCDT 공통
          </span>
        </div>

        {/* 검색 */}
        <div style={{ padding: '10px 14px', borderBottom: '1px solid #e5e7eb',
                      display: 'flex', gap: 6, flexShrink: 0 }}>
          <ClearableInput
            value={bizNo} onChange={e => setBizNo(e.target.value)} onClear={() => setBizNo('')}
            onKeyDown={onKey} placeholder="사업자번호" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 130 }}
          />
          <ClearableInput
            value={shopNm} onChange={e => setShopNm(e.target.value)} onClear={() => setShopNm('')}
            onKeyDown={onKey} placeholder="매장명" className="placeholder-faint"
            style={{ ...INPUT_STYLE, flex: 1 }}
          />
          {isCc && (
            <ClearableInput
              value={pId} onChange={e => setPId(e.target.value)} onClear={() => setPId('')}
              onKeyDown={onKey} placeholder="설치 대리점" className="placeholder-faint"
              style={{ ...INPUT_STYLE, width: 110 }}
            />
          )}
          <button type="button" className="toolbar-btn search" onClick={doSearch}>
            {loading ? '조회 중' : '조회'}
          </button>
        </div>

        {/* 조회 범위 안내 — 결과가 비었을 때 이유를 알 수 있게 한다 */}
        {notice && (
          <div style={{
            padding: '6px 14px', fontSize: 11, lineHeight: 1.6, flexShrink: 0,
            color: scopeKind === 'none' ? '#92400e' : '#4b5563',
            background: scopeKind === 'none' ? '#fffbeb' : '#f9fafb',
            borderBottom: '1px solid #e5e7eb',
          }}>
            {notice}
          </div>
        )}

        {/* 목록 */}
        <div style={{ flex: 1, minHeight: 200, overflow: 'auto' }}>
          {!rows.length && (
            <div style={{ padding: 28, textAlign: 'center', color: '#9ca3af',
                          fontSize: 12, lineHeight: 1.8 }}>
              {!searched ? '매장을 조회하세요.' : unassigned > 0 ? (
                /* 찾는 매장은 있는데 아직 소속을 알 수 없는 경우.
                   중앙 매출연동 없이 인증받으면 소속이 비어 있는 것이 정상이고,
                   매장이 설정을 한 번 올려야 알 수 있다. 그냥 "결과 없음" 으로 두면
                   사업자번호를 잘못 넣은 줄 알고 헤맨다. */
                <>
                  <span style={{ color: '#b45309', fontWeight: 600 }}>
                    조건에 맞는 매장이 {unassigned}곳 있지만 아직 소속을 알 수 없습니다.
                  </span>
                  <br />
                  <span style={{ fontSize: 11 }}>
                    중앙 매출연동 없이 인증받은 매장이라 소속 본사 정보가 비어 있습니다.
                    <br />
                    매장에서 POS 를 켜고 영업을 시작하면 설정이 올라오면서 자동으로 보입니다.
                    <br />
                    지금 바로 다뤄야 하면 마스터 계정이나 설치 대리점 계정으로 조회하세요.
                  </span>
                </>
              ) : (
                <>
                  조회 결과가 없습니다.
                  <br />
                  <span style={{ fontSize: 11 }}>
                    사업자번호와 매장명을 함께 넣으면 둘 다 맞아야 나옵니다. 하나만 넣어보세요.
                  </span>
                </>
              )}
            </div>
          )}
          {rows.map((r, i) => {
            const on = r.accdt_id === pickedId;
            return (
              <div
                // 인증 DB 에 같은 인증 아이디가 두 번 등록된 매장이 있어(2026-12-11 점검) 줄 번호까지 붙인다 — 겹친 줄이 빠지거나 꼬이지 않게
                key={`${r.accdt_id}|${r.biz_no}|${r.split_no}|${i}`}
                onClick={() => setPickedId(r.accdt_id)}
                onDoubleClick={() => confirmPick(r)}
                style={{
                  padding: '8px 14px', cursor: 'pointer',
                  borderBottom: '1px solid #f1f5f9',
                  background: on ? '#eff6ff' : '#fff',
                  borderLeft: `3px solid ${on ? '#2563eb' : 'transparent'}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between',
                              alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: on ? 700 : 500, color: '#111827' }}>
                    {r.shop_nm || '(이름 없음)'}
                  </span>
                  <StateBadge st={r.cfg_st} />
                </div>
                <div style={{ fontSize: 10, color: '#6b7280', marginTop: 2 }}>
                  {r.biz_no}{r.split_no > 1 ? `-${r.split_no}` : ''}
                  {/* 목록 정렬 기준 (최근 인증 등록순) */}
                  {r.accdt_cret_dt ? ` · 인증등록 ${String(r.accdt_cret_dt).slice(0, 10)}` : ''}
                  {r.p_id ? ` · ${r.p_id}` : ''}
                  {r.tool_ver ? ` · v${r.tool_ver}` : ''}
                  {r.dn_dt ? ` · 받아감 ${String(r.dn_dt).replace('T', ' ').slice(0, 16)}` : ''}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ padding: '9px 14px', borderTop: '1px solid #e5e7eb',
                      display: 'flex', justifyContent: 'space-between',
                      alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 11, color: '#4b5563', minWidth: 0 }}>
            <b style={{ color: '#111827' }}>{rows.length}건</b>
            {limited && (
              <span style={{ color: '#d97706', marginLeft: 8 }}>
                결과가 많아 일부만 보입니다. 조건을 좁혀주세요.
              </span>
            )}
          </span>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button type="button" className="toolbar-btn close" onClick={onClose}>닫기</button>
            <button type="button" disabled={!pickedId} onClick={() => confirmPick()}
                    className={`toolbar-btn search${pickedId ? '' : ' disabled'}`}>선택</button>
          </div>
        </div>
      </div>
    </div>
  );
}
