/**
 * VanCret – VAN 등록 (환경관리 > VAN 등록)  [CCSFG 2026-11-04]
 * PB 원본: w_van_cret (ccenvmng.pbl) / 메뉴 m_van_cret · 양식 d_van_cret (VAN 표, 키 van_id·van_ver)
 * 화면 틀: SysMasterCret.jsx (공용 기준표 등록) / API: /api/sys-master/van
 * 칸 한도 = VAN varchar 바이트 (sys.columns). 세부내역(처음 꺼짐)을 끄면 If Id·Memo·Info·등록/수정 칸 숨김 (PB cbx_visible)
 */
import React from 'react';
import SysMasterCret from './SysMasterCret';

const CFG = {
  kind: 'van',
  dw: 'd_van_cret',
  keys: ['van_id', 'van_ver'],
  edit: { van_id: { maxBytes: 10 }, van_nm: { maxBytes: 50 }, van_eng_nm: { maxBytes: 50 }, live_yn: { check: true }, sort_no: { num: true },
    if_id: { maxBytes: 20 }, memo: { maxBytes: 200 }, info: { maxBytes: 200 }, van_ver: { maxBytes: 10 } },
  detail: ['if_id', 'memo', 'info', 'cret_usrid', 'cret_dt', 'mod_usrid', 'mod_dt'],
  newRow: { live_yn: 'Y' },
  hint: '카드 승인 VAN사 목록입니다. 모든 본사가 같이 씁니다. ID·Van Ver·VAN사 명칭은 꼭 넣어야 합니다.',
};

const VanCret = (props) => <SysMasterCret {...props} cfg={CFG} />;
export default VanCret;
