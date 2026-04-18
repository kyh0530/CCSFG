/**
 * KioskCtrlMobile.jsx – 키오스크 원격 제어 (모바일)
 *
 * 매장 키오스크(CubeStation)에 원격 명령을 전송한다.
 * - PC 재부팅 / CubeKiosk 종료 / CubeKiosk 재시작
 * - 마지막 명령 상태, heartbeat(접속 시각, 매출 전송 시각), 장비 정보 조회
 *
 * 자동 폴링 없음. 상태 갱신은 [조회] 버튼으로 수동.
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import MobileToolbar from './MobileToolbar';
import { BRAND } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

/* 명령 버튼 메타 */
const CMD_BUTTONS = [
  {
    key: 'pc_restart',
    label: '키오스크 PC 재시작',
    icon: '🔄',
    color: '#f87171',
    colorDark: '#ef4444',
    desc: '매출 입력 중이면 데이터 손실 주의.',
    confirmType: 'warning',
    confirmMsg: '키오스크 PC를 재시작하시겠습니까?\n\n매출 입력 중이면 데이터 손실 위험이 있습니다.',
  },
  {
    key: 'kiosk_stop',
    label: 'CubeKiosk 종료',
    icon: '⏹️',
    color: '#fb923c',
    colorDark: '#f97316',
    desc: 'CubeKiosk 프로그램만 종료합니다. PC는 유지.',
    confirmType: 'confirm',
    confirmMsg: 'CubeKiosk 프로그램을 종료하시겠습니까?',
  },
  {
    key: 'kiosk_restart',
    label: 'CubeKiosk 재시작',
    icon: '🔁',
    color: '#60a5fa',
    colorDark: '#3b82f6',
    desc: '종료 후 다시 실행합니다. 최신 버전이 있으면 자동 업데이트됩니다.',
    confirmType: 'confirm',
    confirmMsg: 'CubeKiosk를 재시작하시겠습니까?\n\n최신 버전이 있으면 자동 업데이트 후 실행됩니다.',
  },
];

/* 명령 타입 한글명 */
const CMD_TYPE_LABEL = {
  pc_restart:    '키오스크 PC 재시작',
  kiosk_stop:    'CubeKiosk 종료',
  kiosk_restart: 'CubeKiosk 재시작',
};

/* 상태 뱃지 메타 */
const STATUS_META = {
  PENDING: { label: '대기중', color: '#d97706', bg: '#fef3c7' },
  SENT:    { label: '실행중', color: '#2563eb', bg: '#dbeafe' },
  DONE:    { label: '완료',   color: '#16a34a', bg: '#dcfce7' },
  FAIL:    { label: '실패',   color: '#dc2626', bg: '#fee2e2' },
  CANCEL:  { label: '취소',   color: '#6b7280', bg: '#f3f4f6' },
};

