/**
 * DynamicLayout – 사용자가 만든 라벨 디자인을 그려주는 컴포넌트
 *
 * LABEL_TEMPLATE.component_name = 'DynamicLayout' 인 템플릿이 쓴다.
 * 배치 정보는 extraData._layout 배열로 받는다 (템플릿 전체 공통 값이라
 * labelPrintUtils.printLabels 의 props 규약을 고치지 않아도 된다).
 *
 * Props:
 *   - data      : 상품 한 건 ({ gd_nm, gd_barcode, gd_uc, ... })
 *   - extraData : 공통 값 ({ mfr_date, exp_date, _layout: [...] })
 *   - width_mm  : 라벨 가로 (mm)
 *   - height_mm : 라벨 세로 (mm)
 */
import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { numFmt } from '../formatUtils';
import { USER_INPUT_FIELDS, isStaticText } from './labelFields';

/** yyyy-mm-dd 10자리만 잘라낸 표시값 */
const dateOnly = (v) => (v ? String(v).slice(0, 10) : '');

/** 좌표·크기를 mm 문자열로. 값이 비었거나 숫자가 아니면 기본값을 쓴다 */
const mm = (v, dflt) => {
  const n = Number(v);
  return `${(v === '' || v === null || v === undefined || !Number.isFinite(n)) ? dflt : n}mm`;
};

/** 숫자 속성 안전 읽기 */
const num = (v, dflt) => {
  const n = Number(v);
  return (v === '' || v === null || v === undefined || !Number.isFinite(n)) ? dflt : n;
};

/** 요소 하나가 보여줄 글자 만들기. 값이 없으면 빈 문자열 */
const resolveText = (el, data, extraData) => {
  if (isStaticText(el)) return String(el.text ?? '');

  const raw = USER_INPUT_FIELDS.has(el.field) ? extraData[el.field] : data[el.field];
  if (raw === null || raw === undefined || raw === '') return '';

  if (el.format === 'money') return numFmt(raw);
  if (el.format === 'date') return dateOnly(raw);
  return String(raw);
};

/* ── 바코드 요소 ── */
const BarcodeBox = ({ value, showValue }) => {
  const svgRef = useRef(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const clear = () => { while (svg.firstChild) svg.firstChild.remove(); };
    if (!value) { clear(); return; }
    try {
      // PriceTagSimple 과 같은 설정 — 40mm 라벨에서 스캐너가 읽히는 값
      JsBarcode(svg, value, {
        format: 'CODE128',
        width: 1.3,
        height: 30,
        displayValue: false,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch {
      // 바코드 규격에 맞지 않는 값이면 비워두고 나머지는 계속 그린다
      clear();
    }
  }, [value]);

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <svg ref={svgRef} style={{ width: '100%', flex: 1, minHeight: 0, display: 'block' }} />
      {showValue && (
        <div style={{ fontSize: '6pt', textAlign: 'center', lineHeight: 1.1 }}>{value}</div>
      )}
    </div>
  );
};

/* ── 요소 한 개 ── */
const LayoutElement = ({ el, data, extraData }) => {
  const text = resolveText(el, data, extraData);

  // 값이 비면 요소를 아예 그리지 않는다 ("원산지: " 만 남는 것 방지)
  if (!text) return null;

  const box = {
    position: 'absolute',
    left:   mm(el.x, 0),
    top:    mm(el.y, 0),
    width:  mm(el.w, 20),
    height: mm(el.h, 5),
    overflow: 'hidden',
    boxSizing: 'border-box',
  };

  if (el.render === 'barcode') {
    return (
      <div style={box}>
        <BarcodeBox value={text} showValue={el.bcText !== false} />
      </div>
    );
  }

  const lines = Math.max(1, num(el.lines, 1));
  const full = `${el.prefix || ''}${text}${el.suffix || ''}`;

  return (
    <div style={{
      ...box,
      fontSize: `${num(el.size, 8)}pt`,
      fontWeight: el.bold ? 700 : 400,
      textAlign: el.align || 'left',
      lineHeight: 1.15,
      display: '-webkit-box',
      WebkitLineClamp: lines,
      WebkitBoxOrient: 'vertical',
      wordBreak: 'break-word',
    }}>
      {full}
    </div>
  );
};

const DynamicLayout = ({ data = {}, extraData = {}, width_mm = 40, height_mm = 30 }) => {
  const layout = Array.isArray(extraData._layout) ? extraData._layout : [];

  return (
    <div style={{
      width:  `${width_mm}mm`,
      height: `${height_mm}mm`,
      position: 'relative',
      overflow: 'hidden',
      boxSizing: 'border-box',
      color: '#000',
      lineHeight: 1.15,
    }}>
      {layout.map((el, i) => (
        <LayoutElement key={i} el={el} data={data} extraData={extraData} />
      ))}
    </div>
  );
};

export default DynamicLayout;
