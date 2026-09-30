# WebCC 모바일 프론트엔드 - Claude Code 지침

> 백엔드(router/db) 규칙은 루트 `CLAUDE.md` 참고. 여기는 모바일 프론트엔드 전용 규칙만 기술.

---

## 1. 프로젝트 구조

| 항목 | 내용 |
|---|---|
| 경로 | `H:\a.dev\webCC\mobile-frontend\` |
| 서버 배포 | `D:\webCC\mobile-frontend\dist\` |
| 접속 URL | `https://www.cube-tech.co.kr/webcc-mobile/` |
| 개발 포트 | 5174 (PC 프론트 5173과 충돌 방지) |
| 백엔드 API | PC와 동일한 FastAPI (포트 8000) 공유 |
| 빌드 | Vite 7 + vite-plugin-pwa |

### 디렉토리 (src/ 루트에 플랫하게 배치, 하위 폴더 금지)
```
src/
  main.jsx                 # React 진입점
  App.jsx                  # 앱 루트 (세션체크 + 메뉴 + 라우팅)
  index.css                # 전역 CSS 초기화
  MobileToolbar.jsx        # 공통 헤더 + 필터 패널
  mobileUtils.js           # numFmt, shortAmt, today, monthStart, BRAND, COLORS
  FavoriteMenuSection.jsx  # 즐겨찾기 메뉴
  DashboardShopMobile.jsx  # 매장 권한 대시보드
  DashboardHQMobile.jsx    # 본사/브랜드 대시보드
  {화면명}Mobile.jsx        # 업무 화면들
```

---

## 2. 새 화면 추가 절차

### 2-1. 화면 파일 생성
`src/{화면명}Mobile.jsx` 생성. MobileToolbar 사용 필수.

### 2-2. App.jsx PAGE_MAP 등록
```jsx
import 화면명Mobile from './화면명Mobile';

const PAGE_MAP = {
  m_xxx_rtv: 화면명Mobile,   // key = SYS_MENU.MENU_ID
};
```

### 2-3. DB 메뉴 등록
```sql
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group)
VALUES ('ALL', 'ALL', 'M', 'm_xxx_rtv', '화면명', 'N', 'm_business', 150, 0)
```

---

## 3. 화면 컴포넌트 규칙

### Props (PC와 다름)
```jsx
// 업무 화면: 3개
const 화면명Mobile = ({ user, onBack, onMenuOpen }) => { ... }

// 대시보드: 2개
const DashboardXxxMobile = ({ user, onMenuOpen }) => { ... }
```
- PC는 `{ user, onClose }` / 모바일은 `{ user, onBack, onMenuOpen }`

### 레이아웃 필수 패턴
```jsx
// 업무 화면 root: height:'100%' (100dvh 금지 - App.jsx가 관리)
<div style={{ display:'flex', flexDirection:'column', height:'100%',
              background:'#f4f6f9', fontFamily:"'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
  <MobileToolbar ... />
  <div style={{ flex:1, overflowY:'auto', padding:'8px 12px 0',
                WebkitOverflowScrolling:'touch' }}>
    {/* 카드 리스트 */}
  </div>
</div>
```

### 금지 패턴
```jsx
height: '100dvh'    // App.jsx가 관리, 업무 화면에서 사용 금지
maxWidth: 480       // App.jsx가 관리, 직접 지정 금지
import PageToolbar  // PC 전용, 모바일에서 사용 금지
import DataGrid     // PC 전용, 모바일에서 사용 금지
import './page-common.css'  // PC 전용 CSS, 모바일에서 import 금지
```

---

## 4. MobileToolbar 사용 규칙

모든 업무 화면은 반드시 MobileToolbar를 사용한다. 헤더/필터를 직접 구현하지 않는다.

### 필수 코드 패턴
```jsx
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, BRAND, today, monthStart } from './mobileUtils';

const [filters, setFilters] = useState({
  h_id: user?.h_id || '', s_id: user?.s_id || '',
  b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
});
const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });

<MobileToolbar
  user={user} title="화면명" filters={filters}
  onFilterChange={setFilters} onSearch={doSearch}
  onBack={onBack} onMenuOpen={onMenuOpen}
  dateMode="range" dates={dates} onDateChange={setDates}
>
  {/* 화면별 고유 UI만 children으로 */}
</MobileToolbar>
```

