/**
 * ShopCfgCdposPreview - 화면 버튼(CDPOS 유형)의 실제 배치 미리보기
 *
 * CubeStation ComponentDesignCret.jsx 의 CDPOS 부분을 옮겼다 (H:\a.dev\CDPos 실제 소스 기준 규칙).
 *   - 기능버튼 / 결제버튼 / 메인버튼: 버튼 개수만큼 전체 폭을 균등분할.
 *     사용=Y·보임=N 행은 자리를 공란으로 남기고 다음 버튼이 이어서 배치된다.
 *   - 상품기능버튼: 수량±/취소 4개는 화면에 항상 고정 → 그 외 최대 4개만 보인다.
 *   - 대형버튼: 기능버튼과 같은 카탈로그, 최대 1개.
 * 행 키는 소문자(매장 설정 페이로드 규약)다.
 */

export const CDPOS_POPUP_AREA_IDS = new Set(['BSN_ODR#FT#BT', 'BSN_ODR#FCT#BT', 'BSN_CRG#BT1', 'BSN_ODR#QUICK#BODY']);
const CDPOS_FIXED_FT_CODES = new Set(['GOODS#A1', 'BG#QTY_PLUS', 'BG#QTY_MINUS', 'BG#CANCEL']);
// 보임=N 행도 공란 슬롯으로 남기는 영역 (CubeStation cd_pos_buttons_db._DP_BLANK_GROUPS 와 같다)
const DP_BLANK_AREA_IDS = new Set(['BSN_MST#BT', 'BSN_ODR#FCT#BT', 'BSN_CRG#BT1']);

const bySort = (a, b) => (Number(a.sort_no) || 0) - (Number(b.sort_no) || 0);

/* 실제 화면 필터: 사용=Y 이고(공란 영역 제외) 보임=Y, 순서대로 */
export function filterRowsForArea(areaId, rows) {
  const live = (rows || []).filter(r => (r.live_yn ?? 'Y') === 'Y');
  const shown = DP_BLANK_AREA_IDS.has(areaId) ? live : live.filter(r => (r.cpt_dp_yn ?? 'Y') === 'Y');
  return [...shown].sort(bySort);
}

const stripGroupPrefix = s => (s || '').replace(/^그룹\)\s*/, '');
const isCdposGroup = fct => (fct || '').startsWith('GBT#');

/* 명칭이 비면 기능 카탈로그 이름으로 — 실제 화면과 같다 */
export function cdposLabel(row, nameMap) {
  const raw = row.cpt_nm || (nameMap || {})[row.cpt_fct] || row.cpt_fct || '';
  return isCdposGroup(row.cpt_fct) ? stripGroupPrefix(raw) : raw;
}

const CDPOS_PAY_ICON_TYPE = {
  CRG_CRT: 'card', PAY_CARD: 'card',
  PAYPRO: 'qr', PAY_SIMPLE: 'qr', ZEROPAY: 'qr', KAKAOPAY: 'qr', PAY_ZEROPAY: 'qr', PAY_KAKAOPAY: 'qr',
  CRG_CASH_RCT: 'receipt', PUBLISH_CASH_RECEIPT: 'receipt',
  CRG_OLN: 'bank',
  CRG_VCR: 'ticket',
  CRG_PPTC: 'wallet', CRG_PPTC_RCG: 'wallet', PAY_PREPAID: 'wallet',
  CRG_TML: 'calculator', PAY_VAN_EXT: 'calculator',
  CRG_CASH: 'cash',
  CRG_CMT: 'check', CRG_CMT_RCT: 'check', CHECKOUT: 'check',
};

const SVG = {
  width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
};

