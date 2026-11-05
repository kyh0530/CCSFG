/**
 * CardInfoCret – 카드사 등록 (환경관리 > 카드사 등록)  [CCSFG 2026-11-04]
 * PB 원본: w_card_info_cret (ccenvmng.pbl) / 메뉴 m_card_info_cret · 양식 d_card_info_cret (CARD_INFO 표, 키 van_id·isu_id·card_ver)
 * 화면 틀: SysMasterCret.jsx (공용 기준표 등록) / API: /api/sys-master/card (VAN 명칭 드롭다운 = 응답 dddw.van_id, PB d_van_dddw_list)
 * 칸 한도 = CARD_INFO varchar 바이트 (sys.columns), 수수료 decimal(5,2). Memo 는 PB 에서 입력 칸이 아님. 세부내역 체크는 PB 에서 숨기는 칸이 없어 뺌
 */
import React from 'react';
import SysMasterCret from './SysMasterCret';

const CFG = {
  kind: 'card',
  dw: 'd_card_info_cret',
  keys: ['van_id', 'isu_id', 'card_ver'],
  edit: { van_id: { options: 'dddw' }, isu_id: { maxBytes: 10 }, card_ver: { maxBytes: 10 }, card_nm: { maxBytes: 50 }, sort_no: { num: true },
    card_acq_yn: { check: true }, live_yn: { check: true }, card_per: { num: true }, card_bs_yn: { maxBytes: 1 }, if_id: { maxBytes: 20 },
    card_sys_id: { maxBytes: 10 } },
  newRow: { live_yn: 'Y', card_acq_yn: 'Y' },
  hint: 'VAN사별 카드사(매입사) 목록입니다. 모든 본사가 같이 씁니다. VAN 명칭·매입사 ID·Ver·카드사명은 꼭 넣어야 합니다.',
};

const CardInfoCret = (props) => <SysMasterCret {...props} cfg={CFG} />;
export default CardInfoCret;
