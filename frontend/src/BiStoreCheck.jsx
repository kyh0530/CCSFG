/**
 * BiStoreCheck.jsx – 오늘 봐야 할 것(매장 체크) (비즈니스 인사이트, 메뉴 m_bi_store_check)  [CCSFG 2026-12-07 사용자 요청, PB 없음]
 *   대시보드 아래 카드(InsightCards)와 같은 판정을 고른 날짜로 — 카드 전부를 표로 보고 엑셀로 받는다.
 *   API: GET /api/insight/anomaly?base_dt= (insight_router.py · insight_db.py — 판정 기준은 insight_db 위 상수)
 */
import React, { useEffect, useMemo, useState } from 'react';
import DataGrid from './DataGrid';
import { SingleDatePicker } from './DateRangePicker';
import { useAbort } from './fetchUtils';
import { BiHead, BiPage } from './BiParts';

const MENU_ID = 'm_bi_store_check';
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

const KIND = {
  cancel: '🚨 취소 많음', return: '🚨 반품 많음', ccl_staff: '🚨 취소가 한 사람에게 몰림',
  sales_down: '⚠️ 매출 줄어듦', discount: '⚠️ 할인율 높음', sales_up: '📈 매출 늘어남', closed: 'ℹ️ 마감 자료 없음',
};
const LEVEL = [
  { key: 'bad', label: '🚨 바로 확인', color: '#dc2626' },
  { key: 'warn', label: '⚠️ 살펴보기', color: '#f2a600' },
  { key: 'good', label: '📈 좋은 소식', color: '#00b894' },
  { key: 'info', label: 'ℹ️ 참고', color: '#9ca3af' },
];

const TIP = `[오늘 봐야 할 것 — 매장 체크]
고른 날의 마감 자료를 매장마다 **같은 요일 앞 4주 평균**과 비교합니다. 대시보드 맨 아래 카드와 같은 기준입니다.
{#f87171}🚨{/} 취소·반품이 평소의 2배·20만원 넘음 / 취소(10만원 넘는 날)의 70% 이상이 결제 담당자 한 명
{#fbbf24}⚠️{/} 매출이 평소보다 40% 넘게 적음 · 할인율이 평소보다 5%p 넘게 높음
{#4ade80}📈{/} 매출이 평소보다 60% 넘게 많음
ℹ️ 평소 매출이 있는데 그날 마감 자료가 없음
자세히 보려면 [취소 분석]·[할인 분석]·[일 매출 현황]을 그 매장·날짜로 조회하세요.`;

const BiStoreCheck = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({ h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL' });
  const [baseDt, setBaseDt] = useState(ago(1));
  const [data, setData] = useState(null);
  const [pick, setPick] = useState('');
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState({ msg: '' });

  const doSearch = async () => {
    if (!filters.h_id) { setAlert({ msg: '본사를 선택하세요.' }); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/insight/anomaly', { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', base_dt: baseDt });
      if (d) { setData(d); setPick(''); }
    } catch (e) {
      setAlert({ msg: `조회 오류: ${e.message}`, type: 'error' });
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { if (data) doSearch(); }, [filters.s_id, filters.shop_id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const onButton = (a) => { if (a === 'search') doSearch(); if (a === 'close') onClose?.(); };

  const cols = useMemo(() => [
    { key: 'kind_nm', label: '종류', width: 190 },
    { key: 'shop_nm', label: '매장', width: 130 },
    { key: 'title', label: '내용', width: 380 },
    { key: 'value', label: '그날 금액', width: 110, type: 'num', noSum: true },
    { key: 'usual_nm', label: '비교 기준', width: 95 },
    { key: 'usual', label: '비교 금액', width: 110, type: 'num', noSum: true },
  ], []);

  const all = useMemo(() => (data?.cards || []).map((c) => ({
    ...c, kind_nm: KIND[c.kind] || c.kind, usual_nm: c.usual_label || '평소(4주 평균)', value: c.kind === 'closed' ? null : c.value,
  })), [data]);
  const rows = all.filter((r) => !pick || r.level === pick);

  return (
    <BiPage user={user} filters={filters} setFilters={setFilters} onButton={onButton} loading={loading} alert={alert} setAlert={setAlert}
      toolbar={<div className="toolbar-date"><span>기준일</span><SingleDatePicker value={baseDt} onChange={setBaseDt} /></div>}>
      <BiHead title="🔔 오늘 봐야 할 것 (매장 체크)" en="Store Check" tip={TIP}
        sub={data ? `${data.base_dt} 마감 · 비교 ${data.compare_days?.join(', ')} · ${data.shop_cnt}개 매장 · 카드를 누르면 그 수준만` : ''} />
      {data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 8 }}>
          {LEVEL.map((l) => (
            <button type="button" key={l.key} onClick={() => setPick(pick === l.key ? '' : l.key)} title="눌러서 표를 이 수준만 보기 (다시 누르면 전체)"
              style={{ textAlign: 'left', cursor: 'pointer', border: pick === l.key ? `2px solid ${l.color}` : '1px solid rgba(0,0,0,.04)', borderRadius: 12,
                background: '#fff', padding: '11px 12px', boxShadow: '0 1px 3px rgba(0,0,0,.05)', position: 'relative' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '12px 12px 0 0', background: l.color }} />
              <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>{l.label}</div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{all.filter((r) => r.level === l.key).length}건</div>
            </button>
          ))}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 320, background: '#fff' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1" columns={cols} data={rows} excelName={`매장체크_${baseDt}`}
          emptyMessage={data ? '✅ 이날은 평소와 크게 다른 매장이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
    </BiPage>
  );
};

export default BiStoreCheck;
