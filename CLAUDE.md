# CCSFG 프로젝트 - Claude Code 지침

## ⚠ CCSFG 와 webCC 는 별개의 프로그램 (2026-11-05 사용자 지시)
- **CCSFG**(신화푸드 Cube-Center 웹, 이 저장소 `E:\PROJECTS\CCSFG`)와 **webCC** 는 **서로 다른 프로그램**이다. CCSFG 는 2026-10-13 webCC 커밋 `246564e` 에서 갈라져 나왔고, 앞으로 소스를 **계속 따로** 관리한다.
- 저장소: `origin` = `https://github.com/kyh0530/CCSFG.git`. 옛 원격 `webcc`(`cubetech2014/webCC`)는 push 를 막아 두었다 — **webCC 저장소에 push·PR 금지**, webCC 변경을 가져오거나(merge·cherry-pick) CCSFG 변경을 webCC 로 옮기는 일은 사용자가 지시할 때만.
- 이력·문서는 이 저장소 것만 쓴다: 수정 이력 `update_list.md`(저장소 루트), 매뉴얼 `frontend/public/manual/`, 개발 이력 `backend/dev_history_data.py`. webCC 쪽 파일(`H:\a.dev\webCC\…`)에 CCSFG 작업을 적지 않는다.
- 아래 본문은 webCC 지침에서 시작했다. 본문에 'webCC' 라고 적힌 규칙은 CCSFG 에 그대로 적용하되, 경로·서버·하위 경로·저장소는 CCSFG 것으로 읽는다.

## 프로젝트 개요
PowerBuilder(PB) 기반 POS 관리 시스템을 React + FastAPI로 전환하는 프로젝트.
PB의 DataWindow 소스(SRD/SRW)를 던지면 React + FastAPI 코드로 변환한다.

## 서버 환경
- 윈도우 서버, Nginx(81번 포트), 기존 PHP 시스템과 겸용 운영
- 백엔드: Python FastAPI (포트 8000), 가상환경(venv), pyodbc(동기 드라이버)
- 프론트엔드: React + Vite, 하위 경로 `/ccsfg/` (CCSFG, 2026-10-14 변경 — webCC 는 `/webcc/`)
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
4. **화면은 PB 화면을 기준으로 만든다** (2026-11-10 사용자 지시) — 탭·칸·버튼·저장 규칙·메시지를 PB 원본(SRW/SRD) 그대로. webCC 에서 가져온 화면(A 분류)도 PB 와 다르면 PB 에 맞춘다(대조표 `docs/ccsfg-compare-a.md`). webCC 쪽 기능을 남길 때는 사용자 결정으로만(예: 입출금 내역 공급가·부가세 자동 계산), PB 와 달라진 점은 개발 이력(`dev_history_data.py`)에
5. **개발한 것은 항상 개발 PC 로컬에서 먼저 확인 → 사용자 확인 뒤 서버 적용** (2026-11-10 사용자 지시, →§28)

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
| 백엔드 (PC·모바일 공용) | `common_db.py`(연결·`build_shop_filter`·그리드 설정·[CCSFG] `CC_AUTH_TYPES`/`is_cc_user`), [CCSFG] `sql_view.py`(CC 계정 조회 SQL 기록, →§27), `common_shop_db.py`(본사·브랜드·지사·매장 목록), `mask_utils.py`(개인정보 마스킹), `label_print/barcode_rule_db.py`(`generate_barcode`, →§18), `ai/core/`(AI 공통, →§20), [CCSFG] `pbdw/`(PB 양식 엔진, →§23), [CCSFG] `business/customer_rtv_common.py`(고객관리 조회 화면 인증·원본 보기·고객 매장 확인·고객 찾기, API `customer_pick_router.py`) · [CCSFG] `if_ftp_db.py`+`if_ftp_router.py`(첨부파일 공용 — PB w_if_ftp_cret, FTP·IF_FTP, 종류는 `KINDS` 에 추가) · `common_db.brand_ids_for_seek`(브랜드 비면 브랜드별로 나눠 조회) · `common_db.check_session_scope`(조회·저장 대상이 계정 범위인지 — 매장 계정 자기 매장만, 403) · `common_db.require_session_scope`(라우터용: 로그인 + 위 검사, 매출 조회 API 는 이것을 부른다) · `common_db.scope_violation`(main 미들웨어가 모든 API 주소의 h_id·s_id·shop_id 를 검사 — ALL 은 통과, 끄기 `.env WEBCC_SCOPE_GUARD=N`, 2026-12-11) · [CCSFG] `client_error_db.py`(화면 오류 기록 파일, →§30) · `db_status_db.py`(DB 상태 DMV, →§30) · `common_db.goods_report_shop`(상품을 찾을 매장 — PB goods_report_st 규칙) |
| PC 화면 `frontend/src/` | 위 §4 표 + [CCSFG] `inputLimit.jsx`(입력 바이트 한도·안내, →§25)·`excelMask.js`(고객 화면 엑셀 개인정보 가림, →§23)·`errorText.js`(오류 순화)·`screenCapture.js`(화면 캡처, →§16)·`ccUser.js`(CC 계정 판별 `isCcUser`)·`sqlView.js`+`SqlViewDialog.jsx`(SQL 보기, →§27) + `goodsSaveUtils.js`(상품 대량 저장·분배), `PanelFold.jsx`(상단·패널 접기), `shiftUtils.jsx`(근무 시프트 색·배지), `aiUtils.js`(AI 화면), `labelPrintUtils.js`(라벨 인쇄), `zipUtils.js`, [CCSFG] `pbdw/`(PbReport·PbGrid·pbExpr·pbFormat·pbPrint, →§23), [CCSFG] `CustomerPickRtv.jsx`(왼쪽 고객 찾기 + 탭 고객 화면 틀: 구매 내역 분석·고객 선/미수 현황·고객 포인트 현황), [CCSFG] `IfFtpDialog.jsx`(첨부 파일관리 창), `fileSavePerm.js`(엑셀 저장 권한), `excelImport.js`(엑셀 등록 읽기), [CCSFG] `ExpensePbCret.jsx`(입출금 계정·분류 등록 공통 화면), [CCSFG] `PbListOptions.jsx`(PB 등록 화면 [전체조회]·[세부내역] 체크 + `hideDetail`·`filterLive`), [CCSFG] `screenHelp.js`+`HelpPanel.jsx`(오른쪽 도움말 칸 — [❓ 이 화면 설명]·등록 순서 안내, 화면 안 탭 열기 `useWizardTab`), [CCSFG] `PageErrorBoundary.jsx`(화면 탭 오류를 그 탭에 가둠, Mdi), [CCSFG] `screenContext.js`(지금 화면 메뉴ID·이름·계정 `useScreen`, 툴바 안 여부 `useInToolbar`)·`errorReport.js`(화면 오류 자동 기록, →§30)·`menuSearch.js`(메뉴 찾기·즐겨찾기) · [CCSFG] `VoiceCommand.jsx`+`voiceParse.js`(🎤 말로 화면 찾기, →§30) · `InsightCards.jsx`(대시보드 이상 신호, →§30) |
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
| 5 | [CCSFG] [⏹ 조회 중단]은 공용으로 붙어 있다 — 화면은 할 일 없음. 조회(GET)만 끊고 저장은 끊지 않음(fetchUtils `abortScreenRequests`). 저장·마감 처리 중에 버튼을 아예 숨기려면 `noCancel` |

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
| AlertDialog | `warning` | 💡 안내 | 유효성 검증 실패, 권한 부족 |
| AlertDialog | `success` | ✅ 완료 | 저장/삭제 완료 |
| AlertDialog | `error` | 💬 확인해 주세요 | API 에러, 조회 실패 — [CCSFG] 원문은 `errorText.js` 가 쉬운 문장으로 바꾸고 '자세히 보기'에 접음, [📷 화면 캡처] 버튼 |