### dateMode 옵션

| dateMode | dates 형태 | 필터 패널 UI |
|---|---|---|
| `'none'` (기본) | 사용 안함 | 브랜드+매장만 |
| `'single'` | `{ date }` | 브랜드+매장 + 날짜 1개 |
| `'range'` | `{ fromDate, toDate }` | 브랜드+매장 + 프리셋 + 시작일~종료일 |

### buttons 옵션
```jsx
buttons={{ search: true }}                              // 조회만 (기본)
buttons={{ search: true, save: true }}                  // 조회 + 저장
buttons={{ search: true, save: true, new: true, delete: true }} // 전체
```

### children (화면별 고유 UI)
공통 스타일은 `filterStyles`를 import하여 사용:
```jsx
<div style={fs.row}>
  <div style={{ ...fs.radioBtn, ...(selected ? fs.radioBtnActive : {}) }}
    onClick={...}>라벨</div>
</div>
```

---

## 5. API 호출 패턴

```jsx
const doSearch = useCallback(async () => {
  const h_id = filters.h_id || user?.h_id || '';
  if (!h_id) { alert('본사 정보가 없습니다.'); return; }
  setLoading(true); setSearched(true);
  try {
    const params = new URLSearchParams({
      h_id, s_id: filters.s_id || '', b_id: filters.b_id || '',
      shop_id: filters.shop_id || 'ALL',
      fm_dt: dates.fromDate, to_dt: dates.toDate,
    });
    const res = await fetch(`/api/xxx/list?${params}`, { credentials: 'include' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.detail || '조회 실패');
      setData([]);
      return;
    }
    setData(await res.json());
  } catch (e) {
    alert('조회 오류: ' + e.message);
    setData([]);
  } finally {
    setLoading(false);
  }
}, [filters, dates, user]);
```

### 필수 규칙
- `credentials: 'include'` 필수 (세션 쿠키)
- `setLoading(false)`는 반드시 `finally`에서 호출
- 모바일 전용 API 필요 시 기존 라우터 파일에 엔드포인트 추가 (새 라우터 파일 금지)

---

## 6. 데이터 표시 패턴 (PC DataGrid 대체)

모바일에서는 DataGrid를 사용하지 않는다. 카드 리스트로 표시한다.

### 합계 바
```jsx
<div style={st.summaryBar}>
  <div style={st.summaryItem}>
    <span style={st.summaryLabel}>건수</span>
    <span style={st.summaryValue}>{numFmt(totals.cnt)}</span>
  </div>
  <div style={st.summaryDivider} />
  ...
</div>
```

### 카드 리스트
```jsx
<div style={{ flex:1, overflowY:'auto', padding:'8px 12px 0',
              WebkitOverflowScrolling:'touch' }}>
  {data.map((row, idx) => (
    <div key={idx} style={st.card}>
      {/* 카드 내용 */}
    </div>
  ))}
  <div style={{ height:'calc(16px + env(safe-area-inset-bottom))' }} />
</div>
```

### 그리드 리포트 (좌우 스크롤 테이블)
취소 조회 등 다건 데이터를 표 형식으로 볼 때 사용. 카드 리스트 대신 `<table>` + 좌우 스크롤.
```jsx
{/* 레이아웃: 그리드(flex:1) + 합계 바(하단 고정) */}
<div style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
  {/* 그리드 영역 */}
  <div style={{ flex:1, overflowY:'auto', overflowX:'auto',
                WebkitOverflowScrolling:'touch', padding:'4px 8px 0' }}>
    <table style={{ minWidth: totalWidth, borderCollapse:'collapse', fontSize:11 }}>
      <thead>
        <tr>{cols.map(c => <th key={c.key} style={st.th}>{c.label}</th>)}</tr>
      </thead>
      <tbody>
        {data.map((row, idx) => (
          <tr key={idx}>
            {cols.map(c => <td key={c.key} style={st.td}>{...}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </div>

  {/* 합계 바 - 하단 고정 */}
  <div style={{ ...st.summaryBar, borderTop:'1px solid #e5e7eb', flexShrink:0,
                paddingBottom:'calc(10px + env(safe-area-inset-bottom))' }}>
    ...
  </div>
</div>
```

