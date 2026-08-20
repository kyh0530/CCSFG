/**
 * 상품 이미지 등록 (GoodsImageCret.jsx)
 * PB w_goods_image_cret 변환
 *
 * 구조: 좌측(소분류 목록 + 상품 그리드) / 우측(이미지 미리보기 + 등록/삭제 버튼)
 * 이미지: FTP 서버에 업로드/다운로드 (백엔드 프록시)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_goods_image_cret';

/* ── 등록일시 포맷 (isoformat '2026-06-26T09:14:46.x' → '2026-06-26 09:14:46') ── */
const fmtDateTime = (val) => (val ? String(val).replace('T', ' ').slice(0, 19) : '');

/* ── 상품 그리드 컬럼 (d_goods_image_cret_rtv 기반) ── */
const GOODS_COLUMNS = [
  { key: 'gdmr_nm',      label: '분류',      width: 100 },
  { key: 'gd_id',        label: '상품ID',   width: 80 },
  { key: 'gd_nm',        label: '상품명',    width: 200 },
  { key: 'sort_no',      label: '순서',      width: 60, type: 'num', noSum: true },
  { key: 'gd_uc',        label: '단가',      width: 80, type: 'num', noSum: true },
  { key: 'gd_img_path',  label: '이미지파일', width: 160 },
];