function CdposPayIcon({ type }) {
  switch (type) {
    case 'card':
      return (<svg {...SVG}><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>);
    case 'qr':
      return (<svg {...SVG}><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><line x1="14" y1="14" x2="14" y2="21" /><line x1="21" y1="14" x2="21" y2="21" /><line x1="14" y1="17.5" x2="21" y2="17.5" /></svg>);
    case 'receipt':
      return (<svg {...SVG}><path d="M6 2h12v18l-2-1.2L14 20l-2-1.2L10 20l-2-1.2L6 20V2z" /><line x1="9" y1="7" x2="15" y2="7" /><line x1="9" y1="11" x2="15" y2="11" /></svg>);
    case 'bank':
      return (<svg {...SVG}><path d="M3 10l9-6 9 6" /><line x1="4" y1="10" x2="20" y2="10" /><line x1="5" y1="10" x2="5" y2="19" /><line x1="12" y1="10" x2="12" y2="19" /><line x1="19" y1="10" x2="19" y2="19" /><line x1="3" y1="21" x2="21" y2="21" /></svg>);
    case 'ticket':
      return (<svg {...SVG}><path d="M3 8a2 2 0 0 1 0 4v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3a2 2 0 0 1 0-4V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v3z" /><line x1="12" y1="5" x2="12" y2="19" strokeDasharray="2 2" /></svg>);
    case 'wallet':
      return (<svg {...SVG}><path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" /><rect x="3" y="7" width="18" height="13" rx="2" /><circle cx="16" cy="13.5" r="1.3" fill="currentColor" stroke="none" /></svg>);
    case 'calculator':
      return (<svg {...SVG}><rect x="4" y="2" width="16" height="20" rx="2" /><line x1="8" y1="6" x2="16" y2="6" /><line x1="8" y1="11" x2="8" y2="11.01" /><line x1="12" y1="11" x2="12" y2="11.01" /><line x1="16" y1="11" x2="16" y2="11.01" /><line x1="8" y1="15" x2="8" y2="15.01" /><line x1="12" y1="15" x2="12" y2="15.01" /><line x1="16" y1="15" x2="16" y2="15.01" /></svg>);
    case 'cash':
      return (<svg {...SVG}><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="3" /></svg>);
    case 'check':
      return (<svg {...SVG}><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.5 2.5 5.5-6" /></svg>);
    case 'trash':
      return (<svg {...SVG}><line x1="4" y1="7" x2="20" y2="7" /><path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13" /><path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" /></svg>);
    case 'minus':
      return (<svg {...SVG}><line x1="5" y1="12" x2="19" y2="12" /></svg>);
    case 'plus':
      return (<svg {...SVG}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>);
    default:
      return (<svg {...SVG}><circle cx="12" cy="12" r="9" /><path d="M12 6.5v11M9 9.3c0-1.3 1.2-2.3 3-2.3s3 .9 3 2c0 2.6-6 1.3-6 3.9 0 1.1 1.2 2.1 3 2.1s3-1 3-2.3" /></svg>);
  }
}

/* 기능버튼 / 결제버튼 — 버튼 개수만큼 균등분할, 보임=N 은 공란 */
function CdposGrid6({ rows, label, tall }) {
  return (
    <div className="cdpos-slotgrid static">
      <div className="cdpos-slotgrid-head"><span>{label} · 버튼 개수만큼 균등분할</span></div>
      <div className="cdpos-slotgrid-cells"
           style={rows.length > 0 ? { gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` } : undefined}>
        {rows.length === 0
          ? <div className="cdpos-slot-placeholder">등록된 버튼 없음</div>
          : rows.map((b, i) => (
            (b.cpt_dp_yn ?? 'Y') !== 'Y'
              ? <div key={i} className={`cdpos-slot${tall ? ' tall' : ''} empty`} aria-hidden="true" />
              : (
                <div key={i} className={`cdpos-slot${tall ? ' tall' : ''}`}>
                  {isCdposGroup(b.cpt_fct) && <span className="cdpos-slot-badge">그룹</span>}
                  {tall && <span className="cdpos-slot-icon"><CdposPayIcon type={CDPOS_PAY_ICON_TYPE[b.cpt_fct] || 'dollar'} /></span>}
                  <span className="cdpos-slot-text">{b._label}</span>
                </div>
              )
          ))}
      </div>
    </div>
  );
}

/* 상품기능버튼 — 좌측 고정 스테퍼 옆, 최대 4개 */
function CdposFtBt({ rows }) {
  const dynamicRows = rows.filter(r => !CDPOS_FIXED_FT_CODES.has(r.cpt_fct));
  const fixedRows = rows.filter(r => CDPOS_FIXED_FT_CODES.has(r.cpt_fct));
  const shown = dynamicRows.slice(0, 4);
  const overflow = dynamicRows.length - shown.length;
  return (
    <div className="cdpos-ftbt static">
      <div className="cdpos-slotgrid-head">
        <span>상품기능버튼 · 최대 4개까지 보임</span>
        {overflow > 0 && <span className="cdpos-overflow-warn">⚠ {overflow}개 화면에 표시 안 됨</span>}
      </div>
      <div className="cdpos-ftbt-row">
        <div className="cdpos-stepper" title="설정과 무관하게 화면에 항상 고정 표시됩니다">
          <span className="cdpos-stepper-seg cdpos-stepper-trash"><CdposPayIcon type="trash" /></span>
          <span className="cdpos-stepper-seg cdpos-stepper-minus"><CdposPayIcon type="minus" /></span>
          <span className="cdpos-stepper-seg cdpos-stepper-qty">1</span>
          <span className="cdpos-stepper-seg cdpos-stepper-plus"><CdposPayIcon type="plus" /></span>
        </div>
        {shown.length === 0
          ? <div className="cdpos-slot-placeholder">등록된 버튼 없음</div>
          : shown.map((b, i) => <div key={i} className="cdpos-slot small neutral">{b._label}</div>)}
      </div>
      {fixedRows.length > 0 && (
        <div className="cdpos-fixed-note">
          ⚠ {fixedRows.map(r => r._label).join(', ')} 은(는) 화면에 항상 고정 버튼(휴지통/수량±)으로 표시되고, 여기서 등록해도 반영되지 않습니다.
        </div>
      )}
    </div>
  );
}

/* 대형버튼 — 기능+결제 버튼을 합친 세로 크기, 최대 1개 */
function CdposQuickBody({ rows }) {
  const b = rows[0];
  return (
    <div className="cdpos-quickbody static">
      <div className="cdpos-slotgrid-head"><span>대형버튼 · 기능버튼과 같은 기능, 최대 1개</span></div>
      <div className={`cdpos-quickbody-cell${!b ? ' empty' : ''}`}>
        {b ? <span className="cdpos-slot-text">{b._label}</span>
           : <span className="cdpos-slot-placeholder">등록된 버튼 없음</span>}
      </div>
    </div>
  );
}

/* 주문화면 스크린샷 위 팝업 — 고른 영역의 실제 배치를 가운데 크게 보여준다 */
export function CdposPreviewPopup({ areaId, rows, nameMap, onClose }) {
  const list = filterRowsForArea(areaId, rows).map(r => ({ ...r, _label: cdposLabel(r, nameMap) }));
  return (
    <>
      <div className="cdpos-preview-backdrop" onClick={onClose} />
      <div className="cdpos-preview-popup" role="dialog" aria-label="실제 화면 미리보기">
        <button type="button" className="cdpos-preview-close" onClick={onClose} aria-label="닫기">✕</button>
        {areaId === 'BSN_ODR#FT#BT' && <CdposFtBt rows={list} />}
        {areaId === 'BSN_ODR#FCT#BT' && <CdposGrid6 rows={list} label="기능버튼" />}
        {areaId === 'BSN_CRG#BT1' && <CdposGrid6 rows={list} label="결제버튼" tall />}
        {areaId === 'BSN_ODR#QUICK#BODY' && <CdposQuickBody rows={list} />}
      </div>
    </>
  );
}

/* CDPOS 메인화면 — 좌석보드(장식) + 하단 메인버튼 행. 매칭되는 스크린샷이 없어 모양으로 그린다 */
export function CdposMainSchematic({ rows, nameMap, selected, onClick }) {
  const list = filterRowsForArea('BSN_MST#BT', rows).map(r => ({ ...r, _label: cdposLabel(r, nameMap) }));
  return (
    <div className="cdpos-schematic cdpos-schematic-main">
      <div className="cdpos-board-placeholder">
        <div className="cdpos-board-hint">좌석 보드 (배치는 매장 프로그램의 "테이블 화면 구성"에서 편집)</div>
        <div className="cdpos-board-grid">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="cdpos-table-cell" />)}
        </div>
      </div>
      <div className={`cdpos-mstbt${selected ? ' selected' : ''}`} onClick={onClick}>
        <div className="cdpos-slotgrid-head">
          <span>메인 버튼 (좌석보드 하단)</span>
          <span className="cdpos-overflow-note">보임OFF 자리는 공란</span>
        </div>
        <div className="cdpos-mstbt-row"
             style={list.length > 0 ? { gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` } : undefined}>
          {list.length === 0
            ? <div className="cdpos-slot-placeholder">등록된 버튼 없음</div>
            : list.map((b, i) => (
              (b.cpt_dp_yn ?? 'Y') !== 'Y'
                ? <div key={i} className="cdpos-slot small empty" aria-hidden="true" />
                : (
                  <div key={i} className="cdpos-slot small">
                    {isCdposGroup(b.cpt_fct) && <span className="cdpos-slot-badge">그룹</span>}
                    <span className="cdpos-slot-text">{b._label}</span>
                  </div>
                )
            ))}
        </div>
      </div>
    </div>
  );
}
