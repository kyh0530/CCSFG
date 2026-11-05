/**
 * CustomerTickRtv – 고객 선/미수 현황 (고객관리 > 고객 선/미수 현황)
 * PB 원본: w_customer_tick_rtv (ccCustomer.pbl) / 메뉴 m_customer_tick_rtv — 조회 전용
 * 화면 틀은 공통 CustomerPickRtv.jsx (왼쪽 고객 찾기 + 탭). API: /api/customer-tick/entries (backend/business/customer_tick_rtv_router.py)
 * 탭1 '일자별 미수/선수 내역': 고객 한 줄(d_customer_1row_rtv) + 기간 동안 미수·선수 입출(d_customer_bct_term_list_rtv)
 * 탭2 '구매 상품 합계'. 기간은 위쪽(두 탭 공통) — PB em_fm/em_to 가 창 위쪽에 있음
 */
import React from 'react';
import CustomerPickRtv from './CustomerPickRtv';

const CFG = {
  menuId: 'm_customer_tick_rtv',
  excelName: '고객선미수현황',
  tab1Label: '일자별 미수/선수 내역',
  dwOne: 'd_customer_1row_rtv',
  dwEntry: 'd_customer_bct_term_list_rtv',
  entriesUrl: '/api/customer-tick/entries',
  entriesArgs: (base, cs, dates) => ({ h_id: base.h_id, shop_id: base.shop_id, cs_id: cs.cs_id, fm_dt: dates.fromDate, to_dt: dates.toDate }),
  datesTop: true,
};

const CustomerTickRtv = ({ user, onClose }) => <CustomerPickRtv user={user} onClose={onClose} cfg={CFG} />;

export default CustomerTickRtv;
