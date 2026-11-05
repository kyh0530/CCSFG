/**
 * GoodsPatternCret – 상품 유형 등록 (상품관리 > 상품 유형 등록)  [CCSFG 2026-10-28]
 * PB 원본: w_goods_pattern_cret (ccgoods.pbl) / 메뉴 m_goods_pattern_cret — 표 d_goods_pattern_cret
 * API: backend/master_data/goods_pattern_cret_router.py (/api/goods-pattern/list · /save · /delete) · 화면 공통: CodeTableCret.jsx
 *
 *  - 생산 유형만 보임(PB SQL). 입력: ID(새 줄만)·명칭·사용·순서·생산·Memo·Info·If Id (판매·구매·재료는 PB 에서 읽기 전용)
 *  - ID 비우면 저장 때 S+5자리 채번, [삭제] 확인 후 바로(PB ue_delete)
 */
import React from 'react';
import CodeTableCret from './CodeTableCret';

// 칸 한도 = GOODS_PATTERN varchar 바이트 (sys.columns: GDSPT_ID 10 · GDSPT_NM 50 · MEMO·INFO 200 · IF_ID 20)
const CFG = {
  dw: 'd_goods_pattern_cret', api: '/api/goods-pattern', idCol: 'gdspt_id', nameCol: 'gdspt_nm',
  editCols: { gdspt_nm: { maxBytes: 50 }, live_yn: { check: true }, sort_no: { num: true }, gdspt_pdt_yn: { check: true },
    memo: { maxBytes: 200 }, info: { maxBytes: 200 }, if_id: { maxBytes: 20 } },
  newRow: { live_yn: 'Y', gdspt_pdt_yn: 'Y', gdspt_bsn_yn: 'N', gdspt_prs_yn: 'N', gdspt_mtr_yn: 'N' },   // SRD initial
  canDelete: true,
  hint: '[신규]로 유형을 더하고 [저장]합니다. ID 를 비우면 S00001 처럼 자동으로 붙습니다.',
};

const GoodsPatternCret = (props) => <CodeTableCret {...props} cfg={CFG} />;

export default GoodsPatternCret;
