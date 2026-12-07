/**
 * VoiceCommand.jsx – 🎤 말로 화면 찾기 (탭 바 오른쪽 끝 마이크 버튼)  [CCSFG 2026-12-07 사용자 요청]
 *
 *  - 마우스를 올리면 설명 팝업(무엇을 하는지·말하는 예)
 *  - 누르면 가운데 위 입력 창 + 바로 듣기 시작 (크롬·엣지 Web Speech, 한국어). 마이크가 안 되면 글자로 입력
 *  - 말이 끝나면 voiceParse.parseCommand 로 화면·매장·기간을 해석 → 확실하면 1.5초 뒤 저절로 열기, 아니면 후보 3개
 *  - 숨은 단축키 Ctrl+K (글자 입력으로 열기)
 * Props
 *   menus      : [{ id, name, path }] 이 계정이 열 수 있는 화면
 *   getShops   : async () => [{ value, label, h_id, s_id }] — 매장을 고를 수 없는 계정이면 null
 *   onRun      : ({ id, name, term, shop }) => void  — Mdi 가 화면을 열고 매장·기간을 넣어 [조회]
 * 사용: Mdi.jsx
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { parseCommand, speechSupport } from './voiceParse';

const EXAMPLES = ['서현궁 어제 일 매출', '지난주 취소 분석', '이번 달 상품 분석', '12월 1일부터 5일까지 할인 분석'];
const AUTO_MS = 1500;

const MicIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="2" width="6" height="12" rx="3" />
    <path d="M5 10v1a7 7 0 0014 0v-1M12 18v4M8 22h8" />
  </svg>
);

const VoiceCommand = ({ menus = [], getShops, onRun }) => {
  const [hover, setHover] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState('');
  const [res, setRes] = useState(null);
  const [auto, setAuto] = useState(false);
  const shopsRef = useRef(null);       // 이번 로그인 동안 매장 목록 한 번만
  const recRef = useRef(null);
  const autoRef = useRef(null);
  const inputRef = useRef(null);
  const hoverTimer = useRef(null);
  const sup = speechSupport();

  const stopAuto = () => { clearTimeout(autoRef.current); setAuto(false); };
  const stopListen = () => { try { recRef.current?.abort(); } catch { /* 무시 */ } recRef.current = null; setListening(false); };

  const close = useCallback(() => {
    stopAuto(); stopListen();
    setOpen(false); setText(''); setRes(null); setNote('');
  }, []);

  const run = useCallback((r, cand) => {
    const c = cand || r?.candidates?.[0];
    if (!c) return;
    onRun?.({ id: c.id, name: c.name, term: r?.term || null, shop: r?.shop || null });
    close();
  }, [onRun, close]);

  const interpret = useCallback(async (t, fromVoice) => {
    stopAuto();
    if (!String(t).trim()) { setRes(null); return; }
    let shops = shopsRef.current;
    if (shops === null && getShops) {
      try { shops = (await getShops()) || []; } catch { shops = []; }
      shopsRef.current = shops;
    }
    const r = parseCommand(t, { menus, shops: shops || [] });
    setRes(r);
    const [a, b] = r.candidates;
    // 확실할 때만 저절로 연다 — 첫 후보가 화면 이름을 거의 다 맞췄고 둘째와 차이가 클 때
    if (fromVoice && a && a.score >= 1.5 && (!b || a.score - b.score >= 0.4)) {
      setAuto(true);
      autoRef.current = setTimeout(() => run(r), AUTO_MS);
    }
  }, [menus, getShops, run]);

  const listen = useCallback(() => {
    if (!sup.ok) { setNote(sup.why); inputRef.current?.focus(); return; }
    stopAuto(); stopListen();
    const rec = new sup.SR();
    rec.lang = 'ko-KR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = '';
    rec.onresult = (e) => {
      let s = '';
      for (let i = 0; i < e.results.length; i++) {
        s += e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText = s;
      }
      setText(s);
    };
    rec.onerror = (e) => {
      const why = {
        'not-allowed': '마이크 사용이 막혀 있습니다. 주소창 왼쪽 자물쇠 → 마이크 → 허용 후 다시 눌러 주세요.',
        'no-speech': '말소리가 들리지 않았습니다. 🎤 를 다시 누르고 말해 주세요.',
        'audio-capture': '마이크를 찾지 못했습니다. 글자로 입력해 주세요.',
        network: '말 알아듣기 서버에 연결하지 못했습니다. 글자로 입력해 주세요.',
      }[e.error];
      if (why) setNote(why);
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      if (finalText) interpret(finalText, true);
    };
    try {
      rec.start();
      recRef.current = rec;
      setListening(true);
      setNote('');
    } catch { setNote('마이크를 켜지 못했습니다. 글자로 입력해 주세요.'); }
  }, [sup, interpret]);

  const show = useCallback((withVoice) => {
    setOpen(true); setText(''); setRes(null); setNote('');
    setTimeout(() => { inputRef.current?.focus(); if (withVoice) listen(); }, 0);
  }, [listen]);

  /* 숨은 단축키 Ctrl+K — 글자로 */
  useEffect(() => {
    const on = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        show(false);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [show]);

  useEffect(() => () => { clearTimeout(autoRef.current); clearTimeout(hoverTimer.current); try { recRef.current?.abort(); } catch { /* 무시 */ } }, []);

  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (res?.candidates?.length && !auto) run(res);
      else if (!res) interpret(text, false);
      else run(res);
    }
  };

  // 글자를 고치면 다시 해석 (저절로 열기는 말로 했을 때만)
  useEffect(() => {
    if (!open || listening) return undefined;
    const t = setTimeout(() => interpret(text, false), 250);
    return () => clearTimeout(t);
  }, [text]);   // eslint-disable-line react-hooks/exhaustive-deps

  const top = res?.candidates?.[0];
  const shopNm = res?.shop ? String(res.shop.label || '').replace(/^\s*\[[^\]]*\]\s*/, '') : '';

  return (
    <>
      <div
        className="vc-anchor"
        onMouseEnter={() => { clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setHover(true), 250); }}
        onMouseLeave={() => { clearTimeout(hoverTimer.current); setHover(false); }}
      >
        <button type="button" className={`vc-mic-btn${listening ? ' on' : ''}`} onClick={() => { setHover(false); show(true); }} aria-label="말로 화면 찾기">
          <MicIcon />
        </button>
        {hover && !open && (
          <div className="vc-tip" role="tooltip">
            <div className="vc-tip-title"><MicIcon size={14} /> 말로 화면 찾기</div>
            <div>누르고 말하면 화면을 열고 <b>매장·기간</b>까지 넣어 바로 조회합니다.</div>
            <div className="vc-tip-sub">이렇게 말해 보세요</div>
            <ul>{EXAMPLES.map((x) => <li key={x}>“{x}”</li>)}</ul>
            <div className="vc-tip-foot">
              {sup.ok ? '처음 한 번은 브라우저가 마이크 허용을 묻습니다. ' : sup.why + ' '}
              말 대신 글자로 쳐도 됩니다.
            </div>
          </div>
        )}
      </div>

      {open && (
        <div className="vc-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div className="vc-panel" role="dialog" aria-label="말로 화면 찾기">
            <div className="vc-row">
              <button type="button" className={`vc-mic-big${listening ? ' on' : ''}`} onClick={() => (listening ? stopListen() : listen())}
                title={listening ? '그만 듣기' : '다시 말하기'}>
                <MicIcon size={20} />
              </button>
              <input
                ref={inputRef}
                className="vc-input placeholder-faint"
                value={text}
                onChange={(e) => { stopAuto(); setText(e.target.value); }}
                onKeyDown={onKeyDown}
                placeholder={listening ? '듣고 있어요… 말씀해 주세요' : '예: 서현궁 어제 일 매출'}
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="tbtn" onClick={close}>닫기</button>
            </div>
            {listening && <div className="vc-listening"><span /><span /><span /> 듣고 있어요</div>}
            {note && <div className="vc-note">{note}</div>}

            {res && (top ? (
              <div className="vc-result">
                <div className="vc-chips">
                  <span className="vc-chip screen">📄 {top.name}</span>
                  {res.shop && <span className="vc-chip">🏪 {shopNm}</span>}
                  {res.term && <span className="vc-chip">📅 {res.term.label} ({res.term.fromDate === res.term.toDate ? res.term.fromDate : `${res.term.fromDate} ~ ${res.term.toDate}`})</span>}
                  <button type="button" className="vc-open" onClick={() => run(res)}>
                    {auto ? '곧 엽니다…' : '열기'}
                  </button>
                  {auto && <button type="button" className="tbtn" onClick={stopAuto}>멈춤</button>}
                </div>
                {auto && <div className="vc-bar"><i style={{ animationDuration: `${AUTO_MS}ms` }} /></div>}
                {res.candidates.length > 1 && (
                  <div className="vc-others">
                    다른 화면:
                    {res.candidates.slice(1).map((c) => (
                      <button type="button" key={c.id} className="vc-other" onClick={() => run(res, c)}>{c.name}</button>
                    ))}
                  </div>
                )}
                {!res.shop && !res.term && <div className="vc-hint">매장 이름이나 기간(어제·지난주·12월)을 같이 말하면 그 조건으로 조회합니다.</div>}
              </div>
            ) : (
              <div className="vc-note">맞는 화면을 찾지 못했습니다. 화면 이름을 조금 더 말해 주세요 (예: 취소 분석, 상품 분석).</div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

export default VoiceCommand;
