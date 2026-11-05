/**
 * PosPrinterCret – 포스 프린터 관리 (환경관리 > 포스 프린터 관리)  [CCSFG 2026-11-05]
 * PB 원본: w_pos_printer_cret (ccshop.pbl) / 메뉴 m_pos_printer_cret
 * API: backend/master_data/pos_printer_cret_router.py (/api/pos-printer-cret/list · /save) · 양식 배치 /api/pbdw/specs
 *
 *  - 왼쪽 d_pos_printer_cret: 매장 프린터 목록(PB dw_1 너비 안의 칸만), 줄을 누르면 오른쪽에 그 프린터
 *  - 오른쪽 d_pos_printer_sub_cret(PB 자유 배치): '프린터 기초 정보'·'환경 설정' 입력 폼 — PB 칸 순서·이름·값 목록 그대로
 *  - 브랜드 필수(PB 402), '전체조회' 처음 켜짐, [신규] = 새 프린터(ID 비우면 저장 때 P+4자리), 삭제 없음(PB)
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { INPUT_STYLE } from './ClearableInput';
import { limitBytes, ByteHint } from './inputLimit';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

const DW = 'd_pos_printer_cret';
const LIST_W = 1390;   // PB dw_1 너비 — 이 안의 칸만 목록에 보임
// 칸 한도 = POS_PRINTER varchar 바이트 (sys.columns)
const SAVE_KEYS = ['pprt_id', 'pprt_nm', 'pos_id', 'prt_id', 'pprt_st', 'pprt_port_st', 'pprt_port', 'pprt_port_bdt', 'pprt_driver_nm', 'pprt_driver_psr_nm',
  'pprt_csx_yn', 'pprt_logo_yn', 'pprt_odr_beep_yn', 'pprt_odr_beep_sec', 'pprt_odr_yn', 'pprt_odr_qty', 'pprt_odr_shop_yn', 'pprt_odr_pkg_yn',
  'pprt_odr_dlr_yn', 'pprt_bill_yn', 'pprt_bill_qty', 'pprt_bill_auto_st', 'pprt_rct_yn', 'pprt_rct_qty', 'live_yn', 'sort_no'];
const PORT_ST = [['S', '시리얼'], ['P', '패러럴'], ['D', '윈도우 드라이버']];
const BDT = ['9600', '19200', '38400', '115200'];
const BILL_AUTO = [['N', 'POS 설정에 따름'], ['Y', '설정된 프린터는 무조건 출력'], ['O', '주문서 출력시 무조건 출력']];
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const PosPrinterCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [liveAll, setLiveAll] = useState(true);   // PB cbx_live (처음 켜짐)
  const [spec, setSpec] = useState(null);
  const [data, setData] = useState(null);
  const [selUid, setSelUid] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);

  const load = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }  // PB f_msg(402)
    setLoading(true);
    try {
      const d = await apiFetch('/api/pos-printer-cret/list', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', live_all: liveAll });
      if (d) {
        const rows = d.rows.map((r) => ({ ...r, _uid: ++uidRef.current }));
        setData({ ...d, rows });
        setSelUid((p) => (rows.find((r) => r._uid === p) ? p : rows[0]?._uid ?? null));
      }
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {   // PB open → post ue_retrieve
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (filters.h_id && filters.s_id) load();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = () => (data?.rows || []).filter((r) => r._new || r._dirty);
  const doSearch = () => {
    if (dirty().length) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); load(); } });
      return;
    }
    load();
  };
  const hide = useMemo(() => (spec?.objects || []).filter((o) => o.band === 'detail' && Number(o.x) >= LIST_W).map((o) => o.name), [spec]);
  const sel = data?.rows.find((r) => r._uid === selUid) || null;
  const set = (k, v) => setData((p) => ({ ...p, rows: p.rows.map((r) => (r._uid === selUid ? { ...r, [k]: v, _dirty: true } : r)) }));

  const doNew = () => {   // PB ue_new
    if (!data) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = { h_id: filters.h_id, s_id: filters.s_id, shop_id: data.args?.shop_id || 'ALL', pprt_id: '', pprt_nm: '', live_yn: 'Y', _new: true, _uid: ++uidRef.current };
    setData((p) => ({ ...p, rows: [...p.rows, n] })); setSelUid(n._uid);
  };
  const doSave = () => {
    const n = dirty().length;
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const all = data.rows;
        const rows = dirty().map((r) => ({ _line: all.indexOf(r) + 1, _new: !!r._new, ...Object.fromEntries(SAVE_KEYS.map((k) => [k, r[k] ?? null])) }));
        const d = await post('/api/pos-printer-cret/save', { h_id: data.args?.h_id, s_id: data.args?.s_id, shop_id: data.args?.shop_id, rows });
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0}건)`, 'success');   // PB f_msg(205)
        await load();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };

  // ── 오른쪽 입력 폼 (PB d_pos_printer_sub_cret) ──
  const lab = { width: 130, fontSize: 12, color: '#374151', flex: '0 0 130px' };
  const line = { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px dashed #eef0f3' };
  const head = { fontSize: 13, fontWeight: 700, color: '#1d4ed8', margin: '10px 0 4px' };
  const txt = (k, bytes, w = 220) => (
    <span style={{ display: 'inline-flex', flexDirection: 'column' }}>
      <input value={sel?.[k] ?? ''} onChange={(e) => set(k, limitBytes(e.target.value, bytes))} className="placeholder-faint" style={{ ...INPUT_STYLE, width: w }} />
      <ByteHint value={sel?.[k] ?? ''} max={bytes} />
    </span>
  );
  const num = (k, w = 70) => <input value={sel?.[k] ?? ''} onChange={(e) => set(k, e.target.value.replace(/[^0-9-]/g, ''))} style={{ ...INPUT_STYLE, width: w, textAlign: 'right' }} />;
  const chk = (k, on = 'Y', off = 'N', label) => (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12 }}>
      <input type="checkbox" checked={sel?.[k] === on} onChange={(e) => set(k, e.target.checked ? on : off)} />{label}
    </label>
  );
  const sel1 = (k, opts, w = 220) => {
    const cur = sel?.[k] ?? '';
    const list = opts.some(([v]) => v === cur) || !cur ? opts : [[cur, cur], ...opts];   // 목록에 없는 기존 값도 보이게
    return (
      <select value={cur} onChange={(e) => set(k, e.target.value)} style={{ ...INPUT_STYLE, width: w }}>
        <option value="" />
        {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    );
  };
  const posOpts = Object.entries(data?.dddw?.pos_id || {}).map(([v, l]) => [v, l || v]);
  const prtOpts = Object.entries(data?.dddw?.prt_id || {}).map(([v, l]) => [v, l || v]);

  const form = sel ? (
    <div style={{ padding: '4px 14px 20px' }}>
      <div style={head}>프린터 기초 정보</div>
      <div style={line}><span style={lab}>ID</span>
        {sel._new ? <input value={sel.pprt_id ?? ''} onChange={(e) => set('pprt_id', limitBytes(e.target.value.toUpperCase(), 10))} placeholder="비우면 자동(P0001…)"
          className="placeholder-faint" style={{ ...INPUT_STYLE, width: 160 }} /> : <b style={{ fontSize: 12 }}>{sel.pprt_id}</b>}
        <span style={{ fontSize: 12, color: '#6b7280' }}>{sel.shop_id}</span></div>
      <div style={line}><span style={lab}>사용</span>{chk('live_yn')}</div>
      <div style={line}><span style={lab}>프린터 명칭</span>{txt('pprt_nm', 50)}</div>
      <div style={line}><span style={lab}>연결된 포스</span>{sel1('pos_id', posOpts)}</div>
      <div style={line}><span style={lab}>프린터 종류</span>{sel1('prt_id', prtOpts)}</div>
      <div style={line}><span style={lab}>포트 종류</span>{sel1('pprt_port_st', PORT_ST, 160)}</div>
      <div style={line}><span style={lab}>포트 번호 / 속도</span>{num('pprt_port')}{sel1('pprt_port_bdt', BDT.map((b) => [b, b]), 110)}</div>
      <div style={line}><span style={lab}>윈도우 방식</span>{txt('pprt_driver_nm', 50)}</div>
      <div style={line}><span style={lab}>PSR 정의</span>{txt('pprt_driver_psr_nm', 50)}</div>
      <div style={line}><span style={lab}>순서</span>{num('sort_no')}</div>
      <div style={head}>환경 설정</div>
      <div style={line}><span style={lab}>돈 통 연결</span>{chk('pprt_csx_yn')}</div>
      <div style={line}><span style={lab}>로고 출력 사용</span>{chk('pprt_logo_yn')}</div>
      <div style={line}><span style={lab}>멜로디 사용 / 작동 시간</span>{chk('pprt_odr_beep_yn')}{num('pprt_odr_beep_sec')}<span style={{ fontSize: 12 }}>초</span></div>
      <div style={line}><span style={lab}>주문서 출력 사용 / 매수</span>{chk('pprt_odr_yn')}{num('pprt_odr_qty')}</div>
      <div style={line}><span style={lab}>주문서 출력 유형</span>{chk('pprt_odr_shop_yn', 'H', 'N', '매장')}{chk('pprt_odr_pkg_yn', 'Y', 'N', '포장')}{chk('pprt_odr_dlr_yn', 'D', 'N', '배달')}</div>
      <div style={line}><span style={lab}>계산서 출력 사용 / 매수</span>{chk('pprt_bill_yn')}{num('pprt_bill_qty')}</div>
      <div style={line}><span style={lab}>계산서 출력 방법</span>{sel1('pprt_bill_auto_st', BILL_AUTO, 240)}</div>
      <div style={line}><span style={lab}>영수증 출력 사용 / 매수</span>{chk('pprt_rct_yn')}{num('pprt_rct_qty')}</div>
    </div>
  ) : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>왼쪽에서 프린터를 고르거나 [신규]를 누르세요.</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'close' ? onClose?.() : null)}>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={liveAll} onChange={(e) => setLiveAll(e.target.checked)} />전체조회
          </label>
        </PageToolbar>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <div style={{ flex: '0 0 360px', minWidth: 0, overflow: 'auto', borderRight: '1px solid #e5e7eb' }}>
          {spec && data
            ? <PbGrid spec={spec} data={data} hide={hide} onRowClick={(r) => setSelUid(r._uid)} selected={(r) => r._uid === selUid} />
            : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>브랜드를 고르고 조회 버튼을 눌러 주세요.</div>}
        </div>
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>{form}</div>
      </div>
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PosPrinterCret;
