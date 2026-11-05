/**
 * ExpenseEntryDayRtv – 일자별 분석 (입출금관리 > 일자별 분석)
 * PB 원본: w_expense_entry_day (ccexpense.pbl) / 메뉴 m_expense_entry_day — 조회 전용
 * 화면 틀은 공통 ExpenseEntryRtv.jsx. 탭 '세부내역' d_expense_entry_day (입출금 한 건씩), '전체조회' 체크 = 삭제한 내역까지
 */
import React from 'react';
import ExpenseEntryRtv from './ExpenseEntryRtv';

const CFG = {
  excelName: '입출금_일자별분석',
  tabs: [{ k: 1, label: '세부내역', kind: 'day', dw: 'd_expense_entry_day' }],
  liveCheck: true,
};

const ExpenseEntryDayRtv = ({ user, onClose }) => <ExpenseEntryRtv user={user} onClose={onClose} cfg={CFG} />;

export default ExpenseEntryDayRtv;
