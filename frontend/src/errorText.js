/**
 * errorText.js – 오류 메시지를 사용자용 문장으로 바꾸는 공용  [CCSFG]
 *
 * 서버·DB 오류 원문(ODBC 코드, SQLSTATE, 영문)은 사용자에게 부담스럽고 이해하기 어렵다.
 * friendlyError(원문) → { text: 안내 문장, detail: 원문(관리자용, '자세히'에서만), unexpected: 관리자 확인이 필요한 오류인지 }
 *   - 사용자가 고칠 수 있는 안내(입력 길이·숫자·필수값·마감 등 서버가 만든 한국어 문장)는 그대로 보여 준다.
 *   - 예상하지 못한 기술 오류는 쉬운 문장 + '화면을 캡처해 관리자에게 보내 주세요' 안내를 붙인다.
 * errorCode(원문) → 'HTTP 502' 같은 확인용 짧은 코드 (없으면 '') — 로그인 화면이 안내 문장 아래 작게 보여 준다
 * 사용: AlertDialog.jsx (type='error'), Login.jsx
 */

const TECH = /ODBC|SQL Server|SQLSTATE|SQLExec|\(\d{4,5}\)|\[\d{5}\]|Traceback|Exception|HTTP \d{3}|Internal Server Error|pyodbc|TypeError|undefined/i;

// DB·서버 기술 오류일 때만 적용 (숫자 코드가 금액 등 일반 문장에 잘못 걸리지 않게)
const TECH_RULES = [
  [/\b8152\b|잘립니다|truncat/i, '입력한 내용이 저장할 수 있는 길이보다 깁니다.\n내용을 조금 줄여서 다시 저장해 주세요.'],
  [/\b(2627|2601)\b|PRIMARY KEY|UNIQUE KEY|중복 키/i, '이미 같은 내용이 등록되어 있습니다.\n목록을 다시 조회한 뒤 확인해 주세요.'],
  [/\b547\b|FOREIGN KEY|REFERENCE 제약/i, '다른 자료에서 사용 중이라 처리할 수 없습니다.'],
  [/\b1205\b|deadlock|교착/i, '같은 자료를 다른 곳에서 처리하고 있습니다.\n잠시 후 다시 시도해 주세요.'],
  // [2026-11-16] 잠금 대기 상한(common_db LOCK_TIMEOUT) 초과 — '시간 제한' 규칙보다 먼저
  [/\b1222\b|lock request time ?out|잠금 요청 시간/i, '같은 자료를 다른 곳에서 처리하고 있습니다.\n잠시 후 다시 시도해 주세요.'],
  [/timeout|시간 제한|HYT00/i, '처리 시간이 길어져 멈췄습니다.\n조회 기간을 줄이거나 잠시 후 다시 시도해 주세요.'],
];
// 브라우저·인증 상황 (원문이 짧은 영문) — [정규식, 문장, 관리자 확인 필요 여부]
const PLAIN_RULES = [
  [/조회를 중단했습니다/, '조회를 중단했습니다.', false],   // [조회 중단] 버튼 (fetchUtils.USER_ABORT_MSG)
  // [2026-11-19 사용자 지시] 백엔드가 꺼졌거나 다시 켜지는 중(Nginx 502·503·504) — 'HTTP 502' 대신 부드러운 안내, 코드는 detail 로 확인
  [/HTTP 50[234]\b|Bad Gateway|Service Unavailable|Gateway Time-?out/i, '서버가 잠시 응답하지 않습니다.\n점검 중이거나 다시 시작하는 중일 수 있습니다.\n1~2분 뒤 다시 시도해 주세요.', false],
  [/Failed to fetch|NetworkError|ERR_CONNECTION|Load failed/i, '서버와 연결이 잠시 원활하지 않습니다.\n잠시 후 다시 시도해 주세요.', true],
  [/AbortError|The operation was aborted|timed? ?out/i, '처리 시간이 길어져 멈췄습니다.\n조회 기간을 줄이거나 잠시 후 다시 시도해 주세요.', true],
  [/Not authenticated|HTTP 401/i, '로그인 시간이 지났습니다.\n다시 로그인해 주세요.', false],
  [/HTTP 403/i, '이 작업을 할 수 있는 권한이 없습니다.', false],
];

/** '저장 오류: 저장 오류: (…)' 처럼 겹친 머리말을 걷어 낸 본문 */
const stripPrefix = (s) => String(s ?? '').replace(/^(\s*[가-힣 ]{1,12}오류\s*:\s*)+/, '').trim();

export const friendlyError = (raw) => {
  const src = String(raw ?? '');
  for (const [re, text, unexpected] of PLAIN_RULES) {
    if (re.test(src)) return { text, detail: src, unexpected };
  }
  if (!TECH.test(src)) return { text: stripPrefix(src) || src, detail: '', unexpected: false };   // 서버가 만든 안내 문장
  for (const [re, text] of TECH_RULES) {
    if (re.test(src)) return { text, detail: src, unexpected: true };
  }
  return { text: '처리하는 중에 문제가 생겼습니다.\n잠시 후 다시 시도해 주세요.', detail: src, unexpected: true };
};

/** 확인용 짧은 코드 — 'HTTP 502' 등. 사용자 안내 문장 아래에 작게 보여 관리자에게 전달할 수 있게 */
export const errorCode = (raw) => (String(raw ?? '').match(/HTTP \d{3}/) || [''])[0];

export default friendlyError;