> [CCSFG 2026-10-15 사용자 지시] 오류 창은 사용자가 놀라지 않게 순화한다. 화면에서는 `showMsg('저장 오류: ' + e.message, 'error')` 처럼 **원문을 그대로 넘기면 된다** — AlertDialog 가 `friendlyError()` 로 바꿔 보여 준다(DB 잘림·중복·교착·시간 초과·연결·로그인 등). 서버가 만든 한국어 안내는 그대로 보인다. 예상 못 한 오류에만 '화면을 캡처해 관리자에게 보내 주세요' 안내가 붙고, [📷 화면 캡처](`screenCapture.js`, html2canvas)는 원문을 펼친 채 PNG 저장 + 클립보드 복사. 새 오류 유형을 만나면 `errorText.js` 규칙에 추가한다.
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

실제 코드 수정/기능 추가를 한 작업은 **반드시 이 저장소 루트의 `update_list.md`(`E:\PROJECTS\CCSFG\update_list.md`)에 이력을 기록**한다 — webCC 의 `H:\a.dev\webCC\update_list.md` 가 아님(별개 프로그램, 맨 위 절). (모든 세션 공통. 참고 형식: `H:\a.dev\CubeStation\update_list.md`)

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

---

## 21. CCSFG 사용자 매뉴얼 — 화면 추가·수정 시 필수 반영 (2026-10-14 사용자 지시)

CCSFG 매뉴얼은 사이트 안에 함께 배포된다: `frontend/public/manual/` → 화면 왼쪽 메뉴 맨 아래 [매뉴얼] (`Mdi.jsx` `MANUAL_URL`).
**화면을 추가·수정하는 작업은 매뉴얼 반영까지 끝나야 완료**다. update_list(→§19)와 같은 턴에 처리한다.

### 자동으로 반영되는 것 (손대지 않는다)
- 4장 "메뉴 안내"의 메뉴 목록·상태(사용 가능 / 준비중 / 요청 시)·사용법 링크
  → `frontend/scripts/gen-manual-menu.mjs` 가 `db_scripts/ccsfg_menu.sql` + `Mdi.jsx` `PAGE_MAP` + `ccsfgMenuMap.js` + `public/manual/screens/*.html` 을 읽어 `public/manual/menu-status.json` 생성
  → `npm run dev`·`npm run build` 때 자동 실행(predev·prebuild). 화면을 `PAGE_MAP`(PB 메뉴ID)에 등록하면 다음 빌드에 "사용 가능"이 된다.
  → 개발 서버는 `npx vite` 가 아니라 **`npm run dev`** 로 띄운다(그래야 생성이 돈다). 수동: `node scripts/gen-manual-menu.mjs`

  → **화면 안내서** `public/manual/quick.html`(2026-11-18, 왼쪽 메뉴 [화면 안내서] — 화면마다 왼쪽 그림·오른쪽 설명 한 장)도 같은 json 의 `desc`·`steps`(화면 페이지 '이럴 때 씁니다' 첫 줄·첫 '따라 하기' 앞 5줄)로 저절로 채워진다. 화면 페이지는 이 형식(`<div class="box note"><b>이럴 때 씁니다</b>…<li>`, `<h2>따라 하기…</h2><ol>`)을 지킨다. 공통 사용법(로그인·조회·엑셀 등)이 바뀌면 quick.html 맨 위 상자도 같이 고친다. 그림은 `public/manual/shots/<메뉴ID>.png`(있으면 json `shot`) — 주인 계정 화면 오른쪽 버튼 [🖼 안내서 그림 저장]으로 받아 넣는다(`screenCapture.captureManualShot`). 화면 모양이 크게 바뀌면 그림도 다시 찍는다 — 한꺼번에: `node docs/tools/manual_shots.mjs <임시폴더> [메뉴ID,…]`(로컬 CCSFG 로그인·한식사업부 서현궁·[조회]만)

### 직접 써야 하는 것
| 작업 | 매뉴얼에 할 일 |
|---|---|
| 새 화면 | `public/manual/screens/<PB 메뉴ID>.html` 작성 — `screens/_template.html` 복사. 파일 이름 = `ccsfg_menu.sql` 의 MENU_ID(예: `m_bsn_svc_crg_term_rtv`). 만들면 4장 메뉴 이름이 자동으로 링크가 된다 |
| 화면 수정 (조건·탭·컬럼·저장 규칙·메시지가 바뀜) | 해당 `screens/*.html` 수정 + "최종 수정" 날짜 갱신 |
| 공통 동작 변경 (로그인·메뉴·툴바·그리드·엑셀·인쇄 등) | `manual/index.html` 1~3장 해당 절 수정 |
| 새 등록(저장) 화면 (2026-12-03) | `public/manual/wizards.json` 의 알맞은 순서에 단계 추가 — 위치는 PB 화면의 목록 칸(dddw)이 읽는 표(먼저 만들어야 하는 것) 뒤. 글을 비우면 매뉴얼 '따라 하기'가 쓰인다 — 프로그램 [❓ 도움말]과 매뉴얼 `wizard.html` 이 같이 읽는다. 화면 안 탭까지 열려면 화면에 `useWizardTab(메뉴ID, 탭 setter)` |
| 위 어느 경우든 | **`backend/manual_history_data.py` 의 ITEMS 맨 앞**에 한 줄 추가 `{"date", "text"}` (날짜 · 메뉴 · 바뀐 점, 사용자 관점 쉬운 문장). 2026-11-19 사용자 지시로 매뉴얼 6장 '바뀐 내용'을 없애고 주인 계정(CC·CCSFG·CUBE)만 보는 [개발 이력] 화면 [매뉴얼 바뀐 내용] 탭으로 옮김(`/api/dev-history/manual`) — 매뉴얼(정적 파일)에 다시 넣지 않는다 |

### 작성 원칙
- 읽는 사람은 **신화푸드 매장·본사 사용자**. 화면에 보이는 이름(버튼·탭·컬럼)으로 쓰고, 코드·테이블 이름은 쓰지 않는다(필요하면 HTML 주석에).
- **실제 화면 코드에서 확인한 동작만** 쓴다. 다른 화면에도 해당한다고 일반화하지 않는다.
- **예전 프로그램(PB)과 달라진 점·바로잡은 점·개발 사정은 매뉴얼에 쓰지 않는다** (2026-10-16 사용자 지시) → `backend/dev_history_data.py` 의 ENTRIES 맨 앞에 항목 추가. **아이디가 정확히 CC·CCSFG 인 계정** 전용 **개발 이력** 화면(`DevHistory.jsx`, 왼쪽 메뉴 맨 아래 [개발 이력], `/api/dev-history` — `common_db.is_cc_owner`/`ccUser.isCcOwner`, 아니면 403)에 나온다. 매뉴얼은 누구나 여는 정적 파일이라 여기에 두지 않는다.
- 디자인은 `public/manual/manual.css` (B 테마) 를 쓴다. 페이지 안에 스타일을 새로 만들지 않는다.
- 완료 보고에 "매뉴얼: frontend/public/manual/screens/xxx.html 작성 / backend/manual_history_data.py 바뀐 내용 추가"처럼 **전체 경로**로 반영 내용을 적는다.

