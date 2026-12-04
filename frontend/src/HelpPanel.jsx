/* 단계 글 — wizards.json 에 text 가 없으면 그 화면 매뉴얼의 '이럴 때 씁니다'·'따라 하기'(menu-status.json)를 쓴다 */
export const stepLines = (s, docs) => {
  if (s.text?.length) return s.text;
  const d = docs?.[s.menu]; if (!d) return [];
  return [...(d.desc ? [`이럴 때 씁니다: ${d.desc}`] : []), ...(d.steps || []).slice(0, 4)];
};

/**
 * HelpPanel.jsx – 오른쪽 도움말 칸  [CCSFG 2026-12-03 사용자 요청]
 *
 *  [이 화면 설명]   지금 화면(또는 위자드에서 고른 화면)의 매뉴얼 페이지(public/manual/screens/<메뉴ID>.html)를 칸 안에 보여 준다
 *  [등록 순서 안내] 위자드 — public/manual/wizards.json. 단계마다 [화면 열기](화면 안 탭까지) · [설명 보기] · '했어요' 체크
 *                   체크는 이 PC 에만 기억(localStorage, 없으면 그냥 안 기억)
 * 여는 곳: Mdi.jsx (오른쪽 버튼 [❓ 이 화면 설명] · 왼쪽 메뉴 아래 [도움말] · screenHelp.js 이벤트)
 * props: mode('screen'|'wizard'), setMode, docMenu(설명 볼 메뉴ID), setDocMenu, wizardId, setWizardId,
 *        menuInfo(id) → { name, ok } (ok = 이 계정 메뉴에 있고 화면이 준비됨), onOpenMenu(id, tab), onClose
 */
import React, { useEffect, useMemo, useState } from 'react';
import { apiFetchRaw } from './fetchUtils';

const BASE = `${import.meta.env.BASE_URL}manual/`;
const DONE_KEY = 'ccsfg_wizard_done';
const loadDone = () => { try { return JSON.parse(localStorage.getItem(DONE_KEY) || '{}') || {}; } catch { return {}; } };
const saveDone = (v) => { try { localStorage.setItem(DONE_KEY, JSON.stringify(v)); } catch { /* 기억 못 해도 동작 */ } };

let cache = null;   // 매뉴얼 목록·위자드는 배포 때만 바뀐다 — 한 번만 읽음
const loadManual = async () => {
  if (cache) return cache;
  const [st, wz] = await Promise.all([
    apiFetchRaw(`${BASE}menu-status.json`).catch(() => null),
    apiFetchRaw(`${BASE}wizards.json`).catch(() => null),
  ]);
  const pages = {}; const docs = {};
  (st?.menus || []).forEach((m) => { if (m.page) pages[m.id] = m.page; docs[m.id] = { desc: m.desc || '', steps: m.steps || [] }; });
  cache = { pages, docs, wizards: wz?.wizards || [] };
  return cache;
};

const btn = { padding: '3px 10px', fontSize: 12 };

