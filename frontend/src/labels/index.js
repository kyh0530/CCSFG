/**
 * 라벨 템플릿 컴포넌트 레지스트리.
 *
 * DB LABEL_TEMPLATE.component_name 값과 실제 React 컴포넌트를 매핑.
 * 신규 템플릿 추가 시 import + TEMPLATE_COMPONENTS 등록 한 줄이면 끝.
 *
 * DynamicLayout 은 사용자가 '라벨 디자인 만들기' 탭에서 만든 템플릿 전용.
 * 배치 정보를 extraData._layout 으로 받아 그린다.
 */
import PriceTagSimple from './PriceTagSimple';
import DynamicLayout from './DynamicLayout';

export const TEMPLATE_COMPONENTS = {
  PriceTagSimple,
  DynamicLayout,
};

export function getTemplateComponent(component_name) {
  return TEMPLATE_COMPONENTS[component_name] || null;
}
