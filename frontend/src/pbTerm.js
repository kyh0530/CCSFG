/**
 * pbTerm.js – PB 기간 목록(ddlb_term) 계산 공용  [CCSFG]
 *
 * PB 화면의 '사용자 선택·오늘·어제·이번달·지난달…' 목록을 DateRangePicker presets 로 만든다.
 * PB 창마다 계산식이 조금씩 달라 그대로 옮기기 위해 식마다 이름을 둔다 (원본 식은 각 항목 주석).
 *   pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA'])  → [{ label, calc }]
 * 사용: CustomerStyleRtv.jsx(w_customer_style_rtv), BsnGdMngRtv.jsx(w_bsn_gd_mng_rtv), BsnFreeform.jsx(w_bsn_freeform 기간별)
 */
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** PB RelativeDate */
export const relDate = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
/** PB RelativeMonth — 같은 날, 그 달에 없으면 말일 */
export const relMonth = (d, n) => {
  const y = d.getFullYear(); const m = d.getMonth() + n;
  return new Date(y, m, Math.min(d.getDate(), new Date(y, m + 1, 0).getDate()));
};
const today = () => new Date();
const r = (f, t) => ({ fromDate: ymd(f), toDate: ymd(t) });

const ITEMS = {
  // em_fm = em_to = today()
  user: { label: '사용자 선택', calc: () => r(today(), today()) },
  today: { label: '오늘', calc: () => r(today(), today()) },
  yesterday: { label: '어제', calc: () => { const y = relDate(today(), -1); return r(y, y); } },
  // 'yyyy-01-01' ~ 'yyyy-12-31' of RelativeDate(today(), -1)
  yearOfYesterday: { label: '올해', calc: () => { const y = relDate(today(), -1).getFullYear(); return { fromDate: `${y}-01-01`, toDate: `${y}-12-31` }; } },
  // A: fm = yyyy-mm-01, to = RelativeDate(RelativeMonth(Today(), +1), -Day(Today()))
  monthA: { label: '이번달', calc: () => { const t = today(); return r(new Date(t.getFullYear(), t.getMonth(), 1), relDate(relMonth(t, 1), -t.getDate())); } },
  // A: fm = RelativeDate(RelativeMonth(Today(), -1), -Day(Today()) + 1), to = RelativeDate(Today(), -Day(Today()))
  lastMonthA: { label: '지난달', calc: () => { const t = today(); return r(relDate(relMonth(t, -1), -t.getDate() + 1), relDate(t, -t.getDate())); } },
  // B: fm = yyyy-mm-01, to = RelativeDate(RelativeMonth(yyyy-mm-01, +1), -1)  (그 달 말일)
  monthB: { label: '이번달', calc: () => { const t = today(); const f = new Date(t.getFullYear(), t.getMonth(), 1); return r(f, relDate(relMonth(f, 1), -1)); } },
  // B: fm = String(RelativeMonth(Today(), -1), 'yyyy-mm') + '-01', to = RelativeDate(Today(), -Day(Today()))
  lastMonthB: { label: '지난달', calc: () => { const t = today(); const p = relMonth(t, -1); return r(new Date(p.getFullYear(), p.getMonth(), 1), relDate(t, -t.getDate())); } },
};

export const pbTermPresets = (keys) => keys.map((k) => ITEMS[k]);

/** PB em_fm 기본값 'RelativeDate(Today(), -Day(Today()) + 1)' = 이번 달 1일 */
export const firstOfMonth = () => { const t = today(); return ymd(relDate(t, -t.getDate() + 1)); };
export const todayStr = () => ymd(today());
/** [2026-11-19 사용자 지시] 최근 한 달 = 한 달 전 다음날 ~ 오늘 (PB 기본이 '올해 1월 1일~' 처럼 긴 화면의 기본 기간) */
export const recentMonth = () => { const t = today(); return r(relDate(relMonth(t, -1), 1), t); };
