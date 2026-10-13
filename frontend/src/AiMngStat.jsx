/**
 * AiMngStat - AI 관리 > 사용량 통계 탭
 * 월·일자·매장·일자×매장·대리점·프롬프트 버전별 호출·번역 건수·비용. 일자별은 시작월~끝월 안의 날짜별(요청 시각 기준). 비용은 호출 당시 단가로 기록된 값(달러)이고
 * 원 환산은 1달러 = 1,400원 추정치다. 프롬프트 테스트(관리 화면에서 돌린 것)는 통계에서 뺀다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import MonthPicker from './MonthPicker';
import { apiFetchRaw } from './fetchUtils';
import { fmtPct, fmtUsd, numFmt, usdToWon } from './formatUtils';
import { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_ai_mng';

const KIND_OPTIONS = [
  ['month', '월·엔진별'], ['day', '일자·엔진별'], ['shop', '매장별'], ['shopday', '일자·매장별'],
  ['partner', '대리점별'], ['prompt', '프롬프트 버전별'],
];
const PROMPT_KD_LABEL = { NAME: '상품명', DESC: '상품설명', MINOR: '분류명' };
const usd = (v) => fmtUsd(v, 4);

const COMMON_COLS = [
  { key: 'calls', label: '호출', width: 70, type: 'num' },
  { key: 'ai_cnt', label: 'AI 번역', width: 80, type: 'num' },
  { key: 'cache_hit_cnt', label: '재사용', width: 80, type: 'num' },
  { key: 'upd_cnt', label: '반영', width: 70, type: 'num' },
  { key: 'fail_cnt', label: '실패', width: 60, type: 'num' },
  { key: 'cost_usd', label: '비용($)', width: 90, align: 'right', format: usd },
];
// 월·엔진별 / 일자·엔진별 — 첫 칸(연월·일자)만 다르다
const ENGINE_COLS = [
  { key: 'feature_cd', label: '기능', width: 110 },
  { key: 'engine_cd', label: '엔진', width: 90 },
  { key: 'model_id', label: '모델', width: 130 },
  ...COMMON_COLS,
  { key: 'retry_cnt', label: '재요청', width: 70, type: 'num' },
  { key: 'fallback_calls', label: '보조모델', width: 75, type: 'num' },
  { key: 'denied_calls', label: '차단', width: 60, type: 'num' },
  { key: 'in_tokens', label: '입력토큰', width: 90, type: 'num' },
  { key: 'out_tokens', label: '출력토큰', width: 90, type: 'num' },
];
// 매장별 / 일자·매장별 — 매장 칸 (이번달 사용은 월 한도라 매장별에만)
const SHOP_KEY_COLS = [
  { key: 'shop_nm', label: '매장명', width: 150 },
  { key: 'cc_id', label: '센터', width: 60, align: 'center' },
  { key: 'h_id', label: '본사', width: 70 },
  { key: 's_id', label: '브랜드', width: 70 },
  { key: 'shop_id', label: '매장', width: 70 },
  { key: 'p_id', label: '대리점', width: 80 },
];
const YMD_COL = { key: 'ymd', label: '일자', width: 90, align: 'center', format: (v) => (v ? String(v).slice(0, 10) : '') };
const COLUMNS = {
  month: [{ key: 'yyyymm', label: '연월', width: 70, align: 'center' }, ...ENGINE_COLS],
  day: [YMD_COL, ...ENGINE_COLS],
  shop: [
    ...SHOP_KEY_COLS,
    { key: 'used_amt', label: '이번달 사용(원)', width: 100, type: 'num', noSum: true },
    { key: 'used_cnt', label: '이번달 사용(건)', width: 100, type: 'num', noSum: true },
    ...COMMON_COLS,
    { key: 'denied_calls', label: '차단', width: 60, type: 'num' },
  ],
  shopday: [YMD_COL, ...SHOP_KEY_COLS, ...COMMON_COLS, { key: 'denied_calls', label: '차단', width: 60, type: 'num' }],
  partner: [
    { key: 'p_id', label: '대리점', width: 90 },
    { key: 'p_nm', label: '대리점명', width: 160 },
    ...COMMON_COLS,
    { key: 'denied_calls', label: '차단', width: 60, type: 'num' },
  ],
  prompt: [
    { key: 'feature_cd', label: '기능', width: 110 },
    { key: 'prompt_kd_nm', label: '종류', width: 80 },
    { key: 'prompt_ver_nm', label: '버전', width: 80, align: 'center' },
    { key: 'model_id', label: '모델', width: 130 },
    ...COMMON_COLS,
    { key: 'retry_cnt', label: '재요청', width: 70, type: 'num' },
    { key: 'fallback_calls', label: '보조모델', width: 75, type: 'num' },
    { key: 'fb_cnt', label: '사용자 수정', width: 85, type: 'num' },
    { key: 'fix_rate', label: '수정률', width: 70, align: 'right', format: (v) => (v == null ? '' : fmtPct(v)) },
    { key: 'unit_cost', label: '건당 비용($)', width: 95, align: 'right', format: (v) => (v == null ? '' : fmtUsd(v, 6)) },
  ],
};

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const Kpi = ({ label, value, sub, color }) => (
  <div style={{ background: '#fff', border: '1px solid rgba(0,0,0,.06)', borderRadius: 10,
                padding: '10px 12px 9px', position: 'relative', boxShadow: '0 1px 3px rgba(0,0,0,.05)' }}>
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3,
                  borderRadius: '10px 10px 0 0', background: color }} />
    <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3 }}>{label}</div>
    <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.1 }}>{value}</div>
    <div style={{ fontSize: 10, marginTop: 3, color: '#4b5563' }}>{sub}</div>
  </div>
);

export default function AiMngStat({ onMsg, setLoading, refreshKey }) {
  const [kind, setKind] = useState('month');
  const [fm, setFm] = useState(thisMonth());
  const [to, setTo] = useState(thisMonth());
  const [rows, setRows] = useState([]);
  const [searched, setSearched] = useState(false);
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const load = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/ai-mng/stat', {
        kind, fm: fm.replace('-', ''), to: to.replace('-', ''),
      }, { signal: ctrl.signal });
      const list = (d?.rows || []).map(r => {
        const out = { ...r };
        if (kind === 'prompt') {
          out.prompt_kd_nm = PROMPT_KD_LABEL[r.prompt_kd] || r.prompt_kd;
          out.prompt_ver_nm = r.prompt_ver === 0 || r.prompt_ver == null ? '기본(코드)' : `v${r.prompt_ver}`;
          out.fix_rate = r.ai_cnt ? (r.fb_cnt / r.ai_cnt) * 100 : null;
          out.unit_cost = r.ai_cnt ? r.cost_usd / r.ai_cnt : null;
        }
        return out;
      });
      setRows(list);
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') onMsg(`통계 조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [kind, fm, to, onMsg, setLoading]);

  useEffect(() => { load(); }, [kind, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const kpi = useMemo(() => {
    const s = rows.reduce((a, r) => ({
      cost: a.cost + (Number(r.cost_usd) || 0), ai: a.ai + (Number(r.ai_cnt) || 0),
      hit: a.hit + (Number(r.cache_hit_cnt) || 0), upd: a.upd + (Number(r.upd_cnt) || 0),
      denied: a.denied + (Number(r.denied_calls) || 0),
    }), { cost: 0, ai: 0, hit: 0, upd: 0, denied: 0 });
    const unit = s.ai ? s.cost / s.ai : 0;
    return { ...s, reuse: s.ai + s.hit ? (s.hit / (s.ai + s.hit)) * 100 : 0, saved: s.hit * unit };
  }, [rows]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', flexWrap: 'wrap',
                    borderBottom: '1px solid #eef0f3' }}>
        <select value={kind} onChange={e => setKind(e.target.value)} style={{ ...INPUT_STYLE, width: 140 }}>
          {KIND_OPTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <MonthPicker value={fm} onChange={setFm} label="시작월" />
        <MonthPicker value={to} onChange={setTo} label="끝월" />
        <button type="button" className="toolbar-btn search" onClick={load}>조회</button>
        <span style={{ fontSize: 11, color: '#9ca3af' }}>원 환산은 1달러 = 1,400원 추정</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, padding: '8px 10px' }}>
        <Kpi label="AI 비용" value={fmtUsd(kpi.cost, 2)} sub={`약 ${usdToWon(kpi.cost)}`} color="#0e7490" />
        <Kpi label="AI 번역" value={`${numFmt(kpi.ai)}건`} sub="월 한도에서 빠지는 건수" color="#2563eb" />
        <Kpi label="저장된 번역 재사용" value={fmtPct(kpi.reuse)} sub={`${numFmt(kpi.hit)}개 항목`} color="#16a34a" />
        <Kpi label="절감 추정" value={fmtUsd(kpi.saved, 2)} sub={`약 ${usdToWon(kpi.saved)} (재사용 × 건당 비용)`} color="#f59e0b" />
        <Kpi label="막힌 요청" value={`${numFmt(kpi.denied)}건`} sub="AI 기능 꺼짐·한도 소진" color="#dc2626" />
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID} gridId={`stat_${kind}`} columns={COLUMNS[kind]} data={rows}
          excelName={`AI사용량_${kind}`} showFooter
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>
    </div>
  );
}
