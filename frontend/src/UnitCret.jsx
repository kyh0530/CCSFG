/**
 * UnitCret – 단위 등록 (상품관리 > 단위 등록)  [CCSFG 2026-10-28]
 * PB 원본: w_unit_cret (ccgoods.pbl) / 메뉴 m_unit_cret — 표 d_unit_cret
 * API: backend/master_data/unit_cret_router.py (/api/unit-cret/list · /save) · 화면 공통: CodeTableCret.jsx
 *
 *  - 입력: ID(새 줄만)·단위 명칭·사용·기본·재고·발주·메모 — '기본'은 한 줄만(PB itemchanged)
 *  - ID 비우면 저장 때 A+5자리 채번, 삭제 없음 (PB 603)
 */
import React from 'react';
import CodeTableCret from './CodeTableCret';

// 칸 한도 = UNIT varchar 바이트 (sys.columns: UNIT_ID 10 · UNIT_NM 30 · MEMO 200)
const CFG = {
  dw: 'd_unit_cret', api: '/api/unit-cret', idCol: 'unit_id', nameCol: 'unit_nm',
  editCols: { unit_nm: { maxBytes: 30 }, live_yn: { check: true }, unit_mst_yn: { check: true }, unit_bsn_yn: { check: true },
    unit_prs_yn: { check: true }, memo: { maxBytes: 200 } },
  newRow: { live_yn: 'Y', unit_bs_yn: 'Y', unit_bs_per: 1 },   // SRD initial
  exclusive: 'unit_mst_yn',
  hint: "[신규]로 단위를 더하고 [저장]합니다. ID 를 비우면 A00001 처럼 자동으로 붙습니다. '기본'은 한 단위만 고를 수 있습니다.",
};

const UnitCret = (props) => <CodeTableCret {...props} cfg={CFG} />;

export default UnitCret;
