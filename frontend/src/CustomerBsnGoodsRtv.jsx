/**
 * CustomerBsnGoodsRtv – 구매 내역 분석 (고객관리 > 구매 내역 분석)
 * PB 원본: w_customer_bsn_goods_rtv (ccCustomer.pbl) / 메뉴 m_customer_bsn_goods_rtv
 * 화면 틀은 공통 CustomerPickRtv.jsx (왼쪽 고객 찾기 + 탭). API: /api/customer-bsn-goods/entries (backend/business/customer_bsn_goods_rtv_router.py)
 * 탭1 '일자별 구매 내역': 고객 한 줄(d_customer_1row_rtv) + 방문·적립·사용 내역(d_customer_entry_rtv) / 탭2 '구매 상품 합계'(기간은 이 탭에만)
 */
import React from 'react';
import CustomerPickRtv from './CustomerPickRtv';

const CFG = {
  menuId: 'm_customer_bsn_goods_rtv',
  excelName: '구매내역분석',
  tab1Label: '일자별 구매 내역',
  dwOne: 'd_customer_1row_rtv',
  dwEntry: 'd_customer_entry_rtv',
  entriesUrl: '/api/customer-bsn-goods/entries',
  entriesArgs: (base, cs) => ({ ...base, cs_id: cs.cs_id }),
};

const CustomerBsnGoodsRtv = ({ user, onClose }) => <CustomerPickRtv user={user} onClose={onClose} cfg={CFG} />;

export default CustomerBsnGoodsRtv;