const HelpPanel = ({ mode, setMode, docMenu, setDocMenu, wizardId, setWizardId, menuInfo, onOpenMenu, onClose }) => {
  const [data, setData] = useState(cache);
  const [done, setDone] = useState(loadDone);
  const [wide, setWide] = useState(false);
  useEffect(() => { let live = true; loadManual().then((d) => { if (live) setData(d); }); return () => { live = false; }; }, []);

  const page = docMenu && data?.pages?.[docMenu];
  const wiz = useMemo(() => (data?.wizards || []).find((w) => w.id === wizardId), [data, wizardId]);
  const toggleDone = (wid, i) => setDone((p) => {
    const s = new Set(p[wid] || []);
    if (s.has(i)) s.delete(i); else s.add(i);
    const n = { ...p, [wid]: [...s] }; saveDone(n); return n;
  });
  const resetDone = (wid) => setDone((p) => { const n = { ...p }; delete n[wid]; saveDone(n); return n; });

  return (
    <aside className={`help-panel${wide ? ' wide' : ''}`} aria-label="도움말">
      <div className="help-panel-head">
        <div className="tab-header" style={{ flex: 1, margin: 0, border: 'none' }}>
          <button type="button" className={`tab-btn ${mode === 'screen' ? 'active' : ''}`} onClick={() => setMode('screen')}>이 화면 설명</button>
          <button type="button" className={`tab-btn ${mode === 'wizard' ? 'active' : ''}`} onClick={() => setMode('wizard')}>등록 순서 안내</button>
        </div>
        <button type="button" className="tbtn" style={btn} title={wide ? '좁게' : '넓게'} onClick={() => setWide((v) => !v)}>{wide ? '⇥' : '⇤'}</button>
        <button type="button" className="tbtn" style={btn} title="닫기" onClick={onClose}>✕</button>
      </div>

      {mode === 'screen' && (
        <div className="help-panel-body" style={{ padding: 0 }}>
          {!data ? <div className="help-empty">불러오는 중…</div>
            : !docMenu ? (
              <div className="help-empty">
                화면을 연 뒤 화면 위에서 <b>오른쪽 버튼 → ❓ 이 화면 설명</b>을 누르면 그 화면 설명이 여기에 나옵니다.
                <div style={{ marginTop: 10 }}><a href={`${BASE}index.html`} target="_blank" rel="noopener noreferrer">전체 매뉴얼 열기 ↗</a></div>
              </div>
            ) : !page ? (
              <div className="help-empty">
                <b>{menuInfo(docMenu)?.name || docMenu}</b> 화면은 아직 설명 페이지가 없습니다.
                <div style={{ marginTop: 10 }}><a href={`${BASE}index.html`} target="_blank" rel="noopener noreferrer">전체 매뉴얼 열기 ↗</a></div>
              </div>
            ) : (
              <>
                <div className="help-sub">
                  <span style={{ fontWeight: 700 }}>{menuInfo(docMenu)?.name || ''}</span>
                  <a href={`${BASE}${page}`} target="_blank" rel="noopener noreferrer" style={{ marginLeft: 'auto' }}>새 창으로 보기 ↗</a>
                </div>
                <iframe key={page} title="화면 설명" src={`${BASE}${page}`} className="help-frame" />
              </>
            )}
        </div>
      )}

      {mode === 'wizard' && (
        <div className="help-panel-body">
          {!data ? <div className="help-empty">불러오는 중…</div>
            : !wiz ? (
              <>
                <div className="help-lead">처음 등록할 때 무엇부터 해야 하는지 차례대로 알려 드립니다. 하려는 일을 고르세요.</div>
                {data.wizards.map((w, i) => {
                  const n = (done[w.id] || []).length;
                  const head = w.area && w.area !== data.wizards[i - 1]?.area;   // 영역(매장·상품·…)이 바뀌면 묶음 제목
                  return (
                    <React.Fragment key={w.id}>
                    {head && <div className="help-area">{w.area}</div>}
                    <button type="button" className="help-card" onClick={() => setWizardId(w.id)}>
                      <span className="help-card-title">{w.title}</span>
                      <span className="help-card-desc">{w.desc}</span>
                      <span className="help-card-meta">{w.steps.length}단계{n ? ` · ${n}단계 했음` : ''}</span>
                    </button>
                    </React.Fragment>
                  );
                })}
              </>
            ) : (
              <>
                <div className="help-sub">
                  <button type="button" className="tbtn" style={btn} onClick={() => setWizardId('')}>← 목록</button>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{wiz.title} 순서</span>
                  <button type="button" className="tbtn" style={{ ...btn, marginLeft: 'auto' }} onClick={() => resetDone(wiz.id)}
                    title="이 순서의 '했어요' 표시만 풉니다. 등록한 자료(데이터)는 지우지 않습니다.">했어요 표시 지우기</button>
                </div>
                <div className="help-lead">{wiz.desc}</div>
                <ol className="help-steps">
                  {wiz.steps.map((s, i) => {
                    const info = menuInfo(s.menu) || {};
                    const isDone = (done[wiz.id] || []).includes(i);
                    return (
                      <li key={i} className={isDone ? 'done' : ''}>
                        <div className="help-step-head">
                          <span className="help-step-no">{i + 1}</span>
                          <span className="help-step-title">{s.title}{s.optional && <span className="help-step-opt">필요할 때만</span>}</span>
                          <label className="help-step-done"><input type="checkbox" checked={isDone} onChange={() => toggleDone(wiz.id, i)} /> 했어요</label>
                        </div>
                        <div className="help-step-menu">메뉴: {info.path || info.name || s.menu}</div>
                        {s.why && <div className="help-step-why">{s.why}</div>}
                        <ul>{stepLines(s, data.docs).map((t, k) => <li key={k}>{t}</li>)}</ul>
                        {s.note && <div className="help-step-note">※ {s.note}</div>}
                        <div className="help-step-btns">
                          {info.ok
                            ? <button type="button" className="tbtn go" style={{ ...btn, background: 'var(--sfg-primary, #184221)', color: '#fff', border: 'none' }}
                                onClick={() => onOpenMenu(s.menu, s.tab)}>화면 열기</button>
                            : <span className="help-step-off">{info.name ? '이 계정에서는 열 수 없는 화면입니다' : '메뉴에 없는 화면입니다'}</span>}
                          {data.pages[s.menu] && <button type="button" className="tbtn" style={btn} onClick={() => { setDocMenu(s.menu); setMode('screen'); }}>설명 보기</button>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
        </div>
      )}
    </aside>
  );
};

export default HelpPanel;
