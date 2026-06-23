/**
 * GoodsExcelCret - 상품 엑셀 등록
 * 기본 컬럼 표시 + 선택 컬럼 추가 → 엑셀 업로드 → 미리보기 → 저장
 * h_id: 로그인 세션 / s_id: PageToolbar / shop_id: 엑셀 행별 (ALL=본사상품)
 */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { useAbort } from './fetchUtils';
import DataGrid from './DataGrid';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

const MENU_ID = 'm_good_excel_cret';

/* ── 기본 컬럼 (필수, 항상 포함) ── */
const BASE_COLS = [
  { key: 'SHOP_ID', header: '매장코드',  width: 90,  desc: 'ALL=본사상품', required: true },
  { key: 'GD_ID',   header: '상품ID',   width: 90,  desc: '비우면 자동채번' },
  { key: 'GD_NM',   header: '상품명',    width: 200, desc: '필수', required: true },
  { key: 'GD_UC',   header: '상품단가',  width: 90,  desc: '숫자', type: 'num', noSum: true },
  { key: 'GDMR_ID', header: '분류코드',  width: 100, desc: '소분류 ID', required: true },
  { key: 'LIVE_YN', header: '사용여부',  width: 60,  desc: 'Y / N', align: 'center' },
];

/* ── 선택 컬럼 (사용자가 추가 가능) ── */
const OPTIONAL_COLS = [
  { key: 'GD_PRT_NM',     header: '인쇄명칭',    width: 120 },
  { key: 'GD_PKG_UC',     header: '포장단가',     width: 80,  type: 'num', noSum: true },
  { key: 'GD_DLR_UC',     header: '배달단가',     width: 80,  type: 'num', noSum: true },
  { key: 'GD_CS_UC',      header: '회원단가',     width: 80,  type: 'num', noSum: true },
  { key: 'GD_UC_ST',      header: '단가체계',     width: 80,  desc: 'N:기본/Y:구분/T:시간별' },
  { key: 'GD_TAX_ST',     header: 'VAT방식',     width: 70,  desc: 'V:포함/F:면세' },
  { key: 'GD_BARCODE',    header: '바코드',       width: 120 },
  { key: 'GD_ORIGIN_NM',  header: '원산지',       width: 100 },
  { key: 'UNIT_ID',       header: '단위',         width: 60 },
  { key: 'SORT_NO',       header: '순서',         width: 50,  type: 'num', noSum: true },
  { key: 'STK_ST',        header: '재고관리',     width: 80,  desc: 'N:안함/Y:자동/M:수동' },
  { key: 'GD_OPT_ST',     header: '옵션사용',     width: 70,  desc: 'Y / N', align: 'center' },
  { key: 'GD_OPT_YN',     header: '옵션하위',     width: 70,  desc: 'Y / N', align: 'center' },
  { key: 'GD_PGR_YN',     header: '진동벨사용',   width: 80,  desc: 'Y / N', align: 'center' },
  { key: 'GDSPT_ID',      header: '상품유형',     width: 100 },
  { key: 'MEMO',          header: '메모',         width: 150 },
  { key: 'GD_ENG_NM',     header: '영어명',       width: 130 },
  { key: 'GD_CHN_NM',     header: '중국어명',     width: 130 },
  { key: 'GD_JPN_NM',     header: '일본어명',     width: 130 },
  { key: 'GD_IF_NM',      header: '연동상품명',   width: 130 },
  { key: 'IF_ID',         header: '연동ID',       width: 100 },
  { key: 'GD_REF_ID',     header: '참조ID',       width: 100 },
];

/* ── 엑셀 헤더 → DB 컬럼 매핑 ── */
const HEADER_MAP = {};
[...BASE_COLS, ...OPTIONAL_COLS].forEach(c => {
  HEADER_MAP[c.header] = c.key;
  HEADER_MAP[c.key] = c.key;
});
Object.assign(HEADER_MAP, {
  '매장': 'SHOP_ID', '매장ID': 'SHOP_ID', 'shop_id': 'SHOP_ID',
  'ID': 'GD_ID', '상품코드': 'GD_ID', '코드': 'GD_ID',
  '품명': 'GD_NM', '상품명칭': 'GD_NM', '메뉴명': 'GD_NM',
  '단가': 'GD_UC', '가격': 'GD_UC', '판매단가': 'GD_UC', '판매 단가': 'GD_UC', '판매가': 'GD_UC', '판매가격': 'GD_UC',
  '소분류코드': 'GDMR_ID', '분류코드': 'GDMR_ID', '소분류': 'GDMR_ID', '분류': 'GDMR_ID',
  '분류ID': 'GDMR_ID', '상품분류': 'GDMR_ID', '상품소분류': 'GDMR_ID', '상품 소분류': 'GDMR_ID',
  '사용': 'LIVE_YN',
});
const HEADER_MAP_NOSPACE = {};
for (const [k, v] of Object.entries(HEADER_MAP)) HEADER_MAP_NOSPACE[k.replace(/\s+/g, '')] = v;

