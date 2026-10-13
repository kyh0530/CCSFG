/**
 * goodsSaveUtils.js – 상품 대량 저장/분배 공용 유틸
 *
 * 상품등록(외식형 GoodsCret) · 유통형(GoodsRetailCret)이 공유한다.
 * 두 화면 모두 백엔드 `/api/goods-cret/save`를 쓰므로 저장 절차도 여기로 모은다.
 *
 * ── 왜 나눠서 보내나 ──
 * 수천 건을 한 번에 보내면 두 가지 문제가 생겼다.
 *   1) 요청이 60초를 넘겨 게이트웨이가 먼저 끊음 → 화면엔 504, DB엔 저장됨
 *   2) 저장이 한 트랜잭션이라 상품 테이블에 잠금이 수만 개 쌓여
 *      테이블 전체가 잠기고 POS·다른 사용자가 수 분간 멈춤
 * 나눠 보내면 요청 하나가 몇 초로 짧아져 둘 다 사라지고, 진행 상황도 보여줄 수 있다.
 *
 * ── 나눠 보내면 중간에 실패했을 때 앞부분은 이미 저장되는데 괜찮은가 ──
 * 괜찮도록 만들었다. 저장을 **여러 번 눌러도 결과가 같게(멱등)** 처리한다.
 *   · 신규 상품 번호를 저장 전에 미리 확정해서 보낸다(reserveGdIds)
 *     → 재시도해도 같은 번호로 들어가므로 같은 상품이 두 번 등록되지 않는다
 *   · 백엔드는 '이미 있으면 수정, 없으면 등록'으로 처리한다
 * 그래서 실패하면 그대로 다시 저장하면 된다.
 *
 * addChg (변경 컬럼 추적) 는 태블릿(QR) 상품 관리(GoodsTabletCret)도 같이 쓴다.
 */

import { apiFetchRaw } from './fetchUtils';

/**
 * 변경된 컬럼 키 누적(중복 제거) → 행의 `_chg` 배열.
 * 저장 시 백엔드가 `_chg` 에 든 컬럼만 쓴다 (상품등록: 바뀐 컬럼만 UPDATE / 태블릿 상품 관리: 고친 칸만 저장).
 * 사용처: GoodsCret, GoodsRetailCret, GoodsTabletCret
 */
export const addChg = (prev, keys) => {
  const s = new Set(prev || []);
  keys.forEach(k => s.add(k));
  return [...s];
};

/** 한 요청에 담을 최대 상품 수 (매장 수가 많으면 아래에서 더 줄인다) */
export const GOODS_SAVE_CHUNK = 500;

/**
 * 대상 매장 수를 고려한 실제 청크 크기.
 * 분배는 상품 1건당 매장 수만큼 작업이 생기므로 매장이 많을수록 잘게 나눈다.
 */
export function goodsChunkSize(shopCount) {
  const n = Math.max(1, shopCount || 1);
  return Math.max(50, Math.min(GOODS_SAVE_CHUNK, Math.ceil(2000 / n)));
}

/**
 * 신규 상품 ID 사전 채번
 * @returns {Promise<string[]>} 채번된 gd_id 배열
 */
export async function reserveGdIds(fetcher, h_id, s_id, count, options = {}) {
  if (!count || count <= 0) return [];
  const d = await fetcher('/api/goods-cret/reserve-ids', null, {
    ...options,
    method: 'POST',
    body: JSON.stringify({ h_id, s_id, count }),
  });
  return d?.gd_ids || [];
}

/**
 * 상품 저장/분배 (사전 채번 + 청크 분할 전송)
 *
 * @param {Object}   p
 * @param {Function} p.fetcher        apiFetch 또는 apiFetchRaw (기본: apiFetchRaw)
 * @param {string}   p.h_id
 * @param {string}   p.s_id
 * @param {string[]} p.targetShopIds  저장/분배 대상 매장
 * @param {Object[]} p.rows           저장할 행 (goodsData의 원본 객체 참조)
 * @param {Function} [p.onProgress]   (완료건수, 전체건수) => void
 * @param {Function} [p.onIdsReserved] 채번 직후 호출 ([{_uid, gd_id}]) → 화면 상태 반영용
 * @param {Object}   [p.options]      fetch 옵션 (signal 등)
 * @returns {Promise<{saved:number, new_ids:Array}|null>} 취소 시 null
 */
export async function saveGoodsChunked({
  fetcher = apiFetchRaw, h_id, s_id, targetShopIds, rows,
  onProgress, onIdsReserved, options = {},
}) {
  const list = rows || [];
  if (list.length === 0) return { saved: 0, new_ids: [] };

  const newIds = [];

  // ── 1) 신규 행(상품ID 빈 값)의 번호를 저장 전에 확정 ──
  // 저장 도중에 번호를 매기면, 저장은 됐는데 응답을 못 받았을 때 다시 저장 시
  // 새 번호가 붙어 같은 상품이 두 번 등록된다. 먼저 확정해두면 재시도해도 안전하다.
  const needIds = list.filter(r => !(r.gd_id || '').toString().trim());
  if (needIds.length > 0) {
    const ids = await reserveGdIds(fetcher, h_id, s_id, needIds.length, options);
    if (!ids || ids.length < needIds.length) {
      throw new Error('신규 상품 ID를 받지 못했습니다. 다시 시도해 주세요.');
    }
    needIds.forEach((r, i) => {
      r.gd_id = ids[i];                              // 원본 행에 즉시 반영 (재시도 시 재사용)
      newIds.push({ _uid: r._uid, gd_id: ids[i] });
    });
    onIdsReserved?.(newIds.slice());
  }

  // ── 2) 청크로 나눠 전송 ──
  const size = goodsChunkSize((targetShopIds || []).length);
  let saved = 0;
  for (let i = 0; i < list.length; i += size) {
    const chunk = list.slice(i, i + size);
    onProgress?.(i, list.length);
    const result = await fetcher('/api/goods-cret/save', null, {
      ...options,
      method: 'POST',
      body: JSON.stringify({ target_shop_ids: targetShopIds, goods_rows: chunk }),
    });
    if (!result) return null;   // 사용자가 화면을 닫는 등 취소된 경우
    saved += result.saved || 0;
    (result.new_ids || []).forEach(x => {
      if (!newIds.some(n => n._uid === x._uid)) newIds.push(x);
    });
    onProgress?.(Math.min(i + chunk.length, list.length), list.length);
  }

  return { saved, new_ids: newIds };
}
