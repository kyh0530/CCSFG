/**
 * BiPriceEffect.jsx – 가격 바꾼 효과 (비즈니스 인사이트, 메뉴 m_bi_price_effect)  [CCSFG 2026-12-07 사용자 요청, PB 없음]
 *   고른 기간에 판매가를 바꾼 상품마다, 바꾸기 전 4주와 바꾼 뒤 4주의 하루 평균 판매 수량·매출을 견준다.
 *   API: GET /api/bi/price-effect (bi_price_router.py · bi_price_db.py) — 주인 계정만
 */
import React, { useEffect, useMemo, useState } from 'react';
import DataGrid from './DataGrid';
import DateRangePicker from './DateRangePicker';
import { useAbort } from './fetchUtils';
import { BiHead, BiKpis, BiPage, pctFmt } from './BiParts';

const MENU_ID = 'm_bi_price_effect';
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

const TIP = `[가격 바꾼 효과]
고른 기간에 **판매가를 바꾼 상품**(상품 변경 이력)마다
바꾸기 전 **4주**와 바꾼 날부터 **4주**의 하루 평균을 견줍니다.
· 매출 3% 넘게 늘면 {#4ade80}👍 매출 늘어남{/}, 3% 넘게 줄면 {#f87171}👎 매출 줄어듦{/}
· 바꾼 지 7일이 안 됐으면 ⏳ 아직 일러요
가격을 올렸는데 수량은 조금만 줄고 매출이 늘었다면 성공한 인상입니다.
{#fbbf24}같은 때 행사·날씨·계절이 겹치면 함께 영향을 줍니다.{/}`;

const BiPriceEffect = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({ h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL' });
  const [dates, setDates] = useState({ fromDate: ago(180), toDate: ago(1) });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState({ msg: '' });

  const doSearch = async () => {
    if (!filters.s_id) { setAlert({ msg: '브랜드를 선택하세요.' }); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bi/price-effect', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate });
      if (d) setData(d);
    } catch (e) {
      setAlert({ msg: `조회 오류: ${e.message}`, type: 'error' });
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { if (data) doSearch(); }, [filters.s_id, filters.shop_id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const onButton = (a) => { if (a === 'search') doSearch(); if (a === 'close') onClose?.(); };

  const cols = useMemo(() => [
    { key: 'verdict', label: '결과', width: 120 },
    { key: 'ch_dt', label: '바꾼 날', width: 96, align: 'center' },
    { key: 'gd_nm', label: '상품명', width: 180 },
    { key: 'gdmr_nm', label: '소분류', width: 100 },
    { key: 'bf_uc', label: '전 가격', width: 85, type: 'num', noSum: true },
    { key: 'af_uc', label: '바꾼 가격', width: 85, type: 'num', noSum: true },
    { key: 'uc_rate', label: '가격 변화(%)', width: 85, type: 'num', noSum: true, format: pctFmt },
    { key: 'bf_qty', label: '전 하루 수량', width: 85, type: 'num', noSum: true, format: (v) => (v === null || v === undefined ? '' : Number(v).toFixed(1)) },
    { key: 'af_qty', label: '뒤 하루 수량', width: 85, type: 'num', noSum: true, format: (v) => (v === null || v === undefined ? '' : Number(v).toFixed(1)) },
    { key: 'qty_rate', label: '수량 변화(%)', width: 85, type: 'num', noSum: true, format: pctFmt },
    { key: 'bf_amt', label: '전 하루 매출', width: 100, type: 'num' },
    { key: 'af_amt', label: '뒤 하루 매출', width: 100, type: 'num' },
    { key: 'amt_rate', label: '매출 변화(%)', width: 85, type: 'num', noSum: true, format: pctFmt },
    { key: 'after_days', label: '뒤 날 수', width: 65, type: 'num', noSum: true },
  ], []);

  const rows = data?.rows || [];
  const cnt = (k) => rows.filter((r) => (r.verdict || '').includes(k)).length;
  const kpis = data ? [
    { label: '가격 바꾼 횟수', value: `${rows.length}건`, sub: `${data.fm_dt} ~ ${data.to_dt}`, color: '#257de0' },
    { label: '👍 매출 늘어남', value: `${cnt('늘어남')}건`, color: '#00b894' },
    { label: '👎 매출 줄어듦', value: `${cnt('줄어듦')}건`, color: '#f47230' },
    { label: '➖ 비슷함 · ⏳ 아직', value: `${cnt('비슷함') + cnt('일러요')}건`, color: '#f2a600' },
  ] : [];

  return (
    <BiPage user={user} filters={filters} setFilters={setFilters} onButton={onButton} loading={loading} alert={alert} setAlert={setAlert}
      toolbar={<DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="가격 바꾼 기간" />}>
      <BiHead title="🏷️ 가격 바꾼 효과" en="Price Change Effect" tip={TIP} sub={data ? '하루 평균 · 전 4주 / 뒤 4주(어제까지)' : ''} />
      {data && <BiKpis items={kpis} />}
      <div style={{ flex: 1, minHeight: 320, background: '#fff' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1" columns={cols} data={rows} excelName={`가격바꾼효과_${dates.fromDate}_${dates.toDate}`}
          emptyMessage={data ? '이 기간에 판매가를 바꾼 상품이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
    </BiPage>
  );
};

export default BiPriceEffect;
