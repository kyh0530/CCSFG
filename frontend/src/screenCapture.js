/**
 * screenCapture.js – 현재 화면 캡처 공용  [CCSFG]
 *
 * 오류가 났을 때 사용자가 화면 그대로를 관리자에게 보낼 수 있게 한다.
 *  - captureScreen(): 보이는 화면(열린 메시지 창 포함)을 PNG 로 만들어
 *      ① 클립보드에 복사(지원되는 브라우저·https/localhost) → 메신저에 Ctrl+V 로 바로 붙여넣기
 *      ② 파일로도 저장(다운로드 폴더, '화면캡처_YYYYMMDD_HHMMSS.png')
 *    반환: { copied: boolean, fileName }
 * html2canvas 는 처음 쓸 때만 불러온다(동적 import) — 평소 화면 로딩에는 영향 없음.
 * 사용: AlertDialog.jsx
 */
const pad = (n) => String(n).padStart(2, '0');

export const captureScreen = async () => {
  const { default: html2canvas } = await import('html2canvas');
  const canvas = await html2canvas(document.body, {
    x: window.scrollX, y: window.scrollY, width: window.innerWidth, height: window.innerHeight,
    windowWidth: document.documentElement.clientWidth, windowHeight: document.documentElement.clientHeight,
    useCORS: true, logging: false, scale: Math.min(window.devicePixelRatio || 1, 2),
    ignoreElements: (el) => el?.dataset?.captureIgnore === 'true',
  });
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  const d = new Date();
  const fileName = `화면캡처_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
  let copied = false;
  try {
    if (navigator.clipboard && window.ClipboardItem && window.isSecureContext) {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      copied = true;
    }
  } catch (_) { copied = false; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return { copied, fileName };
};

export default captureScreen;
