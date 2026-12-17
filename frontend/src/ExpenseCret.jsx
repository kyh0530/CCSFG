/**
 * ExpenseCret – 입출금 계정 등록 (입출금관리 > 입출금 계정 등록)
 * PB 원본: w_expense_cret · d_expense_cret (ccexpense.pbl) / 메뉴 m_expense_cret. 화면 틀은 ExpensePbCret.jsx
 * [2026-12-17 신화푸드 회신] webCC 통합 화면(왼쪽 분류·오른쪽 계정) 대신 PB 화면 그대로 — 칸 이름·순서는 d_expense_cret
 * 글자 칸 최대 길이(바이트) = PB 양식 칸 정의(varchar)
 */
import ExpensePbCret, { pbDt } from './ExpensePbCret';

/* PB eps_main_st 값 목록 */
const MAIN_ST = [['M', '관리비'], ['E', '전기료'], ['G', '가스료'], ['W', '수도료'], ['I', '통신료'], ['R', '임차료'], ['N', '수선비'], ['A', '광고선전비']];
const chk = (key, label, width) => ({ key, label, width, type: 'checkbox', align: 'center' });

const CFG = {
  kind: 'eps', menuId: 'm_expense_cret', excelName: '입출금계정', idKey: 'eps_id', nmKey: 'eps_nm', minorFilter: true,
  newRow: {
    eps_id: '', eps_nm: '', epsmr_id: '', eps_dps_yn: 'N', eps_cs_yn: 'N', eps_suser_yn: 'N', eps_repair_if_yn: 'N', live_yn: 'Y',
    sort_no: '', if_id: '', eps_main_st: '', eps_rpt_yn: 'N', memo: '', info: '',
  },
  columns: (minorOptions) => [
    { key: 'eps_id', label: 'ID', width: 80, maxBytes: 10 },
    { key: 'eps_nm', label: '지출/수입 명칭', width: 220, editable: true, maxBytes: 50 },
    { key: 'epsmr_id', label: '입출금분류', width: 130, type: 'select', options: minorOptions, editable: true },
    chk('eps_dps_yn', '입금', 55),
    chk('eps_cs_yn', '고객연동', 65),
    chk('eps_suser_yn', '근태 연동', 70),
    chk('eps_repair_if_yn', '수선|구매 연동', 100),
    chk('live_yn', '사용', 55),
    { key: 'sort_no', label: '순서', width: 60, align: 'right', editable: true },
    { key: 'if_id', label: '연동 Id', width: 90, editable: true, maxBytes: 20 },
    { key: 'eps_main_st', label: '수도광열비', width: 90, type: 'select', editable: true, options: MAIN_ST.map(([value, label]) => ({ value, label })) },
    chk('eps_rpt_yn', '리포트 사용', 80),
    { key: 'memo', label: 'Memo', width: 260, editable: true, maxBytes: 200 },
    { key: 'info', label: 'Info', width: 260, editable: true, maxBytes: 200 },
    { key: 'cret_usrid', label: '등록ID', width: 80 },
    { key: 'cret_dt', label: '등록일', width: 135, align: 'center', format: pbDt },
    { key: 'mod_usrid', label: '수정ID', width: 80 },
    { key: 'mod_dt', label: '수정일', width: 135, align: 'center', format: pbDt },
  ],
};

const ExpenseCret = ({ user, onClose }) => <ExpensePbCret user={user} onClose={onClose} cfg={CFG} />;

export default ExpenseCret;
