/**
 * ShopCfgPrinterPanel - 매장 POS 설정 › 프린터 설정 (pos_printer)
 *
 * CubeStation PosPrinterCret.jsx 의 화면 구성을 그대로 옮겼다.
 *   목록 ↔ 상세 전환 — 상세는 옵션이 많아 세로 공간이 필요하므로 한 번에 하나만 크게 쓴다.
 *   상세는 섹션 옵션표(기본 정보 / 포트 설정 / 출력 옵션 / 기타 설정).
 *
 * 행 데이터는 부모(ShopCfgCret)가 단독 소유한다. 여기서는 고친 결과를 onRowsChange 로 돌려준다.
 * 저장·배포·가져오기는 부모 툴바가 맡는다.
 *
 * CubeStation 에 있지만 뺀 것 — 매장 PC 에서만 되는 기능이다.
 *   TEST 인쇄 (그 PC 의 포트로 직접 출력), 프린터 서버 에러 판정 시간 (PC 전역 설정)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import ToggleSwitch from './ToggleSwitch';
import { OptTable, OptSection, OptRow, OptGroup, createOptionRows, withCurrent, inputStyle,
         patchChanged } from './ShopCfgOptRows';
import './ShopCfgPrinterPanel.css';

const YN_OPTS = [
  { value: 'Y', label: '사용' },
  { value: 'N', label: '미사용' },
];

const PORT_ST_OPTS = [
  { value: 'C', label: '시리얼(OCX)' },
  { value: 'P', label: '패러럴' },
  { value: 'D', label: '드라이버' },
  { value: 'I', label: 'IP(TCP/IP)' },
];

const BDT_OPTS = [
  { value: '9600', label: '9600' },
  { value: '19200', label: '19200' },
  { value: '38400', label: '38400' },
  { value: '57600', label: '57600' },
  { value: '115200', label: '115200' },
];

const PORT_NO_OPTS = Array.from({ length: 15 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

const BILL_AUTO_OPTS = [
  { value: 'N', label: 'POS 설정사용' },
  { value: 'O', label: '주방 출력시 무조건 출력' },
  { value: 'Y', label: '주문시 무조건 출력' },
  { value: 'Q', label: '주문시 출력여부 확인' },
];

/* PB f_pos_prt_get_bsn_gd: 'Y'=어느 POS 주문이든 이 프린터로 / 'S'=연결 POS 주문만 */
const PPRT_ST_OPTS = [
  { value: 'Y', label: '전체 POS 사용' },
  { value: 'S', label: '연결 POS만 사용' },
];

const PRT_ACTION_ITEMS = [
  { key: 'pprt_csx_yn', label: '돈통 열기' },
  { key: 'pprt_logo_yn', label: '로고 출력' },
  { key: 'pprt_gd_spl_cut_yn', label: '세트상품 커팅' },
  { key: 'pprt_odr_spl_gds_yn', label: '세트 전체 출력' },
  { key: 'pprt_gd_cut_yn', label: '상품별 커팅' },
];

/* 신규 행 기본값 — CubeStation PosPrinterCret.NEW_ROW_DEFAULTS 와 같다 */
const NEW_ROW_DEFAULTS = {
  pprt_id: '', pprt_nm: '', pos_id: '', prt_id: '',
  live_yn: 'Y', sort_no: 0,
  pprt_port_st: 'C', pprt_port: 1, pprt_port_bdt: '9600',
  pprt_driver_nm: '', pprt_svr_yn: 'N',
  pprt_st: 'Y',
  pprt_odr_yn: 'N', pprt_odr_qty: 1,
  pprt_odr_shop_yn: 'H', pprt_odr_pkg_yn: 'P', pprt_odr_dlr_yn: 'D',
  pprt_odr_spl_gds_yn: 'N', pprt_odr_beep_yn: 'N', pprt_odr_beep_sec: 0,
  pprt_bill_yn: 'N', pprt_bill_qty: 1, pprt_bill_auto_st: 'N',
  pprt_bill_beep_yn: 'N', pprt_bill_beep_sec: 0,
  pprt_rct_yn: 'N', pprt_rct_qty: 1,
  pprt_csx_yn: 'N', pprt_logo_yn: 'N',
  pprt_gd_cut_yn: 'N', pprt_gd_spl_cut_yn: 'N',
};

