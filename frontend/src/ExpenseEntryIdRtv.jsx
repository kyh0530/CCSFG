/**
 * ExpenseEntryIdRtv – 계정/일자별 분석 (입출금관리 > 계정/일자별 분석)
 * PB 원본: w_expense_entry (ccexpense.pbl) / 메뉴 m_expense_entry — 조회 전용
 * 화면 틀은 공통 ExpenseEntryRtv.jsx. 탭 '계정별' d_expense_entry_id · '일자별' d_expense_entry_day_sum (PB 는 삭제한 내역도 포함)
 */
import React from 'react';
import ExpenseEntryRtv from './ExpenseEntryRtv';

const CFG = {
  excelName: '입출금_계정일자별분석',
  tabs: [
    { k: 1, label: '계정별', kind: 'id', dw: 'd_expense_entry_id' },
    { k: 2, label: '일자별', kind: 'day_sum', dw: 'd_expense_entry_day_sum' },
  ],
};

const ExpenseEntryIdRtv = ({ user, onClose }) => <ExpenseEntryRtv user={user} onClose={onClose} cfg={CFG} />;

export default ExpenseEntryIdRtv;
