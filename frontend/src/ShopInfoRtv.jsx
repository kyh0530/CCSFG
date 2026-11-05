/**
 * ShopInfoRtv – 매장 정보 조회 (환경관리 > 매장 정보 조회)  [CCSFG 2026-11-04]
 * PB 원본: w_shop_info_cret (ccshop.pbl) / 메뉴 m_매장정보조회 — 보이는 탭 '매장 기본 문서' 1개 (부서·지사 탭 숨김)
 * API: backend/master_data/shop_info_rtv_router.py (/api/shop-info/list · /file) · 양식 배치 /api/pbdw/specs
 *
 *  - 첨부 문서가 있는 매장 목록(d_ftp_shop) — ID·매장명·사업자번호·매장정보·첨부파일 1~5
 *  - PB 칸마다 [다운로드]·[미리보기] 버튼 → 첨부파일 이름을 누르면 고르는 창 (PbGrid 는 칸 버튼을 그리지 않음)
 *  - 파일은 서버가 FTP(COMMON IF_FTP 'SHOP')에서 받아 내려준다. PB 의 [올리기]는 PB 에서도 막혀 있어 없음
 */
import React, { useEffect, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

const DW = 'd_ftp_shop';
const HIDE = ['compute_1', 'compute_3', 'compute_5', 'compute_6', 'compute_7'];   // PB 버튼 자리(빈 칸)
const FILE_COLS = ['iff_file_01', 'iff_file_02', 'iff_file_03', 'iff_file_04', 'iff_file_05'];

const ShopInfoRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [spec, setSpec] = useState(null);
  const [data, setData] = useState(null);
  const [pick, setPick] = useState(null);   // { row, no, name }
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const fileCtrlRef = useRef(null);
  useEffect(() => () => { fileCtrlRef.current?.abort(); }, []);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/shop-info/list', { h_id: filters.h_id });
      if (d) setData(d);
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {   // PB selectionchanged(tabpage_1) — 처음 조회
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (filters.h_id) doSearch();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const onCell = (row, col) => {
    const i = FILE_COLS.indexOf(String(col || '').toLowerCase());
    if (i < 0) return;
    const name = row[FILE_COLS[i]];
    if (!name) { showMsg('파일이 존재 하지 않습니다!', 'warning'); return; }   // PB 문구
    setPick({ row, no: i + 1, name });
  };

  const getFile = async (view) => {   // PB b_down_N · b_view_N
    const { row, no, name } = pick;
    setPick(null);
    fileCtrlRef.current?.abort();
    const ctrl = new AbortController();
    fileCtrlRef.current = ctrl;
    const win = view ? window.open('', '_blank') : null;   // 팝업 차단을 피하려고 누르는 순간 창을 연다
    setLoading(true);
    try {
      const blob = await apiFetchRaw('/api/shop-info/file', { h_id: row.shop_h_id, s_id: row.shop_s_id, shop_id: row.shop_shop_id, no, view }, { signal: ctrl.signal, responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      if (view) {
        if (win) win.location.href = url; else window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        const a = document.createElement('a');
        a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        showMsg(`${name} 다운로드가 완료되었습니다.`, 'success');   // PB 문구
      }
    } catch (e) {
      win?.close();
      if (e?.name !== 'AbortError') showMsg('파일 받기 오류: ' + (e?.message || e), 'error');
    } finally { setLoading(false); }
  };

  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;
  const btn = { height: 28, fontSize: 13, padding: '0 14px', border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', cursor: 'pointer' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ search: true, close: true }}
        onButton={(b) => (b === 'search' ? doSearch() : b === 'close' ? onClose?.() : null)} />
      <div className="tab-header"><button type="button" className="tab-btn active">매장 기본 문서</button></div>
      <div style={{ padding: '5px 10px', fontSize: 12, color: '#6b7280', borderBottom: '1px solid #e5e7eb' }}>
        첨부파일 이름을 누르면 미리보기·다운로드를 할 수 있습니다.
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec && data
          ? (data.rows?.length ? <PbGrid spec={spec} data={data} hide={HIDE} onCellClick={onCell} /> : empty('첨부 문서가 등록된 매장이 없습니다.'))
          : empty('조회 버튼을 눌러 주세요.')}
      </div>

      {pick && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}
          onClick={() => setPick(null)}>
          <div style={{ background: '#fff', borderRadius: 8, padding: '16px 18px', minWidth: 300, boxShadow: '0 6px 24px rgba(0,0,0,.2)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 12, color: '#6b7280' }}>{pick.row.shop_shop_nm} · 첨부파일{pick.no}</div>
            <div style={{ fontSize: 14, fontWeight: 600, margin: '6px 0 14px', wordBreak: 'break-all' }}>{pick.name}</div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" style={btn} onClick={() => getFile(true)}>미리보기</button>
              <button type="button" style={btn} onClick={() => getFile(false)}>다운로드</button>
              <button type="button" style={btn} onClick={() => setPick(null)}>닫기</button>
            </div>
          </div>
        </div>
      )}

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ShopInfoRtv;