/* 시각 표시: 'yyyy-mm-ddThh:mm:ss' → 'mm-dd hh:mm' + 경과시간 */
const fmtDt = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const HH = String(d.getHours()).padStart(2, '0');
  const MM = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${HH}:${MM}`;
};

/* 경과시간: "3분 전", "1시간 전" 등 */
const relTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const diff = Math.floor((Date.now() - d.getTime()) / 1000); // 초
  if (diff < 0) return '';
  if (diff < 60)        return `${diff}초 전`;
  if (diff < 3600)      return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400)     return `${Math.floor(diff / 3600)}시간 전`;
  return `${Math.floor(diff / 86400)}일 전`;
};

/* heartbeat 연결 상태: 5분 이내 true */
const isOnline = (iso) => {
  if (!iso) return false;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  return (Date.now() - d.getTime()) < 10 * 60 * 1000; // 10분 이내면 온라인으로 간주
};


const KioskCtrlMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [lastCmd, setLastCmd] = useState(null);
  const [heartbeat, setHeartbeat] = useState(null);
  const [pendingBtn, setPendingBtn] = useState(null); // 버튼 중복 클릭 차단

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({
    show: false, message: '', type: 'confirm', onOk: null,
  });

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* 브랜드/매장 변경 시 화면 초기화 */
  useEffect(() => {
    setLastCmd(null);
    setHeartbeat(null);
    setSearched(false);
  }, [filters.s_id, filters.shop_id]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    setLoading(true);
    setSearched(true);
    try {
      const d = await apiFetchRaw(
        '/api/kiosk-ctrl/last',
        { h_id, s_id, shop_id },
        { signal: ctrl.signal },
      );
      setLastCmd(d?.last_cmd || null);
      setHeartbeat(d?.heartbeat || null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setLastCmd(null);
      setHeartbeat(null);
    } finally {
      setLoading(false);
    }
  }, [filters, user]);

  /* ── 명령 등록 ── */
  const doRegister = useCallback(async (cmd_type) => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || '';
    if (!s_id || !shop_id || shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning');
      return;
    }
    setPendingBtn(cmd_type);
    try {
      await apiFetchRaw('/api/kiosk-ctrl/register', null, {
        method: 'POST',
        body: JSON.stringify({ h_id, s_id, shop_id, cmd_type }),
      });
      showMsg(
        `[${CMD_TYPE_LABEL[cmd_type]}] 명령이 등록되었습니다.\n` +
        `최대 5분 내 실행되며, 결과는 [조회] 버튼으로 확인하세요.`,
        'success',
      );
      // 등록 후 즉시 재조회
      await doSearch();
    } catch (e) {
      showMsg('명령 등록 오류: ' + e.message, 'error');
    } finally {
      // 2초 뒤 버튼 재활성화 (더블탭 방지)
      setTimeout(() => setPendingBtn(null), 2000);
    }
  }, [filters, user, doSearch]);

  /* 버튼 클릭 → Confirm → 등록 */
  const onClickCmd = useCallback((btn) => {
    if (pendingBtn) return;
    const shop_id = filters.shop_id || '';
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true,
      type: btn.confirmType || 'confirm',
      message: btn.confirmMsg,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        await doRegister(btn.key);
      },
    });
  }, [filters, pendingBtn, doRegister]);

  /* heartbeat info_json 파싱 */
  const info = heartbeat?.info_json && typeof heartbeat.info_json === 'object'
    ? heartbeat.info_json
    : null;
  const online = isOnline(heartbeat?.last_poll_dt);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9',
                  fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user}
        title="키오스크 장비관리"
        filters={filters}
        onFilterChange={setFilters}
        onSearch={doSearch}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
        dateMode="none"
        buttons={{ search: true }}
      />

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 0',
                    WebkitOverflowScrolling: 'touch' }}>

        {/* ── 상태 카드 ── */}
        <div style={st.card}>
          <div style={st.cardHeader}>
            <span style={st.cardHeaderTitle}>📡 매장 접속 상태</span>
            {searched && heartbeat && (
              <span style={{ ...st.statusDot,
                            color: online ? '#16a34a' : '#dc2626',
                            background: online ? '#dcfce7' : '#fee2e2' }}>
                ● {online ? '온라인' : '오프라인'}
              </span>
            )}
          </div>

          {!searched ? (
            <div style={st.emptyTip}>[조회] 버튼을 눌러 상태를 확인하세요.</div>
          ) : !heartbeat ? (
            <div style={st.emptyTip}>
              해당 매장의 CubeStation 접속 기록이 없습니다.
              <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 6 }}>
                매장 CubeStation이 아직 한 번도 접속하지 않았거나, 실시간 전송이 꺼져 있습니다.
              </div>
            </div>
          ) : (
            <>
              <div style={st.row}>
                <span style={st.rowLabel}>마지막 접속</span>
                <span style={st.rowValue}>
                  {fmtDt(heartbeat.last_poll_dt)}
                  <span style={st.rel}>{relTime(heartbeat.last_poll_dt) && ` (${relTime(heartbeat.last_poll_dt)})`}</span>
                </span>
              </div>
              <div style={st.row}>
                <span style={st.rowLabel}>마지막 매출전송</span>
                <span style={st.rowValue}>
                  {fmtDt(heartbeat.last_realtime_dt)}
                  <span style={st.rel}>{relTime(heartbeat.last_realtime_dt) && ` (${relTime(heartbeat.last_realtime_dt)})`}</span>
                </span>
              </div>

              {info && (
                <div style={st.infoBox}>
                  {info.pc_name && (
                    <div style={st.infoRow}>
                      <span style={st.infoLabel}>PC</span>
                      <span style={st.infoValue}>
                        {info.pc_name}
                        {info.local_ip && <span style={{ color: '#6b7280' }}> ({info.local_ip})</span>}
                      </span>
                    </div>
                  )}
                  {info.os_ver && (
                    <div style={st.infoRow}>
                      <span style={st.infoLabel}>OS</span>
                      <span style={st.infoValue}>{info.os_ver}</span>
                    </div>
                  )}
                  {(info.cstation_ver || info.kiosk_ver) && (
                    <div style={st.infoRow}>
                      <span style={st.infoLabel}>버전</span>
                      <span style={st.infoValue}>
                        {info.cstation_ver && `CubeStation ${info.cstation_ver}`}
                        {info.cstation_ver && info.kiosk_ver && ' / '}
                        {info.kiosk_ver && `CubeKiosk ${info.kiosk_ver}`}
                      </span>
                    </div>
                  )}
                  {info.screen_res && (
                    <div style={st.infoRow}>
                      <span style={st.infoLabel}>해상도</span>
                      <span style={st.infoValue}>{info.screen_res}</span>
                    </div>
                  )}
                  <div style={st.infoRow}>
                    <span style={st.infoLabel}>CubeKiosk</span>
                    <span style={{ ...st.infoValue,
                                  color: info.kiosk_running ? '#16a34a' : '#dc2626',
                                  fontWeight: 700 }}>
                      {info.kiosk_running ? '● 실행 중' : '○ 정지'}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* ── 명령 버튼 ── */}
        <div style={st.card}>
          <div style={st.cardHeader}>
            <span style={st.cardHeaderTitle}>🎛️ 원격 명령</span>
          </div>
          <div style={st.noticeBox}>
            ⓘ 명령은 매장 CubeStation이 <b>최대 5분 주기</b>로 수신합니다.
            실시간 전송(<b>REALTIME_YN='Y'</b>)이 꺼져 있으면 전달되지 않습니다.
          </div>
          <div style={st.cmdList}>
            {CMD_BUTTONS.map(btn => {
              const disabled = loading || !!pendingBtn;
              const isPending = pendingBtn === btn.key;
              return (
                <button key={btn.key} type="button" disabled={disabled}
                  onClick={() => onClickCmd(btn)}
                  style={{
                    ...st.cmdBtn,
                    background: `linear-gradient(135deg, ${btn.color} 0%, ${btn.colorDark} 100%)`,
                    boxShadow: disabled
                      ? 'none'
                      : `0 4px 12px ${btn.color}55, 0 2px 4px rgba(0,0,0,0.08), inset 0 1px 0 rgba(255,255,255,0.25)`,
                    opacity: disabled && !isPending ? 0.4 : 1,
                    cursor: disabled ? 'not-allowed' : 'pointer',
                  }}>
                  <span style={st.cmdIcon}>{btn.icon}</span>
                  <div style={st.cmdBody}>
                    <div style={st.cmdLabel}>
                      {btn.label}
                      {isPending && <span style={st.cmdPending}>  · 등록 중…</span>}
                    </div>
                    <div style={st.cmdDesc}>{btn.desc}</div>
                  </div>
                  <span style={st.cmdArrow} aria-hidden="true">▶</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── 마지막 명령 ── */}
        <div style={st.card}>
          <div style={st.cardHeader}>
            <span style={st.cardHeaderTitle}>📜 마지막 명령</span>
          </div>
          {!searched ? (
            <div style={st.emptyTip}>[조회] 버튼을 눌러 확인하세요.</div>
          ) : !lastCmd ? (
            <div style={st.emptyTip}>등록된 명령이 없습니다.</div>
          ) : (
            <>
              <div style={st.row}>
                <span style={st.rowLabel}>명령</span>
                <span style={st.rowValue}>
                  {CMD_TYPE_LABEL[lastCmd.cmd_type] || lastCmd.cmd_type}
                </span>
              </div>
              <div style={st.row}>
                <span style={st.rowLabel}>상태</span>
                <span>
                  {(() => {
                    const m = STATUS_META[lastCmd.status] || { label: lastCmd.status, color: '#374151', bg: '#f3f4f6' };
                    return (
                      <span style={{ ...st.badge, color: m.color, background: m.bg }}>
                        {m.label}
                      </span>
                    );
                  })()}
                </span>
              </div>
              <div style={st.row}>
                <span style={st.rowLabel}>등록</span>
                <span style={st.rowValue}>{fmtDt(lastCmd.reg_dt)}</span>
              </div>
              {lastCmd.sent_dt && (
                <div style={st.row}>
                  <span style={st.rowLabel}>수신</span>
                  <span style={st.rowValue}>{fmtDt(lastCmd.sent_dt)}</span>
                </div>
              )}
              {lastCmd.exec_dt && (
                <div style={st.row}>
                  <span style={st.rowLabel}>완료</span>
                  <span style={st.rowValue}>{fmtDt(lastCmd.exec_dt)}</span>
                </div>
              )}
              {lastCmd.result_msg && (
                <div style={{ ...st.row, alignItems: 'flex-start' }}>
                  <span style={st.rowLabel}>메시지</span>
                  <span style={{ ...st.rowValue,
                                color: lastCmd.status === 'FAIL' ? '#dc2626' : '#374151',
                                whiteSpace: 'pre-wrap' }}>
                    {lastCmd.result_msg}
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        <div style={{ height: 'calc(24px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* 로딩 오버레이 */}
      {loading && (
        <div style={st.loadingOv}>
          <div style={st.spinner} />
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      )}

      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />

      <AlertDialog
        show={!!alertMsg}
        message={alertMsg}
        type={alertType}
        onClose={() => setAlertMsg('')}
      />
    </div>
  );
};

const st = {
  card: {
    background: '#fff', borderRadius: 12, padding: '14px 14px 12px',
    marginBottom: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  cardHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid #f3f4f6',
  },
  cardHeaderTitle: { fontSize: 14, fontWeight: 700, color: '#111827' },
  statusDot: {
    fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 10,
  },

  emptyTip: {
    fontSize: 13, color: '#9ca3af', textAlign: 'center', padding: '16px 0',
  },

  row: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '6px 0',
  },
  rowLabel: {
    fontSize: 12, color: '#6b7280', width: 96, flexShrink: 0,
  },
  rowValue: {
    fontSize: 13, color: '#111827', fontWeight: 600, flex: 1, minWidth: 0,
    wordBreak: 'break-all',
  },
  rel: { fontSize: 11, color: '#9ca3af', fontWeight: 500, marginLeft: 4 },

  infoBox: {
    marginTop: 10, padding: '10px 12px', background: '#f9fafb',
    borderRadius: 8, border: '1px solid #f3f4f6',
  },
  infoRow: {
    display: 'flex', gap: 10, padding: '3px 0',
  },
  infoLabel: { fontSize: 11, color: '#6b7280', width: 78, flexShrink: 0 },
  infoValue: { fontSize: 12, color: '#374151', flex: 1, minWidth: 0, wordBreak: 'break-all' },

  cmdList: { display: 'flex', flexDirection: 'column', gap: 12 },
  cmdBtn: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '16px 14px', borderRadius: 14,
    border: 'none',
    textAlign: 'left', width: '100%',
    color: '#fff',
    transition: 'transform 0.08s, box-shadow 0.15s, opacity 0.15s',
    WebkitTapHighlightColor: 'transparent',
  },
  cmdIcon: {
    fontSize: 26, flexShrink: 0,
    width: 44, height: 44,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(255,255,255,0.2)', borderRadius: 10,
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.25)',
  },
  cmdBody: { flex: 1, minWidth: 0 },
  cmdLabel: {
    fontSize: 15, fontWeight: 800, color: '#fff',
    letterSpacing: '-0.3px', marginBottom: 3,
    textShadow: '0 1px 2px rgba(0,0,0,0.15)',
  },
  cmdDesc: {
    fontSize: 11, fontWeight: 500, lineHeight: 1.4,
    color: 'rgba(255,255,255,0.88)',
  },
  cmdPending: {
    fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.85)',
  },
  cmdArrow: {
    fontSize: 11, color: 'rgba(255,255,255,0.7)', fontWeight: 700,
    flexShrink: 0, marginLeft: 4,
  },

  noticeBox: {
    marginBottom: 12, padding: '9px 11px',
    background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 8,
    fontSize: 11, color: '#075985', lineHeight: 1.5,
  },

  badge: {
    display: 'inline-block', fontSize: 11, fontWeight: 700,
    padding: '3px 10px', borderRadius: 10,
  },

  loadingOv: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 500,
  },
  spinner: {
    width: 32, height: 32, borderRadius: '50%',
    border: '3px solid #e5e7eb', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },
};

export default KioskCtrlMobile;
