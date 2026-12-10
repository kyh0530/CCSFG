/**
 * BiGoalForecast.jsx – 이달 목표 달성 예상 (비즈니스 인사이트, 메뉴 m_bi_goal_forecast)  [CCSFG 2026-12-07 사용자 요청, PB 없음]
 *   이달 목표([영업 목표 분석]의 목표매출)와 어제까지 실적, 남은 날을 요일별 최근 4주 평균으로 채운 월말 예상을 매장마다 보여 준다.
 *   목표가 없는 매장도 지난달 실적·지난달 대비로 볼 수 있다.
 *   API: GET /api/bi/goal (bi_goal_router.py · bi_goal_db.py) — 주인 계정만
 */
import React, { useEffect, useMemo, useState } from 'react';
import DataGrid from './DataGrid';
import MonthPicker from './MonthPicker';
import { useAbort } from './fetchUtils';
import { fmtMan } from './formatUtils';
import { BiHead, BiKpis, BiPage, pctFmt } from './BiParts';

const MENU_ID = 'm_bi_goal_forecast';
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

const TIP = `[이달 목표 달성 예상]
**월말 예상** = 어제까지 실적 + 남은 날(오늘~말일)마다 그 요일의 최근 4주 평균 매출
예: 남은 날에 토요일이 4번이면 최근 4주 토요일 평균 × 4 를 더합니다. 쉬던 요일은 0으로 봅니다.
**목표** = [영업 목표 분석]에 등록한 목표매출. 없으면 달성률이 비어 있습니다.
**남은 날 하루 필요** = (목표 − 실적) ÷ 남은 날 수
매출 = 할인을 뺀 매출(마감 자료).`;

const BiGoalForecast = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({ h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL' });
  const [ym, setYm] = useState(thisMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState({ msg: '' });

  const doSearch = async () => {
    if (!filters.s_id) { setAlert({ msg: '브랜드를 선택하세요.' }); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bi/goal', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', ym });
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
    { key: 'shop_nm', label: '매장', width: 130 },
    { key: 'target', label: '목표', width: 110, type: 'num' },
    { key: 'actual', label: '실적(어제까지)', width: 115, type: 'num' },
    { key: 'act_rate', label: '지금 달성률(%)', width: 100, type: 'num', format: pctFmt, footerValue: (t) => (t.target ? pctFmt(t.actual / t.target * 100) : '') },
    { key: 'forecast', label: '월말 예상', width: 115, type: 'num' },
    { key: 'fc_rate', label: '예상 달성률(%)', width: 100, type: 'num', format: pctFmt, footerValue: (t) => (t.target ? pctFmt(t.forecast / t.target * 100) : '') },
    { key: 'gap', label: '예상 − 목표', width: 110, type: 'num' },
    { key: 'need_day', label: '남은 날 하루 필요', width: 115, type: 'num' },
    { key: 'usual_day', label: '요즘 하루 평균', width: 110, type: 'num', sum: true },
    { key: 'prev', label: '지난달 실적', width: 115, type: 'num' },
    { key: 'vs_prev', label: '지난달 대비 예상(%)', width: 120, type: 'num', format: pctFmt, footerValue: (t) => (t.prev ? pctFmt(t.forecast / t.prev * 100) : '') },
  ], []);

  const t = data?.total || {};
  const kpis = data ? [
    { label: '목표', value: t.target ? fmtMan(t.target) : '없음', sub: data.no_target ? `목표 없는 매장 ${data.no_target}곳` : '모든 매장 목표 있음', color: '#257de0' },
    { label: '실적 (어제까지)', value: fmtMan(t.actual), sub: t.act_rate !== null && t.act_rate !== undefined ? `달성 ${pctFmt(t.act_rate)}%` : `${data.ym} 1일 ~ ${data.act_to || '-'}`, color: '#00b894' },
    { label: '월말 예상', value: fmtMan(t.forecast), sub: t.fc_rate !== null && t.fc_rate !== undefined ? `목표의 ${pctFmt(t.fc_rate)}%` : `남은 날 ${data.days_left}일`, color: '#f47230' },
    { label: `지난달(${data.prev_ym}) 대비`, value: t.vs_prev ? `${pctFmt(t.vs_prev)}%` : '-', sub: `지난달 ${fmtMan(t.prev)}`, color: '#f2a600' },
  ] : [];

  return (
    <BiPage user={user} filters={filters} setFilters={setFilters} onButton={onButton} loading={loading} alert={alert} setAlert={setAlert}
      toolbar={<MonthPicker value={ym} onChange={setYm} label="연월" />}>
      <BiHead title="🎯 이달 목표 달성 예상" en="Monthly Goal Forecast" tip={TIP}
        sub={data ? `요일 평균 기간 ${data.hist_fm} ~ ${data.hist_to} · 남은 날 ${data.days_left}일 / ${data.days_total}일` : ''} />
      {data && <BiKpis items={kpis} />}
      <div style={{ flex: 1, minHeight: 320, background: '#fff' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1" columns={cols} data={data?.rows || []}
          excelName={`이달목표달성예상_${ym}`}
          emptyMessage={data ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
      {data && (
        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 6 }}>
          목표는 [영업 목표 분석] › 목표 등록에서 넣습니다. 금액 단위: 원 · 위 카드는 만원.
          {' '}예상 달성률이 100% 이상이면 목표를 넘길 것으로 봅니다.
        </div>
      )}
    </BiPage>
  );
};

export default BiGoalForecast;
