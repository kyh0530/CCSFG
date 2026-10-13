# WebCC 프로젝트 - Claude Code 지침

## 프로젝트 개요
PowerBuilder(PB) 기반 POS 관리 시스템을 React + FastAPI로 전환하는 프로젝트.
PB의 DataWindow 소스(SRD/SRW)를 던지면 React + FastAPI 코드로 변환한다.

## 서버 환경
- 윈도우 서버, Nginx(81번 포트), 기존 PHP 시스템과 겸용 운영
- 백엔드: Python FastAPI (포트 8000), 가상환경(venv), pyodbc(동기 드라이버)
- 프론트엔드: React + Vite, 하위 경로 `/webcc/`
- DB: SQL Server

## ⚠ 절대 금지 원칙 (최우선)
0. **🚨 운영 DB CRUD/DDL 절대 금지 (최최우선)** – AI(Claude)는 운영 DB 에 `INSERT/UPDATE/DELETE/MERGE/TRUNCATE/DROP/ALTER` 를 **어떤 상황에서도** 실행하지 말 것. 개발 중·디버깅 중·테스트 중·`BEGIN TRAN`+`ROLLBACK` 보장·1행만 등 **모든 예외 없음**. **사용자에게 허락을 요청하지도 말 것** (이미 거절됨). 디버깅은 ① 코드 정적 분석 ② 가설 수립 ③ SQL 만 사용자에게 제공하여 사용자가 직접 실행 — 이 3단계만 허용. 운영 DB SELECT/스키마 조회도 자제하고, 필요 시 SQL 만 안내. **데이터 변경은 오직 백엔드 API 정상 경로로만**.
1. **서버 과부하 절대 금지** – 풀스캔 금지, WHERE+인덱스 필수, SELECT * 금지, 프론트 중복 호출 방지(→§9)
2. **DB Lock 절대 금지** – WITH(NOLOCK) 필수(→§3), `ISNULL(col,'') <> ''` 대신 `col IS NOT NULL AND col <> ''`, 임시 테이블(#temp) 사용 금지(→§10)
3. **메모리 누수 절대 금지** – useAbort 필수(→§9), useEffect 정리 함수, cleanup 필수
4. **DB 세션 점유 최소화** – get_db() Depends 패턴(→§2), conn.timeout=120s 이중 보호(→§10)
5. **같은 로직 중복 구현 금지 → 공통 모듈** – 2곳 이상에서 쓰는 SQL·계산·검증·화면 부품은 공통 모듈에 한 번만, 신규 개발 전 grep 으로 기존 구현 먼저 확인(→§4)

## 핵심 원칙
1. **모든 설명은 한국어로** — 응답, 진행 안내, 계획서, 사고 과정, 서브에이전트 지시·보고 요약까지 전부 포함 (코드·식별자·원문 인용만 예외)
2. **작업 전 지침·메모리 확인 필수** — 작업 시작 전 이 CLAUDE.md의 관련 절과 MEMORY.md의 관련 항목을 먼저 확인하고, 계획서/완료 보고에 어떤 지침·메모리를 따랐는지 명시한다
3. PB DataWindow → React(DataGrid) + FastAPI 엔드포인트로 변환

---

## 1. 파일 구조 (3파일 분리 필수)

화면 하나당 반드시 3개 파일:
```
{화면명}.jsx          → React 화면 컴포넌트
{화면명}_router.py    → FastAPI 라우터 (인증, 파라미터 검증, 에러 처리)
{화면명}_db.py        → DB 함수 (SQL 쿼리, 결과 변환)
```

---

## 2. 라우터 (router.py) 규칙

### 인증은 `_get_username` 헬퍼로 통일
```python
def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")
```
```python
# ❌ 금지
session = getattr(request, "session", {}) or {}           # 세션 직접 접근
def get_list(h_id: str, ...):                              # request 파라미터 없이 인증 생략
```

### 파라미터는 Query()로 명시
```python
h_id:    str = Query(...,   description="본사 ID"),           # 필수
shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"), # 선택
```

### try/except 에러 처리 필수 · def 사용 (async 금지)
```python
# ✅
def get_list(..., conn: pyodbc.Connection = Depends(get_db)):
    try:
        return fetch_xxx(conn, ...)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
```

### main.py 라우터 등록
새 라우터 생성 시 반드시 main.py에 등록.

---

## 3. DB 함수 (db.py) 규칙

### conn은 pyodbc.Connection 객체
```python
# ❌ def fetch_xxx(conn_str: str, ...):
# ✅ def fetch_xxx(conn: pyodbc.Connection, ...):
#        cur = conn.cursor()
```

### SELECT 문 WITH(NOLOCK) 필수
모든 SELECT에 붙인다. JOIN 시 모든 테이블에 각각. 예외: INSERT/UPDATE/DELETE 대상.
```sql
SELECT a.col, b.col
FROM TABLE_A a WITH(NOLOCK)
JOIN TABLE_B b WITH(NOLOCK) ON a.id = b.id
```

### 데이터 타입 변환
```python
# datetime → isoformat()
if hasattr(val, 'isoformat'): val = val.isoformat()

# Decimal → float/int
if isinstance(val, Decimal): val = int(val) if val == int(val) else float(val)

# ntext 비교 시 CAST 필수
# WHERE CAST(cca_id AS NVARCHAR(100)) = ?
```

### cur.description 위치 주의
fetchone() 전에 columns를 먼저 추출:
```python
columns = [desc[0] for desc in cur.description]
row = cur.fetchone()
```

### shop_id 'ALL' 처리. 상황에 따라 다름. 사용자에게 질문
```sql
AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
```
`?`에 shop_id를 **2번** 바인딩.

---

## 4. import 규칙

### 순환 참조 기준으로 import 위치 결정

| import 대상 | 순환 참조 | import 위치 |
|---|---|---|
| `{화면명}_db`, `common_db` | 없음 | **파일 상단** |
| `main.py` (_get_current_session) | **있음** | **함수 내부** |

### 파일명 정확히 사용 (임의 변경 금지)
- DB: `common_db.py` (get_db, get_conn, get_center_conn_str)
- 라우터: `common_router.py`, `common_shop_router.py`, `common_shop_db.py`
- 프론트: `fetchUtils.js` (useAbort, apiFetch, apiFetchRaw), `formatUtils.js` (numFmt, fmtW, shortAmt, fmtMan, fmtPct), `ClearableInput.jsx` (ClearableInput, INPUT_STYLE)

### 공용 모듈 우선 사용 (중복 정의 금지)
신규 화면 작성 시 아래 공용 자산을 **반드시 import해서 사용**한다. 화면 내부에 const로 재정의 금지.

| 용도 | 공용 자산 | 위치 |
|---|---|---|
| 입력박스 표준 스타일 | `INPUT_STYLE` (height:26, fontSize:12, border:1px #ccc, radius:3, padding:'0 6px') | `ClearableInput.jsx` |
| × 지우기 버튼 달린 input | `<ClearableInput />` | `ClearableInput.jsx` |
| placeholder 흐린 색상 (#cbd5e1) | `className="placeholder-faint"` | `page-common.css` |
| 다이얼로그 (alert/confirm) | `AlertDialog`, `ConfirmDialog` | `AlertDialog.jsx`, `ConfirmDialog.jsx` |
| 날짜 범위 | `DateRangePicker` | `DateRangePicker.jsx` |
| 숫자/금액 포맷 | `numFmt, fmtW, shortAmt, fmtMan, fmtPct` | `formatUtils.js` |
| API 호출 | `useAbort, apiFetch, apiFetchRaw` | `fetchUtils.js` |
| 가상스크롤 (모바일) | `<VirtualList />` | `VirtualList.jsx` (mobile-frontend) |

```jsx
// ❌ 금지 - 화면 내 const 재정의 / 인라인 스타일 중복
const inputStyle = { height: 26, fontSize: 12, ... };
<input style={inputStyle} placeholder="검색" />

// ✅ 공용 모듈 import
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
<ClearableInput
  value={kw} onChange={e => setKw(e.target.value)} onClear={() => setKw('')}
  placeholder="검색" className="placeholder-faint"
  style={{ ...INPUT_STYLE, width: 120 }}
/>
```

**검색·필터 input**은 ClearableInput 사용 권장(× 클리어 버튼 자동). **다이얼로그/등록 화면의 일반 텍스트 input**도 placeholder가 있으면 `className="placeholder-faint"` 적용.

### 같은 로직 중복 구현 금지 → 공통 모듈 (2026-10-02 사용자 지시)
위 표(화면 부품)만이 아니라 **SQL·계산 공식·검증·채번·코드 매핑**까지 같은 로직을 **2곳 이상**에서 쓰면 공통 모듈에 한 번만 만들고, 각 화면·라우터는 호출만 한다.

#### 신규 개발 전 먼저 확인
- 같은 API 호출·SQL·계산·검증이 이미 있는지 `backend/`, `frontend/src/`, `mobile-frontend/src/` 세 곳을 grep 으로 확인한다.
- 있으면 기존 공통 모듈을 쓰거나 공통 모듈로 합친다. 공통화가 맞는지, 새 공용 파일을 어디에 둘지 판단이 서지 않으면 **질문 후 개발**.

#### 공통 모듈 위치

| 구분 | 주요 공통 모듈 |
|---|---|
| 백엔드 (PC·모바일 공용) | `common_db.py`(연결·`build_shop_filter`·그리드 설정), `common_shop_db.py`(본사·브랜드·지사·매장 목록), `mask_utils.py`(개인정보 마스킹), `label_print/barcode_rule_db.py`(`generate_barcode`, →§18), `ai/core/`(AI 공통, →§20) |
| PC 화면 `frontend/src/` | 위 §4 표 + `goodsSaveUtils.js`(상품 대량 저장·분배), `PanelFold.jsx`(상단·패널 접기), `shiftUtils.jsx`(근무 시프트 색·배지), `aiUtils.js`(AI 화면), `labelPrintUtils.js`(라벨 인쇄), `zipUtils.js` |
| 모바일 `mobile-frontend/src/` | `fetchUtils.js`, `formatUtils.js`·`mobileUtils.js`, `MobileToolbar.jsx`, `VirtualList.jsx`, `AlertDialog.jsx`·`ConfirmDialog.jsx` |

- 공용 파일 상단 주석에 **용도와 사용 화면**을 적는다 (`PanelFold.jsx`·`goodsSaveUtils.js` 형식). 공용 파일을 고칠 때는 사용처를 grep 으로 모두 찾아 영향 범위를 확인한다.

#### PC ↔ 모바일 공통은 백엔드에
`frontend`와 `mobile-frontend`는 따로 빌드하는 별도 프로젝트라 JS 파일을 서로 import 할 수 없다.
- 두 쪽이 같이 써야 하는 **규칙·계산(채번, 금액 공식, 저장 전 검증, 코드 → 이름 매핑)은 백엔드에 한 번** 두고, 화면은 API 결과만 쓴다.
  예: 바코드 자동생성 `/api/barcode-rule/generate` — PC `GoodsRetailCret`·모바일 `GoodsRetailCretMobile` 이 같은 엔드포인트 호출.
- 숫자 포맷처럼 화면 쪽에 둘 수밖에 없는 것만 PC·모바일에 각각 두되, 결과가 같도록 맞춘다.

#### 다른 저장소와 겹치는 로직
CubeStation·신화 전용 저장소 등 다른 저장소와는 import 로 공유할 수 없다.
- 원본 저장소를 하나로 정하고, 복사본 맨 위에 원본 위치와 "수정은 원본에서" 주석을 단다. 수정은 원본에서 한 뒤 다시 복사한다.
  예: `backend/receipt_parser.py` (CubeStation 원본 복사본)
- 여러 저장소가 같은 규약을 각자 구현한 경우(QR 카드 코드 등)는 한 곳을 고칠 때 나머지도 함께 고치거나 사용자에게 알린다.

#### 기존 복사본을 발견하면
- 수정하는 김에 공통 모듈로 합친다. 합치면서 드러난 화면별 차이(인자·조건·컬럼)는 **임의로 통일하지 말고 보고·질문**한다.
- 합치면서 기존 화면 동작이 바뀌면 update_list(→§19)에 적는다.

#### 사례
- ❌ 순매출 공식(`b_real_amt - b_dst_amt`)이 화면마다 SQL 에 따로 적혀 있어, 공식을 확정할 때 대시보드·분석·CRM 14개 파일을 하나씩 고쳤다. 같은 시간대 집계를 따로 쓴 객단가 추이에는 `sbt_st='STS'` 조건이 빠져 금액이 약 1.9배로 나오고 있었다 (2026-10-01.03).
- ✅ 상품PLU 관리 안에만 있던 상단 접기를 `PanelFold.jsx` + `page-common.css` 로 옮겨 세트상품 등록이 같이 쓴다 (2026-09-30.33).
- ✅ 외식형·유통형 상품등록이 대량 저장 절차를 `goodsSaveUtils.js` 하나로 공유한다.

---

## 5. React 컴포넌트 (jsx) 규칙

### 화면 Props: `{ user, onClose }`
### filters 초기값은 반드시 `user`에서
```jsx
const [filters, setFilters] = useState({
  h_id: user?.h_id || '', s_id: user?.s_id || '',
  b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
});
```
대리점·admin 계정은 대시보드 상단 **기본 매장**에서 고른 값이 `Mdi.jsx`에서 `user`(h_id/s_id/b_id/shop_id)에 덮어써져 화면에 전달된다(`pageUser`). 이 패턴을 지켜야 새 화면에서도 기본 매장이 자동 선택된다. 하드코딩(`shop_id: 'ALL'` 고정 등) 금지.

### 브랜드·매장 유효성 검사
```jsx
if (!filters.s_id) { alert('브랜드를 선택하세요.'); return; }
if (!filters.shop_id || filters.shop_id === 'ALL') { alert('매장을 선택하세요.'); return; }
```
예외: 전체 매장 합산 조회를 허용하는 화면은 `shop_id` 체크 생략 가능.

### 최외곽 레이아웃 패턴
```jsx
<div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
  <PageToolbar ... />
  <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>  {/* ★ 필수 */}
    <DataGrid ... />
  </div>
  <LoadingOverlay show={loading} />
</div>
```

### PageToolbar 사용 필수
toolbar를 직접 HTML로 구현하지 않는다.
- children은 `toolbar-extra` 안에 자동 배치
- **허용 클래스**: `toolbar-date`, `toolbar-radio-group`, `filter-label`
- **금지**: children 안에 `toolbar-extra` 중첩, `toolbar-left`/`toolbar-right`, 인라인 borderLeft/paddingLeft

### PageToolbar 2줄 레이아웃 (toolbar-dates-below)
화면별 조건(children)이 많을 경우 반드시 **2줄 레이아웃** 적용:
- **1열**: 브랜드·지사·매장 선택 + 5개 고정 버튼(신규/조회/삭제/저장/닫기)이 오른쪽 끝
- **2열**: 화면별 조건 (라디오, 드롭다운, 검색 입력 등)

`toolbar-dates-below` 클래스를 PageToolbar 바깥에 wrapper div로 감싼다:
```jsx
<div className="toolbar-dates-below">
  <PageToolbar ...>
    {/* children은 2열로 자동 배치 */}
  </PageToolbar>
</div>
```
```jsx
// ❌ PageToolbar에 직접 className 지정
<PageToolbar className="toolbar-dates-below" ...>
// ✅ wrapper div에 className 지정
<div className="toolbar-dates-below"><PageToolbar ...> ... </PageToolbar></div>
```

### `<button>` 태그에 `type="button"` 필수
미지정 시 `type="submit"` 기본값으로 Enter 키에 의도치 않은 클릭 발생.

---

## 6. LoadingOverlay 사용 패턴

| 순서 | 변경 내용 |
|---|---|
| 1 | `import LoadingOverlay from './LoadingOverlay';` |
| 2 | `const [loading, setLoading] = useState(false);` |
| 3 | doSearch에 `setLoading(true)` / `finally { setLoading(false) }` |
| 4 | 최외곽 div `position:'relative'` + `<LoadingOverlay show={loading} />` |

```jsx
// ❌ {loading ? <div>조회 중...</div> : <DataGrid />}  ← 그리드 사라짐
// ❌ LoadingOverlay를 그리드 wrapper 안에 배치
// ✅ 최외곽 div 마지막 자식으로 배치, DataGrid 항상 렌더링
```

### searched + emptyMessage 패턴
```jsx
const [searched, setSearched] = useState(false);
<DataGrid emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
```

---

## 7. DateRangePicker 사용 패턴

날짜 범위 조회는 반드시 DateRangePicker 사용. `input[type=date]` 직접 작성 금지.
```jsx
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
const [dates, setDates] = useState(getDefaultDates());
<DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
```

---

## 8. DataGrid 규칙

### 컬럼 정의
```jsx
{ key: 'db_column', label: 'PB헤더텍스트', width: 숫자, type: 'num' }
```
- `type: 'num'` → 자동 천단위 콤마, 우측 정렬, 합계 대상
- `noSum: true` → 합계에서 제외 (단가 등)
- `editable: true` → 셀 편집 가능 (등록 화면)
- `type: 'select'` + `options` → 드롭다운

### prop 이름
```jsx
// ✅ 정확한 이름
data={data}  onRowClick={fn}  onRowDblClick={fn}  onCellDblClick={fn}
excelName="파일명"  showFooter  cancelField="live_yn"  menuId  gridId
// ❌ rows={data}  onRowDoubleClick={fn}
```

### useGridConfig는 DataGrid 내부에서 자동 호출
```jsx
// ❌ const grid = useGridConfig(...); <DataGrid {...grid} />
// ✅ <DataGrid menuId={MENU_ID} gridId="dw_1" columns={COLUMNS} data={data} />
```

### 그룹 소계행
`_isSubtotal: true` + `rowClassName` → CSS `subtotal-row` 클래스.

---

## 9. API 호출은 fetchUtils.js 필수 사용

### 기본 (단일 API 호출)
```jsx
import { useAbort } from './fetchUtils';
const { apiFetch } = useAbort();
const data = await apiFetch('/api/xxx/list', { h_id, s_id });
if (!data) return;  // 취소된 경우
```

### 병렬 호출 (Promise.all) → apiFetchRaw 필수
`apiFetch`는 호출마다 이전 요청을 abort하므로 Promise.all에서 마지막만 생존.
```jsx
import { apiFetchRaw } from './fetchUtils';
const searchCtrlRef = useRef(null);
useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

const doSearch = async () => {
  searchCtrlRef.current?.abort();
  const ctrl = new AbortController();
  searchCtrlRef.current = ctrl;
  const opts = { signal: ctrl.signal };
  const [a, b] = await Promise.all([
    apiFetchRaw('/api/xxx/aaa', params, opts),
    apiFetchRaw('/api/xxx/bbb', params, opts),
  ]);
};
```
```jsx
// ❌ Promise.all + apiFetch, fetch() 직접 사용, credentials 직접 지정, AbortController 직접 관리
```

### 비-훅 컨텍스트 (Login 등)
`apiFetchRaw`를 직접 사용.

---

## 10. DB 쿼리 타임아웃 (백엔드)

- `get_db()`에서 `conn.timeout = 120s` 자동 설정, 반납 시 리셋
- 프론트 AbortController + 백엔드 conn.timeout 이중 보호
- SQL: `ISNULL(col, '') <> ''` 대신 `col IS NOT NULL AND col <> ''` (인덱스 활용)
- 임시 테이블(`#temp`) 사용 금지 (DB lock 유발) → CTE 1회 실행 후 Python에서 집계

---

## 11. 금액·숫자 포맷은 formatUtils.js 필수 사용

| 함수 | 용도 | 예시 |
|---|---|---|
| `numFmt(v)` | 천단위 콤마 (#,##0) | `62,425,049` |
| `fmtW(v)` | numFmt + 원 | `62,425,049원` |
| `shortAmt(v)` | 억/만 축약 | `1.9억` / `6,244만` |
| `fmtMan(v)` | 만원 단위 (Y축) | `6,244만` |
| `fmtPct(v)` | % 소수점 1자리 | `14.3%` |

```jsx
// ❌ 화면 안에 포맷 함수 직접 선언, toLocaleString() 직접 사용
// ✅ import { numFmt, fmtW } from './formatUtils';
```

---

## 12. InfoTip 툴팁 (KPI·차트 화면)

KPI/차트 화면의 **모든 헤더에 InfoTip 필수**. `position: fixed` + `zIndex: 9999`.

### 리치 텍스트 마크업
| 마크업 | 결과 | 용도 |
|---|---|---|
| `[헤더]` | 골드색 볼드 | 섹션 구분 |
| `**텍스트**` | 흰색 볼드 | 키워드 강조 |
| `{#4ade80}텍스트{/}` | 지정 색상 | 수치 색상 강조 |

자주 쓰는 색상: `{#4ade80}` 긍정, `{#f87171}` 부정, `{#60a5fa}` 정보, `{#fbbf24}` 경고

### 리포트 타이틀
**analysis 폴더**와 **bsnManagement 화면**에만 생성. 일반 조회 화면은 타이틀 불필요.
스타일: `{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827' }`

### analysis 리포트 통일 규칙 (bsn_all_graph 제외)

#### 최외곽 div
`background: '#fff'` (toolbar 영역이 흰색이어야 함)

#### 본문 스크롤 영역
```jsx
<div style={{ flex:1, minHeight:0, overflow:'auto', padding:'6px 16px', background:'#f3f4f6' }}>
```
- **top padding `6px`** 통일 (타이틀이 toolbar 선에 가깝게)
- **background `#f3f4f6`** 통일

#### 타이틀 헤더 (조건 밖, 항상 표시)
타이틀은 `searched`, `kpiData`, `summary` 등 조건 밖에 배치하여 **조회 전에도 항상 표시**.
```jsx
<div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between',
             paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6 }}>
  <div style={{ fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827',
               display:'flex', alignItems:'center', gap:6 }}>
    📊 리포트 타이틀
    <InfoTip text={...} />
    <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>English Title</span>
  </div>
</div>
```
- **영어 이름**: 타이틀 우측(InfoTip 옆)에 인라인 span으로 배치. 별도 줄 금지.
- **paddingBottom:3, marginBottom:6** 통일

#### KPI 카드 스타일 (DaypartAnalysis 기준 통일)
```jsx
// 컨테이너
<div style={{ display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:10, marginBottom:8 }}>

// 개별 카드
<div style={{ background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12,
             padding:'13px 12px 11px', boxShadow:'0 1px 3px rgba(0,0,0,.05)',
             position:'relative', overflow:'visible' }}>
  {/* 상단 색상 바 (borderTop 대신 absolute bar) */}
  <div style={{ position:'absolute', top:0, left:0, right:0, height:3,
               borderRadius:'12px 12px 0 0', background: color }} />
  {/* 라벨 */}
  <div style={{ fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3,
               display:'flex', alignItems:'center' }}>
    {label} <InfoTip text={tooltip} />
  </div>
  {/* 값 */}
  <div style={{ fontFamily:"'DM Sans','Noto Sans KR',sans-serif",
               fontSize:20, fontWeight:700, letterSpacing:-0.5, lineHeight:1 }}>{value}</div>
  {/* 보조 텍스트 */}
  <div style={{ fontSize:10, marginTop:3, fontWeight:500, color:'#4b5563' }}>{sub}</div>
</div>
```
- **borderTop 금지** → `position:absolute` accent bar 사용
- fontSize: 라벨 `10`, 값 `20`, 보조 `10`
- padding: `'13px 12px 11px'`, borderRadius: `12`

#### KPI 금액 단위
analysis 리포트의 KPI 금액은 **만원** 단위 (`fmtMan` 또는 `/10000 + '만'`)

---

## 13. PB DataWindow 변환 규칙

- `column visible="1"` → COLUMNS 배열 포함 / `visible="0"` → 제외
- `compute(band=detail)` → 프론트 계산 필드 / `compute(band=footer)` → showFooter
- `sort` → SQL ORDER BY / `arguments` → API 쿼리 파라미터
- `format` → dateFmt, timeFmt 등 / `datetime` → isoformat()
- `ue_dw_validation` → 프론트 저장 전 검증으로 반영 (→§14)
- `doubleclicked` → onCellDblClick으로 반영 (→§14)

---

## 14. 등록/수정 화면 (CRUD) 지침

조회 전용 화면과 달리 INSERT/UPDATE하는 화면에 적용.

### 행 고유 식별자 (`_uid`) 필수
필터링 시 배열 인덱스와 원본 인덱스가 불일치 → `_uid`로 원본 행 매칭.
```jsx
const uidRef = useRef(0);
// 로드 시
setData((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
// 신규 행
const newRow = { ...defaults, _uid: ++uidRef.current };
// 셀 변경 – filteredRef로 원본 매칭
const filteredRef = useRef(filteredData);
filteredRef.current = filteredData;
const handleCellChange = useCallback((rowIdx, key, value) => {
  const target = filteredRef.current?.[rowIdx];
  if (!target || target[key] === value) return;
  setData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
}, []);
```
```jsx
// ❌ 배열 인덱스로 직접 수정 (필터 시 다른 행 수정됨)
next[rowIdx] = { ...next[rowIdx], [key]: value };
```

### 수정 행 추적 (`_dirty`)
값이 실제로 변경된 경우에만 `_dirty: true`. 저장 시 dirty 행만 대상.

### 저장과 분배 로직 분리
- **저장(doSave)**: `_dirty` 행 → 현재 매장에 저장
- **분배(doDistribute)**: `flag='Y'` 행 → 좌측 선택 매장들에 분배 (별도 버튼)

### PB 이벤트 반영
- **ue_dw_validation**: 필수 입력 체크, 자동 채움 필드, PK 채번, 상한 에러
- **doubleclicked**: checkbox/select 더블클릭 → 해당 행~끝까지 동일 값 일괄 적용
```jsx
<DataGrid onCellDblClick={handleCellDblClick} ... />
```

### ConfirmDialog 사용 (브라우저 confirm 금지)
```jsx
import ConfirmDialog from './ConfirmDialog';
const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
```

### 셀 편집 키보드 동작
- **INPUT 좌우**: 텍스트 커서 이동 / **INPUT 상하**: blur → 셀 이동 → 자동 편집 진입
- **SELECT(드롭다운)**: 모든 방향키 차단 / **Tab/Enter**: 다음 셀 이동

### 좌측 매장 선택 패널 (PB dw_shop_sel)
등록 화면에서 여러 매장에 분배 시 좌측에 배치.

#### 상단 매장 조건 분기

| 상단 매장 | 좌측 패널 | 분배 컬럼(flag) | 저장 대상 |
|---|---|---|---|
| 특정 매장 | 해당 매장만 (편집 불가) | 숨김 | 해당 매장 |
| ALL | 전체 목록 (체크 편집) | 표시 | 분배: 체크 매장 / 저장: ALL |

```jsx
const [shopPanelOpen, setShopPanelOpen] = useState(true);
const shopPanelWidth = shopPanelOpen ? 280 : 40;
const isShopSelected = filters.shop_id && filters.shop_id !== 'ALL';

// ALL 시 DB에 ALL 매장 없으면 맨 앞에 추가
if (!list.some(s => s.shop_id === 'ALL')) {
  list.unshift({ shop_id: 'ALL', shop_nm: '전체(ALL)', use_yn: 'Y' });
}
// 특정 매장 시 분배 컬럼 제거 + 매장 체크 편집 불가
if (isShopSelected) cols = cols.filter(c => c.key !== 'flag');
```

#### 버튼: 전체 선택/해제 + 분배 (flex 반반)
```jsx
<button type="button" className="shop-toggle-btn" onClick={toggleAllShops}>전체 선택/해제</button>
<button type="button" className="shop-toggle-btn distribute" onClick={doDistribute}>분배</button>
```

#### 상단 브랜드/매장 변경 시 자동 조회 (PB itemchanged)
`useEffect`로 `filters.s_id`, `filters.shop_id` 변경 감지 → `doSearch()` 호출.

---

## 15. 불필요 기능 판단

변환 시 아래 항목은 사용자에게 확인 후 제거/유지:
- ERP 전송 등 외부 시스템 연동
- 인쇄/프리뷰 (dw_print)
- 특정 사용자만 보이는 버튼 (sct.suserid 분기)

---

## 16. 메시지박스는 React 다이얼로그 필수

모든 화면에서 브라우저 네이티브 `alert()`, `confirm()`을 사용하지 않는다. 반드시 React 다이얼로그를 사용한다.

### 다이얼로그 헤더 타입 (이모지 + 제목)

| 컴포넌트 | type | 헤더 | 용도 |
|---|---|---|---|
| AlertDialog | `info` (기본) | ℹ️ 알림 | 일반 안내 |
| AlertDialog | `warning` | ⚠️ 경고 | 유효성 검증 실패, 권한 부족 |
| AlertDialog | `success` | ✅ 완료 | 저장/삭제 완료 |
| AlertDialog | `error` | ❌ 오류 | API 에러, 조회 실패 |
| ConfirmDialog | `confirm` (기본) | ❓ 확인 | 저장/분배 확인 |
| ConfirmDialog | `warning` | ⚠️ 경고 | 주의가 필요한 확인 |
| ConfirmDialog | `error` | 🗑️ 삭제 확인 | 삭제 확인 |

### 확인/취소 다이얼로그 (confirm 대체)
저장·삭제·분배 등 사용자 확인이 필요한 동작은 `ConfirmDialog` 컴포넌트를 사용한다:
```jsx
import ConfirmDialog from './ConfirmDialog';

const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

// 확인 요청
setConfirmDlg({
  show: true,
  message: '저장하시겠습니까?',
  onOk: async () => {
    setConfirmDlg(prev => ({ ...prev, show: false }));
    // 실행 로직
  },
});

// 삭제 확인 (type='error' → 🗑️ 삭제 확인 헤더)
setConfirmDlg({
  show: true,
  type: 'error',
  message: '삭제하시겠습니까?',
  onOk: async () => { ... },
});

// 렌더링
<ConfirmDialog
  show={confirmDlg.show}
  message={confirmDlg.message}
  type={confirmDlg.type}
  onConfirm={confirmDlg.onOk}
  onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
/>
```

### 알림 다이얼로그 (alert 대체)
경고·완료·오류 등 단순 알림은 `AlertDialog` 공통 컴포넌트를 사용한다:
```jsx
import AlertDialog from './AlertDialog';

const [alertMsg, setAlertMsg] = useState('');
const showMsg = (msg) => setAlertMsg(msg);

// 사용 (기본 type='info')
showMsg('브랜드를 선택하세요.');

// type 지정 시 (success/error/warning)
const [alertType, setAlertType] = useState('info');
const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
showMsg('저장 완료: 3건', 'success');
showMsg('조회 오류: ' + e.message, 'error');

// 렌더링 (최외곽 div 마지막 자식, LoadingOverlay·ConfirmDialog 뒤에 배치)
<AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
```

### 금지 패턴
```jsx
// ❌ 금지 - 브라우저 네이티브 alert/confirm
alert('저장 완료');
if (confirm('삭제하시겠습니까?')) { ... }

// ✅ 올바른 패턴
showMsg('저장 완료', 'success');
setConfirmDlg({ show: true, message: '삭제하시겠습니까?', onOk: ... });
```

---

## 17. 메뉴 트리 브랜드 옵션 필터링

POS는 외식/유통 + QR오더/태블릿/키오스크 옵션으로 분기된다. 사용자가 속한 브랜드의 업종·옵션에 따라 좌측 메뉴를 자동 필터링한다.

### 스키마 (4개 컬럼)

| 컬럼 | SUBSIDIARY (브랜드) | SYS_MENU (메뉴) |
|---|---|---|
| `BSN_TYPE` / `BSN_TYPES` | `'FOOD'` / `'RETAIL'` | `'ALL'` / `'FOOD'` / `'RETAIL'` |
| `QR_ORDER_YN` | `'Y'`=옵션 사용 / `'N'` | `'Y'`=이 옵션 켠 브랜드만 노출 / `'N'`=제약 없음 |
| `TABLET_YN` | 동일 | 동일 |
| `KIOSK_YN` | 동일 | 동일 |

### 필터 의미 (OR 패턴)

**`N` = 제약 없음 (기본). `Y` = "이 옵션 환경에서 사용되는 메뉴"**.
- 메뉴의 옵션 컬럼 3개가 **모두 N** → 옵션 필터 없음 (모든 브랜드 노출)
- 메뉴가 옵션 컬럼 중 **하나라도 Y** → 그 중 하나라도 브랜드와 일치하면 노출 (**OR**)

| 메뉴 등록 예시 | BSN_TYPES | QR | TABLET | KIOSK | 노출 대상 |
|---|---|---|---|---|---|
| 일반 메뉴 (대부분) | `'ALL'` | `'N'` | `'N'` | `'N'` | 모든 브랜드 |
| 외식 전용 | `'FOOD'` | `'N'` | `'N'` | `'N'` | 외식 브랜드만 |
| 유통 전용 | `'RETAIL'` | `'N'` | `'N'` | `'N'` | 유통 브랜드만 |
| 키오스크 전용 | `'ALL'` | `'N'` | `'N'` | `'Y'` | 키오스크 켠 브랜드만 |
| QR 또는 키오스크 메뉴 | `'ALL'` | `'Y'` | `'N'` | `'Y'` | QR 또는 키오스크 켠 브랜드 |
| 외식 + (QR 또는 키오스크) | `'FOOD'` | `'Y'` | `'N'` | `'Y'` | 외식 브랜드 중 QR 또는 키오스크 켠 브랜드 |

→ **신규 메뉴 등록 시 기본은 `'ALL', 'N', 'N', 'N'`**. 전용 메뉴만 해당 컬럼을 마킹.

### 필터 동작 (fetch_menus)

| 세션 상태 | 동작 |
|---|---|
| `s_id` 없음 (관리자/마스터/세션 누락) | 필터 SQL 자체를 건너뜀 → 모든 메뉴 노출 |
| `s_id` 있음 + 브랜드 컬럼 NULL | OUTER APPLY 디폴트 `FOOD/N/N/N` 적용 |
| `s_id` 있음 + 명시값 | 해당 값 기준 필터링 |

### 핵심 SQL 패턴 (menu_db.py)

```sql
-- 업종 매칭
AND (ISNULL(m.BSN_TYPES, 'ALL') = 'ALL' OR m.BSN_TYPES = ISNULL(b.BSN_TYPE, 'FOOD'))

-- 옵션 매칭 (OR 패턴)
AND (
     (ISNULL(m.QR_ORDER_YN,'N') <> 'Y'
      AND ISNULL(m.TABLET_YN,'N') <> 'Y'
      AND ISNULL(m.KIOSK_YN, 'N') <> 'Y')                            -- ① 옵션 마킹 없음
  OR (m.QR_ORDER_YN = 'Y' AND ISNULL(b.QR_ORDER_YN,'N') = 'Y')       -- ② QR 일치
  OR (m.TABLET_YN   = 'Y' AND ISNULL(b.TABLET_YN,  'N') = 'Y')       --   태블릿 일치
  OR (m.KIOSK_YN    = 'Y' AND ISNULL(b.KIOSK_YN,   'N') = 'Y')       --   키오스크 일치
)
```

### 작업 시 체크리스트

- 새 메뉴 INSERT → 4개 컬럼 값 명시 (전용 메뉴는 해당 컬럼만 'Y'/'FOOD'/'RETAIL')
- 메뉴가 안 보인다는 버그 → ① 세션 `s_id` 확인 ② SUBSIDIARY 옵션 확인 ③ SYS_MENU 컬럼값 확인
- 브랜드 등록/수정 화면(`HsbCret.jsx`의 SUB_COLUMNS)에서 4개 컬럼 편집 가능

---

## 18. 상품 바코드 자동생성 규칙

상품 등록 시 `gd_barcode`가 비어 있으면 **ID_ENV** 테이블의 규칙에 따라 자동 생성한다. 규칙 관리 화면은 **바코드 라벨출력 관리(m_barcode_label_mng)**의 2번째 탭(`BarcodeRuleEditor.jsx`).

### 적용 대상 화면 (추후 구현 시)

자동 부여 로직이 필요한 곳:
- 유통형 상품등록 (`GoodsCret.jsx` 외 유통 전용 화면)
- 모바일 상품등록 (유통형 모바일 등록 화면)
- 기타 바코드 빈 값으로 신규 상품을 만드는 모든 경로

### 규칙 저장 위치 (ID_ENV)

PK: `(H_ID, S_ID, SHOP_ID, IDE_NO)` / **IDE_NO = 1** (자동바코드 고정값)

| UI 필드 | ID_ENV 컬럼 |
|---|---|
| 자동생성 시작값 (예: 38) | `IDE_FM_AMT` (smallint) |
| 바코드 자릿수 (순번 자릿수, 5~10) | `IDE_TO_AMT` (smallint) |
| 난수 자릿수 (0~6) | `IDE_CP` (decimal(2,0)) |
| 생산연도 포맷 (`''` / `'YYYYMMDD'` / `'YYMMDD'` / `'YMMDD'` 등) | `IDE_AVB_ID` (varchar(100)) |
| 명칭 고정값 `'바코드 자동 생성'` | `IDE_NM` |

### 조회 규칙

```sql
SELECT TOP 1 ...
  FROM ID_ENV WITH(NOLOCK)
 WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND IDE_NO = 1
```
- **Row 없으면 WebCC 기본값**: 시작값 `38`, 바코드 자릿수 `6`, 난수 자릿수 `3`, 생산연도 **사용안함**
- 본사/브랜드/매장 단위로 0~1 row. 대부분 row 없음 → 기본값 사용 가정

### 바코드 구성

```
[시작값] + [생산연도(선택)] + [순번 N자리 zero-pad] + [난수 M자리]
```
예: 시작값=38, 순번 6자, 난수 3자 → `38 000001 472` (총 11자리)
생산연도 YYYYMMDD 포함 시 → `38 20260418 000001 472` (총 19자리)

### 생산연도 포맷 토큰 치환

`renderYearFormat(fmt, date)` 유틸 재사용 (현재 `BarcodeRuleEditor.jsx` 안에 선언).
토큰은 **긴 순서로 치환**(YYYY→YY→Y, MM, DD). 지원 포맷:
- `''` 사용안함
- `'YYYYMMDD'` (8) / `'YYMMDD'` (6) / `'YMMDD'` (5) / `'YDDMM'` (5)
- `'YYYYMM'` (6) / `'YYMM'` (4) / `'YYYY'` (4) / `'YY'` (2) / `'MMDD'` (4)

필요하면 `frontend/src/BarcodeRuleEditor.jsx`의 `renderYearFormat` 함수를 공용 util(`formatUtils.js` 등)로 추출해 재사용.

### 순번 산출 (다음 번호)

ID_ENV에는 카운터 컬럼이 없다. 발급 시점에 `goods.gd_barcode`에서 접두사·년도 부분이 일치하는 값의 **순번 자리만 잘라 MAX(int) + 1**로 계산한다.

```sql
-- 예: 시작값='38', year_format='YYYYMMDD'(= '20260418'), 순번 6자리
SELECT ISNULL(MAX(CAST(SUBSTRING(gd_barcode, ?, ?) AS INT)), 0) + 1
  FROM goods WITH(NOLOCK)
 WHERE h_id = ? AND s_id = ? AND shop_id = ?
   AND gd_barcode LIKE ? + ? + '%'   -- 시작값 + 년도 prefix
   AND LEN(gd_barcode) = ?           -- 규칙 총 자릿수
```

- `gd_barcode` 인덱스가 있으면 LIKE prefix(`시작값+년도%`)가 인덱스를 탄다. 인덱스 미비 시 풀스캔 주의.
- 년도 포맷이 빈 값이면 `gd_barcode LIKE '시작값%'`로 단순화.

### 자동 부여 로직은 **이미 구현되어 있음** — 재사용 필수

**새로 구현하지 말고 반드시 이 헬퍼/엔드포인트를 호출한다.**

#### 백엔드에서 직접 호출 (상품 저장 로직 안에서)
```python
from label_print.barcode_rule_db import generate_barcode

# 바코드가 빈 값인 상품에만 부여
for row in rows:
    if not (row.get('gd_barcode') or '').strip():
        result = generate_barcode(conn, h_id, s_id, shop_id)
        row['gd_barcode'] = result['gd_barcode']
```

- `generate_barcode(conn, h_id, s_id, shop_id)` → `dict`
  - 반환 필드: `gd_barcode, start_value, serial_length, random_length, year_format, year_str, next_serial, total_length, from_rule`
- ID_ENV 규칙 없으면 내부에서 **기본값(38/6/3/생산연도 미사용)** 자동 적용
- 순번은 `goods.gd_barcode` 중 prefix·길이 매칭 MAX + 1. 난수는 매 호출마다 새로 생성
- 토큰 치환 유틸 `_render_year_format(fmt, date)`도 내부 사용

#### 프론트에서 호출 (사용자 클릭·스캔 시)
```jsx
const d = await apiFetchRaw('/api/barcode-rule/generate',
  { h_id, s_id, shop_id });
if (d?.gd_barcode) setField('gd_barcode', d.gd_barcode);
```

- 엔드포인트: `GET /api/barcode-rule/generate?h_id=&s_id=&shop_id=`
- 이미 적용된 화면: 모바일 `GoodsRetailCretMobile.jsx`의 바코드 필드 옆 [🏷️ 자동] 버튼
- PC 유통형(`GoodsRetailCret.jsx`)·엑셀 등록 등 다른 경로에도 **같은 엔드포인트 재사용**

### 규칙 관리·조회 API (CRUD)

- 조회:   `GET  /api/barcode-rule/get?h_id=&s_id=&shop_id=`  → 규칙 row 또는 null
- 저장:   `POST /api/barcode-rule/save`  → 규칙 수정 전용 (관리자 화면에서만 사용)
- 생성:   `GET  /api/barcode-rule/generate?h_id=&s_id=&shop_id=`  → 위의 자동 부여

### 작업 시 체크리스트

- 바코드 빈 값인 상품만 대상. 이미 채워진 값은 **절대 덮어쓰지 말 것**.
- 자동 부여는 **반드시 `generate_barcode()` 헬퍼 또는 `/api/barcode-rule/generate` 엔드포인트**를 사용. 직접 SQL이나 자체 구현 금지 (규칙·기본값 로직이 흩어져 유지보수 불가).
- 저장 직전 단계에서만 호출하여 **순번 충돌 최소화**. 생성 후 바로 `save`로 이어지는 흐름 권장.
- `gd_barcode` 인덱스 점검 (MAX 계산 풀스캔 방지).
- 엑셀 일괄 등록(`goods_excel_cret_db.py`) 같은 대량 INSERT 시, 행마다 `generate_barcode()`를 호출하고 **트랜잭션 내에서 한 행씩 순차 INSERT** (순번 중복 방지).
- 저장 API는 이미 공통 `_check_barcode_conflicts`로 중복 검증 중. 자동 부여 결과도 이 검증을 통과하므로 추가 중복 방지는 불필요.
- 같은 규칙 레코드가 매장별로 다를 수 있으므로 항상 `(h_id, s_id, shop_id)` 스코프로 호출.

---

## 19. 수정 이력 기록 (update_list.md) — 필수

실제 코드 수정/기능 추가를 한 작업은 **반드시 `H:\a.dev\webCC\update_list.md`에 이력을 기록**한다. (모든 세션 공통. 참고 형식: `H:\a.dev\CubeStation\update_list.md`)

### 형식
```markdown
# WebCC 개발 · 수정 이력 (update_list)
> 최근 내역이 상단. 날짜별로 묶고, 같은 날짜 안에서도 최근 작업이 위로. 순번: YYYY-MM-DD.NN

## YYYY-MM-DD

### [YYYY-MM-DD.NN] 작업 제목
- **파일**: `경로/파일.py`, `경로/파일.jsx`
- **내용**: 무엇을·왜 바꿨는지. 근거(PB 원본·스키마 등) 있으면 함께.
```

### 규칙
- **최근 내역이 상단** — 날짜 블록도, 같은 날 항목도 최신이 위.
- 순번 `YYYY-MM-DD.NN` (NN = 그날 작업 순번, 01부터). 현재 날짜는 세션 컨텍스트(currentDate)에서 확인.
- **코드 수정/기능 추가/버그 수정이 있는 작업 턴마다** 항목 추가. 단순 조회·질문·설명만 한 경우는 제외.
- `**내용**`에는 변경 사실 + 이유 + (있으면) 근거(PB SRW/SRD 위치, 스키마 파일, 컬럼명)를 간결히. 빌드 산출물 버전이 있으면 함께 표기.
- 파일이 없으면 위 헤더로 새로 생성.

---

## 20. AI 기능 공통 규칙 (backend/ai)

AI 기능(상품 다국어 번역, 추후 메뉴판 사진·음성·영수증 등록 등)은 **공통 기반 위에만** 만든다. 설계: `docs/AI_공통기반_설계.md`

### 구조
- `backend/ai/core/` = 공통 기반. **기능 코드는 SDK(openai·anthropic)·MariaDB·인증 DB 를 직접 부르지 않는다.**
  - 관문: `ai_guard.AiJob` (범위 → 기능 on/off → AI 사용 허용 → 한도 예약/환불 → 사용량 기록)
  - 엔진: `ai_engine.call_json(feature_cd, prompt_kd, variables, schema)` (모델·파라미터·프롬프트는 DB 에서)
  - **프롬프트는 기능당 하나** (`prompt_kd='MAIN'`). 기능 안의 세부 대상(상품명·분류명·설명 등)은 프롬프트를 나누지 말고 `{{target}}` 같은 변수로 알려준다 — 버전·사용중·저장본 기준이 모두 기능 단위라 어긋나지 않는다.
  - 캐시·피드백: `ai_cache`, `ai_feedback`
- 기능은 `backend/ai/<기능>/` 에 router·db·core 3파일, `backend/ai/__init__.py` 의 `routers` 에 등록.
- 무료 체험: `ai_feature` 에 `<기능코드>_TRIAL` 행(allow_kd NONE, quota_period ONCE)을 두고 `AiJob.open(conn, allow_trial=True)`. 체험을 다 쓰면 설치 대리점 연락 안내만 (구독은 오프라인 관리).
- 사용 한도는 **금액(원)**: 새 기능은 `quota_unit='AMT'` 로 등록 → 모든 AI 기능이 매장당 한 통장(`ai_feature` `AI_AMT` 행, 월 3,000원)을 같이 쓴다. 요금(토큰 × 단가 × 환율)은 `job.log(cost_usd=...)` 가 기록할 때 빠지므로 **AI 호출마다 cost_usd 를 넣어 log() 를 꼭 호출**한다.
- 프론트는 `aiUtils.js`(나눠서 순서대로 보내기) · `AiTranslateDialog.jsx` 패턴 재사용.

### 공통 DB · 허용 스위치
- 공통 DB = **웹서버 MariaDB `webcc_ai`** (`db_scripts/ai_common_mariadb_create.sql`). 새 기능 = `ai_feature` 1행 추가 (DDL 없음).
- AI 사용 허용 = **인증 DB `CUBE_ACCDT.SHOP.SHOP_AI_YN='Y'` 매장** (전 AI 기능 공통). 켜고 끄기는 인증 사이트 매장 상세 · webCC 매장 POS 설정 > 도구 (둘 다 본사 전용).
- AI 호출 중에는 센터 DB 풀 연결을 잡지 않는다 → AI 라우터는 `Depends(get_db)` 대신 `get_pool_conn(cc_id)` 를 짧게 나눠 쓴다 (예외 사유 주석 필수).

### 코드와 DB 의 역할 분리
- **DB 에서 관리**: 프롬프트(버전·되돌리기), 모델 선택(주/보조), 파라미터, 단가, 한도, 긴급 차단. (일부 요청에만 적용하는 A/B 는 2026-09-30 뺐다)
- **코드에 고정**: 출력 JSON 스키마, 결과 검증(한글 잔존·URL·길이·인코딩), 기본 프롬프트(v0, DB 장애 시 폴백).
- **API 키는 서버 `backend/.env` 에만** (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`). DB·프론트·로그에 두지 않는다.
- 환경변수는 요청 시점에 읽는다 (`ai_config`) — main.py 가 load_dotenv 보다 라우터를 먼저 import 한다.
- 패키지는 함수 안에서 import → 미설치여도 webCC 는 기동하고 AI 만 "설정 필요". 새 패키지는 `backend/requirements_ai.txt` 에 적고 서버 venv 에 사용자가 설치.

### 금지
- ❌ 기능 코드에서 `from openai import ...` / `import pymysql` 직접 사용 → ✅ `ai_engine` / `ai_common_db`
- ❌ 프롬프트 문자열을 기능 코드에 하드코딩해 바로 호출 → ✅ `ai_prompt.register_default()` 로 v0 등록, 실제 사용은 DB 버전
- ❌ 한 기능의 프롬프트를 세부 종류별로 여러 개 등록 → ✅ 기능당 `MAIN` 하나 + 대상 변수(`{{target}}`)
- ❌ 번역 결과를 검증 없이 DB 저장 → ✅ 컬럼 타입·길이(sys.columns) 기준 검증 후 PK UPDATE
- ❌ 사용량 기록 실패로 사용자 작업 실패 처리 → ✅ `ai_common_db.insert_usage_log` (실패 시 JSONL 대체)
- ❌ Claude 모델에 `temperature` 를 SDK 인자로 전달 (anthropic 1.x 에서 제거) → ✅ `extra_body` (provider_anthropic 이 처리)
