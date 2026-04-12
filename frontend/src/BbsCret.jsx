import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useAbort, apiFetchRaw } from './fetchUtils';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import './BbsCret.css';

const MENU_ID = 'm_bbs_cret';

/* ── 그리드 컬럼 정의 ── */
const COLUMNS = [
  { key: 'bbs_pw_yn', label: '🔒', width: 40, align: 'center',
    format: (v) => v === 'Y' ? '🔒' : '' },
  { key: 'popup_yn', label: '📢', width: 40, align: 'center',
    format: (_, row) => row.bbs_fm_dt ? '📢' : '' },
  { key: 'bbs_nm', label: '제목', width: 400 },
  { key: 'sct_nm', label: '작성자', width: 100 },
  { key: 'bbs_dt', label: '등록일', width: 100, align: 'center' },
  { key: 'bbs_view_cnt', label: '조회', width: 60, type: 'num', noSum: true },
  { key: 'bbs_fm_dt', label: '팝업시작', width: 100, align: 'center' },
  { key: 'bbs_to_dt', label: '팝업종료', width: 100, align: 'center' },
  { key: 'mod_dt', label: '최종수정', width: 130, align: 'center' },
];

/* ── 이모지 카테고리 ── */
const EMOJI_GROUPS = [
  { label: '자주 쓰는', items: ['👍','👏','🎉','✅','❌','⭐','🔥','💡','📌','📢','⚠️','❤️','🙏','😊','🤔','💯'] },
  { label: '표정', items: ['😀','😂','🥰','😎','😢','😱','🤗','😤','🥳','🤝','👋','🫡','😅','🙄','😇','🤩'] },
  { label: '사물', items: ['📋','📊','📈','📉','💰','🏪','🛒','📦','🔔','📅','🕐','🏆','🎯','🔑','💼','📱'] },
  { label: '기호', items: ['✨','💫','🔹','🔸','▶️','◀️','🔴','🟢','🟡','🔵','⬜','⬛','♻️','🆕','🆗','🆘'] },
];

/* ── 색상 팔레트 ── */
const TEXT_COLORS = [
  '#000000','#434343','#666666','#999999',
  '#dc2626','#ea580c','#ca8a04','#16a34a',
  '#0891b2','#2563eb','#7c3aed','#db2777',
  '#ef4444','#f97316','#eab308','#22c55e',
  '#06b6d4','#3b82f6','#8b5cf6','#ec4899',
];

const BG_COLORS = [
  'transparent','#fef2f2','#fff7ed','#fefce8',
  '#f0fdf4','#ecfdf5','#f0f9ff','#eff6ff',
  '#f5f3ff','#fdf2f8','#fce4ec','#fff3e0',
  '#e8f5e9','#e3f2fd','#ede7f6','#fce4ec',
  '#ffebee','#ffe0b2','#c8e6c9','#bbdefb',
];

/* ── 글꼴 크기 ── */
const FONT_SIZES = [
  { label: '10px', value: '1' },
  { label: '13px', value: '2' },
  { label: '16px', value: '3' },
  { label: '18px', value: '4' },
  { label: '24px', value: '5' },
  { label: '32px', value: '6' },
  { label: '48px', value: '7' },
];

