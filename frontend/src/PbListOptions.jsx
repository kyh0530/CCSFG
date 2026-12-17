/**
 * PbListOptions – PB 등록 화면 공통 체크 [전체조회]·[세부내역] (PB w_ihr_* 의 cbx_live · cbx_visible)  [CCSFG 2026-11-18]
 *
 *  - 전체조회(cbx_live, PB 처음 켜짐): 켜면 사용 안 하는 줄까지, 끄면 사용 중(live_yn <> 'N')만
 *  - 세부내역(cbx_visible, PB 처음 꺼짐): 끄면 PB 가 숨기는 칸(If Id·Memo·Info·등록/수정 ID·일시)을 숨김
 *  PageToolbar children 안에 둔다 (toolbar-radio-group 모양).
 *
 * 사용: <PbListOptions liveAll={liveAll} onLiveAll={setLiveAll} detail={detail} onDetail={setDetail} />
 *       columns = hideDetail(COLUMNS, detail)            // 세부내역 꺼지면 DETAIL_KEYS 칸 빼기
 *       rows    = filterLive(rows, liveAll)               // 전체조회 꺼지면 사용 중만
 * 사용 화면: ExpensePbCret(입출금 계정·분류 등록) · VoucherCret(상품권 등록) · CustomerMinorCret(고객 분류 등록) · SuserMinorCret(직원 분류 등록) · ShopCret(매장 등록)
 */
import React from 'react';

/** PB cbx_visible 이 숨기는 칸 (화면마다 key 이름이 다르면 keys 로 넘긴다) */
export const DETAIL_KEYS = ['if_id', 'memo', 'info', 'cret_usrid', 'cret_dt', 'mod_usrid', 'mod_dt'];

export const hideDetail = (cols, detail, keys = DETAIL_KEYS) => (detail ? cols : cols.filter((c) => !keys.includes(c.key)));

export const filterLive = (rows, liveAll, field = 'live_yn') => (liveAll ? rows : (rows || []).filter((r) => r._isNew || r[field] !== 'N'));

const PbListOptions = ({ liveAll, onLiveAll, detail, onDetail }) => (
  <div className="toolbar-radio-group">
    {onLiveAll && (
      <label><input type="checkbox" checked={!!liveAll} onChange={(e) => onLiveAll(e.target.checked)} /><span>전체조회</span></label>
    )}
    {onDetail && (
      <label><input type="checkbox" checked={!!detail} onChange={(e) => onDetail(e.target.checked)} /><span>세부내역</span></label>
    )}
  </div>
);

export default PbListOptions;
