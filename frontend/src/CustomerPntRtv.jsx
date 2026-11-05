/**
 * CustomerPntRtv – 고객 포인트 현황 (고객관리 > 고객 포인트 현황)
 * PB 원본: w_customer_pnt_rtv (ccCustomer.pbl) / 메뉴 m_customer_pnt_rtv — 조회 전용
 * 화면 틀은 공통 CustomerPickRtv.jsx (왼쪽 고객 찾기 + 탭). API: /api/customer-pnt/entries (backend/business/customer_pnt_rtv_router.py)
 * 왼쪽 고객 찾기에 고객ID 검색·전체/가입/탈퇴(PB sle_id·rb_1~3)
 * 탭1 '일자별 포인트 입출 내역': 고객 한 줄(d_customer_1row_pnt_rtv) + 그 고객의 포인트 적립·사용 전체(d_customer_cse_term_list_rtv, 기간 없음)
 * 탭2 '구매 상품 합계'(기간은 이 탭에만)
 */
import React from 'react';
import CustomerPickRtv from './CustomerPickRtv';

const CFG = {
  menuId: 'm_customer_pnt_rtv',
  excelName: '고객포인트현황',
  tab1Label: '일자별 포인트 입출 내역',
  dwOne: 'd_customer_1row_pnt_rtv',
  dwEntry: 'd_customer_cse_term_list_rtv',
  entriesUrl: '/api/customer-pnt/entries',
  entriesArgs: (base, cs) => ({ h_id: base.h_id, cs_id: cs.cs_id }),
  idSearch: true,
  liveRadio: true,
};

const CustomerPntRtv = ({ user, onClose }) => <CustomerPickRtv user={user} onClose={onClose} cfg={CFG} />;

export default CustomerPntRtv;
