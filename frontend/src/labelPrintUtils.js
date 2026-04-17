/**
 * labelPrintUtils.js – 라벨 인쇄 공통 유틸
 *
 * 설계 (기획서 §1-3, §8):
 *   - window.print() + 숨겨진 iframe + CSS @page 방식
 *   - 사용자의 Windows 프린터 드라이버 그대로 사용
 *   - 브라우저 인쇄 다이얼로그 1회 노출 (결정된 UX)
 *
 * 사용 예:
 *   import { printLabels } from './labelPrintUtils';
 *   import PriceTagSimple from './labels/PriceTagSimple';
 *
 *   printLabels({
 *     Component: PriceTagSimple,
 *     rows: [{ gd_id, gd_nm, gd_barcode, gd_uc, ... }, ...],
 *     copies: 1,
 *     width_mm: 40,
 *     height_mm: 30,
 *     extraData: { mfr_date: '2026-04-17', exp_date: '2026-05-17', shop_name: '강남점' },
 *   });
 */
import { createRoot } from 'react-dom/client';
import React from 'react';

/* ── 이미지/SVG 로드 완료 대기 ── */
function waitForAssets(container, timeoutMs = 5000) {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();

  return Promise.race([
    Promise.all(
      imgs.map(img => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
        return new Promise(resolve => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      })
    ),
    new Promise(resolve => setTimeout(resolve, timeoutMs)),
  ]);
}

/**
 * 라벨 인쇄 실행.
 *
 * @param {Object}    opts
 * @param {React.ComponentType} opts.Component  – 템플릿 컴포넌트 (data/extraData/width_mm/height_mm props)
 * @param {Array<Object>}       opts.rows       – 상품 행 배열
 * @param {number}              opts.copies     – 행당 반복 부수 (기본 1)
 * @param {number}              opts.width_mm   – 라벨 폭(mm)
 * @param {number}              opts.height_mm  – 라벨 높이(mm)
 * @param {Object}              [opts.extraData] – 제조일/유통기한 등 공통 부가 데이터
 * @returns {Promise<void>} 인쇄 다이얼로그 호출 후 resolve
 */
export async function printLabels({
  Component,
  rows,
  copies = 1,
  width_mm,
  height_mm,
  extraData = {},
}) {
  if (!Component) throw new Error('템플릿 컴포넌트가 없습니다.');
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('인쇄할 상품이 없습니다.');
  if (!width_mm || !height_mm) throw new Error('라벨 크기가 지정되지 않았습니다.');

  const safeCopies = Math.max(1, Math.floor(Number(copies) || 1));

  // ── 1. 숨겨진 iframe 생성 ──
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  Object.assign(iframe.style, {
    position: 'fixed',
    right: '-9999px',
    bottom: '-9999px',
    width: '0',
    height: '0',
    border: '0',
  });
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow.document;

  // ── 2. @page + 라벨 공통 스타일 주입 ──
  doc.open();
  doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8">
<style>
  @page { size: ${width_mm}mm ${height_mm}mm; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { font-family: 'Pretendard','Malgun Gothic','Apple SD Gothic Neo',sans-serif; }
  .label-page {
    width: ${width_mm}mm;
    height: ${height_mm}mm;
    overflow: hidden;
    box-sizing: border-box;
    page-break-after: always;
    break-after: page;
  }
  .label-page:last-child {
    page-break-after: auto;
    break-after: auto;
  }
</style>
</head><body><div id="label-root"></div></body></html>`);
  doc.close();

  const root = doc.getElementById('label-root');

  // ── 3. 각 row × copies 만큼 .label-page 컨테이너 생성 후 React 렌더 ──
  const wrappers = [];
  rows.forEach((row) => {
    for (let i = 0; i < safeCopies; i += 1) {
      const wrap = doc.createElement('div');
      wrap.className = 'label-page';
      root.appendChild(wrap);
      wrappers.push({ wrap, row });
    }
  });

  const reactRoots = wrappers.map(({ wrap, row }) => {
    const r = createRoot(wrap);
    r.render(
      React.createElement(Component, {
        data: row,
        extraData,
        width_mm,
        height_mm,
      })
    );
    return r;
  });

  try {
    // 브라우저가 JSBarcode 등 SVG 생성과 이미지 로드를 완료할 시간 확보
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await waitForAssets(root);
    // 약간의 여유 – 폰트/레이아웃 안정화
    await new Promise(resolve => setTimeout(resolve, 100));

    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  } finally {
    // 인쇄 다이얼로그가 모달이라 print() 이후에 실행됨. 정리는 다음 틱.
    setTimeout(() => {
      reactRoots.forEach(r => { try { r.unmount(); } catch { /* noop */ } });
      try { document.body.removeChild(iframe); } catch { /* noop */ }
    }, 500);
  }
}
