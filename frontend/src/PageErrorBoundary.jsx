/**
 * PageErrorBoundary.jsx – 화면(탭) 하나의 오류를 그 화면 안에 가둔다  [CCSFG 2026-12-03]
 *
 * 전에는 화면 파일을 못 불러오거나(배포 직후 예전 화면을 띄워 둔 채 새 메뉴를 열 때, 개발 서버 첫 로딩) 화면이 그리다 멈추면
 * 프로그램 전체가 하얘졌다. 이제 그 탭에만 안내 + [다시 불러오기]가 나오고 다른 탭·메뉴·도움말 칸은 그대로 쓴다.
 * 사용: Mdi.jsx 업무 탭 내용 (resolvePage 결과를 감쌈) · 오류는 errorReport 로 서버에 기록(주인 계정 [오류 기록])
 */
import React from 'react';
import { reportClientError } from './errorReport';   // [2026-12-03] 화면 오류 자동 기록

const isLoadFail = (e) => /dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch/i.test(String(e?.message || e));

export default class PageErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) {
    console.error('[화면 오류]', this.props.name, error);
    reportClientError({ kind: 'render', message: error?.message || String(error),
      stack: [error?.stack || '', info?.componentStack || ''].join('\n'),
      screen: this.props.name, screenNm: this.props.title || '' });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const load = isLoadFail(error);
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 40, color: '#4b5563', textAlign: 'center', gap: 10 }}>
        <div style={{ fontSize: 40 }}>{load ? '🔄' : '💬'}</div>
        <div style={{ fontSize: 16, fontWeight: 700, color: '#374151' }}>
          {load ? '화면을 불러오지 못했습니다' : '화면을 그리다 문제가 생겼습니다'}
        </div>
        <div style={{ fontSize: 13, lineHeight: 1.7 }}>
          {load ? <>프로그램이 새로 바뀌었거나 연결이 잠시 끊겼을 수 있습니다.<br />아래 [다시 불러오기]를 눌러 주세요. 열려 있던 화면 탭은 그대로 남습니다.</>
            : <>[다시 불러오기]를 눌러 주세요. 같은 일이 계속되면 화면을 캡처해 관리자에게 보내 주세요.</>}
        </div>
        <button type="button" className="tbtn go" style={{ marginTop: 6, padding: '6px 16px', background: 'var(--sfg-primary, #184221)', color: '#fff', border: 'none' }}
          onClick={() => window.location.reload()}>다시 불러오기</button>
        {!load && <details style={{ fontSize: 11, color: '#9ca3af', maxWidth: 560 }}><summary>자세히 보기</summary>{String(error?.message || error)}</details>}
      </div>
    );
  }
}
