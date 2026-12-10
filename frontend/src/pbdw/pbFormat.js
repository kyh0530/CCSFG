/**
 * pbFormat.js – PowerBuilder DataWindow 표시 형식(format) 재현  [CCSFG 공통]
 *
 * 근거: PowerBuilder Users Guide "Defining display formats"
 *   - 숫자: 'positive;negative;zero;null' 구간. '#' 은 자리표시(값 없으면 표시 안 함), '0' 은 항상 표시.
 *     '#,###' 처럼 # 만 있고 0 구간이 없으면 값 0 은 빈칸으로 보인다.
 *   - [General]: PB 가 알아서(정수는 그대로, 소수는 필요한 만큼)
 *   - 날짜/시간 [ShortDate]·[Time] 은 Windows 지역 설정 → 신화 PC(ko-KR) 기본: yyyy-MM-dd, 'tt h:mm:ss'(오전/오후)
 *   - 날짜 문자 d dd ddd dddd m mm mmm mmmm yy yyyy / 시간 h hh mm ss (h 뒤 mm 은 분), AM/PM 없으면 24시간
 * 사용: pbdw/PbReport.jsx, pbdw/pbExpr.js(string(v, fmt))
 */

const KO_DAY = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** 'YYYY-MM-DD[T]HH:MM:SS' / Date → Date (지역 시각 그대로) */
export const toDate = (v) => {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return v;
  const s = String(v);
  const m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
};

const isDateLike = (v) => v instanceof Date || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v));

/** PB 날짜·시간 마스크 */
const fmtDateMask = (d, mask) => {
  const hasMeridian = /AM\/PM|am\/pm|A\/P|a\/p/.test(mask);
  let out = '';
  let i = 0;
  let lastWasHour = false;
  const m = mask;
  while (i < m.length) {
    const rest = m.slice(i);
    const lower = rest.toLowerCase();
    let tok;
    if (rest.startsWith('AM/PM') || rest.startsWith('am/pm')) {
      out += d.getHours() < 12 ? (rest[0] === 'A' ? 'AM' : 'am') : (rest[0] === 'A' ? 'PM' : 'pm'); i += 5; continue;
    }
    if (rest.startsWith('A/P') || rest.startsWith('a/p')) {
      out += d.getHours() < 12 ? (rest[0] === 'A' ? 'A' : 'a') : (rest[0] === 'A' ? 'P' : 'p'); i += 3; continue;
    }
    if ((tok = lower.match(/^(yyyy|yy|dddd|ddd|dd|d|mmmm|mmm|mm|m|hh|h|ss|s|f{1,6})/))) {
      const t = tok[1];
      const h = d.getHours();
      const h12 = hasMeridian ? ((h % 12) || 12) : h;
      switch (t) {
        case 'yyyy': out += d.getFullYear(); break;
        case 'yy': out += pad(d.getFullYear() % 100); break;
        case 'dddd': out += KO_DAY[d.getDay()]; break;
        case 'ddd': out += KO_DAY[d.getDay()].slice(0, 1); break;
        case 'dd': out += pad(d.getDate()); break;
        case 'd': out += d.getDate(); break;
        case 'mmmm': out += `${d.getMonth() + 1}월`; break;
        case 'mmm': out += `${d.getMonth() + 1}월`; break;
        case 'mm': out += lastWasHour ? pad(d.getMinutes()) : pad(d.getMonth() + 1); break;
        case 'm': out += lastWasHour ? d.getMinutes() : (d.getMonth() + 1); break;
        case 'hh': out += pad(h12); break;
        case 'h': out += h12; break;
        case 'ss': out += pad(d.getSeconds()); break;
        case 's': out += d.getSeconds(); break;
        default: out += '0'.repeat(t.length); // f… 소수 초 (자료에 없음)
      }
      lastWasHour = t === 'h' || t === 'hh' || (lastWasHour && (t === 'mm' || t === 'm'));
      i += t.length;
      continue;
    }
    if (rest[0] === '\\' && rest.length > 1) { out += rest[1]; i += 2; continue; }
    if (rest[0] === '"') { const j = rest.indexOf('"', 1); out += rest.slice(1, j < 0 ? undefined : j); i += j < 0 ? rest.length : j + 1; continue; }
    out += rest[0];
    i += 1;
  }
  return out;
};