export default function GoodsImageCret({ user, onClose }) {
  /* ── 필터 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || '',
  });

  /* ── 데이터 상태 ── */
  const [minorList, setMinorList] = useState([]);        // 소분류 목록
  const [goodsList, setGoodsList] = useState([]);        // 전체 상품 목록
  const [selectedMinor, setSelectedMinor] = useState(''); // 선택된 소분류 ID
  const [selectedGd, setSelectedGd] = useState(null);    // 선택된 상품
  const [imgFilter, setImgFilter] = useState('ALL');     // 이미지 여부 필터 (ALL/Y/N)
  const [classKind, setClassKind] = useState('gdmr');    // 분류 구분 (gdmr=상품분류/gdtmr=가상분류)

  /* ── 이미지 상태 ── */
  const [imageInfo, setImageInfo] = useState(null);      // sys_file_dtl 정보
  const [imageSrc, setImageSrc] = useState('');           // 이미지 미리보기 URL

  /* ── UI 상태 ── */
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState('이미지 등록중입니다');

  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* ── 분류 구분(상품분류/가상분류)에 해당하는 소분류만 추출 ── */
  const filteredMinors = useMemo(
    () => minorList.filter(m => m.flag === classKind),
    [minorList, classKind]
  );
  const minorIdsByKind = useMemo(
    () => new Set(filteredMinors.map(m => m.gdmr_id)),
    [filteredMinors]
  );

  /* ── 분류 구분 + 소분류 + 이미지 보유 여부 필터링 (참조 안정화 → 업로드 등 무관한 state 변경 시 그리드 리렌더 방지) ── */
  const filteredGoods = useMemo(() => goodsList.filter(g => {
    if (!minorIdsByKind.has(g.gdmr_id)) return false;
    if (selectedMinor && g.gdmr_id !== selectedMinor) return false;
    if (imgFilter === 'Y' && !g.gd_img_path) return false;
    if (imgFilter === 'N' && g.gd_img_path) return false;
    return true;
  }), [goodsList, minorIdsByKind, selectedMinor, imgFilter]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    setLoading(true);
    setSelectedMinor('');
    setSelectedGd(null);
    setImageInfo(null);
    setImageSrc('');

    try {
      searchCtrlRef.current?.abort();
      const ctrl = new AbortController();
      searchCtrlRef.current = ctrl;
      const opts = { signal: ctrl.signal };
      const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' };

      const [minors, goods] = await Promise.all([
        apiFetchRaw('/api/goods-image-cret/minor-list', params, opts),
        apiFetchRaw('/api/goods-image-cret/goods-list', params, opts),
      ]);

      // 분류 중복 제거 (ALL 조회 시 여러 매장에서 동일 gdmr_id 반환)
      const minorMap = new Map();
      (minors || []).forEach(m => { if (!minorMap.has(m.gdmr_id)) minorMap.set(m.gdmr_id, m); });
      setMinorList([...minorMap.values()]);
      // 상품 중복 제거 (gd_id+gdmr_id 기준) — 같은 상품이 실제분류(goods_minor)와
      // 가상분류(goods_transform)에 동시에 매핑될 수 있어 gd_id 단독 기준으로 제거하면
      // 항상 먼저 나오는 실제분류 행만 남고 가상분류 행이 사라짐
      const gdSet = new Set();
      const goodsRows = [];
      (goods || []).forEach(g => {
        const key = `${g.gd_id}_${g.gdmr_id}`;
        if (!gdSet.has(key)) { gdSet.add(key); goodsRows.push(g); }
      });
      setGoodsList(goodsRows);
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters]);


  /* ── 소분류 클릭 ── */
  const handleMinorClick = (gdmr_id) => {
    setSelectedMinor(prev => prev === gdmr_id ? '' : gdmr_id);
    setSelectedGd(null);
    setImageInfo(null);
    setImageSrc('');
  };

  /* ── 분류 구분(상품분류/가상분류) 변경 ── */
  const handleClassKindChange = (kind) => {
    setClassKind(kind);
    setSelectedMinor('');
    setSelectedGd(null);
    setImageInfo(null);
    setImageSrc('');
  };

  /* ── 상품 클릭 → 이미지 정보 조회 + 이미지 다운로드 ── */
  const imageSrcRef = useRef('');
  const handleRowClick = useCallback(async (row) => {
    if (!row || !row.gd_id) return;
    setSelectedGd(row);
    setImageInfo(null);
    // 이전 blob URL 해제
    if (imageSrcRef.current) URL.revokeObjectURL(imageSrcRef.current);
    imageSrcRef.current = '';
    setImageSrc('');

    try {
      const shopId = row.shop_id || filters.shop_id;
      const info = await apiFetch('/api/goods-image-cret/image-info', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: shopId, gd_id: row.gd_id,
      });

      if (info && info.file_dtl_no && info.server_file_nm) {
        setImageInfo(info);
        // FTP에서 이미지 다운로드 (blob)
        const ftpFolder = info.file_path_3 || shopId;
        const imgRes = await fetch(
          `/api/goods-image-cret/image-download?server_file_nm=${encodeURIComponent(info.server_file_nm)}&h_id=${encodeURIComponent(filters.h_id)}&shop_id=${encodeURIComponent(ftpFolder)}`,
          { credentials: 'include' }
        );
        if (imgRes.ok) {
          const blob = await imgRes.blob();
          const url = URL.createObjectURL(blob);
          imageSrcRef.current = url;
          setImageSrc(url);
        } else {
          const errBody = await imgRes.json().catch(() => ({}));
          console.error('[image-download]', imgRes.status, errBody);
        }
      } else {
        setImageInfo(null);
        setImageSrc('');
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        setImageInfo(null);
        setImageSrc('');
      }
    }
  }, [filters, apiFetch]);

  /* ── 이미지 등록 (파일 선택 → 업로드) ── */
  const handleUploadClick = () => {
    if (!selectedGd) { showMsg('상품을 선택하세요.', 'warning'); return; }
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = ''; // reset

    // 확장자 검증
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['bmp', 'gif', 'jpg', 'jpeg', 'png'].includes(ext)) {
      showMsg('지원하지 않는 파일 형식입니다. (bmp, gif, jpg, jpeg, png)', 'warning');
      return;
    }

    // 크기 검증 (원본 10MB) — 서버에서 4:3 크롭 + 800px JPEG로 자동 변환
    if (file.size > 10 * 1024 * 1024) {
      showMsg('원본 파일이 10MB를 초과합니다.\n더 작은 파일로 다시 시도해주세요.', 'warning');
      return;
    }

    setUploadMsg('이미지 등록중입니다');
    setUploading(true);
    // 오버레이(모래시계)가 먼저 화면에 그려진 뒤 업로드 시작 → 선택 직후 즉시 표시
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    try {
      const formData = new FormData();
      formData.append('file', file);

      const uploadShopId = selectedGd.shop_id || filters.shop_id;
      const params = new URLSearchParams({
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: uploadShopId, gd_id: selectedGd.gd_id,
      });

      const res = await fetch(`/api/goods-image-cret/upload?${params}`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }

      const result = await res.json();
      showMsg('이미지가 등록되었습니다.', 'success');

      // 상품 목록에서 이미지 경로 업데이트
      setGoodsList(prev => prev.map(g =>
        g.gd_id === selectedGd.gd_id
          ? { ...g, gd_img_path: result.server_file_nm, gd_img_file_no: result.file_dtl_no }
          : g
      ));

      // 이미지 미리보기 갱신
      handleRowClick({ ...selectedGd, gd_img_path: result.server_file_nm });
    } catch (e) {
      // 백엔드 detail이 이미 '이미지 업로드 오류:' 접두사를 포함하므로 그대로 표시
      showMsg(e.message || '이미지 업로드에 실패했습니다.', 'error');
    } finally {
      setUploading(false);
    }
  };

  /* ── 이미지 삭제 ── */
  const handleDeleteClick = () => {
    if (!selectedGd) { showMsg('상품을 선택하세요.', 'warning'); return; }
    if (!imageInfo) { showMsg('삭제할 이미지가 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${selectedGd.gd_nm}] 상품의 이미지를 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setUploadMsg('이미지 삭제중입니다');
        setUploading(true);
        try {
          const delShopId = selectedGd.shop_id || filters.shop_id;
          const params = new URLSearchParams({
            h_id: filters.h_id, s_id: filters.s_id,
            shop_id: delShopId, gd_id: selectedGd.gd_id,
          });
          const res = await fetch(`/api/goods-image-cret/delete?${params}`, {
            method: 'DELETE',
            credentials: 'include',
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || `HTTP ${res.status}`);
          }

          showMsg('이미지가 삭제되었습니다.', 'success');
          setImageInfo(null);
          setImageSrc('');

          // 상품 목록에서 이미지 경로 제거
          setGoodsList(prev => prev.map(g =>
            g.gd_id === selectedGd.gd_id
              ? { ...g, gd_img_path: '', gd_img_file_no: null }
              : g
          ));
        } catch (e) {
          // 백엔드 detail이 이미 '이미지 삭제 오류:' 접두사를 포함하므로 그대로 표시
          showMsg(e.message || '이미지 삭제에 실패했습니다.', 'error');
        } finally {
          setUploading(false);
        }
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          title="상품 이미지 등록"
          filters={filters}
          onFilterChange={setFilters}
          onButton={(action) => {
            if (action === 'search') doSearch();
            else if (action === 'close') onClose?.();
          }}
          user={user}
          menuId={MENU_ID}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        >
          {/* 분류 구분 필터 */}
          <span className="filter-label">분류구분</span>
          <div className="toolbar-radio-group">
            <label><input type="radio" checked={classKind === 'gdmr'} onChange={() => handleClassKindChange('gdmr')} /><span>상품분류</span></label>
            <label><input type="radio" checked={classKind === 'gdtmr'} onChange={() => handleClassKindChange('gdtmr')} /><span>가상분류</span></label>
          </div>

          {/* 이미지 보유 여부 필터 */}
          <div className="toolbar-radio-group">
            <label><input type="radio" checked={imgFilter === 'ALL'} onChange={() => setImgFilter('ALL')} /><span>전체</span></label>
            <label><input type="radio" checked={imgFilter === 'Y'} onChange={() => setImgFilter('Y')} /><span>이미지보유</span></label>
            <label><input type="radio" checked={imgFilter === 'N'} onChange={() => setImgFilter('N')} /><span>이미지미등록</span></label>
          </div>
        </PageToolbar>
      </div>

      {/* 숨겨진 파일 input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".bmp,.gif,.jpg,.jpeg,.png"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', gap: 0 }}>
        {/* ── 좌측: 소분류 + 상품 그리드 ── */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* 소분류 목록 */}
          <div style={{
            maxHeight: 120, borderBottom: '1px solid #e5e7eb', overflow: 'auto',
            background: '#fafafa', padding: '4px 0', flexShrink: 0,
          }}>
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: 4, padding: '4px 8px',
            }}>
              {filteredMinors.map(m => (
                <button
                  key={m.gdmr_id}
                  type="button"
                  onClick={() => handleMinorClick(m.gdmr_id)}
                  style={{
                    padding: '5px 12px', fontSize: 12, border: '1px solid',
                    borderColor: selectedMinor === m.gdmr_id ? '#3b82f6' : '#d1d5db',
                    borderRadius: 4, cursor: 'pointer',
                    background: selectedMinor === m.gdmr_id ? '#3b82f6' : '#fff',
                    color: selectedMinor === m.gdmr_id ? '#fff' : '#374151',
                    fontWeight: selectedMinor === m.gdmr_id ? 600 : 400,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {m.gdmr_nm}
                </button>
              ))}
              {filteredMinors.length === 0 && searched && (
                <span style={{ fontSize: 12, color: '#9ca3af', padding: 8 }}>소분류 데이터가 없습니다.</span>
              )}
            </div>
          </div>

          {/* 상품 그리드 */}
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId={MENU_ID}
              gridId="dw_1"
              columns={GOODS_COLUMNS}
              data={filteredGoods}
              onRowClick={handleRowClick}
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              selectedRow={selectedGd}
              rowKeyField="gd_id"
            />
          </div>

          {/* 하단 상태바 */}
          {searched && (
            <div style={{
              padding: '4px 10px', borderTop: '1px solid #e5e7eb',
              background: '#f9fafb', fontSize: 11, color: '#6b7280',
              display: 'flex', gap: 12, flexShrink: 0,
            }}>
              <span>전체: <strong style={{ color: '#111827' }}>{filteredGoods.length}</strong>건</span>
              <span>이미지 등록: <strong style={{ color: '#2563eb' }}>{filteredGoods.filter(g => g.gd_img_path).length}</strong>건</span>
              <span>미등록: <strong style={{ color: '#dc2626' }}>{filteredGoods.filter(g => !g.gd_img_path).length}</strong>건</span>
            </div>
          )}
        </div>

        {/* ── 우측: 이미지 미리보기 + 버튼 ── */}
        <div style={{
          width: 340, minWidth: 340, borderLeft: '1px solid #e5e7eb',
          display: 'flex', flexDirection: 'column', background: '#fafafa',
        }}>
          {/* 안내 텍스트 */}
          <div style={{
            padding: '10px 12px', borderBottom: '1px solid #e5e7eb',
            background: '#fff', fontSize: 11, color: '#6b7280', lineHeight: 1.5,
          }}>
            <div style={{ fontWeight: 600, color: '#111827', marginBottom: 4, fontSize: 12 }}>
              이미지 등록 안내
            </div>
            <div>- 원본 10MB 이하 (자동으로 800×600 JPEG로 변환)</div>
            <div>- 지원 형식: BMP, GIF, JPG, JPEG, PNG</div>
            <div>- 비율 무관 — 업로드 시 4:3으로 자동 중앙 크롭</div>
          </div>

          {/* 이미지 미리보기 */}
          <div style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 16, overflow: 'hidden',
          }}>
            {imageSrc ? (
              <div style={{ textAlign: 'center' }}>
                <img
                  src={imageSrc}
                  alt="상품 이미지"
                  style={{
                    maxWidth: 295, maxHeight: 280, objectFit: 'contain',
                    border: '1px solid #e5e7eb', borderRadius: 6, background: '#fff',
                  }}
                  onError={(e) => { e.target.style.display = 'none'; }}
                />
                {imageInfo && (
                  <div style={{ marginTop: 8, fontSize: 11, color: '#6b7280' }}>
                    <div>{imageInfo.local_file_nm}</div>
                    {imageInfo.server_file_nm && (
                      <div style={{ color: '#9ca3af', wordBreak: 'break-all' }}>변환파일명: {imageInfo.server_file_nm}</div>
                    )}
                    <div>{imageInfo.file_size ? `${numFmt(imageInfo.file_size)} bytes` : ''}</div>
                    {imageInfo.cret_dt && (
                      <div style={{ marginTop: 2 }}>등록일시: {fmtDateTime(imageInfo.cret_dt)}</div>
                    )}
                    {imageInfo.mod_dt && (
                      <div>수정일시: {fmtDateTime(imageInfo.mod_dt)}</div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div style={{
                width: 295, height: 175, border: '2px dashed #d1d5db', borderRadius: 8,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#9ca3af', fontSize: 13,
              }}>
                {selectedGd ? '이미지가 없습니다' : '상품을 선택하세요'}
              </div>
            )}
          </div>

          {/* 선택된 상품 정보 */}
          {selectedGd && (
            <div style={{
              padding: '8px 12px', borderTop: '1px solid #e5e7eb',
              background: '#fff', fontSize: 12, color: '#374151',
            }}>
              <strong>{selectedGd.gd_nm}</strong>
              <span style={{ marginLeft: 8, color: '#6b7280' }}>({selectedGd.gd_id})</span>
            </div>
          )}

          {/* 버튼 영역 */}
          <div style={{
            padding: '10px 12px', borderTop: '1px solid #e5e7eb',
            display: 'flex', gap: 8, background: '#fff',
          }}>
            <button
              type="button"
              onClick={handleUploadClick}
              disabled={!selectedGd || uploading}
              style={{
                flex: 1, padding: '10px 0', fontSize: 13, fontWeight: 600,
                border: 'none', borderRadius: 6, cursor: 'pointer',
                background: selectedGd ? '#3b82f6' : '#d1d5db',
                color: '#fff',
              }}
            >
              {imageInfo ? '이미지 변경' : '이미지 등록'}
            </button>
            <button
              type="button"
              onClick={handleDeleteClick}
              disabled={!selectedGd || !imageInfo || uploading}
              style={{
                flex: 1, padding: '10px 0', fontSize: 13, fontWeight: 600,
                border: 'none', borderRadius: 6, cursor: 'pointer',
                background: selectedGd && imageInfo ? '#ef4444' : '#d1d5db',
                color: '#fff',
              }}
            >
              이미지 삭제
            </button>
          </div>
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <LoadingOverlay show={uploading} message={uploadMsg} icon="⏳" />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