### 쉬운 말로 쓰기 (2026-10-16 사용자 지시 — "최대한 쉽게, 직관적으로")
- 화면 페이지는 `screens/_template.html` 순서 그대로: **이럴 때 씁니다 → 따라 하기(번호) → 화면 보는 법(칸 | 뜻 표) → 알아 두세요**.
- 한 문장에 한 가지. 짧게. '~합니다' 체.
- 개발·전산 용어 금지 → 쉬운 말: 그리드→표, 조회 조건→고르는 칸, 필수→꼭 골라야 합니다, 필터→거르기, 공급가액→부가세를 뺀 금액, 그룹 머리줄→파란 묶음 줄, 보안그룹→계정 권한, PB·SQL·인덱스·Seek 는 쓰지 않음.
- 계산은 '= ○○ − ○○' 와 숫자 예로 (예: 윗줄 110, 아랫줄 100 → 10%).
- 개발 사정(조회 방법을 바꾼 이유 등)은 매뉴얼에 쓰지 않는다(개발 이력으로).
- PB 화면 ID·코드 파일은 HTML 주석에만.

---

## 22. CCSFG DB 부하 — 확인한 사실과 개발 절차 (2026-10-14 사용자 지시)

절대 금지 0~4·§3·§10 위에 아래를 더한다. **추측하지 말고 확인한 뒤 짠다.**

### 확인된 인덱스 (CC1 센터, 시스템 카탈로그로 확인)
| 테이블 | 기본 키(클러스터드) | 기타 |
|---|---|---|
| BSN_MST | H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO | — |
| BSN_GD | H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, BG_NO | — |
| BSN_CRG | H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, BC_NO | (H,S,SHOP,BSN_DT,BC_ST) |
| BSN_DST | H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, BD_NO | (H_ID, BSN_DT) |
| STT_BSN_MST | H_ID, S_ID, SHOP_ID, BSN_DT | — |
| STT_BSN_GD | H_ID, S_ID, SHOP_ID, BSN_DT, GD_ID | (H,S,BSN_DT,SHOP) · (H,S,GD_ID,BSN_DT) |
| STT_BSN_TM / STT_BSN_CRG | H,S,SHOP,BSN_DT,… | — |
| STT_SVC_CRG | AUTO_PK 만 | **인덱스 없음 → 조회 시 전체 훑음** (추가 권장, 백로그) |

### 개발 절차
1. **PB 원본 SQL·조건을 따른다** — PB 가 운영에서 쓰던 부하 이상을 만들지 않는다. 화면에 보이는 컬럼만 SELECT.
2. **원장(BSN_*·STT_BSN_*) 매장 조건**: 매장 'ALL' 은 조건 없음 → 브랜드 전 매장·전 기간을 훑는다. `common_db.build_shop_seek_filter()` 로 브랜드 매장 목록 IN 을 만들어 (SHOP_ID, BSN_DT) 탐색이 되게 한다. 브랜드도 비면 브랜드별로 나눠 조회.
3. 집계는 **원장을 먼저 (매장, 일자) 단위로 줄인 뒤** 다른 테이블과 조인한다(결과 동일할 때).
4. **검증은 데이터를 읽지 않는 방법으로만**:
   - 컬럼·문법: `SET FMTONLY ON` 상태로 db 함수 실행
   - 인덱스 사용: `docs/tools/plancheck.py`(`SET SHOWPLAN_XML ON`, 실행 안 함) → 원장이 **Seek** 인지 확인. Scan 이면 고치거나 사유를 백로그에 적는다
   - 인덱스 목록 확인은 시스템 카탈로그(sys.indexes)만
5. 완료 보고에 "FMTONLY 통과 / 실행 계획 Seek(또는 Scan 사유)"를 적는다.

### 값 바인딩 함정과 전수 조사 도구 (2026-10-21~22 사용자 지시 '조회 오래 걸리는 쿼리 전수 조사')
- plancheck·pbdw_check 는 `?` 에 **값을 직접 넣어** 계획을 본다 → `X.shop_id = CASE ? WHEN 'ALL' THEN X.shop_id ELSE ? END` 같은 식이 미리 계산돼 Seek 로 보인다. 실제 서버는 **값을 인자로 바인딩**하므로 키 앞부분(본사·브랜드)만 찾고 매장·날짜를 거르는 'HALF-SEEK' 가 될 수 있다.
- **`docs/tools/perfaudit.py`** — 실행 없이(SHOWPLAN·FMTONLY) 모든 GET API 를 호출해 인자를 변수로 바꾼 계획(실제와 같은 구조)을 받고, 큰 테이블 접근을 SCAN / HALF-SEEK / SEEK 로 판정 → `docs/perf-audit.md`. 새 조회 화면을 만들면 `perfaudit.py "<경로 정규식>"` 로 그 API 만 돌려 확인한다.
- 원장 매장 조건은 공통 함수로만:
  - SQL 조각: `common_db.build_shop_seek_filter(conn, h_id, s_id, shop_id, col)` (매장 'ALL' → 브랜드 매장 IN)
  - SQL 에 PB 식 CASE 가 박혀 있으면: `cur.execute(*common_db.apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, params))` — CASE 를 IN/= 로 바꾼다
  - PB 양식: `pbdw_db.retrieve(…, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id))`
  - 세 곳 모두 **원장류·SHOP 테이블만** 바꾼다(`common_db._SEEK_TABLES`). 기초 정보·고객 표는 브랜드 공통 행을 `shop_id='ALL'` 로 두므로 바꾸면 그 행이 빠진다. 브랜드가 비면 바꾸지 않는다.
- ❌ `if shop_id != 'ALL': where += 'AND shop_id = ?'`(ALL 이면 조건 없음) / `build_shop_filter` 를 원장에 쓰기 → 브랜드 전 기간을 훑는다.
- SQL 로 못 고치는 것은 인덱스 SQL 을 `db_scripts/ccsfg_perf_index.sql` 에 모아 사용자에게 실행을 요청한다(절대금지 0 — AI 는 실행하지 않음).
- perfaudit 결과 끝에 **SQL 컴파일 실패·서버 오류(500) GET** 목록이 나온다(2026-11-16) — 새 화면 뒤 0건인지 본다(개발 PC 에서 안 되는 연결 서버 SH_KRP·CCSFG 메뉴에 없는 webCC 화면은 예외)
- 연결 인코딩을 잠시 바꾸는 코드는 반드시 `common_db._db_encoding()` 으로 되돌린다(goods_cret_db `_PREV_ENC`). SQL 문자열(주석 포함)에 cp949 에 없는 글자(— 등) 금지 — lockaudit N6
- **잠금 정적 점검 `docs/tools/lockaudit.py`** (2026-11-16 사용자 지시 '속도 및 LOCK 전체 검수') — 백엔드 SQL 문자열과 PB 양식 SQL 을 읽어 NOLOCK 빠진 읽기·WHERE 의 ISNULL(칸,'')·#임시·SELECT *·기본 키 앞/중간 칸이 빠진 UPDATE/DELETE 를 `docs/lock-audit.md` 로. 새 저장 화면을 만들면 돌려 N1·N2·N4·W1 이 늘지 않았는지 본다(`--no-catalog` = 저장된 기본 키 목록 사용)
- 하루치·묶음 UPDATE 인데 기본 키 중간 칸(예: STOCK_BOOK 의 GD_ID)이 빠지면: NOLOCK 으로 키를 먼저 찾고 기본 키 전체로 고친다 — 재고는 `stock_helper_db.update_stock_book_day`(2026-12-03). lockaudit 은 인증 DB(shop_cfg) 표를 인증 DB 기본 키로 본다
- 잠금 공통 설정(손대지 않는다): 풀 연결 `SET LOCK_TIMEOUT`(`.env WEBCC_DB_LOCK_TIMEOUT_MS`, 기본 10초)·`DEADLOCK_PRIORITY LOW`(common_db `ConnectionPool._create_conn`), PB 양식 조회는 READ UNCOMMITTED(`pbdw_db.retrieve`). 저장 UPDATE/DELETE 는 기본 키로 — 키 칸이 빠지면 NOLOCK 으로 키를 먼저 찾고 키로 고친다(예: giftset_stock_cret_db 물류상품 연결)
- 본사·브랜드 단위 원장 집계(매장 조건 없음)는 `common_db.build_hq_shop_seek_filter` + `OPTION (RECOMPILE)` (2026-11-17 대시보드). IN 목록만 붙이면 인자 바인딩 때 매장 범위만 찾고 영업일은 거른다. perfaudit 점검 세션엔 본사가 없어 세션 본사를 쓰는 API(대시보드 등)는 빠진다 → 따로 계획 확인
- 실측: 개발 서버 `.env WEBCC_SQL_TIMING=Y` 면 1초 넘는 GET 의 SQL·시간이 `backend/logs/sql_timing.jsonl` 에 남는다(sql_view.py, 운영은 꺼짐).

