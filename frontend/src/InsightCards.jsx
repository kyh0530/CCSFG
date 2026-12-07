/**
 * InsightCards.jsx – '오늘 봐야 할 것' 이상 신호 카드 (대시보드 맨 아래 — 매장 계정에는 안 보임, 2026-12-07 사용자 지시: 민감할 수 있음)  [CCSFG 2026-12-07 사용자 요청, PB 없음]
 *
 *  어제(마감된 날) 매장별 매출·취소·반품·할인을 같은 요일 앞 4주 평균과 비교해 튀는 것만 카드로 보여 준다.
 *  카드를 누르면 맞는 화면(일 매출 현황·취소 분석·할인 분석)을 그 매장·날짜로 열어 [조회] (Mdi 의 🎤 와 같은 길: onOpen)
 *  API: GET /api/insight/anomaly (insight_router.py · insight_db.py) — 마감 집계만 읽음, 서버 5분 캐시
 *  접기/펴기는 이 PC 에 기억 (localStorage)
 * Props: user (pageUser — h_id/s_id/shop_id), onOpen({ id, shop, term })
 * 사용: Mdi.jsx (대시보드 영역 아래쪽 — 본사·브랜드 계정, 매장(S/U)·대리점 계정 제외. 서버도 S/U 는 403)
 */
import React, { useEffect, useRef, useState } from 'react';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import InfoTip from './InfoTip';

const FOLD_KEY = 'ccsfg_insight_fold';
const LEVEL = {
  bad: { icon: '🚨', color: '#dc2626', bg: '#fef2f2', bd: '#fecaca' },
  warn: { icon: '⚠️', color: '#b45309', bg: '#fffbeb', bd: '#fde68a' },
  good: { icon: '📈', color: '#047857', bg: '#ecfdf5', bd: '#a7f3d0' },
  info: { icon: 'ℹ️', color: '#475569', bg: '#f8fafc', bd: '#e2e8f0' },
};
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const dayLabel = (s) => { const d = new Date(`${s}T00:00:00`); return `${s.slice(5).replace('-', '/')}(${WEEK[d.getDay()]})`; };

const TIP = `[이상 신호]
어제 마감 자료를 **같은 요일 앞 4주 평균**과 매장마다 비교해 평소와 다른 것만 보여 줍니다.
{#f87171}🚨{/} 취소·반품 금액이 평소의 2배 넘고 20만원 넘음
{#f87171}🚨{/} 취소(10만원 넘는 날)의 70% 이상이 결제 담당자 한 명에게서 나옴 (3건 이상, 그날 담당자 2명 이상)
{#fbbf24}⚠️{/} 매출이 평소보다 40% 넘게 적음 · 할인율이 평소보다 5%p 넘게 높음
{#4ade80}📈{/} 매출이 평소보다 60% 넘게 많음
ℹ️ 평소 매출이 있는데 마감 자료가 없음 (쉬는 날이면 괜찮습니다)
카드를 누르면 그 매장·날짜로 화면을 열어 조회합니다.`;

const InsightCards = ({ user, onOpen }) => {
  const [fold, setFold] = useState(() => { try { return localStorage.getItem(FOLD_KEY) === '1'; } catch { return false; } });
  const [data, setData] = useState(null);
  const [all, setAll] = useState(false);   // [모두 보기] — 처음 12장 뒤 나머지까지 펼침
  const [err, setErr] = useState('');
  const ctrlRef = useRef(null);
  const h_id = user?.h_id || '';
  const s_id = user?.s_id || '';
  const shop_id = user?.shop_id || 'ALL';

  useEffect(() => {
    if (!h_id || fold) return undefined;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setErr('');
    apiFetchRaw('/api/insight/anomaly', { h_id, s_id, shop_id }, { signal: ctrl.signal })
      .then((d) => { if (d) { setData(d); setAll(false); } })
      .catch((e) => { if (e.name !== 'AbortError') setErr('이상 신호를 불러오지 못했습니다.'); });
    return () => ctrl.abort();
  }, [h_id, s_id, shop_id, fold]);

  const toggle = () => setFold((f) => { const n = !f; try { localStorage.setItem(FOLD_KEY, n ? '1' : '0'); } catch { /* 무시 */ } return n; });

  if (!h_id) return null;
  const allCards = data?.cards || [];
  const first = data?.first ?? allCards.length;
  const cards = all ? allCards : allCards.slice(0, first);
  const open = (c) => onOpen?.({
    id: c.menu_id,
    shop: { value: c.shop_id, label: c.shop_nm, h_id, s_id: c.s_id },
    term: { fromDate: data.base_dt, toDate: data.base_dt, label: dayLabel(data.base_dt) },
  });

  return (
    <div className="insight-wrap">
      <div className="insight-head">
        <span className="insight-title">🔔 오늘 봐야 할 것</span>
        <InfoTip text={TIP} width={360} />
        {data && !fold && (
          <span className="insight-sub">
            {dayLabel(data.base_dt)} 마감 · 같은 요일 4주 평균과 비교 · {data.shop_cnt}개 매장
          </span>
        )}
        <button type="button" className="tbtn insight-fold" onClick={toggle}>{fold ? '펴기 ▾' : '접기 ▴'}</button>
      </div>
      {!fold && (
        err ? <div className="insight-empty">{err}</div>
          : !data ? <div className="insight-empty">확인하는 중…</div>
            : cards.length === 0 ? <div className="insight-empty">✅ 어제는 평소와 크게 다른 매장이 없습니다.</div>
              : (
                <div className={`insight-cards${all ? ' all' : ''}`}>
                  {cards.map((c, i) => {
                    const lv = LEVEL[c.level] || LEVEL.info;
                    return (
                      <button type="button" key={`${c.shop_id}-${c.kind}-${i}`} className="insight-card"
                        style={{ background: lv.bg, borderColor: lv.bd }} onClick={() => open(c)}
                        title="눌러서 그 매장·날짜로 화면 열기">
                        <div className="insight-shop">{lv.icon} {c.shop_nm}</div>
                        <div className="insight-msg" style={{ color: lv.color }}>{c.title}</div>
                        {c.kind !== 'closed' && (
                          <div className="insight-num">{numFmt(c.value)}원 <span>· {c.usual_label || '평소'} {numFmt(c.usual)}원</span></div>
                        )}
                      </button>
                    );
                  })}
                  {data.more > 0 && (
                    <button type="button" className="tbtn insight-more" onClick={() => setAll((v) => !v)}>
                      {all ? '처음 12건만 보기 ▴' : `모두 보기 (외 ${data.more}건) ▾`}
                    </button>
                  )}
                </div>
              )
      )}
    </div>
  );
};

export default InsightCards;
