/**
 * BiStaffHour.jsx – 시간대 인력 점검 (비즈니스 인사이트, 메뉴 m_bi_staff_hour)  [CCSFG 2026-12-07 사용자 요청, PB 없음]
 *   한 매장의 시간대별 하루 평균 매출과 근태(출근·퇴근 기록)로 센 평균 인원을 평일·주말로 나눠, 1명당 매출이 낮거나 높은 시간을 표시.
 *   API: GET /api/bi/staff-hour (bi_staff_router.py · bi_staff_db.py) — 주인 계정만, 매장 필수, 최대 62일
 *   그림: 1명당 매출 막대 하나(단일 계열 — 축 하나), 값은 표에도 있음
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import DataGrid from './DataGrid';
import DateRangePicker from './DateRangePicker';
import { useAbort } from './fetchUtils';
import { fmtMan, numFmt } from './formatUtils';
import { BiHead, BiKpis, BiPage } from './BiParts';

const MENU_ID = 'm_bi_staff_hour';
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const one = (v) => (v === null || v === undefined ? '' : Number(v).toFixed(1));

const TIP = `[시간대 인력 점검]
한 매장의 시간마다 **하루 평균 매출**과 **일한 사람 수**(근태 출근·퇴근 기록)를 견줍니다.
· 한 시간 안에 30분 넘게 있었으면 그 시간 1명
· **1명당 매출** = 평균 매출 ÷ 평균 인원
· 기간 전체 1명당 매출의 60% 아래면 {#f87171}🔻 사람 대비 매출 적음{/} (인원을 줄여도 되는 시간 후보)
· 150% 위면 {#fbbf24}🔺 사람 대비 매출 많음{/} (바쁜 시간 — 인원 보강 후보)
· 매출은 있는데 근태 기록이 없으면 ❔ — [출퇴근] 기록을 쓰는 매장에서만 의미가 있습니다.`;

const KINDS = [{ key: 'weekday', label: '평일 (월~금)' }, { key: 'weekend', label: '주말 (토·일)' }];

const BiStaffHour = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({ h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL' });
  const [dates, setDates] = useState({ fromDate: ago(28), toDate: ago(1) });
  const [kind, setKind] = useState('weekday');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState({ msg: '' });

  const doSearch = async () => {
    if (!filters.s_id) { setAlert({ msg: '브랜드를 선택하세요.' }); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { setAlert({ msg: '매장을 선택하세요. (한 매장씩 봅니다)' }); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bi/staff-hour', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, fm_dt: dates.fromDate, to_dt: dates.toDate });
      if (d) setData(d);
    } catch (e) {
      setAlert({ msg: `조회 오류: ${e.message}`, type: 'error' });
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { if (data && filters.shop_id && filters.shop_id !== 'ALL') doSearch(); }, [filters.s_id, filters.shop_id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const onButton = (a) => { if (a === 'search') doSearch(); if (a === 'close') onClose?.(); };

  const cols = useMemo(() => [
    { key: 'hour_nm', label: '시간', width: 60, align: 'center' },
    { key: 'amt', label: '하루 평균 매출', width: 120, type: 'num' },
    { key: 'ord_cnt', label: '하루 평균 주문', width: 100, type: 'num', format: one },
    { key: 'staff', label: '평균 인원', width: 80, type: 'num', noSum: true, format: one },
    { key: 'per_staff', label: '1명당 매출', width: 110, type: 'num', noSum: true },
    { key: 'flag', label: '점검', width: 170 },
  ], []);

  const cur = data?.[kind];
  const rows = cur?.rows || [];
  const noWork = data && !data.work_rows;
  const kpis = cur ? [
    { label: '본 날 수', value: `${cur.days}일`, sub: `${data.fm_dt} ~ ${data.to_dt}`, color: '#257de0' },
    { label: '근태 기록 직원', value: `${data.people}명`, sub: noWork ? '출퇴근 기록 없음' : '출근·퇴근 모두 있는 기록', color: noWork ? '#f47230' : '#00b894' },
    { label: '하루 평균 매출', value: fmtMan(rows.reduce((a, r) => a + r.amt, 0)), color: '#f2a600' },
    { label: '1명당 매출(전체)', value: cur.avg_per_staff ? `${numFmt(cur.avg_per_staff)}원` : '-', sub: '한 시간 기준', color: '#257de0' },
  ] : [];

  return (
    <BiPage user={user} filters={filters} setFilters={setFilters} onButton={onButton} loading={loading} alert={alert} setAlert={setAlert}
      toolbar={(
        <>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
          <div className="toolbar-radio-group">
            {KINDS.map((k) => (
              <label key={k.key}><input type="radio" name="bi_staff_kind" checked={kind === k.key} onChange={() => setKind(k.key)} /><span>{k.label}</span></label>
            ))}
          </div>
        </>
      )}>
      <BiHead title="👥 시간대 인력 점검" en="Staffing by Hour" tip={TIP} sub={cur ? KINDS.find((k) => k.key === kind).label : ''} />
      {noWork && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 8, padding: '8px 12px', fontSize: 12, marginBottom: 8 }}>
          이 매장은 고른 기간에 출근·퇴근 기록이 없어 인원을 셀 수 없습니다. 시간대 매출만 보입니다.
        </div>
      )}
      {cur && <BiKpis items={kpis} />}
      {cur && !noWork && rows.some((r) => r.per_staff) && (
        <div style={{ background: '#fff', borderRadius: 12, padding: '8px 8px 0', marginBottom: 8, height: 220 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', margin: '0 0 2px 6px' }}>1명당 매출 (시간마다)</div>
          <ResponsiveContainer width="100%" height="88%">
            <BarChart data={rows} margin={{ top: 8, right: 16, bottom: 4, left: 8 }}>
              <CartesianGrid stroke="#eef0f3" vertical={false} />
              <XAxis dataKey="hour_nm" tick={{ fontSize: 11, fill: '#6b7280' }} stroke="#d1d5db" />
              <YAxis tickFormatter={(v) => fmtMan(v)} tick={{ fontSize: 11, fill: '#6b7280' }} stroke="#d1d5db" width={60} />
              <Tooltip formatter={(v) => [`${numFmt(v)}원`, '1명당 매출']} />
              <ReferenceLine y={cur.avg_per_staff} stroke="#9ca3af" strokeDasharray="4 3" label={{ value: '전체 평균', fontSize: 10, fill: '#6b7280', position: 'right' }} />
              <Bar dataKey="per_staff" fill="#257de0" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 300, background: '#fff' }}>
        <DataGrid menuId={MENU_ID} gridId={`dw_${kind}`} columns={cols} data={rows} excelName={`시간대인력점검_${kind === 'weekday' ? '평일' : '주말'}_${dates.fromDate}_${dates.toDate}`}
          emptyMessage={data ? '조회 결과가 없습니다.' : '매장을 고르고 조회 버튼을 눌러 주세요.'} />
      </div>
    </BiPage>
  );
};

export default BiStaffHour;