---

## 23. CCSFG PB 양식 화면 — pbdw 엔진 (2026-10-15)

영업일보처럼 **PB 의 자유 배치(freeform)·인쇄 양식**은 화면을 손으로 다시 짜지 않고 PB DataWindow 원본(SRD)을 그대로 그린다.

| 구분 | 파일 | 역할 |
|---|---|---|
| SRD 원본 | `backend/pbdw/srd/*.srd` (목록 `docs/tools/pb_srd_list.txt`) | PB export 를 UTF-8 로 복사한 것 — **개발 PC 전용**. **수정은 PB 원본에서** 하고 `docs/tools/sync_pb_srd.py <이름>` 으로 다시 복사(하위 양식·dddw 자동 포함) |
| 운영용 묶음 | `backend/pbdw/srd_bundle.py` (자동 생성, 손대지 않음) | `.srd` 해석 결과를 압축한 .py — **운영 서버에는 .srd(PB 원본)를 두지 않고 이것만 배포**(2026-10-16 사용자 지시). `sync_pb_srd.py` 가 복사 뒤 자동 생성, 묶음만: `sync_pb_srd.py --bundle`. 개발 서버 시작 시 .srd 와 다르면 `[pbdw] ⚠` 경고 → 배포 전 반드시 다시 만든다 |
| 해석 | `backend/pbdw/srd_parser.py` | 밴드·객체·컬럼·SQL·인자·sort·group 해석 |
| 조회 | `backend/pbdw/pbdw_db.py` | SRD SQL 원본 실행(:인자 → ?, // 주석 제거, 결과는 순서로 매핑) + 하위 양식(nest_arguments) 1회 실행. 부하 큰 SQL 은 `OVERRIDE_SQL` (사유 주석) |
| 배치 API | `backend/pbdw/pbdw_router.py` | `GET /api/pbdw/specs?dws=` — SQL 빼고 배치만 |
| 그리기 | `frontend/src/pbdw/PbReport.jsx` (`PbReport`·`PbDw`·`PbGrid`) | PB 단위→px(가로 ÷4.571, 세로 ÷4), 밴드·그룹·sort·sparse, 하위 양식 autosize 밀림(누적), 도형 먼저 깔고 값 위에, 클릭 = SRD 순서상 맨 위 객체 이름(PB dwo.name). 그리드형 팝업은 `PbGrid`(숨긴 칸 당김) |
| 그래프 | `frontend/src/pbdw/PbGraph.jsx` | PB graph 객체(선·영역·막대)를 SVG 로 — 양식의 전체 행을 category×series 로 묶음, 계열 기호는 응답 `graphSymbols`(PB SetSeriesStyle). PB 스크립트가 하위 양식을 바꾸면 `build_report(nested_dw=)` (예: 영업 목표 분석) |
| 식·형식 | `frontend/src/pbdw/pbExpr.js` · `pbFormat.js` | PB 계산식(null 전파·for all/group·case·rgb …) / 표시 형식(`#,###` 의 0 은 빈칸, [shortdate]=yyyy-MM-dd, [time]=오전/오후 h:mm:ss) |
| 인쇄·엑셀 | `frontend/src/pbdw/pbPrint.js` | 양식만 새 창 인쇄 / 양식·하위 양식 자료를 시트별 엑셀 |

### 규칙
- 창 스크립트(ue_retrieve·clicked·ue_save 등)가 하는 일은 **화면 db 모듈에 같은 SQL 로** 옮긴다 (예: `business/bsn_freeform_db.py` 의 `_sh_new_extras`). 값은 report 1행·하위 양식 행에 채워 보낸다.
- 조회 API 에는 DataWindow 이름·SQL 을 보내지 않는다(배치 사양 API 만 이름을 받고 SQL 은 돌려주지 않음). 실행할 양식은 화면 db 모듈의 목록에서만 고른다. 예외: CC 계정 [SQL 보기](→§27).
- 새 양식을 붙이면 `docs/tools/pbdw_check.py <이름>` 으로 FMTONLY(컬럼 수 일치)·SHOWPLAN(Seek) 확인 후 완료 보고에 적는다(§22).
- PB SQL 의 매장 조건 `X.shop_id = CASE ISNULL(:shop_id,'ALL') … END` 는 그대로 두지 말고 `pbdw_db.retrieve(…, seek_shops=common_db.shop_ids_for_seek(…))` 로 매장 목록 IN 으로 바꿔 실행한다(결과 동일, 원장 Seek). 패턴이 없으면 오류가 나므로 바로 알 수 있다.
- 그리드형(processing=1) DataWindow 는 `PbGrid`(헤더·합계(summary/footer)·정렬·비율 식 그대로, 숨긴 칸 당김, 그룹 머리·꼬리줄, 체크박스 ☑/☐, 줄 버튼 `rowAction`, 입력 칸 `edit`(글자·숫자·목록 options·체크 check·날짜 date·시각 time·줄 조건 when — 2026-10-26)·줄 고르기 `onRowClick`/`selected` — 2026-10-23)로 그린다 — 조회 전용 PB 그리드 화면은 대부분 이것으로 전환된다(예: 방문객 유형 분석).
- **화면 구성 저장(2026-12-10 신화푸드 회신)**: 표는 DataGrid·PbGrid 모두 칸 옮기기·숨기기·너비 + 오른쪽 버튼 [화면 구성 저장]·[초기화](PB m_dw_menu 이름, 계정·메뉴·표마다 SYS_USER_GRID). 배치 훅은 `useGridConfig.js` 하나, 머리줄 메뉴는 `GridHeaderMenu.jsx`. PbGrid 는 `useScreen()` 의 메뉴ID + `pb_<양식 이름>` 으로 저장하므로 화면은 할 일 없음
- PbReport 배치: N-Up(`row_in_detail`)·글자 칸 `height.autosize` 지원. 좌우 두 단 양식은 늘어난 표 옆 단을 밀지 않는다(두 단을 가로지르는 표와 그 아래만) — `layoutBand`
- 교차표(processing=4)는 PbGrid 가 못 그린다 → `pbdw_db.retrieve(…, by_name=True)`(SQL 결과 칸 이름으로 읽기)로 받아 화면 db 모듈에서 펼치고 DataGrid 로 (예: 매장별 매입비율, 매장 선/미수 현황 월별 내역).
- 개인정보 화면은 `pbdw_db.visible_columns(dw)`(보이는 칸 + 계산식이 쓰는 칸 + 정렬 키)만 응답하고 `mask_utils.mask_customer_cols` 로 가린다(고객관리 화면들).
- **오른쪽 버튼 메뉴(2026-10-23 사용자 지시)**: 모든 리포트 화면은 우클릭 → [엑셀 전환]이 되어야 한다. DataGrid·PbGrid(보이는 표 모양 그대로)·PbReport([엑셀 전환]·[인쇄])는 자동 — 새 리포트는 이 셋 중 하나로 그린다(직접 그린 표면 자체 메뉴 필수, 예: 월별 분석 달력).
- **고객 개인정보 엑셀(2026-10-23 사용자 지시)**: 고객관리 화면의 DataGrid·PbGrid·PbReport 에는 `excelMask`(화면별 추가 칸은 `{ extra: { 칸: 'name'|'tel'|… } }`) — 원본 보기 중이어도 엑셀은 `*`. 가리기는 `excelMask.js` → 서버 `/api/mask/export-rows`(mask_utils) 한 곳.
- 렌더러가 모르는 PB 함수는 콘솔에 `[pbExpr] 지원 안 함` 이 남는다 → `pbExpr.js` 에 추가.
- 렌더링 확인은 데이터 없이도 가능: 사양 JSON + 가짜 행으로 `PbReport` 를 정적 HTML 로 그려 브라우저로 본다.

---

## 24. 리포트·출력물 글자 깨짐 금지 (2026-10-15 사용자 지시)

화면 리포트와 **인쇄·PDF·엑셀 등 모든 출력물**에서 글자가 잘리거나 깨져 보이면 안 된다. 새 화면·출력 기능을 만들거나 고칠 때 아래를 지킨다.

### 규칙
- **글자 칸의 세로를 자르지 않는다.** 칸 높이가 글자 줄 높이보다 낮을 수 있다(PB 원본 SRD 다수: 10pt 글자에 14px 칸).
  - 한 줄 칸: 가로만 자르고 세로는 넘쳐도 보이게 → `overflow: visible` + `clipPath: 'inset(-100% 0 -100% 0)'`, `lineHeight` 1.15 안팎
  - 여러 줄 칸(메모 등): 칸 안에서 줄바꿈(`pre-wrap`), 칸 높이를 넉넉히
  - ❌ 글자 칸에 `overflow: hidden` + 고정 `height` + `lineHeight` 1.25 이상 (위·아래·밑줄이 잘림)
- **글꼴은 한글 글꼴을 명시**한다: `'Malgun Gothic','맑은 고딕',sans-serif`. 인쇄 창(새 창에 복사하는 방식)에도 같은 글꼴·`<meta charset="utf-8">` 을 넣는다.
- **인쇄 색·배경 유지**: `-webkit-print-color-adjust: exact; print-color-adjust: exact`.
- **엑셀·CSV**: xlsx 라이브러리(유니코드)로 저장한다. CSV 를 만들 일이 있으면 UTF-8 BOM 을 붙인다(엑셀에서 한글 깨짐 방지).
- **백엔드 문자열**: DB 한글은 `common_db._db_encoding()`(cp949) 규칙을 따른다(→ §4 공통). 화면에 '?' 나 깨진 글자가 보이면 인코딩부터 확인.

### 확인 방법 (완료 보고에 적는다)
- 출력물이 있는 화면은 **인쇄 창과 같은 HTML 을 고배율(2~3배)로 캡처**해 머리줄·제목·표 글자가 잘리지 않는지 본다. 데이터가 없으면 가짜 행으로 그린다(§23 렌더링 확인 방법).
- 공용 렌더러: `frontend/src/pbdw/PbReport.jsx`(PB 양식)·`pbPrint.js`(인쇄 창)는 이미 위 규칙 적용 — 새 양식은 이것을 쓴다.
- **한 줄 칸에 다 안 들어가는 글자**(2026-11-16): PbReport 가 칸에 맞게 가로로 줄인다(최대 60%, 넘으면 title). 금액 끝자리가 잘려 다른 값으로 보이면 안 된다 — 새 렌더러도 같은 규칙
- 화면 안 작은 버튼은 `className="tbtn"`(page-common.css), 검색·입력칸은 `ClearableInput`(클래스가 없으면 INPUT_STYLE 이 기본). 새 화면에서 브라우저 기본 모양 버튼·입력칸이 보이면 이 둘을 쓴다
- **표 모양(선)이 깨지지 않게**: PB 는 밴드 밖을 그리지 않는다 → PbReport 는 선을 밴드 높이 안으로 자르고 밴드 밖 가로선은 그리지 않는다(2026-10-21, 합계 줄 아래로 세로선이 삐져나오던 것). 새 양식 확인 캡처에서 표 아래·옆으로 선이 튀어나오지 않는지 본다.
- **합계 줄 테두리**(2026-10-23): PB footer 는 페이지 하단에 따로 그려지지만 웹은 표 바로 아래에 이어진다 → PbReport 가 detail 의 바깥 세로선을 표 테두리로 보고 소계·합계·footer 밴드의 빠진 테두리와 마지막 아래선을 채운다(`tableFrame`·`frameItems`). 두 단 표처럼 한쪽만 쓰는 밴드는 건드리지 않는다.
- 표(PbGrid)의 가로: PB 칸 너비는 최소값, 글자가 넘치면 칸을 넓힌다(상한 PB×2·240px, 넘으면 … + 마우스 올리면 전체). 일시 `[shortdate] [time]` 처럼 PB 너비보다 긴 값이 잘리지 않게 (2026-10-16).

---

## 25. 등록·수정·삭제 화면 — DB 반영 확인 후 다음 개발 (2026-10-15 사용자 지시)

조회가 아닌 저장(INSERT/UPDATE/DELETE)이 있는 화면은 **DB 에 정상 반영되는 것을 확인한 뒤** 다음 화면 개발로 넘어간다.
AI 는 운영 DB 에 쓰기를 실행하지 않으므로(절대금지 0) 아래 3단계로 확인한다.

1. **실행 없는 점검 (AI)** — `docs/tools/writecheck.py 모듈 "함수|인자…"`
   - db 함수의 모든 SQL 을 `SET SHOWPLAN_XML ON` 으로 컴파일만 한다(실행 안 함). 저장 SQL 을 보내기 전 SELECT 1 이 계획 XML 로 오는지 확인하고, 아니면 중단하는 안전장치가 있다. commit 없음·끝에 rollback.
   - 확인: 컬럼 이름·형식 오류 없음, UPDATE/DELETE 가 키로 Seek, 저장 테이블 컬럼 길이(sys.columns).
   - **문자 길이**: 센터 DB 문자 컬럼은 varchar(바이트, 한글 2바이트). 저장 전 `common_db.check_varchar_bytes()` 로 막아 '데이터 잘림' 오류로 저장 전체가 실패하지 않게 한다. 숫자 칸은 숫자 변환 실패를 안내 메시지로 바꾼다.
   - **입력 칸에 최대 길이 안내 필수 (2026-10-15 사용자 지시)**: 사용자는 몇 자까지 되는지 모르므로, 문자 입력 칸마다 `inputLimit.jsx` 로 한도까지만 받고(`limitBytes`) 칸 아래에 `<ByteHint value max />`('한글 5자(영문·숫자 10자)까지 입력할 수 있습니다 · 8/10')를 보인다. 표(DataGrid) 편집 칸은 컬럼에 `maxBytes: N`. 한도 N 은 sys.columns 의 varchar 길이(바이트)로 정하고 출처를 주석에 적는다. 서버 `check_varchar_bytes` 로 한 번 더 막는다.
   - 길이 초과·숫자 오류·마감 거절 같은 막는 경로도 writecheck 로 함수 예외가 나는지 확인한다.
   - 조회 결과에 따라 갈리는 경로(있으면 UPDATE·여러 줄이면 executemany)는 `WC_ROWS='{"SQL 정규식": [[줄], …]}'` 로 그 SQL 에만 가짜 줄을 줘서 점검한다(2026-12-03). 즉석 스크립트로 저장 SQL 을 보내지 않는다
2. **화면에서 실제 저장 (사용자)** — SFGTEST 본사의 테스트 매장으로 추가·수정·삭제.
3. **확인 SQL (사용자, SSMS)** — 테스트 시트 '등록·수정 DB 반영 확인' 절에 화면 동작마다 한 줄씩: 할 일 · **확인 SELECT SQL(WITH(NOLOCK), 키 조건)** · 기대 값(입력값·cret/mod 사용자·시각, 삭제면 행 없음, 거절이면 변경 없음).

### 규칙
- 저장 화면을 만들면 같은 턴에 1단계 결과를 완료 보고에 적고, 테스트 시트에 S-번호 항목을 추가한다.
- 다음 **저장 화면** 개발은 사용자가 앞 저장 화면의 S-항목 결과(통과/실패)를 알려 준 뒤 진행한다. 그동안은 조회 화면 개발·보정을 진행할 수 있다.
- PB 원본의 특이한 저장 규칙(키 계산식 등)은 그대로 두되 확인 SQL 과 비고에 적는다(예: 도레 월 목표 bt_no 7자리).

---

## 26. 리포트 하단 합계 — 숫자 칸 전부, 비율 제외 (2026-10-15 사용자 지시)

모든 리포트(조회 표)는 **하단에 숫자 데이터 합계 줄**을 둔다. 비율처럼 더하면 의미가 없는 칸은 비운다.

### 공용 처리 (화면에서 따로 할 일 거의 없음)
- 판별 규칙 하나: `frontend/src/sumRule.js` `isNonSumCol()` — 칸 제목 우선, 그다음 key
  - 빼는 칸: 비율·단가·평균(제목 `% 율 비율 비중 구성비 단가 평균`, key `_per _pct _rate ratio percent _avg avg_ _uc uprc`), 식별 번호(제목 `번호 순번 순위 순서 No ID 코드 월 년`, key `_no sort_no seq _id mon year`)
  - 단, 제목이 `금액·수량·건수·횟수·…액·객수·인원·시간` 이면 key 와 상관없이 더한다
- `DataGrid`: `showFooter` 기본 켜짐, `type:'num'` 칸을 위 규칙으로 더함. 화면 지정이 우선 — `sum:true`(강제 합계), `noSum:true`(제외), `footerType:'avg'`(평균), `footerValue(totals, n)`(비율을 합계로 다시 계산, 예: 사용률 = 사용 합 ÷ 발행 합). '합계 (N건)' 글자는 첫 칸(둘째 칸에 합계가 없을 때만 두 칸) — 합계 칸 판정은 화면·엑셀 모두 `hasFooter` 하나(2026-12-10). 날수·남은 재고·고유 인원처럼 줄끼리 겹치는 값은 규칙이 못 거르므로 화면에서 `noSum:true`
- `PbGrid`(PB 그리드): PB 원본 합계(summary/footer)는 그대로 두고, **원본 합계가 없는 숫자 칸**은 자동 합계를 같은 줄에 채운다. 계산식 칸 중 `percent(`·나누기(`/`)·`getrow()` 는 제외(`isNonSumExpr`). 합계 줄이 아예 없으면 '합계 (N건)' 줄을 만든다. 그룹 머리줄 값이 있는 칸은 그룹마다 한 번만 더하고, 흰 글자(숨김) 칸은 뺀다. 단위가 섞인 수량·줄마다 반복된 값은 화면에서 `noSum={['객체이름']}` 으로 뺀다(예: 레시피 분석).

### 규칙
- 새 리포트 표는 `showFooter={false}` 를 쓰지 않는다. 숫자 칸은 반드시 `type:'num'` 로 지정한다(오른쪽 정렬만 하고 type 을 빼면 합계에서 빠짐).
- 합계를 끄는 것은 **행끼리 더하면 의미가 없는 표**만 — 사유 주석 필수. 현재: 기간 대비 분석(행 = 기준·전주·전월·전년), 입출금 손익계산서(구분 합계 행 내장), 매장별 일자분석(Grand Total 행 내장), 등록·설정 화면의 코드표.
- 판별 규칙이 잘못 빼거나 더하는 칸을 발견하면 화면에 `sum:true`/`noSum:true` 로 바로잡거나 `sumRule.js` 를 고친다(고칠 때 전체 숫자 칸 영향 확인 — 2026-10-15 기준 숫자 칸 1004개 중 67개 제외).
- PB 양식(PbReport, 영업일보 등 인쇄 양식)은 양식 자체의 합계 배치를 따른다.

---

## 27. CC 계정 [SQL 보기] — 조회 SQL 만 (2026-10-16 사용자 지시)

**아이디가 정확히 CC·CCSFG 인 계정**(`common_db.is_cc_owner` / `ccUser.isCcOwner` — CC 계정 종류이면서 username 'CC'·'CCSFG'(`CC_OWNER_IDS`), CC2·CCAK 등은 불가)으로 로그인하면 화면 오른쪽 버튼 메뉴에 **[🧾 SQL 보기]** 가 생겨, 지금 화면이 실행한 **조회 SQL** 을 값을 채운 문장으로 보여준다(복사 → SSMS).

| 구분 | 파일 | 역할 |
|---|---|---|
| CC 판별 | `common_db.CC_AUTH_TYPES`·`is_cc_user()` / `frontend/src/ccUser.js` `isCcUser()` | **CC 계정 판별은 이것만 쓴다** (목록 직접 적기 금지, 양쪽 목록 같이 유지) |
| 기록 | `backend/sql_view.py` | `get_db()` 가 아이디 CC·CCSFG + GET 요청일 때만 연결을 감싸 SELECT·WITH…SELECT 만 기록(저장·SELECT INTO·EXEC 제외), **화면마다 마지막 조회 1번**(2초 안에 시작한 병렬 요청은 묶음)만 서버 메모리에(DB·파일 기록 없음, 재시작 시 사라짐) |
| 열람 | `GET /api/sql-view/recent?screen=` | 아이디 CC·CCSFG 본인 기록만, 그 외 403 |
| 화면 | `sqlView.js`·`SqlViewDialog.jsx`·`Mdi.jsx`·`DataGrid.jsx` | 아이디 CC·CCSFG 요청에만 `X-Screen-Id`(지금 메뉴 ID) 헤더, DataGrid 메뉴 + 표 밖(PB 양식·차트) 공통 오른쪽 버튼 메뉴 |

### 규칙
- 저장(INSERT/UPDATE/DELETE) SQL 은 보이지 않게 한다 — 판별(`_is_select`)을 넓히지 않는다.
- 아이디 CC·CCSFG 가 아닌 계정은 연결을 감싸지 않는다(기록·헤더 없음). 기록 실패가 조회를 막으면 안 된다(예외 무시).
- `get_pool_conn`(스레드 작업·AI)은 기록하지 않는다. 그런 화면은 [SQL 보기]에 나오지 않는다.
- **주인 계정은 `CC_OWNER_IDS` 목록으로만 판별한다** (2026-10-21 사용자 지시): `CC` = 기존 DB 서버의 master, `CCSFG` = 신규 DB 서버용 master — SQL 보기·개발 이력·DDL 관리·QR 발행 권한 같음.
  - `CUBE`(2026-11-18 사용자 지시): 일반 CC 사용자(CC_USER)로 로그인해도 주인 기능은 CCSFG 와 같음 — `CC_OWNER_USER_IDS`(백엔드·프론트 같이). 주인 기능만 열고 CC 계정의 전 본사 범위는 주지 않는다 백엔드 `common_db.CC_OWNER_IDS` · 프론트 `ccUser.CC_OWNER_IDS` 를 같이 고친다.
  - CCSFG 로그인: 소스에서 마스터 ID 로 항상 포함(`main._master_ids`), 비밀번호 = `WEBCC_MASTER_PASSWORD`.
  - CCSFG 접속 DB: `.env` `WEBCC_CCSFG_CC_ID`(비우면 CC1) — `main._resolve_cc_id_for_rule_account`·`auth_db._map_special_cc_id`. 신규 DB 서버 전환 때는 이 값과 `WEBCC_CENTER_DB_CONN_STR_<ID>` 만 바꾼다.

---

## 28. 로컬 확인 후 서버 적용 (2026-11-10 사용자 지시 '개발시 항상 로컬에서 확인할 수 있게')

화면·기능을 고치면 **개발 PC 로컬에서 사용자가 먼저 확인**하고, 확인됐다고 한 뒤에만 실서버(SERVER247-59)에 배포한다.

| 구분 | 내용 |
|---|---|
| 띄우기 | 저장소 루트 **`로컬실행.bat`** 더블클릭 (→ `docs/tools/run_local.ps1`) — 백엔드 8000(`uvicorn --reload`)·화면 5173(`npm run dev`) 창 두 개 + 브라우저 http://localhost:5173/ccsfg/ . 이미 떠 있으면 그대로 씀 |
| AI 작업 중 | 작업 시작 때 8000·5173 이 떠 있는지 확인하고, 없으면 백그라운드로 띄워 둔다. 백엔드는 `--reload` 라 .py 를 고치면 저절로 다시 읽고, 화면은 저장하면 바로 바뀐다 |
| DB | 로컬 백엔드도 `backend/.env` 의 DB(2026-12-17 부터 신규 운영 DB CCSFG, 아이디 CC 만 CC1)에 붙는다 → 저장 확인은 **SFGTEST 본사·테스트 매장으로만** (§25) |
| 완료 보고 | "로컬 확인: http://localhost:5173/ccsfg/ → 메뉴 › 화면 › 확인할 것" 을 적는다. 배포 묶음(`make_release.ps1`)·서버 적용 안내는 **사용자가 로컬 확인을 마쳤다고 한 뒤**에 |
| AI 가 백그라운드로 띄울 때 | `--reload` 를 쓰지 않는다 — Windows 에서 uvicorn 은 다시 읽을 때 예전 프로세스에 Ctrl+C 신호를 보내는데, 콘솔 창이 없는 백그라운드 실행에는 닿지 않아 다시 읽기가 멈춘다(예전 코드로 계속 응답, 2026-11-12 확인). 코드를 고치면 직접 껐다 켠다. 창으로 띄우는 `로컬실행.bat` 은 `--reload` 정상 |
| 백엔드 재시작이 필요한 경우 | `.env`·`requirements.txt` 변경, 새 라우터를 main.py 에 등록했는데 --reload 가 못 잡을 때 — '로컬실행' 백엔드 창에서 Ctrl+C 후 다시 실행 |

---

## 29. 도움말 칸 · 등록 순서 안내(위자드) (2026-12-03 사용자 지시)

화면에서 궁금한 것을 바로 보고, 처음 등록할 때 무엇부터 할지 알려 주는 기능. **새 화면·등록 화면을 만들거나 고치면 이것도 같이 맞춘다.**

| 구분 | 파일 | 역할 |
|---|---|---|
| 도움말 칸 | `frontend/src/HelpPanel.jsx` (Mdi 오른쪽, 넓게·닫기) | [이 화면 설명] = `public/manual/screens/<메뉴ID>.html` 을 칸 안에 · [등록 순서 안내] = 위자드 |
| 공용 신호 | `frontend/src/screenHelp.js` | `openScreenHelp()`·`openWizardHelp(id)`·`useWizardTab(메뉴ID, 탭 setter)`·`requestScreenTab` |
| 위자드 내용 | `frontend/public/manual/wizards.json` | 순서 15개(매장·포스·상품·세트·할인·시간대/취소원인·이벤트·고객·고객 정리·입출금·기안/계산서·직원·근태·마감·계정) — 프로그램과 매뉴얼 `wizard.html` 이 같이 읽는다 |
| 열기 | Mdi `openMenuById` · `BroadcastChannel('ccsfg-help')` · 주소 `?open=메뉴ID&tab=` | 위자드·매뉴얼에서 [화면 열기] (계정 메뉴에 있고 준비된 화면만) |
| 화면 오류 가두기 | `frontend/src/PageErrorBoundary.jsx` | 화면 하나가 못 뜨거나 멈춰도 그 탭에만 [다시 불러오기] (전체 하얀 화면 방지) |

### 규칙
- **오른쪽 버튼 메뉴 맨 위는 [❓ 이 화면 설명]** — 모든 사용자. 새로 자체 오른쪽 메뉴를 만드는 화면도 `openScreenHelp()` 항목을 넣는다(DataGrid·PbReport·Mdi 공통 메뉴는 이미 있음). 자체 메뉴는 `e.preventDefault()` 로 공통 메뉴와 겹치지 않게
- 화면 설명은 매뉴얼 화면 페이지 그대로 보여 주므로 **매뉴얼 페이지(§21)가 곧 도움말** — 페이지가 없으면 '설명 페이지가 없습니다'로 나온다
- **새 등록(저장) 화면**: `wizards.json` 의 알맞은 순서에 단계 추가. 위치는 PB 화면 목록 칸(dddw)이 읽는 표 — 먼저 만들어야 하는 것 뒤(근거를 `why` 에 한 줄). 단계 `text` 를 비우면 매뉴얼 '이럴 때 씁니다'+'따라 하기' 앞 4줄이 쓰인다. 꼭 하지 않아도 되면 `optional: true`
- **화면 안 탭까지 열려면** 그 화면에 `useWizardTab('메뉴ID', setTab)` — 권한 있는 탭만 열게 거르고(예: 본사·브랜드 탭 = 관리 권한, 근태 2~4 탭 = 관리자), 저장 안 한 내용 확인 함수가 있으면 그것을 거친다. 훅은 조기 return 보다 앞에
- 메뉴ID 는 `db_scripts/ccsfg_menu.sql` 의 MENU_ID(별칭 화면이면 CCSFG 메뉴ID — `ccsfgMenuMap` 아님)
- 바꾼 뒤 확인: 로컬에서 위자드 단계 [화면 열기]가 맞는 화면·탭을 여는지 (`68단계 전부` 점검 스크립트 방식 — 2026-12-03 update_list)
- '했어요' 체크는 그 PC 브라우저에만(localStorage) — 서버에 저장하지 않는다

---

## 30. 화면 오류 자동 기록 · DB 상태 · 메뉴 찾기 · 조회 기간 기억 (2026-12-03 사용자 지시)

| 기능 | 파일 | 규칙 |
|---|---|---|
| 화면 오류 자동 기록 | `errorReport.js` → `POST /api/client-error/log` → `backend/logs/client_errors.jsonl`(`client_error_db.py`, 5MB 넘으면 .1~.3) · 보기: 주인 계정 [개발 이력] › [오류 기록] | 화면 멈춤(PageErrorBoundary)·스크립트·비동기 오류·**오류 창(AlertDialog `type="error"`)** 이 저절로 남는다 → **입력 확인·권한 안내 같은 예상된 안내는 `warning`/`info` 로** 띄운다(`error` 는 진짜 오류만, 아니면 기록이 쌓임). 센터 DB 에 쓰지 않는다. 로그인 전 오류는 보내지 않음. 무시할 오류 문구는 `errorReport.IGNORE` |
| DB 상태 (주인 계정) | `DbStatus.jsx` · `db_status_router.py`·`db_status_db.py` · 왼쪽 아래 [DB 상태] | **읽기만**. 쿼리를 더할 때는 시스템 정보(DMV·카탈로그, READ UNCOMMITTED)나 `WITH(NOLOCK)`+기본 키 앞부분만. 자동 새로고침은 [지금 상태](DMV)만, 표를 읽는 [예약 작업]은 누를 때만. 고른 센터로 짧게 연결(30초 제한). **[끊기]**(2026-12-10): 일반 사용자 접속만 KILL — 허용 목록은 `_USER_PROGRAMS`(이름 없음 = 포스·PB, CCSFG-WEB), 규칙 `_judge` 를 느슨하게 바꾸지 않는다. 끊기 직전 세션 번호+접속 시각 재확인, `logs/db_kill.jsonl` 기록. AI 는 운영 센터에서 실행하지 않는다 |
| 막힘·오래 걸린 실행 기록 (2026-12-10) | `db_watch.py`(main lifespan 스레드, 10초마다) → `logs/db_watch/날짜.jsonl` 10일 · [DB 상태] › [기록 (10일)] · `GET /api/db-status/log` | DMV 만 읽고 끊지 않는다. 기준은 파일 위 상수(`BLOCK_SEC` 5·`LONG_SEC` 30). 웹 사용자는 `get_db` 의 `note()/forget()` 으로 — `get_pool_conn` 은 아이디가 안 남음. SQL 은 `_hide` 로 가린 뒤 저장. `.env WEBCC_DB_WATCH=N` 끔, 센터 `WEBCC_DB_WATCH_CC`(비우면 `WEBCC_CCSFG_CC_ID`→`WEBCC_CENTER_IDS` 첫 센터) |
| 지금 접속자 (2026-12-17) | `online_users.py` · main `_online_mark` 미들웨어 · `GET /api/db-status/online` · [DB 상태] › [지금 접속자] | 로그인 세션(`main._sessions`, 메모리)만 읽음 — DB·파일에 남기지 않음, 주인 계정만. 지금 화면은 fetchUtils 가 모든 요청에 붙이는 `X-Page-Id`([SQL 보기]의 `X-Screen-Id` 와 별개). IP 는 Nginx `X-Real-IP`(프록시에서 온 요청만 믿음). 응답에 세션 토큰을 넣지 않는다 |
| 메뉴 찾기·즐겨찾기 | `menuSearch.js` · Mdi `renderMenuItem` | 이름·초성 찾기, ☆ 즐겨찾기는 이 PC 계정별(localStorage). 메뉴 항목을 새로 그리는 곳은 `renderMenuItem` 을 쓴다(☆·미사용·🔒 표시가 같이 따라옴) |
| 조회 기간 기억 | `DateRangePicker` `remember`(기본 켜짐) · `PageToolbar` 가 `ToolbarContext` 로 감쌈 · Mdi `ScreenContext` | **위쪽 툴바 안 기간 칸만** 계정·화면·라벨별 기억. 목록 기간(어제·지난달)은 라벨로 기억해 다시 계산, 직접 고친 날짜는 같은 날만. 기본 날짜가 꼭 정해져야 하는 화면(예: 마감·정산 기준일)은 `remember={false}`. 등록 창 안 날짜·`SingleDatePicker` 는 기억 안 함 |
| 화면 정보 | `screenContext.js` (Mdi 가 업무 탭마다 Provider) | 오류 기록·기간 기억이 '어느 화면인지'를 이것으로 안다. Mdi 밖(로그인·대시보드)은 빈 값 |
| 🎤 말로 화면 찾기 (2026-12-07) | `VoiceCommand.jsx`(탭 바 마이크·설명 팝업·입력 창, 숨은 Ctrl+K) · `voiceParse.js`(규칙 해석, AI 없음) · Mdi `runVoice`/`tabVoice` | 화면별 수정 없이 동작한다: 그 탭만 매장 덮어쓴 user 로 다시 그림 → `ScreenContext.voiceTerm` 을 **툴바 안 DateRangePicker** 가 받음 → 툴바 `button.toolbar-btn.search` 클릭. 그러니 새 조회 화면도 PageToolbar·툴바 안 DateRangePicker·표준 [조회] 버튼을 쓰면 저절로 된다. 자주 말하는 표현은 `voiceParse.SYN` 에. **파일 이름 대소문자만 다른 두 파일 금지**(Windows 에서 겹침 — voiceCommand.js 사고) |
| 오늘 봐야 할 것 (2026-12-07) | `InsightCards.jsx` → `/api/insight/anomaly`(insight_router·insight_db) | 대시보드와 한 스크롤(`.dash-scroll`)의 **맨 아래 — 내려야 보임**, 처음 12장 + [모두 보기], **매장 계정(S/U)에는 보이지 않음**(화면 숨김 + 서버 403, 사용자 지시 — 다른 매장과 비교되는 민감한 내용). 마감 집계 STT_BSN_MST 5일(기준일 + 같은 요일 4주)만 읽는다. 예외: '취소가 한 사람에게 몰림'은 취소 큰 매장(최대 20곳)만 BSN_MST 를 매장·영업일 키로 연다. 판정 기준은 `insight_db` 위 상수. 카드 클릭은 `runVoice` 와 같은 길 |
| 비즈니스 인사이트 (2026-12-07) | `bi_menu.py`(메뉴 정의·`require_owner`) → `menu_router` 가 **주인 계정(CC·CCSFG·CUBE)에게만** 메뉴 끝에 붙임(SYS_MENU 아님) · 새 화면 `Bi*.jsx`+`BiParts.jsx`, API `/api/bi/*`(bi_*_router·db) | 새 분석 화면은 여기 `BI_CHILDREN` 에 넣고 API 에 `require_owner`. 일반 공개 = `ccsfg_menu.sql` 로 옮기고 `require_owner` 빼기(그 전에 perfaudit — 점검 계정이 주인이 아니라 지금은 안 돌아감). 상품 ID 로 STT_BSN_GD 를 찾을 땐 매장 IN 을 붙이지 않는다(`bi_newgd_db.gd_shop_cond`) |
| 상품 성적표 (2026-12-07, 처음 이름 메뉴 성적표) | 상품 분석 마지막 탭 `MenuMatrix.jsx` → `/api/gd-matrix`(menu_matrix_router·db) | API 주소에 `/menu` 로 시작하는 이름을 쓰지 않는다 — perfaudit 가 건너뜀(그래서 gd-matrix) |