#### 그리드 리포트 규칙
- 컬럼 정의: `{ key, label, width, align, fmt, num }` 배열로 관리
- `num: true` 컬럼은 `numFmt()` 자동 적용, `align: 'right'`
- 헤더(`th`): `position:'sticky', top:0` + 배경색 `#f0f2f5`
- 행 배경: 줄무늬(zebra) 사용 안함, 흰 배경 통일
- 합계 바: 화면 최하단 고정, safe-area 포함
- 참고 화면: `BsnCclTermMobile.jsx`

### 상세 보기 패턴
- **바텀시트**: 카드 클릭 시 아래에서 올라오는 패널 (`maxHeight:'75dvh'`, `borderRadius:'20px 20px 0 0'`)
- **아코디언**: 카드 클릭 시 카드 내부 펼침 (기간매출 분석 참고)

### 조회 상태 관리 (searched)
```jsx
const [searched, setSearched] = useState(false);

// 렌더링
{!searched
  ? '조회 버튼을 눌러 데이터를 조회하세요.'
  : data.length === 0
    ? '조회 결과가 없습니다.'
    : /* 데이터 표시 */}
```

---

## 7. 스타일 규칙

### 기본 원칙
- **CSS 파일 import 금지** - 인라인 스타일 객체(`const st = { ... }`)를 파일 하단에 모아서 관리
- Tailwind 사용 안함
- 공통 필터 스타일은 `MobileToolbar.filterStyles`에서 import

### 공통 색상
```jsx
import { BRAND, COLORS } from './mobileUtils';
// BRAND = '#00c896'
// COLORS = ['#00c896','#2563eb','#f59e0b','#ef4444','#8b5cf6', ...]
```

### 카드 스타일
```jsx
card: {
  background: '#fff', borderRadius: 12, padding: '12px 14px',
  marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
}
```

### Safe Area (iOS 노치/홈바)
```jsx
// 리스트 하단 여백
<div style={{ height:'calc(16px + env(safe-area-inset-bottom))' }} />
// 하단 네비 padding
paddingBottom: 'env(safe-area-inset-bottom)'
```

---

## 8. InfoTip 툴팁 (대시보드/차트 화면)

KPI 카드나 차트가 있는 화면은 모든 헤더에 InfoTip 추가 필수.

### 핵심 규칙
- `position: fixed` + `getBoundingClientRect()` 사용 (absolute 금지)
- `zIndex: 9999`
- 터치 이벤트 필수: `onTouchStart={e => { e.stopPropagation(); toggle(); }}`
- accent(어두운 배경) 카드: `<InfoTip text="..." light />`
- 위쪽 공간 96px 미만이면 아래쪽에 표시

---

## 9. 성능 원칙

| 규칙 | 이유 |
|---|---|
| 대시보드 `display:none` 유지 (언마운트 금지) | 화면 전환 시 API 재호출 방지 |
| `useCallback`으로 함수 메모이제이션 | 불필요한 리렌더링 방지 |
| `credentials:'include'` 필수 | 세션 쿠키 누락 시 401 무한 루프 방지 |
| 이미지/아이콘은 SVG 인라인 | 추가 네트워크 요청 없음 |
| `setLoading`은 반드시 `finally`에서 해제 | 에러 시 로딩 풀리지 않는 문제 방지 |

---

## 10. 빌드 및 배포

```bash
cd H:\a.dev\webCC\mobile-frontend
npm run build
# dist/ 폴더를 서버 D:\webCC\mobile-frontend\dist\ 로 복사
```

### PWA 규칙
- API 응답은 캐시하지 않음 (`runtimeCaching: NetworkOnly`)
- `base: '/webcc-mobile/'` 변경 금지

### Nginx (81번 + 443번 포트)
```nginx
location /webcc-mobile {
    alias  D:/webCC/mobile-frontend/dist;
    index  index.html;
    try_files $uri $uri/ /webcc-mobile/index.html;
}
```
