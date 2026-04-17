/**
 * 라벨 템플릿 컴포넌트 레지스트리.
 *
 * DB LABEL_TEMPLATE.component_name 값과 실제 React 컴포넌트를 매핑.
 * 신규 템플릿 추가 시 import + TEMPLATE_COMPONENTS 등록 한 줄이면 끝.
 */
import PriceTagSimple from './PriceTagSimple';

export const TEMPLATE_COMPONENTS = {
  PriceTagSimple,
};

export function getTemplateComponent(component_name) {
  return TEMPLATE_COMPONENTS[component_name] || null;
}
