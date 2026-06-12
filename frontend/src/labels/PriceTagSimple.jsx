/**
 * PriceTagSimple – 가격표 심플 (기본 크기 40×30mm)
 *
 * 노출 필드:
 *   필수: 상품명, 바코드(SVG), 판매가
 *   선택: 원산지, 매장명, 제조일/유통기한
 *
 * Props:
 *   - data      : goods row ({ gd_nm, gd_barcode, gd_uc, gd_origin_nm, shop_nm, ... })
 *   - extraData : 공통 부가 데이터 ({ mfr_date, exp_date, shop_name })
 *   - width_mm  : 라벨 폭 (mm)
 *   - height_mm : 라벨 높이 (mm)
 */
import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { numFmt } from '../formatUtils';

/** yyyy-mm-dd 10자리만 잘라낸 표시값 */
const dateOnly = (v) => {
  if (!v) return '';
  return String(v).slice(0, 10);
};

const PriceTagSimple = ({ data = {}, extraData = {}, width_mm = 40, height_mm = 30 }) => {
  const barcodeRef = useRef(null);

  const barcode = (data.gd_barcode || '').toString().trim();
  const price = data.gd_uc;
  const priceText = (price === null || price === undefined || price === '')
    ? '' : `${numFmt(price)}원`;

  const gdNmSize = Number(extraData.gd_nm_size) || 9;
  const gdUcSize = Number(extraData.gd_uc_size) || 13;

  const shopName = extraData.shop_name || data.shop_nm || '';
  const origin = data.gd_origin_nm || '';
  const mfrDate = dateOnly(extraData.mfr_date);
  const expDate = dateOnly(extraData.exp_date);

  useEffect(() => {
    if (!barcodeRef.current) return;
    if (!barcode) {
      // 바코드 없으면 SVG 비움 (공백 처리 결정사항)
      while (barcodeRef.current.firstChild) barcodeRef.current.firstChild.remove();
      return;
    }
    try {
      // 40mm 라벨 기준: width 1.3, height 30 정도가 적정 (스캐너 인식 가능)
      JsBarcode(barcodeRef.current, barcode, {
        format: 'CODE128',
        width: 1.3,
        height: 30,
        displayValue: false,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch {
      // 바코드 값이 포맷과 맞지 않으면 비움 (렌더는 계속 진행)
      while (barcodeRef.current.firstChild) barcodeRef.current.firstChild.remove();
    }
  }, [barcode]);

  // 날짜 영역 표시 여부 (둘 다 없으면 숨김)
  const showDates = !!(mfrDate || expDate);

  return (
    <div style={{
      width: `${width_mm}mm`,
      height: `${height_mm}mm`,
      padding: '1mm 1.5mm',
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      color: '#000',
      lineHeight: 1.15,
    }}>
      {/* 상단: 매장명 */}
      {shopName && (
        <div style={{ fontSize: '6pt', color: '#444', textAlign: 'right' }}>{shopName}</div>
      )}

      {/* 상품명 (최대 2줄, 초과 시 ...) */}
      <div style={{
        fontSize: `${gdNmSize}pt`,
        fontWeight: 700,
        textAlign: 'center',
        overflow: 'hidden',
        display: '-webkit-box',
        WebkitLineClamp: 2,
        WebkitBoxOrient: 'vertical',
        lineHeight: 1.15,
        wordBreak: 'break-word',
      }}>
        {data.gd_nm || ''}
      </div>

      {/* 바코드 */}
      <div style={{ textAlign: 'center' }}>
        <svg ref={barcodeRef} style={{ width: '100%', height: '8mm', display: 'block' }} />
        {barcode && (
          <div style={{ fontSize: '6pt', textAlign: 'center', marginTop: '0.2mm' }}>{barcode}</div>
        )}
      </div>

      {/* 가격 */}
      <div style={{
        fontSize: `${gdUcSize}pt`,
        fontWeight: 800,
        textAlign: 'center',
        letterSpacing: '-0.3pt',
      }}>
        {priceText}
      </div>

      {/* 하단: 원산지 + 날짜 */}
      <div style={{
        fontSize: '6pt',
        color: '#222',
        display: 'flex',
        justifyContent: 'space-between',
        gap: '1mm',
      }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {origin ? `원산지: ${origin}` : ''}
        </span>
        <span style={{ whiteSpace: 'nowrap' }}>
          {showDates ? (
            <>
              {mfrDate && <>제조 {mfrDate}</>}
              {mfrDate && expDate && ' / '}
              {expDate && <>유통 {expDate}</>}
            </>
          ) : ''}
        </span>
      </div>
    </div>
  );
};

export default PriceTagSimple;
