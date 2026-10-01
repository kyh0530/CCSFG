/**
 * 패널·상단 접기 공용 (PanelFold.jsx) — 1024×768 POS 화면 대응
 * 사용 화면: 상품PLU 관리(GoodsEasyCret), 세트상품 등록(GoodsAddFctCret)
 * 스타일: page-common.css (.top-fold-*, .fold-*)
 *
 * 상단 접기 사용법
 *   <div className={topOpen ? '' : 'top-folded'} style={최외곽}>
 *     <div className="toolbar-dates-below top-fold-wrap">
 *       <PageToolbar ...>...</PageToolbar>
 *       <TopFoldToggle open={topOpen} onToggle={() => setTopOpen(v => !v)} />
 *     </div>
 *   접으면 화면 제목(Mdi .page-header)과 툴바 2열(조회조건)을 숨기고 1열(브랜드·매장 + 버튼)만 남긴다.
 */
import './page-common.css';

/* 상단 접기/펼치기 손잡이 — 툴바 아래 구분선 가운데 (접혀도 같은 자리) */
export const TopFoldToggle = ({ open, onToggle }) => (
  <button type="button" className="top-fold-toggle" onClick={onToggle}
    title={open ? '화면 제목과 조회조건을 접어 작업 화면을 넓힙니다' : '화면 제목과 조회조건을 다시 펼칩니다'}>
    {open ? '상단 접기 ▲' : '상단 펼치기 ▼'}
  </button>
);

/* 접힌 패널 세로 띠 — 띠 전체가 펼치기 버튼 (화살표만으로는 모르는 운영자가 많아 글자로 표시)
   side: 패널이 화면 어느 쪽에 붙어 있는지 ('right' = 오른쪽 패널 «, 'left' = 왼쪽 패널 »)
   className: 색상 변형 (기본 파랑, 예: PLU 상품 마스터 'master' 초록) */
export const FoldedRail = ({ label, className = '', side = 'right', onOpen }) => (
  <button type="button" className={`fold-rail ${className}`} onClick={onOpen} title={`${label} 펼치기`}>
    <span className="fold-rail-icon">{side === 'left' ? '»' : '«'}</span>
    <span className="fold-rail-text">{label} 펼치기</span>
  </button>
);
