/**
 * CustomerStyleCret – 방문객 유형 등록 (환경관리 > 방문객 유형 등록)  [CCSFG 2026-11-04]
 * PB 원본: w_customer_style_cret (ccCustomer.pbl) / 메뉴 m_customer_style_cret — 표 d_customer_style_cret
 * API: backend/master_data/customer_style_cret_router.py (/api/customer-style-cret/list · /save · /delete) · 화면 공통: CodeTableCret.jsx
 *
 *  - 브랜드 공통 목록(매장 'ALL'). 입력: ID(새 줄만)·명칭·사용·순서·연동 ID·Memo·Info
 *  - ID 비우면 저장 때 C+5자리 채번, [삭제] 확인 후 바로(PB ue_delete), '전체조회' 처음 켜짐(PB)
 */
import React from 'react';
import CodeTableCret from './CodeTableCret';

// 칸 한도 = CUSTOMER_STYLE varchar 바이트 (sys.columns: CSS_ID 10 · CSS_NM 50 · MEMO·INFO 200 · IF_ID 20)
const CFG = {
  dw: 'd_customer_style_cret', api: '/api/customer-style-cret', idCol: 'css_id', nameCol: 'css_nm',
  editCols: { css_nm: { maxBytes: 50 }, live_yn: { check: true }, sort_no: { num: true }, if_id: { maxBytes: 20 },
    memo: { maxBytes: 200 }, info: { maxBytes: 200 } },
  newRow: { live_yn: 'Y' },   // SRD initial
  canDelete: true,
  liveAllInit: true,
  hint: '방문객 유형 분석과 POS 에서 고르는 손님 유형입니다. [신규]로 더하고 [저장]합니다. ID 를 비우면 C00001 처럼 자동으로 붙습니다.',
};

const CustomerStyleCret = (props) => <CodeTableCret {...props} cfg={CFG} />;

export default CustomerStyleCret;
