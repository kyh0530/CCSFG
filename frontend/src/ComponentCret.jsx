/**
 * ComponentCret – 화면 디자인 관리 (환경관리 > 화면 디자인 관리)  [CCSFG 2026-11-05]
 * PB 원본: w_component_cret (ccComponent.pbl) / 메뉴 m_component_cret — POS 주문 화면 그림에서 영역(메뉴 그룹 버튼·기능 버튼)을 두 번 눌러
 *   그 POS 의 버튼(COMPONENT: pos_id·cpt_id)을 고치는 화면.
 * PB SQL 은 본사·매장 조건 없이 COMPONENT 를 읽는데, 센터 DB 에는 COMPONENT 표가 없다(POS 로컬 DB 용 화면 — 2026-11-05 sys.tables 확인).
 * → 같은 일을 하는 웹 '매장 POS 설정 › 화면 버튼'(ShopCfgCret 의 COMPONENT 그룹, CubeStation 화면 디자인 · 인증 DB)을 그 그룹으로 연다.
 */
import React from 'react';
import ShopCfgCret from './ShopCfgCret';

const ComponentCret = (props) => <ShopCfgCret {...props} initialGroup="COMPONENT" />;
export default ComponentCret;
