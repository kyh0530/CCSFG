/**
 * voiceParse.js – 🎤 말로 화면 찾기 : 말(글자)을 화면·매장·기간으로 해석  [CCSFG 2026-12-07 사용자 요청]
 *
 *  parseCommand(text, { menus, shops, today }) → { term, shop, candidates, rest }
 *    menus : [{ id, name, path }]        — 이 계정이 열 수 있는 화면만 (Mdi 가 넘김)
 *    shops : [{ value, label, h_id, s_id }] — 이 계정이 고를 수 있는 매장 (비면 매장은 해석하지 않음)
 *    term  : { fromDate, toDate, label } | null   — '어제', '지난주', '12월 6일', '이번 달' …
 *    shop  : 매장 1곳 | null — 말 안에 매장 이름이 들어 있으면 (가장 긴 이름 우선)
 *    candidates : 화면 후보 최대 3개 [{ id, name, path, score }] — 첫 번째가 가장 그럴듯함
 *  AI 없이 규칙만 쓴다 (비용 0·바로 응답). 데이터를 읽지 않는다 — 고른 화면이 원래 하던 [조회] 만 한다.
 * 사용: VoiceCommand.jsx (Mdi 탭 바 🎤)
 */

const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
const lastOfMonth = (y, m) => new Date(y, m + 1, 0);
const norm = (s) => String(s || '').replace(/[\s·,.?!~"'()[\]{}<>/\\-]+/g, '').toLowerCase();

/* 한글 숫자 → 숫자 (음성 인식이 '십이월', '여섯 일' 처럼 쓸 때) */
const KNUM = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const korNum = (s) => {
  if (/^\d+$/.test(s)) return Number(s);
  let total = 0; let cur = 0;
  for (const ch of s) {
    if (ch === '십') { total += (cur || 1) * 10; cur = 0; } else if (KNUM[ch]) cur = KNUM[ch]; else return NaN;
  }
  return total + cur;
};
const NUM = '(\\d{1,2}|[일이삼사오육칠팔구십]{1,3})';

/* 말 끝·꾸밈말 — 화면 이름 맞추기 전에 뺀다 */
const PARTICLE = /(을|를|은|는|의|에서|으로|로|좀)(?=\s|$)/g;   // 낱말 끝 조사만 (화면 이름 안 글자는 그대로)
const FILLER = /(보여\s*줘|보여\s*주세요|보여|열어\s*줘|열어\s*주세요|열어|알려\s*줘|알려\s*주세요|찾아\s*줘|찾아|조회해\s*줘|조회\s*해|조회|화면|해\s*줘|해\s*주세요|봐\s*줘|볼래|보고\s*싶어|어때|얼마야|얼마|현황\s*좀)/g;

/* 기간 말 — 긴 것부터. 반환값은 { fromDate, toDate, label } */
const termRules = (today) => {
  const t = today; const y = t.getFullYear(); const m = t.getMonth(); const dow = t.getDay();
  const range = (a, b, label) => ({ fromDate: fmt(a), toDate: fmt(b), label });
  return [
    [/지지난\s*달|저저번\s*달/, () => range(new Date(y, m - 2, 1), lastOfMonth(y, m - 2), '지지난달')],
    [/지난\s*달|저번\s*달|전\s*달/, () => range(new Date(y, m - 1, 1), lastOfMonth(y, m - 1), '지난달')],
    [/이번\s*달|이달|금월/, () => range(new Date(y, m, 1), t, '이번 달')],
    [/지난\s*주|저번\s*주|전\s*주/, () => { const s = addDays(t, -dow - 7); return range(s, addDays(s, 6), '지난주'); }],
    [/이번\s*주|금주/, () => range(addDays(t, -dow), t, '이번 주')],
    [/최근\s*(일주일|1주일|한\s*주|7일)/, () => range(addDays(t, -6), t, '최근 7일')],
    [/최근\s*(한\s*달|1\s*개월|30일)/, () => range(addDays(t, -29), t, '최근 한 달')],
    [/최근\s*(석\s*달|3\s*개월|삼\s*개월)/, () => range(new Date(y, m - 3, t.getDate() + 1), t, '최근 3개월')],
    [/작년|지난\s*해/, () => range(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31), '작년')],
    [/올해|금년/, () => range(new Date(y, 0, 1), t, '올해')],
    [/그저께|그제/, () => { const d = addDays(t, -2); return range(d, d, '그제'); }],
    [/어제|전일/, () => { const d = addDays(t, -1); return range(d, d, '어제'); }],
    [/오늘|금일/, () => range(t, t, '오늘')],
  ];
};

export const parseTerm = (text, today = new Date()) => {
  const s = String(text || '');
  // 'N월 N일' / 'N월 N일부터 N일까지'
  const md = s.match(new RegExp(`${NUM}\\s*월\\s*${NUM}\\s*일(?:\\s*부터\\s*(?:${NUM}\\s*월\\s*)?${NUM}\\s*일(?:\\s*까지)?)?`));
  if (md) {
    const mo = korNum(md[1]); const da = korNum(md[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      let y = today.getFullYear();
      if (new Date(y, mo - 1, da) > today) y -= 1;        // 앞으로 올 날짜면 작년
      const from = new Date(y, mo - 1, da);
      let to = from;
      if (md[4]) {
        const mo2 = md[3] ? korNum(md[3]) : mo; const da2 = korNum(md[4]);
        if (mo2 >= 1 && mo2 <= 12 && da2 >= 1 && da2 <= 31) {
          to = new Date(mo2 < mo ? y + 1 : y, mo2 - 1, da2);
        }
      }
      if (to < from) to = from;
      return { term: { fromDate: fmt(from), toDate: fmt(to), label: md[4] ? `${mo}/${da}~${to.getMonth() + 1}/${to.getDate()}` : `${mo}월 ${da}일` }, hit: md[0] };
    }
  }
  // 'N월' (한 달)
  const mm = s.match(new RegExp(`${NUM}\\s*월(?!\\s*${NUM}?\\s*일)`));
  if (mm) {
    const mo = korNum(mm[1]);
    if (mo >= 1 && mo <= 12) {
      let y = today.getFullYear();
      if (mo - 1 > today.getMonth()) y -= 1;
      const to = (y === today.getFullYear() && mo - 1 === today.getMonth()) ? today : lastOfMonth(y, mo - 1);
      return { term: { fromDate: fmt(new Date(y, mo - 1, 1)), toDate: fmt(to), label: `${mo}월` }, hit: mm[0] };
    }
  }
  for (const [re, fn] of termRules(today)) {
    const h = s.match(re);
    if (h) return { term: fn(), hit: h[0] };
  }
  return { term: null, hit: '' };
};

/* 매장 이름 — 말 안에 들어 있는 가장 긴 이름. '서현궁점' 처럼 '점' 을 붙여 말해도 맞는다 */
export const parseShop = (text, shops = []) => {
  const n = norm(text);
  let best = null; let bestLen = 0;
  for (const s of shops || []) {
    if (!s?.value || s.value === 'ALL') continue;
    const full = norm(String(s.label || '').replace(/^\s*\[[^\]]*\]\s*/, ''));   // '[SFG] 판교점' → 판교점
    const keys = [full, full.replace(/점$/, ''), norm(s.value)].filter((k) => k.length >= 2);
    for (const k of keys) {
      if (n.includes(k) && k.length > bestLen) { best = s; bestLen = k.length; }
    }
  }
  return best;
};

/* 화면 이름 맞추기 — 두 글자 조각 겹침(Dice) + 이름이 통째로 들어 있으면 가산 */
const bigrams = (s) => { const r = []; for (let i = 0; i < s.length - 1; i++) r.push(s.slice(i, i + 2)); return r; };
const SYN = [   // 사람들이 흔히 말하는 표현 → 화면 이름에 들어 있는 말
  [/^(?!.*(상세|통합)).*(일매출|하루매출|일일매출|매출현황)/, '일매출현황'],   // 상세·통합을 말하면 그쪽으로
  [/시간대|시간별/, '시간대별'],
  [/취소/, '취소분석'],
  [/할인/, '할인분석'],
  [/봉사료/, '봉사료'],
  [/메뉴별|상품별|품목별|메뉴분석/, '상품분석'],
  [/월별|달력/, '월별분석'],
  [/기간대비|전주대비|전년대비|비교/, '기간대비분석'],
  [/테이블/, '테이블매출'],
  [/고객|회원/, '고객'],
  [/포인트/, '포인트'],
  [/근태|출퇴근/, '근태'],
  [/재고/, '재고'],
];
const scoreOf = (q, nm, nb, whole = true) => {
  const qb = bigrams(q);
  const qset = new Set(qb);
  let hit = 0; for (const b of nb) if (qset.has(b)) hit++;
  if (!hit) return 0;
  let score = (2 * hit) / (nb.length + qb.length) + hit / nb.length;   // 서로 얼마나 겹치나 + 이름을 얼마나 덮었나
  if (whole && q.includes(nm)) score += 1;                              // 화면 이름을 통째로 말함 (바꿔 넣은 표현으로는 가산 없음)
  return score;
};
export const rankMenus = (text, menus = []) => {
  const q0 = norm(text);
  if (q0.length < 2) return [];
  let q1 = q0;
  for (const [re, w] of SYN) if (re.test(q0)) q1 += w;
  const out = [];
  for (const m of menus || []) {
    const nm = norm(m.name);
    if (nm.length < 2) continue;
    const nb = bigrams(nm);
    // 말 그대로 맞춘 점수 우선, 흔한 표현으로 바꿔 맞춘 점수는 조금 깎아서 (예: '일매출 상세' → 일 매출 상세 현황)
    let score = Math.max(scoreOf(q0, nm, nb), q1 === q0 ? 0 : scoreOf(q1, nm, nb, false) * 0.85 + (norm(q1.slice(q0.length)).includes(nm) ? 0.6 : 0));
    if (!score) continue;
    score -= nm.length * 0.002;                                           // 비슷하면 짧은 이름(기본 화면) 먼저
    out.push({ ...m, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
};

export const parseCommand = (text, { menus = [], shops = [], today = new Date() } = {}) => {
  const raw = String(text || '').trim();
  if (!raw) return { term: null, shop: null, candidates: [], rest: '' };
  const { term, hit } = parseTerm(raw, today);
  let rest = hit ? raw.replace(hit, ' ') : raw;
  const shop = parseShop(rest, shops);
  if (shop) {
    const nm = String(shop.label || '').replace(/^\[[^\]]*\]\s*/, '');
    rest = rest.replace(nm, ' ').replace(nm.replace(/점$/, ''), ' ').replace(shop.value, ' ');
  }
  rest = rest.replace(FILLER, ' ').replace(PARTICLE, ' ').replace(/\s+/g, ' ').trim();
  return { term, shop, candidates: rankMenus(rest, menus), rest };
};

/* 음성 인식 사용 가능 여부 — 크롬·엣지 + https(또는 localhost) */
export const speechSupport = () => {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!SR) return { ok: false, why: '이 브라우저는 말 알아듣기를 지원하지 않습니다 (크롬·엣지에서 됩니다). 글자로 입력해 주세요.' };
  if (!window.isSecureContext) return { ok: false, why: 'https 주소에서만 마이크를 쓸 수 있습니다. 지금 주소에서는 글자로 입력해 주세요.' };
  return { ok: true, SR };
};