/* 목록 '포트' — 포트유형별로 의미 있는 값이 다르다 (상세 '포트 설정' 과 같은 규칙) */
function portText(row) {
  const st = row.pprt_port_st || '';
  const drv = String(row.pprt_driver_nm || '').trim();
  if (st === 'I') return drv ? `IP ${drv}` : 'IP';
  if (st === 'D') return drv || '드라이버';
  if (st === 'P') return row.pprt_port ? `패러럴 ${row.pprt_port}` : '패러럴';
  if (st === 'C') return row.pprt_port ? `COM${row.pprt_port}` : '';
  return '';
}

/* 전송속도는 시리얼/패러럴에서만 쓴다 */
function portBdtText(row) {
  const st = row.pprt_port_st || '';
  if (st !== 'C' && st !== 'P') return '';
  return String(row.pprt_port_bdt || '');
}

/* 다음 프린터 ID — P001 형식. CubeStation 은 서버가 비운 ID 를 채우지만 여기선 행 전체를
   다시 쓰므로 화면에서 미리 정한다 (같은 매장에서 겹치면 저장이 막힌다). */
function nextPrinterId(rows) {
  let max = 0;
  rows.forEach(r => {
    const m = /^P(\d+)$/i.exec(String(r.pprt_id || ''));
    if (m) max = Math.max(max, Number(m[1]));
  });
  return `P${String(max + 1).padStart(3, '0')}`;
}

/* 저장 전 확인 — 부모가 저장 직전에 부른다. 문제 없으면 빈 문자열. */
export function checkPrinterRows(rows) {
  const seen = new Set();
  for (const r of rows) {
    const id = String(r.pprt_id || '').trim();
    if (!id) return '프린터 ID가 비어 있는 프린터가 있습니다.';
    if (seen.has(id)) return `프린터 ID가 겹칩니다: ${id}`;
    seen.add(id);
    if (!r._dirty) continue;              // 손대지 않은 기존 행은 그대로 둔다
    const nm = r.pprt_nm || id;
    if (!String(r.pprt_nm || '').trim()) return `프린터 명칭을 입력하세요. (${id})`;
    if (!String(r.pos_id || '').trim()) return `연결 POS를 선택하세요. (${nm})`;
    if (!String(r.prt_id || '').trim()) return `프린터기종을 선택하세요. (${nm})`;
  }
  return '';
}

