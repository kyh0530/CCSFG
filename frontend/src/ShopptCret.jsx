/**
 * ShopptCret – 매장 유형 등록 (환경관리 > 매장 유형 등록)  [CCSFG 2026-10-29]
 * PB 원본: w_shoppt_cret (ccshop.pbl) / 메뉴 m_shoppt_cret — 보이는 탭 '매장 유형 등록'(d_shoppt_cret) 하나 (부서·지사 탭은 PB 숨김)
 * API: backend/master_data/shoppt_cret_router.py (/api/shoppt-cret/list · /save · /delete) · 화면 공통: CodeTableCret.jsx (hqOnly)
 *
 *  - 본사 단위(브랜드 안 고름), 관리자·대리점·본사 계정만(PB open — 서버 403)
 *  - 입력: ID(새 줄만)·명칭·판매·발주·사용·순서·Memo·연동 ID, ID 비우면 저장 때 P+5자리 채번, [삭제] 확인 후 바로(PB ue_delete)
 */
import React from 'react';
import CodeTableCret from './CodeTableCret';

// 칸 한도 = SHOP_PATTERN varchar 바이트 (sys.columns: SHOPPT_ID 10 · SHOPPT_NM 50 · MEMO 200 · IF_ID 20)
const CFG = {
  dw: 'd_shoppt_cret', api: '/api/shoppt-cret', idCol: 'shoppt_id', nameCol: 'shoppt_nm', hqOnly: true, canDelete: true,
  editCols: { shoppt_nm: { maxBytes: 50 }, shoppt_bsn_yn: { check: true }, shoppt_so_yn: { check: true }, live_yn: { check: true },
    sort_no: { num: true }, memo: { maxBytes: 200 }, if_id: { maxBytes: 20 } },
  newRow: { live_yn: 'Y', shoppt_bsn_yn: 'Y', shoppt_so_yn: 'Y' },   // PB ue_new
  hint: '[신규]로 매장 유형을 더하고 [저장]합니다. ID 를 비우면 P00001 처럼 자동으로 붙습니다. 본사 전체에 함께 쓰입니다.',
};

const ShopptCret = (props) => <CodeTableCret {...props} cfg={CFG} />;

export default ShopptCret;
