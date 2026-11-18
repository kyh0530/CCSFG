/**
 * PrinterCret – 프린터 장치 등록 (기본환경관리 > 프린터 장치 등록)  [CCSFG 2026-11-18]
 * PB 원본: w_printer_cret (ccperipheral.pbl) / 메뉴 m_prt_cret · 양식 d_printer_cret (PRINTER 표)
 * 화면 틀: SysMasterCret.jsx (cfg.hqScope) / API: /api/sys-master/printer
 * PB 양식은 장치 ID 만 키인 공용 표지만 운영 DB PRINTER 는 (본사, 브랜드, 매장, ID) 키 → 본사 공용(브랜드·매장 'ALL')으로 저장(사용자 결정 2026-11-18 — 장치 등록은 매장이 필요 없음)
 * 칸 한도 = PRINTER varchar 바이트 (sys.columns: 명칭 50, 제어값 30, If Id 20, Memo·Info 200). ID 를 비우면 저장 때 'A'+5자리 자동(PB 규칙)
 * 세부내역(처음 꺼짐)을 끄면 If Id·Memo·Info·등록/수정 칸 숨김 (PB cbx_visible)
 */
import React from 'react';
import SysMasterCret from './SysMasterCret';

const VAL30 = Object.fromEntries(['prt_bs_val', 'prt_nml_val', 'prt_dbl_val', 'prt_wdt_val', 'prt_hgt_val', 'prt_cut_val', 'prt_aln_l_val',
  'prt_aln_c_val', 'prt_aln_r_val', 'prt_logo_val', 'prt_line_u_val', 'prt_beep_on_val', 'prt_beep_off_val', 'prt_csx_val'].map((c) => [c, { maxBytes: 30 }]));

const CFG = {
  kind: 'printer',
  dw: 'd_printer_cret',
  hqScope: true,
  keys: ['prt_id'],
  edit: { prt_id: { maxBytes: 10 }, prt_nm: { maxBytes: 50 }, prt_row_cp: { num: true }, prt_spc_cp: { num: true }, ...VAL30,
    live_yn: { check: true }, if_id: { maxBytes: 20 }, memo: { maxBytes: 200 }, info: { maxBytes: 200 }, sort_no: { num: true } },
  detail: ['if_id', 'memo', 'info', 'cret_usrid', 'cret_dt', 'mod_usrid', 'mod_dt'],
  newRow: { live_yn: 'Y' },
  hint: '본사에서 같이 쓰는 영수증 프린터 기종과 제어 값을 등록합니다. 매장마다 따로 고르지 않습니다. 프린터 명칭은 꼭 넣어야 하고, ID 를 비우면 저장할 때 자동으로 붙습니다.',
};

const PrinterCret = (props) => <SysMasterCret {...props} cfg={CFG} />;
export default PrinterCret;
