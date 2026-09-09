import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_voucher_cret';

/* ── 탭1: 상품권 등록 컬럼 ── */
const OPT_VCR_ST = [
  { value: 'N', label: '일반' },
  { value: 'O', label: '외부' },
  { value: 'S', label: '발행' },
];
const OPT_PBS_CP = [
  { value: 5, label: '5' }, { value: 6, label: '6' }, { value: 7, label: '7' },
  { value: 8, label: '8' }, { value: 9, label: '9' }, { value: 10, label: '10' },
];
const OPT_YN = [{ value: 'Y', label: 'Y' }, { value: 'N', label: 'N' }];

const BASE_COLUMNS_TAB1 = [
  { key: 'vcr_id',          label: 'ID',           width: 70 },
  { key: 'vcr_nm',          label: '명칭',          width: 150, editable: true },
  { key: 'vcr_amt',         label: '금액',          width: 90,  editable: true, type: 'num', noSum: true },
  { key: 'sort_no',         label: '순서',          width: 55,  editable: true, type: 'num', noSum: true },
  { key: 'vcr_minor_id',    label: '상품권분류',     width: 100, editable: true, type: 'select', options: [], _dddw: true },
  { key: 'live_yn',         label: '사용',          width: 45,  editable: true, type: 'checkbox' },
  { key: 'vcr_st',          label: '유형',          width: 60,  editable: true, type: 'select', options: OPT_VCR_ST },
  { key: 'vcr_avb_day',     label: '유효기간(일)',   width: 80,  editable: true, type: 'num', noSum: true },
  { key: 'vcr_pbs_cp',      label: '자릿수',        width: 60,  editable: true, type: 'select', options: OPT_PBS_CP },
  { key: 'vcr_cash_rct_yn', label: '현금영수증',     width: 70,  editable: true, type: 'checkbox' },
  { key: 'vcr_blc_rfd_st',  label: '잔액환불',       width: 60,  editable: true, type: 'checkbox' },
  { key: 'vcr_blc_rfd_per', label: '환불율(%)',      width: 65,  editable: true, type: 'num', noSum: true },
  { key: 'vcr_accdt_yn',    label: '발행검증',       width: 60,  editable: true, type: 'checkbox' },
  { key: 'vcr_mlt_yn',      label: '식권',          width: 45,  editable: true, type: 'checkbox' },
  { key: 'vcr_pps_yn',      label: '원인입력',       width: 60,  editable: true, type: 'checkbox' },
  { key: 'if_id',           label: '연동ID',        width: 80,  editable: true },
  { key: 'memo',            label: 'Memo',         width: 120, editable: true },
  { key: 'cret_usrid',      label: '등록ID',        width: 70 },
  { key: 'cret_dt',         label: '등록일',         width: 130 },
  { key: 'mod_usrid',       label: '수정ID',        width: 70 },
  { key: 'mod_dt',          label: '수정일',         width: 130 },
];

/* ── 탭2: 발행용 상품권(좌측) 컬럼 ── */
const COLS_SERIAL_MASTER = [
  { key: 'vcr_id',    label: 'ID',     width: 65 },
  { key: 'vcr_nm',    label: '명칭',    width: 160 },
  { key: 'vcr_amt',   label: '금액',    width: 80, type: 'num', noSum: true },
  { key: 'vcr_pbs_cp', label: '자릿수',  width: 55, type: 'num', noSum: true },
  { key: 'vcr_avb_day', label: '유효기간', width: 70, type: 'num', noSum: true },
];

/* ── 탭2: 미사용 반출 시리얼만 선택 취소 가능 ── */
/* row가 undefined로 호출되는 경우(그리드 헤더 렌더링) 대비 옵셔널 체이닝 필수 */
const isSerialCancelable = (row) => !!row?.vcrs_fm_dt && row?.bsn_use_yn !== 'Y';

/* ── 탭2: 시리얼(우측) 컬럼 ── */
const COLS_SERIAL = [
  { key: '_chk', label: '선택', width: 40, align: 'center', type: 'checkbox',
    cellClassName: (row) => (isSerialCancelable(row) ? '' : 'chk-cell-disabled') },
  { key: 'vcrs_no',       label: '상품권 번호', width: 120 },
  { key: 'vcrs_fm_dt',    label: '반출일',      width: 90 },
  { key: 'vcrs_to_dt',    label: '사용종료일',   width: 90 },
  { key: 'bsn_use_yn',    label: '사용',        width: 50,  type: 'checkbox' },
  { key: 'bsn_use_dt',    label: '사용일시',     width: 130 },
  { key: 'bsn_shop_nm',   label: '사용매장',     width: 100 },
  { key: 'vcr_fm_shop_nm', label: '반출매장',    width: 100 },
  { key: 'memo',          label: 'Memo',       width: 100 },
  { key: 'cret_usrid',    label: '등록ID',      width: 70 },
  { key: 'cret_dt',       label: '등록일',       width: 130 },
];

