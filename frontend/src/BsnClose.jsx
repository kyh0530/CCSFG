/**
 * BsnClose – 등록 마감 관리 (환경관리 > 등록 마감 관리)  [CCSFG 2026-11-05]
 * PB 원본: w_bsn_close (ccshop.pbl) / 메뉴 m_bsn_close
 * 화면 틀: BsnCloseCret.jsx (근태 마감 관리와 공용) + 발주 미수 마감관리 탭 BsnCloseSodeTab.jsx / API: backend/business/bsn_close_router.py (/api/bsn-close)
 *
 *  - 매장별 마감 관리(d_bsn_close_day_cret): 입력 매장(새 줄만)·상태(bbc_st 자동마감 Y / 수동마감 T / 마감해제 M), 매장 정보 보기
 *  - 월별 마감 현황(d_bsn_close_month_cret)
 *  - 발주 미수 마감관리(d_sorder_deposit_settle_cret)
 *  - PB [수동 전송](w_shop_trans — 신화 ERP 전송)은 ERP 연동과 함께 보류
 */
import React from 'react';
import BsnCloseCret, { P } from './BsnCloseCret';
import BsnCloseSodeTab from './BsnCloseSodeTab';

const BBC_ST = [{ value: 'Y', label: '자동마감' }, { value: 'T', label: '수동마감' }, { value: 'M', label: '마감해제' }];   // PB values
const CFG = {
  api: '/api/bsn-close',
  dwDay: 'd_bsn_close_day_cret',
  dwMonth: 'd_bsn_close_month_cret',
  stCol: `${P}bbc_st`,
  dayCols: (shopOptions) => ({
    [`${P}shop_id`]: { options: shopOptions, when: (r) => !!r._new },
    [`${P}bbc_st`]: { options: BBC_ST },
  }),
  rowOut: (r) => ({ st: r[`${P}bbc_st`] }),
  newRow: { [`${P}bbc_st`]: 'M', [`${P}info`]: '등록마감관리' },   // PB ue_new
  dayNote: '마감 해제는 반드시 기존 데이터 조회 후에 작업하시기 바랍니다.',
  extra: { k: 'sode', label: '발주 미수 마감관리', Comp: BsnCloseSodeTab },
};

const BsnClose = (props) => <BsnCloseCret {...props} cfg={CFG} />;
export default BsnClose;
