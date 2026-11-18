/**
 * CardreaderCret – MSR 장치 등록 (기본환경관리 > MSR 장치 등록)  [CCSFG 2026-11-18]
 * PB 원본: w_cardreader_cret (ccperipheral.pbl) / 메뉴 m_cardreader_cret · 양식 d_cardreader_cret (CARDREADER 표)
 * 화면 틀: SysMasterCret.jsx (cfg.hqScope) / API: /api/sys-master/cardreader
 * PB 양식은 장치 ID 만 키인 공용 표지만 운영 DB CARDREADER 는 (본사, 브랜드, 매장, ID) 키 → 본사 공용(브랜드·매장 'ALL')으로 저장(사용자 결정 2026-11-18 — 장치 등록은 매장이 필요 없음)
 * 목록 값 PB 그대로: 제조사 기본('')/IBM(I) · 연결방식 Keyboard(K)/Serial(S) · track 2 Track(2)/1,2,3 Track(3). 새 줄 기본: 연결방식 K·줄바꿈 Y·대기시간 1.5·사용 Y (PB initial)
 * 칸 한도 = CARDREADER varchar 바이트 (sys.columns), 대기시간 decimal(3,1). ID 를 비우면 저장 때 'A'+5자리 자동(PB 규칙)
 */
import React from 'react';
import SysMasterCret from './SysMasterCret';

const CFG = {
  kind: 'cardreader',
  dw: 'd_cardreader_cret',
  hqScope: true,
  keys: ['cdd_id'],
  edit: {
    cdd_id: { maxBytes: 10 }, cdd_nm: { maxBytes: 50 },
    cdd_mkr_st: { options: [{ value: '', label: '기본' }, { value: 'I', label: 'IBM' }] },
    cdd_st: { options: [{ value: 'K', label: 'Keyboard' }, { value: 'S', label: 'Serial' }] },
    cdd_track_st: { options: [{ value: '2', label: '2 Track' }, { value: '3', label: '1,2,3 Track' }] },
    cdd_fm_val: { maxBytes: 10 }, cdd_to_val: { maxBytes: 10 }, cdd_nl_yn: { check: true }, cdd_sec: { num: true },
    live_yn: { check: true }, if_id: { maxBytes: 20 }, memo: { maxBytes: 200 }, info: { maxBytes: 200 }, sort_no: { num: true },
  },
  detail: ['if_id', 'memo', 'info', 'cret_usrid', 'cret_dt', 'mod_usrid', 'mod_dt'],
  newRow: { cdd_st: 'K', cdd_nl_yn: 'Y', cdd_sec: 1.5, live_yn: 'Y' },
  hint: '본사에서 같이 쓰는 카드 리더기(MSR) 설정을 등록합니다. 매장마다 따로 고르지 않습니다. 카드리더기 명칭은 꼭 넣어야 하고, ID 를 비우면 저장할 때 자동으로 붙습니다.',
};

const CardreaderCret = (props) => <SysMasterCret {...props} cfg={CFG} />;
export default CardreaderCret;