/* ── 탭3: 상품권 분류 컬럼 ── */
const COLS_MINOR = [
  { key: 'vcr_id',     label: 'ID',     width: 70 },
  { key: 'vcr_nm',     label: '명칭',    width: 180, editable: true },
  { key: 'sort_no',    label: '순서',    width: 55,  editable: true, type: 'num', noSum: true },
  { key: 'live_yn',    label: '사용',    width: 45,  editable: true, type: 'checkbox' },
  { key: 'memo',       label: 'Memo',   width: 150, editable: true },
  { key: 'cret_usrid', label: '등록ID',  width: 70 },
  { key: 'cret_dt',    label: '등록일',   width: 130 },
  { key: 'mod_usrid',  label: '수정ID',  width: 70 },
  { key: 'mod_dt',     label: '수정일',   width: 130 },
];

/* ── 탭1 필터: vcr_st 체크박스 ── */
const VCR_ST_FILTERS = [
  { key: 'showN', label: '일반', st: 'N' },
  { key: 'showS', label: '발행', st: 'S' },
  { key: 'showO', label: '외부', st: 'O' },
];

export default function VoucherCret({ user, onClose }) {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [activeTab, setActiveTab] = useState(0); // 0=상품권 등록, 1=시리얼 등록, 2=분류 등록
  const [liveFilter, setLiveFilter] = useState('A'); // A=전체, Y=사용, N=미사용
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 탭1 상태 ── */
  const [data1, setData1] = useState([]);
  const [loading1, setLoading1] = useState(false);
  const [searched1, setSearched1] = useState(false);
  const [stFilter, setStFilter] = useState({ showN: true, showS: true, showO: true });
  const [minorDddw, setMinorDddw] = useState([]);
  const uidRef1 = useRef(0);
  const filteredRef1 = useRef([]);

  /* ── 탭2 상태 ── */
  const [serialMasters, setSerialMasters] = useState([]);
  const [serialData, setSerialData] = useState([]);
  const [selMasterIdx, setSelMasterIdx] = useState(-1);
  const [loading2, setLoading2] = useState(false);
  const [searched2, setSearched2] = useState(false);
  const [genCount, setGenCount] = useState('');
  const [serialShopId, setSerialShopId] = useState('');
  const uidRef2 = useRef(0);

  /* ── 탭3 상태 ── */
  const [data3, setData3] = useState([]);
  const [loading3, setLoading3] = useState(false);
  const [searched3, setSearched3] = useState(false);
  const uidRef3 = useRef(0);
  const filteredRef3 = useRef([]);

  /* ── 탭1: 필터된 데이터 ── */
  const filteredData1 = useMemo(() => {
    const allowed = new Set();
    if (stFilter.showN) allowed.add('N');
    if (stFilter.showS) allowed.add('S');
    if (stFilter.showO) allowed.add('O');
    const fd = data1.filter(r => allowed.has(r.vcr_st || 'N'));
    filteredRef1.current = fd;
    return fd;
  }, [data1, stFilter]);

  /* ── 탭1: 드롭다운 주입 컬럼 ── */
  const columns1 = useMemo(() => {
    const opts = minorDddw.map(o => ({ value: o.vcr_id, label: o.vcr_nm }));
    opts.unshift({ value: '', label: '' });
    return BASE_COLUMNS_TAB1.map(col =>
      col._dddw && col.key === 'vcr_minor_id' ? { ...col, options: opts } : col
    );
  }, [minorDddw]);

  /* ── 탭3: 필터된 데이터 ── */
  const filteredData3 = useMemo(() => {
    filteredRef3.current = data3;
    return data3;
  }, [data3]);

  /* ── 분류 드롭다운 로드 ── */
  const loadMinorDddw = useCallback(async () => {
    if (!filters.s_id) return;
    const res = await apiFetch('/api/voucher-cret/minor-dddw', {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
    });
    if (res) setMinorDddw(res);
  }, [filters.h_id, filters.s_id, filters.shop_id, apiFetch]);

  useEffect(() => { loadMinorDddw(); }, [loadMinorDddw]);

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    if (activeTab === 0) {
      setLoading1(true);
      try {
        const res = await apiFetch('/api/voucher-cret/list', {
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
          live_yn: liveFilter,
        });
        if (res) {
          setData1(res.map(r => ({ ...r, _uid: ++uidRef1.current })));
          setSearched1(true);
        }
      } catch (e) {
        showMsg('조회 오류: ' + e.message, 'error');
      } finally {
        setLoading1(false);
      }
    } else if (activeTab === 1) {
      setLoading2(true);
      try {
        const res = await apiFetch('/api/voucher-cret/serial-master', {
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        });
        if (res) {
          setSerialMasters(res);
          setSerialData([]);
          setSelMasterIdx(-1);
          setSearched2(true);
        }
      } catch (e) {
        showMsg('조회 오류: ' + e.message, 'error');
      } finally {
        setLoading2(false);
      }
    } else if (activeTab === 2) {
      setLoading3(true);
      try {
        const res = await apiFetch('/api/voucher-cret/minor-list', {
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
          live_yn: liveFilter,
        });
        if (res) {
          setData3(res.map(r => ({ ...r, _uid: ++uidRef3.current })));
          setSearched3(true);
        }
      } catch (e) {
        showMsg('조회 오류: ' + e.message, 'error');
      } finally {
        setLoading3(false);
      }
    }
  };

  /* ── 탭2: 마스터 행 클릭 → 시리얼 조회 ── */
  const handleMasterRowClick = async (row, idx) => {
    setSelMasterIdx(idx);
    setLoading2(true);
    try {
      const res = await apiFetch('/api/voucher-cret/serial-list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        vcr_id: row.vcr_id,
      });
      if (res) setSerialData(res.map(r => ({ ...r, _uid: ++uidRef2.current })));
    } catch (e) {
      showMsg('시리얼 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading2(false);
    }
  };

  /* ── 신규 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    if (activeTab === 0) {
      const newRow = {
        _uid: ++uidRef1.current, _is_new: true, _dirty: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        vcr_id: '', vcr_nm: '', vcr_amt: 0, sort_no: 0,
        vcr_st: 'N', vcr_avb_day: 0, vcr_pbs_cp: 0,
        vcr_cash_rct_yn: 'N', vcr_blc_rfd_st: 'N', vcr_blc_rfd_per: 0,
        vcr_accdt_yn: 'N', vcr_mlt_yn: 'Y', vcr_pps_yn: 'N',
        vcr_minor_id: '', live_yn: 'Y', if_id: '', memo: '',
      };
      setData1(prev => [...prev, newRow]);
    } else if (activeTab === 2) {
      const newRow = {
        _uid: ++uidRef3.current, _is_new: true, _dirty: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        vcr_id: '', vcr_nm: '', sort_no: 0,
        vcr_minor_yn: 'Y', live_yn: 'Y', memo: '',
      };
      setData3(prev => [...prev, newRow]);
    }
  };

  /* ── 셀 변경 ── */
  const handleCellChange1 = useCallback((rowIdx, key, value) => {
    const target = filteredRef1.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData1(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;
      const updated = { ...r, [key]: value, _dirty: true };
      // vcr_st 변경 시 vcr_accdt_yn 자동 세팅
      if (key === 'vcr_st') {
        updated.vcr_accdt_yn = value === 'S' ? 'Y' : 'N';
      }
      return updated;
    }));
  }, []);

  const handleCellChange3 = useCallback((rowIdx, key, value) => {
    const target = filteredRef3.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData3(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 더블클릭 (sort_no 자동채번, checkbox/select 일괄적용) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col, dataArr, setDataFn, filteredRefCur) => {
    if (col.key === 'sort_no') {
      setConfirmDlg({
        show: true, message: '순서를 10단위로 자동 채번하시겠습니까?',
        onOk: () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setDataFn(prev => prev.map((r, i) => ({ ...r, sort_no: (i + 1) * 10, _dirty: true })));
        },
      });
      return;
    }
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const targetUids = new Set();
        const filtered = filteredRefCur;
        for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
        setDataFn(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
        ));
      },
    });
  }, []);

  /* ── 저장 ── */
  const doSave = () => {
    if (activeTab === 1) return; // 탭2는 저장 없음

    const dataArr = activeTab === 0 ? data1 : data3;
    const dirtyRows = dataArr.filter(r => r._dirty || r._is_new);
    if (!dirtyRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    // 유효성 검사: vcr_nm 필수
    const emptyNm = dirtyRows.find(r => !(r.vcr_nm || '').trim());
    if (emptyNm) { showMsg('명칭을 입력하세요.', 'warning'); return; }

    // 탭1 추가 검증: vcr_st='S'인 행의 vcr_pbs_cp 5~10 필수
    if (activeTab === 0) {
      const badPbs = dirtyRows.find(r => r.vcr_st === 'S' && (r.vcr_pbs_cp < 5 || r.vcr_pbs_cp > 10));
      if (badPbs) { showMsg('상품권 유형이 발행인 경우 자릿수는 5~10자리만 가능합니다.', 'warning'); return; }
    }

    const endpoint = activeTab === 0 ? '/api/voucher-cret/save' : '/api/voucher-cret/minor-save';
    const setDataFn = activeTab === 0 ? setData1 : setData3;

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const setLoading = activeTab === 0 ? setLoading1 : setLoading3;
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch(endpoint, null, {
            method: 'POST',
            body: JSON.stringify({
              rows: dirtyRows, h_id: filters.h_id,
              s_id: filters.s_id, shop_id: filters.shop_id,
            }),
          });
          if (res) {
            showMsg(`저장 완료: ${res.saved}건`, 'success');
            doSearch();
            if (activeTab === 0) loadMinorDddw();
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 탭2: 시리얼 생성 ── */
  const doGenerateSerial = () => {
    if (selMasterIdx < 0) { showMsg('좌측에서 상품권을 선택하세요.', 'warning'); return; }
    const master = serialMasters[selMasterIdx];
    const cnt = parseInt(genCount, 10);
    if (!cnt || cnt < 1) { showMsg('생성 수량을 입력하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${numFmt(cnt)}건의 상품권을 생성하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading2(true);
        try {
          const res = await apiFetch('/api/voucher-cret/serial-generate', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              vcr_id: master.vcr_id, count: cnt, pbs_cp: master.vcr_pbs_cp,
            }),
          });
          if (res) {
            showMsg(`생성 완료: ${res.generated}건`, 'success');
            handleMasterRowClick(master, selMasterIdx);
          }
        } catch (e) {
          showMsg('생성 오류: ' + e.message, 'error');
        } finally {
          setLoading2(false);
        }
      },
    });
  };

  /* ── 탭2: 시리얼 반출 ── */
  const doIssueSerial = () => {
    if (selMasterIdx < 0) { showMsg('좌측에서 상품권을 선택하세요.', 'warning'); return; }
    const master = serialMasters[selMasterIdx];
    // 미발출(vcrs_fm_dt 없음) + 미사용(bsn_use_yn<>'Y') 시리얼만 대상
    const targets = serialData.filter(r =>
      !r.vcrs_fm_dt && r.bsn_use_yn !== 'Y'
    );
    if (!targets.length) { showMsg('반출할 시리얼이 없습니다.', 'warning'); return; }

    const shopId = serialShopId || filters.shop_id;
    const shopNm = shopId === 'ALL' ? '전체' : shopId;

    setConfirmDlg({
      show: true,
      message: `${targets.length}건을\n${shopNm} 매장에 반출하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading2(true);
        try {
          const res = await apiFetch('/api/voucher-cret/serial-issue', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              vcr_id: master.vcr_id,
              vcrs_nos: targets.map(r => r.vcrs_no),
              fm_shop_id: shopId,
              avb_day: master.vcr_avb_day || 0,
            }),
          });
          if (res) {
            showMsg(`반출 완료: ${res.issued}건`, 'success');
            handleMasterRowClick(master, selMasterIdx);
          }
        } catch (e) {
          showMsg('반출 오류: ' + e.message, 'error');
        } finally {
          setLoading2(false);
        }
      },
    });
  };

  /* ── 탭2: 시리얼 선택(체크박스) ── */
  const handleSerialCellChange = useCallback((rowIdx, key, value) => {
    if (key !== '_chk') return;
    const row = serialData[rowIdx];
    if (!row) return;
    if (!isSerialCancelable(row)) {
      if (!row.vcrs_fm_dt) showMsg('반출되지 않은 시리얼입니다.', 'warning');
      else showMsg('이미 사용된 시리얼은 선택할 수 없습니다.', 'warning');
      return;
    }
    setSerialData(prev => prev.map((r, i) => (i === rowIdx ? { ...r, _chk: value === 'Y' } : r)));
  }, [serialData]);

  const toggleSelectAllSerial = () => {
    const eligible = serialData.filter(isSerialCancelable);
    if (!eligible.length) { showMsg('선택 가능한(미사용 반출) 시리얼이 없습니다.', 'warning'); return; }
    const allChecked = eligible.every(r => r._chk);
    setSerialData(prev => prev.map(r => (isSerialCancelable(r) ? { ...r, _chk: !allChecked } : r)));
  };

  /* ── 탭2: 시리얼 반출 취소 (선택 다건) ── */
  const doCancelSerial = () => {
    if (selMasterIdx < 0) { showMsg('좌측에서 상품권을 선택하세요.', 'warning'); return; }
    const master = serialMasters[selMasterIdx];
    const targets = serialData.filter(r => r._chk && isSerialCancelable(r));
    if (!targets.length) { showMsg('반출 취소할 시리얼을 선택하세요. (체크박스)', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `상품권 ${master?.vcr_nm}\n선택한 ${targets.length}건의 반출을 취소하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading2(true);
        try {
          const res = await apiFetch('/api/voucher-cret/serial-cancel', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              vcr_id: master.vcr_id, vcrs_nos: targets.map(r => r.vcrs_no),
            }),
          });
          if (res) {
            showMsg(`반출 취소 완료: ${res.cancelled}건`, 'success');
            handleMasterRowClick(master, selMasterIdx);
          }
        } catch (e) {
          showMsg('반출 취소 오류: ' + e.message, 'error');
        } finally {
          setLoading2(false);
        }
      },
    });
  };

  const handleSerialRowDblClick = (row) => {
    if (!row.vcrs_fm_dt) { showMsg('반출되지 않은 시리얼입니다.', 'warning'); return; }
    if (row.bsn_use_yn === 'Y') { showMsg('이미 사용된 시리얼은 취소할 수 없습니다.', 'warning'); return; }
    const master = serialMasters[selMasterIdx];

    setConfirmDlg({
      show: true,
      message: `상품권 ${master?.vcr_nm} ( ${row.vcrs_no} )\n반출을 취소하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading2(true);
        try {
          const res = await apiFetch('/api/voucher-cret/serial-cancel', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              vcr_id: master.vcr_id, vcrs_nos: [row.vcrs_no],
            }),
          });
          if (res) {
            showMsg('반출 취소 완료', 'success');
            handleMasterRowClick(master, selMasterIdx);
          }
        } catch (e) {
          showMsg('반출 취소 오류: ' + e.message, 'error');
        } finally {
          setLoading2(false);
        }
      },
    });
  };

  /* ── 탭 변경 시 자동 조회 ── */
  const handleTabChange = (tabIdx) => {
    setActiveTab(tabIdx);
  };

  /* ── 렌더링 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          filters={filters}
          onFilterChange={setFilters}
          buttons={{
            new: activeTab !== 1,
            search: true,
            save: activeTab !== 1,
            close: true,
          }}
          onButton={(action) => {
            if (action === 'new') doNew();
            else if (action === 'search') doSearch();
            else if (action === 'save') doSave();
            else if (action === 'close') onClose?.();
          }}
        >
          {/* 2열: 라디오(전체/사용/미사용) + vcr_st 체크박스(탭1만) */}
          <span className="toolbar-radio-group">
            <label><input type="radio" name="liveFilter" checked={liveFilter === 'A'} onChange={() => setLiveFilter('A')} /> 전체</label>
            <label><input type="radio" name="liveFilter" checked={liveFilter === 'Y'} onChange={() => setLiveFilter('Y')} /> 사용</label>
            <label><input type="radio" name="liveFilter" checked={liveFilter === 'N'} onChange={() => setLiveFilter('N')} /> 미사용</label>
          </span>
          {activeTab === 0 && (
            <>
              <span className="filter-label" style={{ marginLeft: 12 }}>유형:</span>
              {VCR_ST_FILTERS.map(f => (
                <label key={f.key} style={{ fontSize: 12, marginLeft: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={stFilter[f.key]}
                    onChange={e => setStFilter(prev => ({ ...prev, [f.key]: e.target.checked }))} />
                  {f.label}
                </label>
              ))}
            </>
          )}
        </PageToolbar>
      </div>

      {/* 탭 헤더 */}
      <div className="tab-header">
        <button type="button" className={`tab-btn ${activeTab === 0 ? 'active' : ''}`} onClick={() => handleTabChange(0)}>상품권 등록</button>
        <button type="button" className={`tab-btn ${activeTab === 1 ? 'active' : ''}`} onClick={() => handleTabChange(1)}>상품권 발행(시리얼 등록)</button>
        <button type="button" className={`tab-btn ${activeTab === 2 ? 'active' : ''}`} onClick={() => handleTabChange(2)}>상품권 분류등록</button>
      </div>

      {/* 탭 콘텐츠 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* ── 탭1: 상품권 등록 ── */}
        {activeTab === 0 && (
          <DataGrid
            menuId={MENU_ID} gridId="dw_1"
            columns={columns1}
            data={filteredData1}
            onCellChange={handleCellChange1}
            onCellDblClick={(row, rowIdx, col) => handleCellDblClick(row, rowIdx, col, data1, setData1, filteredRef1.current)}
            showFooter
            emptyMessage={searched1 ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            excelName="상품권등록"
          />
        )}

        {/* ── 탭2: 시리얼 등록 ── */}
        {activeTab === 1 && (
          <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
            {/* 좌측: 발행용 상품권 목록 */}
            <div style={{ width: 480, flexShrink: 0, borderRight: '1px solid #e5e7eb', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <DataGrid
                menuId={MENU_ID} gridId="dw_2_ts"
                columns={COLS_SERIAL_MASTER}
                data={serialMasters}
                onRowClick={handleMasterRowClick}
                selectedRowIndex={selMasterIdx}
                emptyMessage={searched2 ? '발행용(유형=발행) 상품권이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              />
            </div>
            {/* 우측: 시리얼 목록 + 상단 버튼 */}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              {/* 시리얼 액션 바 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderBottom: '1px solid #e5e7eb', background: '#f9fafb', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: '#374151', fontWeight: 600 }}>생성 수량</span>
                <input type="number" min="1" max="5000" value={genCount} onChange={e => setGenCount(e.target.value)}
                  style={{ width: 70, padding: '2px 4px', fontSize: 12, textAlign: 'right' }} placeholder="1~5000" />
                <button type="button" onClick={doGenerateSerial}
                  style={{ padding: '3px 10px', fontSize: 12, background: '#2563eb', color: '#fff', border: 'none', borderRadius: 3, cursor: 'pointer' }}>
                  상품권 생성
                </button>
                <div style={{ borderLeft: '1px solid #d1d5db', height: 20, margin: '0 4px' }} />
                <span style={{ fontSize: 12, color: '#374151', fontWeight: 600 }}>반출 매장</span>
                <input type="text" value={serialShopId} onChange={e => setSerialShopId(e.target.value)}
                  style={{ width: 70, padding: '2px 4px', fontSize: 12 }} placeholder="매장ID" />
                <button type="button" onClick={doIssueSerial}
                  style={{ padding: '3px 10px', fontSize: 12, background: '#059669', color: '#fff', border: 'none', borderRadius: 3, cursor: 'pointer' }}>
                  반출
                </button>
                <div style={{ borderLeft: '1px solid #d1d5db', height: 20, margin: '0 4px' }} />
                <button type="button" onClick={toggleSelectAllSerial}
                  style={{ padding: '3px 10px', fontSize: 12, background: '#6b7280', color: '#fff', border: 'none', borderRadius: 3, cursor: 'pointer' }}>
                  전체선택/해제
                </button>
                <button type="button" onClick={doCancelSerial}
                  style={{ padding: '3px 10px', fontSize: 12, background: '#dc2626', color: '#fff', border: 'none', borderRadius: 3, cursor: 'pointer' }}>
                  선택 반출취소
                </button>
              </div>
              <DataGrid
                menuId={MENU_ID} gridId="dw_2"
                columns={COLS_SERIAL}
                data={serialData}
                onCellChange={handleSerialCellChange}
                onRowDblClick={handleSerialRowDblClick}
                emptyMessage={selMasterIdx < 0 ? '좌측에서 상품권을 선택하세요.' : '시리얼 데이터가 없습니다.'}
                excelName="상품권시리얼"
              />
            </div>
          </div>
        )}

        {/* ── 탭3: 상품권 분류 등록 ── */}
        {activeTab === 2 && (
          <DataGrid
            menuId={MENU_ID} gridId="dw_3"
            columns={COLS_MINOR}
            data={filteredData3}
            onCellChange={handleCellChange3}
            onCellDblClick={(row, rowIdx, col) => handleCellDblClick(row, rowIdx, col, data3, setData3, filteredRef3.current)}
            showFooter
            emptyMessage={searched3 ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            excelName="상품권분류"
          />
        )}
      </div>

      <LoadingOverlay show={loading1 || loading2 || loading3} />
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