export default function BbsCret({ user, onClose }) {
  const { apiFetch } = useAbort();
  const detailCtrlRef = useRef(null);
  useEffect(() => () => { detailCtrlRef.current?.abort(); }, []);

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [listData, setListData] = useState([]);
  const [searched, setSearched] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);

  // 팝업 상태
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupMode, setPopupMode] = useState('view'); // view | edit
  const [detail, setDetail] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [popupYn, setPopupYn] = useState(false);
  const [popupFrom, setPopupFrom] = useState('');
  const [popupTo, setPopupTo] = useState('');
  const [pwYn, setPwYn] = useState(false);
  const [pw, setPw] = useState('');

  // 에디터
  const editorRef = useRef(null);

  // 드롭다운 상태
  const [showEmoji, setShowEmoji] = useState(false);
  const [showTextColor, setShowTextColor] = useState(false);
  const [showBgColor, setShowBgColor] = useState(false);
  const [showFontSize, setShowFontSize] = useState(false);
  const [emojiTab, setEmojiTab] = useState(0);

  // 다이얼로그
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 외부 클릭 시 드롭다운 닫기 ── */
  useEffect(() => {
    const handler = (e) => {
      if (!e.target.closest('.bbs-dropdown-anchor')) {
        setShowEmoji(false);
        setShowTextColor(false);
        setShowBgColor(false);
        setShowFontSize(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  /* ── 팝업 닫기 ── */
  const closePopup = useCallback(() => {
    setPopupOpen(false);
    setDetail(null);
    setPopupMode('view');
  }, []);

  /* ── 목록 조회 ── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/bbs-cret/list', {
        s_id: filters.s_id || 'ALL', shop_id: filters.shop_id || 'ALL',
      });
      if (!data) return;
      setListData(data);
      setSearched(true);
      setSelectedRow(null);
      closePopup();
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, apiFetch, closePopup]);

  /* ── 에디터 초기화 헬퍼 ── */
  const initEditor = useCallback((content) => {
    setTimeout(() => {
      if (editorRef.current) editorRef.current.innerHTML = content || '';
    }, 50);
  }, []);

  /* ── 편집 상태 세팅 헬퍼 ── */
  const setEditState = useCallback((d) => {
    setEditTitle(d?.bbs_nm || '');
    setPopupYn(!!d?.bbs_fm_dt);
    setPopupFrom(d?.bbs_fm_dt ? d.bbs_fm_dt.substring(0, 10) : '');
    setPopupTo(d?.bbs_to_dt ? d.bbs_to_dt.substring(0, 10) : '');
    setPwYn(d?.bbs_pw_yn === 'Y');
    setPw(d?.bbs_pw || '');
  }, []);

  /* ── 그리드 행 클릭 → 팝업 열기 ── */
  const handleRowClick = useCallback((row) => {
    setSelectedRow(row);
    // 팝업 즉시 열기 (목록 행 데이터로 임시 표시)
    setDetail({ ...row, bbs_content: '' });
    setPopupMode('view');
    setPopupOpen(true);
    // 상세 데이터 비동기 로딩
    detailCtrlRef.current?.abort();
    const ctrl = new AbortController();
    detailCtrlRef.current = ctrl;
    apiFetchRaw('/api/bbs-cret/detail', {
      bbs_dt: row.bbs_dt, bbs_no: row.bbs_no, bbs_reply_no: row.bbs_reply_no || 0,
      s_id: row.s_id || 'ALL', shop_id: row.shop_id || 'ALL',
    }, { signal: ctrl.signal }).then(data => {
      setDetail(data);
      const isAuthor = data.cret_usrid === user?.username;
      if (isAuthor) {
        setPopupMode('edit');
        setEditState(data);
        initEditor(data.bbs_content);
      } else {
        setPopupMode('view');
      }
    }).catch(e => {
      if (e.name === 'AbortError') return;
      showMsg('상세 조회 오류: ' + e.message, 'error');
      setPopupOpen(false);
    });
  }, [user, setEditState, initEditor]);

  /* ── 신규 작성 → 팝업 열기 ── */
  const startNew = useCallback(() => {
    setDetail(null);
    setEditState(null);
    setPopupMode('edit');
    setPopupOpen(true);
    initEditor('');
  }, [filters, setEditState, initEditor]);

  /* ── 읽기→편집 전환 ── */
  const switchToEdit = useCallback(() => {
    if (!detail) return;
    setEditState(detail);
    setPopupMode('edit');
    initEditor(detail.bbs_content);
  }, [detail, setEditState, initEditor]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!popupOpen || popupMode !== 'edit') return;
    if (!editTitle.trim()) { showMsg('제목을 입력하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, message: '저장하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const content = editorRef.current ? editorRef.current.innerHTML : '';
          const payload = {
            bbs_nm: editTitle.trim(),
            bbs_content: content,
            bbs_pw_yn: pwYn ? 'Y' : 'N',
            bbs_pw: pwYn ? pw : '',
            popup_yn: popupYn ? 'Y' : 'N',
            bbs_fm_dt: popupYn && popupFrom ? popupFrom : null,
            bbs_to_dt: popupYn && popupTo ? popupTo : null,
          };
          if (detail) {
            payload.bbs_dt = detail.bbs_dt;
            payload.bbs_no = detail.bbs_no;
          }
          const res = await apiFetch('/api/bbs-cret/save', {
            s_id: filters.s_id || 'ALL', shop_id: filters.shop_id || 'ALL',
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!res) return;
          showMsg('저장 완료', 'success');
          closePopup();
          // 목록 재조회
          const list = await apiFetch('/api/bbs-cret/list', {
            s_id: filters.s_id || 'ALL', shop_id: filters.shop_id || 'ALL',
          });
          if (list) { setListData(list); setSearched(true); }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [popupOpen, popupMode, editTitle, pwYn, pw, popupYn, popupFrom, popupTo, detail, filters, apiFetch, closePopup]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    const target = popupOpen ? detail : selectedRow;
    if (!target) { showMsg('삭제할 게시글을 선택하세요.', 'warning'); return; }
    if (target.cret_usrid !== user?.username) {
      showMsg('작성자와 같은 ID로 접속 시 삭제 가능합니다.', 'warning');
      return;
    }
    setConfirmDlg({
      show: true, type: 'error', message: `"${target.bbs_nm}" 을(를) 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          await apiFetch('/api/bbs-cret/delete', {
            bbs_dt: target.bbs_dt, bbs_no: target.bbs_no,
            s_id: target.s_id || '', shop_id: target.shop_id || 'ALL',
          }, { method: 'POST' });
          showMsg('삭제 완료', 'success');
          closePopup();
          const list = await apiFetch('/api/bbs-cret/list', {
            s_id: filters.s_id || 'ALL', shop_id: filters.shop_id || 'ALL',
          });
          if (list) { setListData(list); setSearched(true); setSelectedRow(null); }
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [popupOpen, detail, selectedRow, user, filters, apiFetch, closePopup]);

  /* ── 에디터 커맨드 ── */
  const execCmd = (cmd, val = null) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, val);
  };

  const insertEmoji = (emoji) => {
    editorRef.current?.focus();
    document.execCommand('insertText', false, emoji);
    setShowEmoji(false);
  };

  /* ── 툴바 버튼 핸들러 ── */
  const handleButton = useCallback((btn) => {
    switch (btn) {
      case 'new':    startNew(); break;
      case 'search': doSearch(); break;
      case 'delete': doDelete(); break;
      case 'save':   doSave(); break;
      case 'close':  onClose?.(); break;
    }
  }, [startNew, doSearch, doDelete, doSave, onClose]);

  /* ── ESC로 팝업 닫기 ── */
  useEffect(() => {
    if (!popupOpen) return;
    const handler = (e) => { if (e.key === 'Escape') closePopup(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [popupOpen, closePopup]);

  /* ── 에디터 툴바 ── */
  const renderEditorToolbar = () => (
    <div className="bbs-editor-toolbar">
      <div className="bbs-tb-group">
        <button type="button" title="굵게 (Ctrl+B)" onClick={() => execCmd('bold')}><b>B</b></button>
        <button type="button" title="기울임 (Ctrl+I)" onClick={() => execCmd('italic')}><i>I</i></button>
        <button type="button" title="밑줄 (Ctrl+U)" onClick={() => execCmd('underline')}><u>U</u></button>
        <button type="button" title="취소선" onClick={() => execCmd('strikeThrough')}><s>S</s></button>
      </div>

      <div className="bbs-tb-group bbs-dropdown-anchor">
        <button type="button" title="글꼴 크기"
          className={showFontSize ? 'active' : ''}
          onClick={() => { setShowFontSize(!showFontSize); setShowTextColor(false); setShowBgColor(false); setShowEmoji(false); }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>A</span><span style={{ fontSize: 10 }}>▾</span>
        </button>
        {showFontSize && (
          <div className="bbs-dropdown font-size-dropdown">
            {FONT_SIZES.map(fs => (
              <button key={fs.value} type="button"
                style={{ fontSize: parseInt(fs.label), padding: '4px 12px' }}
                onClick={() => { execCmd('fontSize', fs.value); setShowFontSize(false); }}>
                {fs.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="bbs-tb-group bbs-dropdown-anchor">
        <button type="button" title="글자 색상"
          className={showTextColor ? 'active' : ''}
          onClick={() => { setShowTextColor(!showTextColor); setShowBgColor(false); setShowEmoji(false); setShowFontSize(false); }}>
          <span style={{ borderBottom: '3px solid #dc2626', lineHeight: 1 }}>A</span>
        </button>
        {showTextColor && (
          <div className="bbs-dropdown color-dropdown">
            <div className="bbs-color-label">글자 색상</div>
            <div className="bbs-color-grid">
              {TEXT_COLORS.map(c => (
                <button key={c} type="button" className="bbs-color-swatch"
                  style={{ background: c }}
                  onClick={() => { execCmd('foreColor', c); setShowTextColor(false); }} />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bbs-tb-group bbs-dropdown-anchor">
        <button type="button" title="배경 색상"
          className={showBgColor ? 'active' : ''}
          onClick={() => { setShowBgColor(!showBgColor); setShowTextColor(false); setShowEmoji(false); setShowFontSize(false); }}>
          <span style={{ background: '#fef08a', padding: '0 3px', borderRadius: 2 }}>A</span>
        </button>
        {showBgColor && (
          <div className="bbs-dropdown color-dropdown">
            <div className="bbs-color-label">배경 색상</div>
            <div className="bbs-color-grid">
              {BG_COLORS.map((c, i) => (
                <button key={i} type="button" className="bbs-color-swatch"
                  style={{ background: c === 'transparent' ? '#fff' : c, border: c === 'transparent' ? '2px dashed #ccc' : undefined }}
                  title={c === 'transparent' ? '투명' : c}
                  onClick={() => { execCmd('hiliteColor', c); setShowBgColor(false); }} />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bbs-tb-sep" />

      <div className="bbs-tb-group">
        <button type="button" title="왼쪽 정렬" onClick={() => execCmd('justifyLeft')}>≡</button>
        <button type="button" title="가운데 정렬" onClick={() => execCmd('justifyCenter')}>☰</button>
        <button type="button" title="오른쪽 정렬" onClick={() => execCmd('justifyRight')}>⫍</button>
      </div>

      <div className="bbs-tb-sep" />

      <div className="bbs-tb-group">
        <button type="button" title="번호 목록" onClick={() => execCmd('insertOrderedList')}>1.</button>
        <button type="button" title="글머리 기호" onClick={() => execCmd('insertUnorderedList')}>•</button>
      </div>

      <div className="bbs-tb-sep" />

      <div className="bbs-tb-group">
        <button type="button" title="구분선" onClick={() => execCmd('insertHorizontalRule')}>─</button>
        <button type="button" title="인용" onClick={() => execCmd('formatBlock', 'blockquote')}>"</button>
        <button type="button" title="링크"
          onClick={() => {
            const url = prompt('URL을 입력하세요:');
            if (url) execCmd('createLink', url);
          }}>🔗</button>
      </div>

      <div className="bbs-tb-sep" />

      <div className="bbs-tb-group bbs-dropdown-anchor">
        <button type="button" title="이모지 삽입"
          className={showEmoji ? 'active' : ''}
          onClick={() => { setShowEmoji(!showEmoji); setShowTextColor(false); setShowBgColor(false); setShowFontSize(false); }}>
          😊
        </button>
        {showEmoji && (
          <div className="bbs-dropdown emoji-dropdown">
            <div className="bbs-emoji-tabs">
              {EMOJI_GROUPS.map((g, i) => (
                <button key={i} type="button"
                  className={emojiTab === i ? 'active' : ''}
                  onClick={() => setEmojiTab(i)}>{g.label}</button>
              ))}
            </div>
            <div className="bbs-emoji-grid">
              {EMOJI_GROUPS[emojiTab].items.map((em, i) => (
                <button key={i} type="button" onClick={() => insertEmoji(em)}>{em}</button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bbs-tb-group">
        <button type="button" title="서식 제거" onClick={() => execCmd('removeFormat')}>🧹</button>
      </div>
    </div>
  );

  /* ── 팝업 내용: 읽기 모드 ── */
  const renderPopupView = () => {
    if (!detail) return null;
    const isAuthor = detail.cret_usrid === user?.username;
    return (
      <>
        <div className="bbs-popup-title-bar">
          <h2 className="bbs-popup-title">{detail.bbs_nm}</h2>
          <button type="button" className="bbs-popup-close" onClick={closePopup}>✕</button>
        </div>
        <div className="bbs-popup-meta">
          <span>✍️ {detail.sct_nm || detail.cret_usrid}</span>
          <span>📅 {detail.cret_dt}</span>
          <span>👁️ {detail.bbs_view_cnt || 0}</span>
          {detail.mod_dt && detail.mod_usrid && <span>✏️ {detail.mod_dt}</span>}
        </div>
        {detail.bbs_fm_dt && (
          <div className="bbs-popup-popup-info">
            📢 팝업 기간: {detail.bbs_fm_dt?.substring(0, 10)} ~ {detail.bbs_to_dt?.substring(0, 10)}
          </div>
        )}
        <div className="bbs-popup-body">
          <div className="bbs-view-content" dangerouslySetInnerHTML={{ __html: detail.bbs_content || '' }} />
        </div>
        <div className="bbs-popup-footer">
          {isAuthor && (
            <>
              <button type="button" className="bbs-btn edit" onClick={switchToEdit}>✏️ 수정</button>
              <button type="button" className="bbs-btn danger" onClick={doDelete}>🗑️ 삭제</button>
            </>
          )}
          <button type="button" className="bbs-btn secondary" onClick={closePopup}>닫기</button>
        </div>
      </>
    );
  };

  /* ── 팝업 내용: 편집 모드 ── */
  const renderPopupEdit = () => (
    <>
      <div className="bbs-popup-title-bar">
        <h2 className="bbs-popup-title">{detail ? '📝 공지사항 수정' : '📝 새 공지사항'}</h2>
        <button type="button" className="bbs-popup-close" onClick={closePopup}>✕</button>
      </div>

      <div className="bbs-popup-body bbs-popup-body-edit">
        {/* 제목 */}
        <input type="text" className="bbs-edit-title-input" placeholder="제목을 입력하세요"
          value={editTitle} onChange={e => setEditTitle(e.target.value)}
          maxLength={100} autoFocus />

        {/* 옵션 행 */}
        <div className="bbs-edit-options">
          <label className="bbs-opt-label">
            <input type="checkbox" checked={popupYn} onChange={e => setPopupYn(e.target.checked)} />
            📢 공지 팝업
          </label>
          {popupYn && (
            <span className="bbs-opt-dates">
              <input type="date" value={popupFrom} onChange={e => setPopupFrom(e.target.value)} />
              <span className="bbs-opt-tilde">~</span>
              <input type="date" value={popupTo} onChange={e => setPopupTo(e.target.value)} />
            </span>
          )}
          <label className="bbs-opt-label" style={{ marginLeft: 16 }}>
            <input type="checkbox" checked={pwYn} onChange={e => setPwYn(e.target.checked)} />
            🔒 비밀글
          </label>
          {pwYn && (
            <input type="password" className="bbs-opt-pw" placeholder="비밀번호"
              value={pw} onChange={e => setPw(e.target.value)} maxLength={20} />
          )}
        </div>

        {/* 에디터 */}
        {renderEditorToolbar()}
        <div className="bbs-editor-area"
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onPaste={(e) => {
            const items = e.clipboardData?.items;
            if (items) {
              for (let i = 0; i < items.length; i++) {
                if (items[i].type.startsWith('image/')) {
                  e.preventDefault();
                  const blob = items[i].getAsFile();
                  const reader = new FileReader();
                  reader.onload = () => { execCmd('insertImage', reader.result); };
                  reader.readAsDataURL(blob);
                  return;
                }
              }
            }
          }}
        />
      </div>

      <div className="bbs-popup-footer">
        <button type="button" className="bbs-btn primary" onClick={doSave}>💾 저장</button>
        {detail && (
          <button type="button" className="bbs-btn danger" onClick={doDelete}>🗑️ 삭제</button>
        )}
        <button type="button" className="bbs-btn secondary" onClick={closePopup}>취소</button>
      </div>
    </>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={['new', 'search', 'delete', 'save', 'close']}
        onButton={handleButton}
      />
      <div className="bbs-grid-wrap" style={{ flex: 1, minHeight: 0, overflow: 'hidden', userSelect: 'none' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={listData}
          onRowClick={handleRowClick}
          excelName="공지사항"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      {/* ── 팝업 오버레이 ── */}
      {popupOpen && (
        <div className="bbs-popup-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) closePopup(); }}>
          <div className="bbs-popup-dialog">
            {popupMode === 'view' ? renderPopupView() : renderPopupEdit()}
          </div>
        </div>
      )}

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