const SHORT_DATE = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TIME_KO = (d) => { const h = d.getHours(); return `${h < 12 ? '오전' : '오후'} ${(h % 12) || 12}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

/** 숫자 마스크 한 구간 적용 (부호는 호출 쪽에서) */
const fmtNumSection = (abs, sec) => {
  const pctMatch = sec.includes('%');
  let v = pctMatch ? abs * 100 : abs;
  const m = sec.match(/[#0,]+(\.[#0]+)?/);
  if (!m) return sec; // 숫자 자리 없는 구간(문자만) → 그대로
  const body = m[0];
  const [intMask, decMask = ''] = body.split('.');
  const decDigits = decMask.length;
  const minDec = (decMask.match(/0/g) || []).length;
  const comma = intMask.includes(',');
  const minInt = (intMask.replace(/,/g, '').match(/0/g) || []).length;
  let s = v.toFixed(decDigits);
  let [ip, dp = ''] = s.split('.');
  // 소수: '#' 자리는 끝의 0 을 지운다
  if (decDigits > minDec) { dp = dp.replace(/0+$/, ''); if (dp.length < minDec) dp = dp.padEnd(minDec, '0'); }
  // 정수: '#' 만 있으면 0 은 표시 안 함
  if (ip === '0' && minInt === 0) ip = '';
  if (ip.length < minInt) ip = ip.padStart(minInt, '0');
  if (comma && ip) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const num = dp ? `${ip}.${dp}` : (decDigits && minDec === 0 && body.includes('.') ? `${ip}.` : ip);
  return sec.slice(0, m.index) + num + sec.slice(m.index + body.length);
};

/** [General] 숫자 */
const generalNum = (v) => {
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 1e10) / 1e10);
};

/**
 * PB format 적용.
 * @param v    값
 * @param fmt  SRD format 문자열 ('[general]', '#,##0', 'YYYY-MM-DD', '[shortdate] [time]' …)
 * @param type 컬럼 타입('number'|'decimal…'|'long'|'datetime'|'date'|'char…') — 없으면 값으로 짐작
 */
export const pbFormat = (v, fmt, type = '') => {
  const f = (fmt || '').trim();
  const t = (type || '').toLowerCase();
  if (v === null || v === undefined) {
    const secs = f.split(';');
    return secs.length >= 4 ? secs[3] : '';
  }
  const numericType = /^(number|decimal|long|real|int|ulong|double)/.test(t);
  const dateType = /^(date|datetime|time|timestamp)/.test(t);
  // 날짜
  if (dateType || (!numericType && isDateLike(v) && f && !/^\[general\]$/i.test(f) && /[ymdh]|shortdate|time/i.test(f))) {
    const d = toDate(v);
    if (!d) return String(v);
    if (!f || /^\[general\]$/i.test(f)) {
      // [2026-12-10] 시각이 0시 0분 0초인 일시(영업일 등)는 날짜만 — PB 는 칸이 좁아 날짜까지만 보인다(결제 분석 일별 '결제일')
      const day = t !== 'time' && !d.getHours() && !d.getMinutes() && !d.getSeconds();
      return t === 'time' ? TIME_KO(d) : (t === 'date' || day ? SHORT_DATE(d) : `${SHORT_DATE(d)} ${TIME_KO(d)}`);
    }
    return f.replace(/\[shortdate\]/ig, '\u0001').replace(/\[longdate\]/ig, '\u0002').replace(/\[time\]/ig, '\u0003')
      .split(/(\u0001|\u0002|\u0003)/).map((p) => {
        if (p === '\u0001') return SHORT_DATE(d);
        if (p === '\u0002') return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${KO_DAY[d.getDay()]}`;
        if (p === '\u0003') return TIME_KO(d);
        return p ? fmtDateMask(d, p) : '';
      }).join('');
  }
  // 숫자
  if (typeof v === 'number' || (numericType && v !== '' && !isNaN(Number(v)))) {
    const n = Number(v);
    if (!f || /^\[general\]$/i.test(f)) return generalNum(n);
    const secs = f.split(';');
    if (n === 0 && secs.length >= 3) return fmtNumSection(0, secs[2]);
    if (n < 0 && secs.length >= 2) return fmtNumSection(-n, secs[1]);
    const s = fmtNumSection(Math.abs(n), secs[0]);
    return n < 0 && s !== '' ? `-${s}` : s;
  }
  // 문자 — [general] 또는 '@' 마스크
  const s = String(v);
  if (!f || /^\[general\]$/i.test(f)) return s;
  if (f.includes('@')) {
    let k = 0;
    return f.replace(/@/g, () => s[k++] ?? '');
  }
  return s;
};

/** [CCSFG 2026-11-12] PB 글자 칸 editmask — '#'·'!'·'^'·'a'·'x' 자리에 값 글자를 차례로, 나머지는 그대로 ('090000' + '##:##:##' → '09:00:00').
 *  값이 마스크 자리보다 짧으면 있는 데까지만. 사용: PbReport cellText (예: 시간대 등록 d_shop_tm_cret 시작·종료 시간) */
export const pbEditMask = (v, mask) => {
  const s = v == null ? '' : String(v).trim();
  if (!s) return '';
  const lits = [...String(mask)].filter((ch) => !'#!^ax'.includes(ch));
  if (lits.some((ch) => s.includes(ch))) return s;   // 이미 꾸민 값(예: 주민번호 '900101-1******')은 그대로
  let i = 0; let out = '';
  for (const ch of String(mask)) {
    if ('#!^ax'.includes(ch)) { if (i >= s.length) break; out += s[i++]; } else if (i < s.length) out += ch;
  }
  return out + s.slice(i);
};

export default pbFormat;