export default function ShopCfgPrinterPanel({ rows, shopRows, refs, onRowsChange, uidRef, setConfirmDlg }) {
  const [liveYn, setLiveYn] = useState('Y');
  const [selUid, setSelUid] = useState(null);
  const selIdRef = useRef('');       // 저장 뒤 다시 읽으면 _uid 가 바뀐다 — 프린터 ID 로 다시 찾는다

  const posList = refs?.pos_list || [];
  const prtList = refs?.prt_list || [];

  const posOpts = useMemo(
    () => posList.map(p => ({ value: p.pos_id, label: `${p.pos_id} - ${p.pos_nm}` })), [posList]);
  const prtOpts = useMemo(
    () => prtList.map(p => ({ value: p.prt_id, label: `${p.prt_id} - ${p.prt_nm}` })), [prtList]);
  const posName = useMemo(() => new Map(posList.map(p => [p.pos_id, p.pos_nm])), [posList]);
  const prtName = useMemo(() => new Map(prtList.map(p => [p.prt_id, p.prt_nm])), [prtList]);

  const selected = rows.find(r => r._uid === selUid) || null;

  /* 다시 읽은 뒤에도 보고 있던 프린터를 이어서 보여준다 */
  useEffect(() => {
    if (selUid == null || selected) return;
    const again = selIdRef.current && rows.find(r => r.pprt_id === selIdRef.current);
    setSelUid(again ? again._uid : null);
  }, [rows, selUid, selected]);

  const listData = useMemo(() => {
    const list = liveYn === 'Y' ? rows.filter(r => (r.live_yn ?? 'Y') !== 'N') : rows;
    return [...list].sort((a, b) => (Number(a.sort_no) || 0) - (Number(b.sort_no) || 0)
      || String(a.pprt_id || '').localeCompare(String(b.pprt_id || '')));
  }, [rows, liveYn]);

  const listRef = useRef(listData);
  listRef.current = listData;

  const updateRow = useCallback((uid, patch) => {
    onRowsChange(prev => prev.map(r => (r._uid === uid ? patchChanged(r, patch) : r)));
  }, [onRowsChange]);

  const handleChange = useCallback((key, value) => {
    if (selUid == null) return;
    if (key === 'pprt_id') selIdRef.current = value;
    updateRow(selUid, { [key]: value });
  }, [selUid, updateRow]);

  /* 목록 셀 편집 (순서·출력 체크·사용) — 인덱스는 넘겨준 listData 기준 */
  const handleListCellChange = useCallback((idx, key, value) => {
    const target = listRef.current[idx];
    if (!target || target[key] === value) return;
    updateRow(target._uid, { [key]: value });
  }, [updateRow]);

  /* 편집 셀을 누른 것은 상세 진입이 아니다 */
  const handleRowClick = useCallback((row, _idx, e) => {
    if (e?.target?.closest?.('.editable-cell')) return;
    selIdRef.current = row.pprt_id || '';
    setSelUid(row._uid);
  }, []);

  const handleAdd = () => {
    const row = { ...NEW_ROW_DEFAULTS, pprt_id: nextPrinterId(rows),
                  pos_id: posList.find(p => p.pos_mst_yn === 'Y')?.pos_id || posList[0]?.pos_id || '',
                  sort_no: rows.reduce((m, r) => Math.max(m, Number(r.sort_no) || 0), 0) + 1,
                  _uid: ++uidRef.current, _new: true, _dirty: true };
    onRowsChange(prev => [...prev, row]);
    selIdRef.current = row.pprt_id;
    setSelUid(row._uid);
  };

  const handleDelete = () => {
    if (!selected) return;
    const remove = () => {
      onRowsChange(prev => prev.filter(r => r._uid !== selected._uid));
      setSelUid(null);
    };
    if (selected._new) { remove(); return; }
    setConfirmDlg({
      show: true, type: 'error',
      message: `"${selected.pprt_nm || selected.pprt_id}" 프린터를 삭제할까요?\n저장·배포해야 매장에 반영됩니다.`,
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); remove(); },
    });
  };

  const listColumns = useMemo(() => [
    { key: 'pprt_id', label: '프린터ID', width: 80 },
    { key: 'pprt_nm', label: '프린터명', width: 130 },
    { key: 'pos_id', label: '연결POS', width: 110,
      format: v => (v ? (posName.get(v) ? `${posName.get(v)}` : v) : '') },
    { key: 'pprt_rct_yn', label: '영수증', width: 62, type: 'checkbox' },
    { key: 'pprt_odr_yn', label: '주문서', width: 62, type: 'checkbox' },
    { key: 'pprt_bill_yn', label: '계산서', width: 62, type: 'checkbox' },
    { key: 'prt_id', label: '프린터기종', width: 140, format: v => prtName.get(v) ?? (v || '') },
    { key: '_port', label: '포트', width: 110, format: (_v, row) => portText(row) },
    { key: '_port_bdt', label: '속도', width: 64, align: 'center', format: (_v, row) => portBdtText(row) },
    { key: 'live_yn', label: '사용', width: 52, type: 'checkbox' },
    { key: 'sort_no', label: '순서', width: 60, type: 'num', editable: true },
  ], [posName, prtName]);

  /* ── 목록 ── */
  if (!selected) {
    return (
      <div className="pprt-root">
        <div className="pprt-list-bar">
          <span className="pprt-bar-label">사용여부</span>
          <div className="pprt-seg">
            <button type="button" className={liveYn === 'Y' ? 'on' : ''} onClick={() => setLiveYn('Y')}>사용</button>
            <button type="button" className={liveYn !== 'Y' ? 'on' : ''} onClick={() => setLiveYn('ALL')}>전체</button>
          </div>
          <span className="pprt-bar-hint">행을 누르면 상세 설정으로 들어갑니다. 출력 체크·사용·순서는 목록에서 바로 고칩니다.</span>
          <span className="pprt-bar-cnt">{listData.length}대{liveYn === 'Y' && rows.length !== listData.length ? ` (전체 ${rows.length})` : ''}</span>
          <button type="button" className="toolbar-btn new" onClick={handleAdd}>프린터 추가</button>
        </div>
        <div className="pprt-list-body">
          <DataGrid
            menuId="m_shop_cfg_cret"
            gridId="PRINTER_list"
            columns={listColumns}
            data={listData}
            onRowClick={handleRowClick}
            onCellChange={handleListCellChange}
            cancelField="_none"
            showFooter={false}
            excelName="프린터"
            emptyMessage="등록된 프린터가 없습니다. [프린터 추가]로 만들거나 [가져오기]로 불러오세요."
          />
        </div>
      </div>
    );
  }

  /* ── 상세 ── */
  const shopRow = (shopRows || []).find(r => r.pprt_id === selected.pprt_id) || null;
  const opt = createOptionRows({ data: selected, onChange: handleChange, orig: shopRow });
  const st = selected.pprt_port_st;

  /* 출력 on/off + 매수를 한 행에 */
  const printRow = (ynKey, qtyKey, label) => (
    <OptRow label={label} dirty={opt.isDirty(ynKey, qtyKey)}>
      <ToggleSwitch compact checked={selected[ynKey] === 'Y'}
                    onChange={v => handleChange(ynKey, v ? 'Y' : 'N')} />
      <span className="opt-unit">매수</span>
      <input type="number" style={inputStyle(60)}
             value={selected[qtyKey] ?? 1}
             onChange={e => handleChange(qtyKey, Number(e.target.value) || 0)} />
    </OptRow>
  );

  /* 출력 유형(매장/포장/배달)은 ON 값이 Y 가 아니라 H/P/D 다 */
  const typeToggle = (key, label, onValue) => (
    <>
      <span className="opt-unit">{label}</span>
      <ToggleSwitch compact checked={selected[key] === onValue}
                    onChange={v => handleChange(key, v ? onValue : 'N')} />
    </>
  );

  return (
    <div className="pprt-root pprt-detail-panel">
      <div className="pprt-detail-bar">
        <button type="button" className="pprt-back-btn" onClick={() => setSelUid(null)}>‹ 목록</button>
        <span className="pprt-detail-title">{selected.pprt_nm || selected.pprt_id || '새 프린터'}</span>
        {selected._new && <span className="pprt-badge new">새 프린터</span>}
        {!selected._new && !shopRow && <span className="pprt-badge">매장에 없음</span>}
        <span className="pprt-detail-hint">
          {shopRow ? '주황 막대 = 매장이 지금 쓰는 값과 다른 항목' : ''}
        </span>
        <button type="button" className="toolbar-btn delete" onClick={handleDelete}>삭제</button>
      </div>

      <OptTable>
        <OptSection title="기본 정보">
          {opt.input('pprt_id', '프린터 ID', {
            readOnly: !selected._new, maxLength: 10, width: 240,
            hint: selected._new ? '같은 매장 안에서 겹치지 않게' : '저장된 프린터는 바꿀 수 없습니다',
          })}
          {opt.input('pprt_nm', '프린터 명칭', { width: 240, maxLength: 50 })}
          {opt.select('pos_id', '연결 POS', posOpts, {
            emptyLabel: '(선택)', width: 240,
            hint: posList.length ? '' : '매장 POS 목록이 없습니다 (매장이 설정을 올린 적 없음)',
          })}
          {opt.select('prt_id', '프린터기종', prtOpts, {
            emptyLabel: '(선택)', width: 240,
            hint: prtList.length ? '' : 'POS 공용 마스터에 프린터 기종이 없습니다',
          })}
          {opt.radio('live_yn', '사용', YN_OPTS)}
        </OptSection>

        <OptSection title="포트 설정">
          {opt.radio('pprt_port_st', '포트유형', PORT_ST_OPTS, {
            hint: '다른 매장에서 가져오면 포트는 복사되지 않습니다',
          })}
          <OptGroup>
            {st === 'I'
              ? opt.input('pprt_driver_nm', 'IP명', { width: 240, placeholder: '예) 192.168.0.11', maxLength: 50 })
              : st === 'D'
                ? opt.input('pprt_driver_nm', '드라이버명', { width: 240, placeholder: 'Windows 프린터 이름', maxLength: 50 })
                : (
                  <OptRow label="포트번호 / 전송속도" dirty={opt.isDirty('pprt_port', 'pprt_port_bdt')}>
                    <select style={inputStyle(90)}
                            value={selected.pprt_port ?? ''}
                            onChange={e => handleChange('pprt_port', Number(e.target.value))}>
                      {withCurrent(PORT_NO_OPTS, selected.pprt_port).map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <span className="opt-unit">속도</span>
                    <select style={inputStyle(120)}
                            value={selected.pprt_port_bdt ?? '9600'}
                            onChange={e => handleChange('pprt_port_bdt', e.target.value)}>
                      {withCurrent(BDT_OPTS, selected.pprt_port_bdt).map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </OptRow>
                )}
          </OptGroup>
          {opt.toggle('pprt_svr_yn', '프린터서버', {
            tip: '출력을 CubeStation **프린터 서버**가 시리얼 포트로 직접 처리합니다.\n주방프린터 출력양이 많은 경우 사용하세요.',
          })}
        </OptSection>

        <OptSection title="출력 옵션">
          {printRow('pprt_odr_yn', 'pprt_odr_qty', '주문서 출력')}
          <OptGroup disabled={selected.pprt_odr_yn !== 'Y'}>
            <OptRow label="출력 유형" hint="판매유형별로 이 프린터가 주문서를 출력할지"
                    dirty={opt.isDirty('pprt_odr_shop_yn', 'pprt_odr_pkg_yn', 'pprt_odr_dlr_yn')}>
              {typeToggle('pprt_odr_shop_yn', '매장', 'H')}
              {typeToggle('pprt_odr_pkg_yn', '포장', 'P')}
              {typeToggle('pprt_odr_dlr_yn', '배달', 'D')}
            </OptRow>
            <OptRow label="출력 방법" dirty={opt.isDirty('pprt_st')}>
              <select style={inputStyle(200)}
                      value={selected.pprt_st ?? ''}
                      onChange={e => handleChange('pprt_st', e.target.value)}>
                {withCurrent(PPRT_ST_OPTS, selected.pprt_st).map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              {selected.pprt_svr_yn === 'Y' && selected.pprt_st === 'S' && (
                <span className="opt-warn-note">
                  프린터가 연결된 POS({selected.pos_id || '미선택'})에서 주문한 내역만 출력됩니다.
                  매장 전체 주문을 출력하려면 '전체 POS 사용'으로 바꾸세요.
                </span>
              )}
            </OptRow>
          </OptGroup>

          {printRow('pprt_bill_yn', 'pprt_bill_qty', '계산서 출력')}
          <OptGroup disabled={selected.pprt_bill_yn !== 'Y'}>
            {opt.select('pprt_bill_auto_st', '계산서 출력 방법', BILL_AUTO_OPTS, { width: 240 })}
          </OptGroup>

          {printRow('pprt_rct_yn', 'pprt_rct_qty', '영수증 출력')}
        </OptSection>

        <OptSection title="기타 설정">
          {opt.checkGroup('출력 동작', PRT_ACTION_ITEMS)}
          {opt.toggle('pprt_odr_beep_yn', '외부벨 사용')}
          <OptGroup disabled={selected.pprt_odr_beep_yn !== 'Y'}>
            <OptRow label="벨 시간(초)" dirty={opt.isDirty('pprt_odr_beep_sec')}>
              <input type="number" style={inputStyle(60)}
                     value={selected.pprt_odr_beep_sec ?? 0}
                     onChange={e => handleChange('pprt_odr_beep_sec', Number(e.target.value) || 0)} />
            </OptRow>
          </OptGroup>
        </OptSection>
      </OptTable>
    </div>
  );
}
