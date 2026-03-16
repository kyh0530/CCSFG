프로젝트명: webCC

서버 환경: 윈도우 서버, Nginx(81번 포트) 사용 중 (기존 PHP 시스템과 겸용 운영 예정)
백엔드: Python FastAPI (포트 8000), 가상환경(venv) 사용
프론트엔드: React + Vite, 하위 경로 /webcc/로 설정 및 빌드 완료

핵심 원칙: >
1. 모든 코드는 한국어로 설명할 것.
2. PB의 DataWindow 소스(SRD)를 던지면 React(AG-Grid 등)와 FastAPI 엔드포인트 코드로 변환해 줄 것.
3. db_common.py의 get_db() Depends 패턴에 맞춰 db 연결을 한다.

## PB 화면 변환 체크리스트

### 1. 파일 구조 (3파일 분리 필수)
화면 하나당 반드시 3개 파일로 분리한다:
- {화면명}.jsx        : React 화면 컴포넌트
- {화면명}_router.py  : FastAPI 라우터 (인증, 파라미터 검증, 에러 처리만)
- {화면명}_db.py      : DB 함수 (SQL 쿼리, 결과 변환)

라우터에서 db 함수를 import하여 호출한다:
  from {화면명}_db import fetch_xxx
  conn: pyodbc.Connection = Depends(get_db)

### 2. React 레이아웃 (스크롤/합계 누락 방지)
DataGrid의 스크롤과 하단 합계가 정상 동작하려면
부모가 반드시 고정 높이를 가져야 한다.

모든 화면의 최외곽 구조는 아래 패턴을 따른다:
```jsx
<div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
  <PageToolbar ...>
    {/* 날짜, 라디오 등 추가 조건 */}
  </PageToolbar>

  {/* ★ 그리드 wrapper: flex:1 + minHeight:0 필수 */}
  <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
    <DataGrid ... />
  </div>
</div>
```

### 3. 공통 컴포넌트 사용 필수 (상세)
- DataGrid.jsx    : 그리드 (우클릭 메뉴, 엑셀, 컬럼 리사이즈, 정렬, 합계)
- useGridConfig.js : 그리드 레이아웃 저장/로드
- PageToolbar.jsx

#### PageToolbar.jsx 사용 패턴
모든 화면은 반드시 PageToolbar를 import하여 사용한다.
toolbar를 직접 HTML로 구현하지 않는다.

Props:
  - user         : Mdi에서 전달받는 로그인 사용자 정보
  - filters      : { h_id, s_id, b_id, shop_id } state
  - onFilterChange: setFilters (브랜드→지사→매장 캐스케이드 자동 처리)
  - buttons      : { new, search, delete, save, close } 각 true/false
  - onButton     : (action) => void
  - children     : 날짜, 라디오 등 화면별 추가 조건 (toolbar-extra 영역에 삽입)

필수 코드 패턴:
```jsx
import PageToolbar from './PageToolbar';

const 화면명 = ({ user, onClose }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });

  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

  return (
    <PageToolbar
      user={user}
      filters={filters}
      onFilterChange={setFilters}
      buttons={{ new: false, search: true, delete: false, save: false, close: true }}
      onButton={onButton}
    >
      {/* 화면별 추가 조건: 날짜, 라디오 등 */}
    </PageToolbar>
  );
};
```

#### 화면 컴포넌트 Props 규칙
Mdi에서 전달하는 props는 반드시 아래 두 개를 받는다:
  - user   : 로그인 사용자 정보 (h_id, s_id, ccu_st, branch_yn 등)
  - onClose: 탭 닫기 콜백

PB의 dw_shop(uo_ss_shop_dddw_rtv)에 해당하는 드롭다운은
PageToolbar 내부에서 자동 처리되므로 별도 구현하지 않는다.

#### children 작성 규칙 (toolbar-extra 영역)

PageToolbar가 children을 자동으로 toolbar-extra 안에 배치하므로,
children 내부에서는 toolbar-extra를 직접 사용하지 않는다.

허용 클래스:
  - toolbar-date        : 날짜 입력 (label + input[type=date])
  - toolbar-radio-group : 라디오 버튼 그룹
  - filter-label        : 추가 드롭다운/텍스트 라벨

children 내부 요소들은 형제로 나열하면 gap:12px로 자동 정렬된다.

[올바른 예시]
<PageToolbar ...>
  <div className="toolbar-date">
    <span>기준</span>
    <input type="date" ... />
    <span>~</span>
    <input type="date" ... />
  </div>
  <div className="toolbar-date">
    <span>대비</span>
    <input type="date" ... />
    <span>~</span>
    <input type="date" ... />
  </div>
  <div className="toolbar-radio-group">
    <label><input type="radio" ... /><span>VAT제외</span></label>
    <label><input type="radio" ... /><span>VAT포함</span></label>
  </div>
</PageToolbar>

[금지 패턴]
- children 안에 toolbar-extra 중첩 사용
- children 안에 인라인 style로 borderLeft, paddingLeft 오버라이드
- children 안에 toolbar-left, toolbar-right 등 레이아웃 클래스 사용

### 4. PB DataWindow 변환 규칙
- column: visible="1"인 컬럼만 COLUMNS 배열에 포함
- compute(band=detail): 프론트에서 계산 필드로 추가 (예: cal_real_amt)
- compute(band=footer): DataGrid showFooter=true로 자동 합계 (type:'num' 컬럼)
- sort: SQL ORDER BY로 변환
- arguments: API 쿼리 파라미터로 변환
- CASE WHEN 동적 필터: PB의 :파라미터를 ? 바인딩으로 변환
- datetime 컬럼: DB에서 조회 후 isoformat() 문자열로 변환
- format: 날짜는 dateFmt, 시간은 timeFmt 등 format 함수 지정

### 5. 컬럼 정의 규칙
```jsx
{ key: 'db_column',  label: 'PB헤더텍스트',  width: 숫자,  type: 'num' }
```
- type: 'num' → 자동 천단위 콤마, 자동 우측 정렬, 합계 대상 (align 별도 지정 불필요)
- align: 'center' | 'right' | 생략(left) — type:'num' 외 컬럼에만 필요
- format: 커스텀 포맷 함수 (dateFmt, timeFmt 등)

### 6. 불필요 기능 판단
변환 시 아래 항목은 사용자에게 확인 후 제거/유지 결정:
- ERP 전송 등 외부 시스템 연동
- 인쇄/프리뷰 (dw_print)
- 특정 사용자만 보이는 버튼 (sct.suserid 분기)
