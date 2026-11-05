/**
 * BsnCloseSuw – 근태 마감 관리 (환경관리 > 근태 마감 관리)  [CCSFG 2026-11-05]
 * PB 원본: w_bsn_close_suw (ccshop.pbl) / 메뉴 m_bsn_close_suw
 * 화면 틀: BsnCloseCret.jsx (등록 마감 관리와 공용) / API: backend/business/bsn_close_suw_router.py (/api/bsn-close-suw)
 *
 *  - 매장별 마감 관리(d_bsn_close_day_cret_suw): 입력 매장(새 줄만)·마감해제 체크(bbc_suw_st on 'M')·Memo, 마감해제 칸 더블클릭 = 이 줄~끝 같은 값
 *  - 월별 마감 현황(d_bsn_close_month_cret_suw)
 */
import React from 'react';
import BsnCloseCret, { P } from './BsnCloseCret';

const CFG = {
  api: '/api/bsn-close-suw',
  dwDay: 'd_bsn_close_day_cret_suw',
  dwMonth: 'd_bsn_close_month_cret_suw',
  stCol: `${P}bbc_suw_st`,
  dayCols: (shopOptions) => ({
    [`${P}shop_id`]: { options: shopOptions, when: (r) => !!r._new },
    [`${P}bbc_suw_st`]: { check: { on: 'M', off: 'Y' } },
    [`${P}memo`]: { maxBytes: 200 },   // BS_BSN_CLOSE.MEMO varchar(200)
  }),
  rowOut: (r) => ({ st: r[`${P}bbc_suw_st`], memo: r[`${P}memo`] ?? null }),
  newRow: { [`${P}bbc_st`]: 'M', [`${P}bbc_suw_st`]: 'M', [`${P}info`]: '근태관리' },   // PB ue_new
  dayNote: '마감 해제는 반드시 기존 데이터 조회 후에 작업하시기 바랍니다. 마감해제 칸을 더블클릭하면 아래 줄까지 같은 값으로 바뀝니다.',
  dblMsg: '마감해제 사용 체크',   // PB doubleclicked 문구
};

const BsnCloseSuw = (props) => <BsnCloseCret {...props} cfg={CFG} />;
export default BsnCloseSuw;
