/**
 * ExpenseMinorCret – 입출금 분류 등록 (입출금관리 > 입출금 분류 등록)
 * PB 원본: w_expense_minor_cret · d_expense_minor_cret (ccexpense.pbl) / 메뉴 m_expense_minor_cret. 화면 틀은 ExpensePbCret.jsx
 * [2026-12-17 신화푸드 회신] 전에는 입출금 계정 등록과 같은 webCC 통합 화면을 열었음 → PB 화면 그대로
 */
import ExpensePbCret, { pbDt } from './ExpensePbCret';

const CFG = {
  kind: 'minor', menuId: 'm_expense_minor_cret', excelName: '입출금분류', idKey: 'epsmr_id', nmKey: 'epsmr_nm',
  newRow: { epsmr_id: '', epsmr_nm: '', live_yn: 'Y', sort_no: '', if_id: '', memo: '', info: '' },
  columns: () => [
    { key: 'epsmr_id', label: 'ID', width: 80, maxBytes: 10 },
    { key: 'epsmr_nm', label: '지출/수입 명칭', width: 230, editable: true, maxBytes: 50 },
    { key: 'live_yn', label: '사용', width: 60, type: 'checkbox', align: 'center' },
    { key: 'sort_no', label: '순서', width: 60, align: 'right', editable: true },
    { key: 'if_id', label: '연동 ID', width: 90, editable: true, maxBytes: 20 },
    { key: 'memo', label: 'Memo', width: 250, editable: true, maxBytes: 200 },
    { key: 'info', label: 'Info', width: 250, editable: true, maxBytes: 200 },
    { key: 'cret_usrid', label: '등록ID', width: 90 },
    { key: 'cret_dt', label: '등록일', width: 135, align: 'center', format: pbDt },
    { key: 'mod_usrid', label: '수정ID', width: 90 },
    { key: 'mod_dt', label: '수정일', width: 135, align: 'center', format: pbDt },
  ],
};

const ExpenseMinorCret = ({ user, onClose }) => <ExpensePbCret user={user} onClose={onClose} cfg={CFG} />;

export default ExpenseMinorCret;