/* ── 공통 스타일 ── */
const TAG_BASE = {
  display: 'inline-flex', alignItems: 'center', gap: 4,
  padding: '4px 10px', borderRadius: 4, fontSize: 11, fontWeight: 600,
};

export default function GoodsExcelCret({ user, onClose }) {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || '',
  });
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fileName, setFileName] = useState('');
  const [selectedOptKeys, setSelectedOptKeys] = useState([]);
  const fileRef = useRef(null);
  const uidRef = useRef(0);

  /* 다이얼로그 */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 기존 상품 ID 목록 (shop_id|gd_id) ── */
  const [existingIds, setExistingIds] = useState(new Set());

  const loadExistingIds = useCallback(async (h_id, s_id) => {
    if (!h_id || !s_id) { setExistingIds(new Set()); return; }
    const idsMap = await apiFetch('/api/goods-excel-cret/existing-ids', { h_id, s_id });
    if (!idsMap) return;
    const idSet = new Set();
    for (const [shopId, ids] of Object.entries(idsMap)) {
      ids.forEach(gd_id => idSet.add(`${shopId}|${gd_id}`));
    }
    setExistingIds(idSet);
  }, [apiFetch]);

  useEffect(() => {
    if (filters.h_id && filters.s_id) {
      loadExistingIds(filters.h_id, filters.s_id);
    }
  }, [filters.h_id, filters.s_id, loadExistingIds]);

  /* ── 선택 컬럼 토글 ── */
  const toggleOpt = useCallback((key) => {
    setSelectedOptKeys(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  }, []);

  /* ── 현재 활성 컬럼 (기본 + 선택) ── */
  const activeCols = useMemo(() => {
    const opts = OPTIONAL_COLS.filter(c => selectedOptKeys.includes(c.key));
    return [...BASE_COLS, ...opts];
  }, [selectedOptKeys]);

  /* ── 미리보기 그리드 컬럼 ── */
  const gridColumns = useMemo(() => [
    { key: '_status', label: '상태', width: 60, align: 'center' },
    ...activeCols.map(c => ({ key: c.key, label: c.header, width: c.width, type: c.type, noSum: c.noSum, align: c.align })),
    { key: '_error', label: '검증결과', width: 250 },
  ], [activeCols]);

  /* ── 양식 다운로드 ── */
  const downloadSample = useCallback(() => {
    const headers = activeCols.map(c => c.header);
    const sample1 = activeCols.map(c => {
      if (c.key === 'SHOP_ID') return 'ALL';
      if (c.key === 'GD_NM') return '아메리카노';
      if (c.key === 'GD_UC') return 4500;
      if (c.key === 'LIVE_YN') return 'Y';
      if (c.key === 'SORT_NO') return 1;
      if (c.type === 'num') return 0;
      return '';
    });
    const sample2 = activeCols.map(c => {
      if (c.key === 'SHOP_ID') return '001';
      if (c.key === 'GD_NM') return '카페라떼';
      if (c.key === 'GD_UC') return 5000;
      if (c.key === 'LIVE_YN') return 'Y';
      if (c.key === 'SORT_NO') return 2;
      if (c.type === 'num') return 0;
      return '';
    });
    const ws = XLSX.utils.aoa_to_sheet([headers, sample1, sample2]);
    ws['!cols'] = activeCols.map(c => ({ wch: Math.max(10, Math.ceil(c.width / 8)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '상품');
    XLSX.writeFile(wb, '상품등록_양식.xlsx');
  }, [activeCols]);

  /* ── 엑셀 파싱 ── */
  const parseExcel = useCallback((file) => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(ws, { defval: '' });

        if (raw.length === 0) { showMsg('엑셀에 데이터가 없습니다.', 'warning'); return; }

        const mapped = raw.map((row) => {
          const out = {};
          for (const [header, val] of Object.entries(row)) {
            const h = header.trim();
            const key = HEADER_MAP[h] || HEADER_MAP_NOSPACE[h.replace(/\s+/g, '')];
            if (key) out[key] = val;
          }
          return out;
        }).filter(r => r.GD_NM);

        if (mapped.length === 0) {
          showMsg('매핑 가능한 데이터가 없습니다. 엑셀 헤더를 확인하세요.', 'warning');
          return;
        }

        // 엑셀에 있는 선택 컬럼 자동 활성화
        const excelKeys = new Set();
        mapped.forEach(r => Object.keys(r).forEach(k => excelKeys.add(k)));
        const autoOpts = OPTIONAL_COLS.filter(c => excelKeys.has(c.key)).map(c => c.key);
        setSelectedOptKeys(prev => [...new Set([...prev, ...autoOpts])]);

        // 검증 + 상태
        const numKeys = new Set([...BASE_COLS, ...OPTIONAL_COLS].filter(c => c.type === 'num').map(c => c.key));
        const result = mapped.map(r => {
          const errors = [];
          const shopId = String(r.SHOP_ID || '').trim();
          if (!shopId) errors.push('매장코드 필수');
          if (!r.GD_NM || !String(r.GD_NM).trim()) errors.push('상품명 필수');
          if (!r.GDMR_ID || !String(r.GDMR_ID).trim()) errors.push('분류코드 필수');
          if (r.GD_UC !== '' && r.GD_UC !== undefined && isNaN(Number(r.GD_UC))) errors.push('단가 숫자');

          const gdId = String(r.GD_ID || '').trim();
          const isExisting = gdId && existingIds.has(`${shopId}|${gdId}`);

          const row = { ...r, SHOP_ID: shopId || '', GD_ID: gdId, LIVE_YN: r.LIVE_YN || 'Y' };
          numKeys.forEach(k => {
            if (k in row) {
              const v = typeof row[k] === 'string' ? row[k].replace(/[,\s]/g, '') : row[k];
              row[k] = v !== '' ? Number(v) || 0 : 0;
            }
          });

          return {
            ...row,
            _status: isExisting ? '수정' : '신규',
            _error: errors.length > 0 ? errors.join(', ') : '',
            _uid: ++uidRef.current,
          };
        });

        setData(result);
        setFileName(file.name);
      } catch (err) {
        showMsg('엑셀 파일을 읽을 수 없습니다: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }, [existingIds, filters.s_id]);

  const handleFileChange = useCallback((e) => {
    const file = e.target.files?.[0];
    if (file) parseExcel(file);
    e.target.value = '';
  }, [parseExcel]);

  const handleDragOver = useCallback((e) => { e.preventDefault(); e.stopPropagation(); }, []);
  const handleDrop = useCallback((e) => {
    e.preventDefault(); e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file && /\.(xlsx?|csv)$/i.test(file.name)) parseExcel(file);
    else showMsg('엑셀 파일(.xlsx, .xls)만 가능합니다.', 'warning');
  }, [parseExcel]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    const validRows = data.filter(r => !r._error);
    if (validRows.length === 0) {
      showMsg('저장 가능한 데이터가 없습니다.\n검증결과 컬럼을 확인하세요.', 'warning');
      return;
    }
    const errCount = data.length - validRows.length;
    const msg = errCount > 0
      ? `오류 ${errCount}건 제외, ${validRows.length}건을 저장할까요?`
      : `${validRows.length}건을 저장할까요?`;

    setConfirmDlg({
      show: true,
      message: msg,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const cleanRows = validRows.map(r => {
            const o = {};
            for (const [k, v] of Object.entries(r)) { if (!k.startsWith('_')) o[k] = v; }
            return o;
          });
          const res = await apiFetch('/api/goods-excel-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, rows: cleanRows }),
          });
          if (!res) return;
          const errList = res.errors || [];
          if (errList.length > 0) {
            showMsg(`신규 ${res.inserted}건, 수정 ${res.updated}건 저장\n\n오류 ${errList.length}건 스킵:\n${errList.join('\n')}`, 'warning');
          } else {
            showMsg(`신규 ${res.inserted}건, 수정 ${res.updated}건 저장 완료`, 'success');
          }
          setData([]); setFileName('');
          loadExistingIds(filters.h_id, filters.s_id);
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, apiFetch, filters, loadExistingIds]);

  /* ── PageToolbar 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  }, [doSave, onClose]);

  /* ── 셀 렌더러 ── */
  const cellRenderer = useCallback((row, col) => {
    if (col.key === '_status') {
      const isNew = row._status === '신규';
      return (
        <span style={{
          ...TAG_BASE, padding: '1px 8px',
          background: isNew ? '#dcfce7' : '#dbeafe',
          color: isNew ? '#166534' : '#1e40af',
        }}>{row._status}</span>
      );
    }
    if (col.key === '_error' && row._error) {
      return <span style={{ color: '#dc2626', fontSize: 11 }}>{row._error}</span>;
    }
    return undefined;
  }, []);

  /* ── 통계 ── */
  const stats = useMemo(() => ({
    total: data.length,
    newCount: data.filter(r => r._status === '신규').length,
    updCount: data.filter(r => r._status === '수정').length,
    errCount: data.filter(r => r._error).length,
  }), [data]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ save: data.length > 0, close: true }}
        onButton={handleButton}
      />

      {data.length === 0 ? (
        /* ════ 업로드 전 화면 ════ */
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* ── 기본 컬럼 ── */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 8 }}>기본 컬럼</div>
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8,
              background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12,
            }}>
              {BASE_COLS.map(c => (
                <div key={c.key} style={{
                  background: '#fff', border: '1px solid #cbd5e1', borderRadius: 6,
                  padding: '8px 12px', textAlign: 'center',
                }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>
                    {c.header}
                    {c.required && <span style={{ color: '#dc2626', marginLeft: 2 }}>*</span>}
                  </div>
                  {c.desc && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>{c.desc}</div>}
                </div>
              ))}
            </div>
          </div>

          {/* ── 추가 컬럼 선택 ── */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 8 }}>
              추가 컬럼 <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 11 }}>클릭하여 양식에 포함</span>
            </div>
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: 6,
              background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12,
            }}>
              {OPTIONAL_COLS.map(c => {
                const active = selectedOptKeys.includes(c.key);
                return (
                  <button
                    type="button"
                    key={c.key}
                    onClick={() => toggleOpt(c.key)}
                    style={{
                      ...TAG_BASE,
                      border: active ? '1px solid #3b82f6' : '1px solid #cbd5e1',
                      background: active ? '#eff6ff' : '#fff',
                      color: active ? '#1d4ed8' : '#64748b',
                      cursor: 'pointer', transition: 'all 0.15s',
                    }}
                  >
                    {active && <span style={{ fontSize: 13 }}>✓</span>}
                    {c.header}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── 드래그 영역 ── */}
          <div
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            style={{
              flex: 1, minHeight: 140, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              border: '2px dashed #cbd5e1', borderRadius: 10, background: '#fafbfc',
              cursor: 'pointer', gap: 8,
            }}
          >
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <path d="M14 2v6h6" /><path d="M12 18v-6" /><path d="M9 15l3-3 3 3" />
            </svg>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#475569' }}>
              엑셀 파일을 드래그하거나 클릭하여 선택
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>.xlsx, .xls 파일</div>
          </div>

          {/* ── 하단 버튼 ── */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: 12, paddingBottom: 4 }}>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); downloadSample(); }}
              style={{
                padding: '8px 24px', fontSize: 12, fontWeight: 600,
                border: '1px solid #22c55e', borderRadius: 6, background: '#f0fdf4',
                color: '#15803d', cursor: 'pointer',
              }}
            >
              양식 다운로드
            </button>
          </div>

          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleFileChange} />
        </div>
      ) : (
        /* ════ 업로드 후 화면 ════ */
        <>
          {/* ── 상단 정보 바 ── */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px',
            background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexShrink: 0,
          }}>
            <span style={{ fontSize: 12, color: '#64748b' }}>{fileName}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>총 {stats.total}건</span>
            <span style={{ ...TAG_BASE, background: '#dcfce7', color: '#166534' }}>신규 {stats.newCount}</span>
            <span style={{ ...TAG_BASE, background: '#dbeafe', color: '#1e40af' }}>수정 {stats.updCount}</span>
            {stats.errCount > 0 && (
              <span style={{ ...TAG_BASE, background: '#fee2e2', color: '#dc2626' }}>오류 {stats.errCount}</span>
            )}
            <div style={{ flex: 1 }} />
            <button type="button" onClick={() => fileRef.current?.click()}
              style={{ padding: '4px 12px', fontSize: 11, fontWeight: 600, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', color: '#334155', cursor: 'pointer' }}>
              다시 불러오기
            </button>
            <button type="button" onClick={() => { setData([]); setFileName(''); }}
              style={{ padding: '4px 12px', fontSize: 11, fontWeight: 600, border: '1px solid #fca5a5', borderRadius: 4, background: '#fff', color: '#dc2626', cursor: 'pointer' }}>
              초기화
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleFileChange} />
          </div>

          {/* ── 그리드 ── */}
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId={MENU_ID}
              gridId="dw_1"
              columns={gridColumns}
              data={data}
              showCount
              cellRenderer={cellRenderer}
              emptyMessage="엑셀 파일을 불러오세요."
              freezeColumns={2}
            />
          </div>
        </>
      )}

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
