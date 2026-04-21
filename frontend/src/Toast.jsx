/**
 * Toast – 짧은 알림을 화면 하단에 잠시 표시 후 자동 소멸
 *
 * 브라우저 네이티브 alert 대신, "이미 추가된 상품입니다" 같이 흐름을
 * 끊지 않아도 되는 알림용. AlertDialog는 모달이므로 조작을 막지만
 * 토스트는 비차단식.
 *
 * 사용 예:
 *   const [toast, setToast] = useState(null);
 *   setToast({ msg: '이미 추가된 상품입니다.', type: 'warning' });
 *   <Toast toast={toast} onClose={() => setToast(null)} />
 *
 * Props:
 *   - toast   : { msg, type } 또는 null
 *     type    : 'info' | 'success' | 'warning' | 'error' (기본 info)
 *   - duration: ms (기본 2500)
 *   - onClose : 토스트 타임아웃 또는 수동 클릭 시 호출
 */
import { useEffect } from 'react';

const STYLE_BY_TYPE = {
  info:    { bg: '#1f2937', color: '#fff', emoji: 'ℹ️' },
  success: { bg: '#059669', color: '#fff', emoji: '✅' },
  warning: { bg: '#d97706', color: '#fff', emoji: '⚠️' },
  error:   { bg: '#dc2626', color: '#fff', emoji: '❌' },
};

const Toast = ({ toast, duration = 2500, onClose }) => {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => { onClose?.(); }, duration);
    return () => clearTimeout(t);
  }, [toast, duration, onClose]);

  if (!toast) return null;
  const s = STYLE_BY_TYPE[toast.type] || STYLE_BY_TYPE.info;
  const bg = toast.bg || s.bg;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        left: '50%',
        bottom: 40,
        transform: 'translateX(-50%)',
        background: bg,
        color: s.color,
        padding: '10px 18px',
        borderRadius: 24,
        boxShadow: '0 6px 20px rgba(0,0,0,0.25)',
        fontSize: 13,
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        zIndex: 10100,
        cursor: 'pointer',
        maxWidth: '80vw',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
      role="status"
      aria-live="polite"
    >
      <span style={{ fontSize: 14 }}>{s.emoji}</span>
      <span>{toast.msg}</span>
    </div>
  );
};

export default Toast;
