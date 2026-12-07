/**
 * BiNewGoods.jsx – 신메뉴 성적 (비즈니스 인사이트, 메뉴 m_bi_new_goods)  [CCSFG 2026-12-07 사용자 요청, PB 없음]
 *   고른 기간에 등록한 상품의 첫 판매부터 1~8주 판매 수량과, 최근 하루 판매를 같은 소분류 기존 상품과 견준 성적.
 *   API: GET /api/bi/new-goods (bi_newgd_router.py · bi_newgd_db.py) — 주인 계정만, 서버 10분 기억
 */
import React, { useEffect, useMemo, useState } from 'react';
import DataGrid from './DataGrid';
import DateRangePicker from './DateRangePicker';
import { useAbort } from './fetchUtils';
import { fmtMan } from './formatUtils';
import { BiHead, BiPage } from './BiParts';

const MENU_ID = 'm_bi_new_goods';
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const one = (v) => (v === null || v === undefined ? '' : Number(v).toFixed(1));

const TIP = `[신메뉴 성적]
고른 기간에 **등록한 상품**이 첫 판매 뒤 얼마나 팔리는지 봅니다.
· **1주~8주** = 첫 판매일부터 7일씩 묶은 판매 수량
· **최근 하루** = 최근 14일(첫 판매가 그보다 늦으면 첫 판매 뒤) 하루 평균 수량
· **소분류 평균** = 같은 소분류 기존 상품이 최근 28일 하루에 팔린 수량(팔린 상품 평균)
[판정]
{#4ade80}⭐ 자리 잡음{/} 소분류 평균 이상 · 🙂 보통 50% 이상 · {#f87171}💤 부진{/} 그 아래
📉 꺾임 = 4주 넘게 팔았고 최근 2주가 처음 2주의 60% 아래
⏳ 아직 일러요 = 판매 7일 미만
{#fbbf24}상품이 많으면 조회에 10~20초 걸립니다(같은 조건은 10분 동안 바로 나옴).{/}`;

const BiNewGoods = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({ h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL' });
  const [dates, setDates] = useState({ fromDate: ago(90), toDate: ago(1) });
  const [data, setData] = useState(null);
  const [pick, setPick] = useState('');
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState({ msg: '' });

  const doSearch = async () => {
    if (!filters.s_id) { setAlert({ msg: '브랜드를 선택하세요.' }); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bi/new-goods', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate });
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
    { key: 'verdict', label: '성적', width: 130 },
    { key: 'gd_nm', label: '상품명', width: 170 },
    { key: 'gdmr_nm', label: '소분류', width: 100 },
    { key: 'cret_dt', label: '등록일', width: 96, align: 'center' },
    { key: 'first_dt', label: '첫 판매', width: 96, align: 'center' },
    { key: 'gd_uc', label: '판매가', width: 80, type: 'num', noSum: true },
    { key: 'qty', label: '판매 수량', width: 85, type: 'num' },
    { key: 'amt', label: '매출 금액', width: 110, type: 'num' },
    { key: 'recent', label: '최근 하루', width: 75, type: 'num', noSum: true, format: one },
    { key: 'bench', label: '소분류 평균', width: 80, type: 'num', noSum: true, format: one },
    { key: 'ratio', label: '평균 대비(%)', width: 85, type: 'num', noSum: true },
    ...Array.from({ length: data?.weeks || 8 }, (_, i) => ({ key: `w${i + 1}`, label: `${i + 1}주`, width: 60, type: 'num' })),
  ], [data?.weeks]);

  const sm = data?.summary || {};
  const groups = ['⭐ 자리 잡음', '🙂 보통', '💤 부진', '⏳ 아직 일러요', '판매 없음'];
  const colors = ['#00b894', '#257de0', '#f47230', '#f2a600', '#9ca3af'];
  const rows = (data?.rows || []).filter((r) => !pick || r.verdict.startsWith(pick));

  return (
    <BiPage user={user} filters={filters} setFilters={setFilters} onButton={onButton} loading={loading} alert={alert} setAlert={setAlert}
      toolbar={<DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="상품 등록 기간" />}>
      <BiHead title="🆕 신메뉴 성적" en="New Menu Performance" tip={TIP}
        sub={data ? `새 상품 ${sm.total || 0}개 · 매출 ${fmtMan((data.rows || []).reduce((a, r) => a + (r.amt || 0), 0))} · 카드를 누르면 그 성적만` : ''} />
      {data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 8 }}>
          {groups.map((g, i) => (
            <button type="button" key={g} onClick={() => setPick(pick === g ? '' : g)} title="눌러서 표를 이 성적만 보기 (다시 누르면 전체)"
              style={{ textAlign: 'left', cursor: 'pointer', border: pick === g ? `2px solid ${colors[i]}` : '1px solid rgba(0,0,0,.04)', borderRadius: 12,
                background: '#fff', padding: '11px 12px', boxShadow: '0 1px 3px rgba(0,0,0,.05)', position: 'relative' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '12px 12px 0 0', background: colors[i] }} />
              <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>{g}</div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{sm[g] || 0}개</div>
            </button>
          ))}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 320, background: '#fff' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1" columns={cols} data={rows} excelName={`신메뉴성적_${dates.fromDate}_${dates.toDate}`}
          emptyMessage={data ? '이 기간에 등록한 상품이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
    </BiPage>
  );
};

export default BiNewGoods;
