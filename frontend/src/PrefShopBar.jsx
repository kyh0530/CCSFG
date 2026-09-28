import React from 'react';
import PageToolbar from './PageToolbar';

/**
 * PrefShopBar – 대시보드 상단 "기본 매장" 선택 바 (대리점·admin 계정 전용)
 *
 * 여기서 고른 브랜드·지사·매장이 Mdi.jsx 에서 user(h_id/s_id/b_id/shop_id)에 덮어써져
 * 이후 새로 여는 화면의 상단 선택값으로 자동 적용된다. (저장: prefShop.js)
 * 브랜드·지사·매장 목록 조회와 계정별 잠금 규칙은 PageToolbar 를 그대로 재사용한다.
 *
 * Props:
 *   - user:      원본 로그인 사용자 정보
 *   - pref:      현재 기본 매장 { h_id, s_id, b_id, shop_id } 또는 null(미설정)
 *   - active:    기본 매장이 실제로 화면에 적용되는 상태인지 (브랜드까지 골랐는지)
 *   - onChange:  (filters) => void  브랜드·지사·매장 변경
 *   - onClear:   () => void          선택 해제
 *   - rightSlot: 우측 끝에 배치할 요소 (CC 마스터 전용 버튼 등)
 */
const PrefShopBar = ({ user = {}, pref, active, onChange, onClear, rightSlot }) => {
  // 아직 고르지 않았으면 로그인 계정의 기본값을 보여준다 (화면들의 초기값과 동일)
  const filters = pref || {
    h_id: user.h_id || '',
    s_id: user.s_id || '',
    b_id: user.b_id || '',
    shop_id: user.shop_id || 'ALL',
  };

  return (
    <div className="pref-shop-bar">
      <div className="pref-shop-main">
        <span className="pref-shop-title">🏪 기본 매장</span>
        <PageToolbar user={user} filters={filters} onFilterChange={onChange} hideButtons />
        <button type="button" className="pref-shop-clear" onClick={onClear} disabled={!pref}>
          선택 해제
        </button>
        {rightSlot && <div className="pref-shop-right">{rightSlot}</div>}
      </div>
      <div className={`pref-shop-help${active ? '' : ' empty'}`}>
        {active
          ? '✔ 여기서 고른 브랜드·매장이 새로 여는 화면에 자동으로 선택됩니다.'
          : '브랜드·매장을 골라 두면 새로 여는 화면마다 자동으로 선택됩니다.'}
      </div>
    </div>
  );
};

export default PrefShopBar;
