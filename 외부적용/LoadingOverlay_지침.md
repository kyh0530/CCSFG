#### LoadingOverlay.jsx 사용 패턴 (조회 로딩 필수)

모든 화면에서 API 조회 시 반드시 LoadingOverlay를 사용한다.
커스텀 로딩 UI를 직접 구현하지 않는다.

Props:
  - show    : boolean (true면 오버레이 표시)
  - message : 표시 텍스트 (기본 '조회 중...')

---

## 필수 코드 패턴

```jsx
import LoadingOverlay from './LoadingOverlay';

// 1) state 선언
const [loading, setLoading] = useState(false);

// 2) doSearch에 setLoading 적용
const doSearch = async () => {
  setLoading(true);
  try {
    const params = new URLSearchParams({
      ...filters,
      fm_dt: dates.fromDate,
      to_dt: dates.toDate,
    });
    const res = await fetch(`/api/xxx/list?${params}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    setData(json);
  } catch (e) {
    alert('조회 오류: ' + e.message);
  } finally {
    setLoading(false);  // ★ 성공·실패 무관하게 반드시 해제
  }
};

// 3) 최외곽 div에 position:'relative' 추가 + LoadingOverlay 배치
return (
  <div style={{ display:'flex', flexDirection:'column', height:'100vh',
                overflow:'hidden', position:'relative' }}>
    <PageToolbar ... />

    <div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
      <DataGrid ... />
    </div>

    <LoadingOverlay show={loading} />
  </div>
);
```

---

## 기존 화면에 LoadingOverlay 적용 시 변경 범위 (필수 준수)

LoadingOverlay 적용은 **아래 4가지만 추가/수정**한다.
그 외 기존 코드(fetch URL, API 경로, 비즈니스 로직, 컬럼 정의 등)는 **절대 건드리지 않는다.**

### 변경 항목 (이것만 한다)

| 순서 | 변경 내용 | 위치 |
|---|---|---|
| 1 | `import LoadingOverlay from './LoadingOverlay';` 추가 | 파일 상단 import |
| 2 | `const [loading, setLoading] = useState(false);` 추가 | state 선언부 |
| 3 | doSearch 함수에 `setLoading(true)` / `finally { setLoading(false) }` 감싸기 | doSearch 함수 |
| 4 | 최외곽 div에 `position:'relative'` 추가 + `<LoadingOverlay show={loading} />` 배치 | return JSX |

### 변경 전후 비교 (doSearch)

```jsx
// ★ 기존 doSearch – setLoading만 감싸고, 내부 로직은 그대로 둔다
const doSearch = async () => {
  // setLoading(true);  ← 이것만 추가
  try {
    // ── 여기부터 기존 코드 그대로 유지 ──
    const params = new URLSearchParams({ ... });
    const res = await fetch(`/api/xxx/list?${params}`);  // ★ URL 변경 금지
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    setData(json);
    // ── 여기까지 기존 코드 그대로 유지 ──
  } catch (e) {
    alert('조회 오류: ' + e.message);
  } finally {
    setLoading(false);  // ← 이것만 추가
  }
};
```

### 변경 전후 비교 (JSX return)

```jsx
// ★ 기존 return – 2곳만 수정하고, 나머지는 그대로 둔다

// 수정1: position:'relative' 추가
<div style={{ display:'flex', flexDirection:'column', height:'100vh',
              overflow:'hidden', position:'relative' }}>
                              // ↑ 이것만 추가

  <PageToolbar ... />  {/* 기존 그대로 */}

  <div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
    <DataGrid ... />   {/* 기존 그대로 */}
  </div>

  <LoadingOverlay show={loading} />  {/* 수정2: 이것만 추가 */}
</div>
```

### 삼항 로딩 분기가 있는 경우 교체

기존에 커스텀 로딩 분기가 있으면 제거하고 LoadingOverlay로 교체한다.
**DataGrid는 항상 렌더링** 되어야 한다.

```jsx
// ❌ 기존 – 삼항 로딩 분기 (DataGrid가 로딩 중 사라짐)
<div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
  {loading ? (
    <div style={{ padding:40, textAlign:'center' }}>조회 중...</div>
  ) : (
    <DataGrid ... />
  )}
</div>

// ✅ 교체 – DataGrid 항상 표시 + LoadingOverlay
<div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
  <DataGrid ... />
</div>
<LoadingOverlay show={loading} />
```

---

## 금지 패턴 (적용 시 실수 방지)

```jsx
// ❌ 금지 – LoadingOverlay 적용하면서 fetch URL 변경
// 기존: fetch(`/api/xxx/list?${params}`)
// 변경: fetch(`/webcc/api/xxx/list?${params}`)  ← URL 건드리지 않는다!

// ❌ 금지 – LoadingOverlay 적용하면서 컬럼 정의, 비즈니스 로직 변경

// ❌ 금지 – LoadingOverlay 없이 조회
const doSearch = async () => {
  const res = await fetch(...);
  setData(await res.json());
};

// ❌ 금지 – finally 없이 setLoading(false) → 에러 시 로딩이 안 풀림
const doSearch = async () => {
  setLoading(true);
  const res = await fetch(...);
  setData(await res.json());
  setLoading(false);  // ← catch 없으면 에러 시 여기 도달 못함
};

// ❌ 금지 – 커스텀 로딩 UI 직접 구현
{loading && <div className="my-spinner">로딩중...</div>}

// ❌ 금지 – LoadingOverlay를 그리드 wrapper 안에 배치 → 툴바를 못 덮음
<div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
  <DataGrid ... />
  <LoadingOverlay show={loading} />  {/* ← 그리드 영역만 덮임 */}
</div>

// ✅ 올바른 위치 – 최외곽 div의 마지막 자식
<div style={{ ..., position:'relative' }}>
  <PageToolbar ... />
  <div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
    <DataGrid ... />
  </div>
  <LoadingOverlay show={loading} />  {/* ← 전체 화면을 덮음 */}
</div>
```

---

## 최외곽 div 필수 속성

LoadingOverlay는 `position: absolute`로 부모 영역을 덮는다.
따라서 최외곽 div에 반드시 `position: 'relative'`를 추가해야 한다.

```jsx
// ✅ 필수 – position:'relative' 포함
<div style={{ display:'flex', flexDirection:'column', height:'100vh',
              overflow:'hidden', position:'relative' }}>

// ❌ 금지 – position:'relative' 누락 → 오버레이가 화면 밖으로 벗어남
<div style={{ display:'flex', flexDirection:'column', height:'100vh',
              overflow:'hidden' }}>
```

---

## message 커스텀

기본 메시지는 '조회 중...'이다. 저장/삭제 등 다른 작업에도 재사용할 수 있다.

```jsx
<LoadingOverlay show={loading} message="저장 중..." />
<LoadingOverlay show={loading} message="삭제 중..." />
<LoadingOverlay show={loading} message="엑셀 생성 중..." />
```

---

## 여러 API를 순차 호출하는 화면

탭이나 그래프 등 여러 API를 호출하는 경우에도 setLoading은 최외곽에서 한 번만 감싼다.

```jsx
const doSearch = async () => {
  setLoading(true);
  try {
    const [res1, res2] = await Promise.all([
      fetch(`/api/xxx/tab1?${params}`),
      fetch(`/api/xxx/tab2?${params}`),
    ]);
    setTab1Data(await res1.json());
    setTab2Data(await res2.json());
  } catch (e) {
    alert('조회 오류: ' + e.message);
  } finally {
    setLoading(false);
  }
};
```

---

## 조회 결과 없음 메시지 (emptyMessage 분기)

조회 전과 조회 후 데이터가 없는 상황을 구분하여 DataGrid에 다른 메시지를 표시한다.
`searched` state로 조회 여부를 추적한다.

### 필수 코드 패턴

```jsx
// 1) state 선언 (loading과 함께)
const [loading, setLoading] = useState(false);
const [searched, setSearched] = useState(false);

// 2) doSearch에서 searched 플래그 설정
const doSearch = async () => {
  setLoading(true);
  try {
    setSearched(true);  // ★ 조회 시도 시 true
    const res = await fetch(`/api/xxx/list?${params}`);
    ...
  } finally {
    setLoading(false);
  }
};

// 3) DataGrid에 emptyMessage 전달
<DataGrid
  ...
  emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
/>
```

### 동작 흐름

| 상태 | searched | data.length | DataGrid 표시 |
|---|---|---|---|
| 화면 진입 직후 | false | 0 | "조회 버튼을 눌러 데이터를 조회하세요." |
| 조회 완료, 결과 있음 | true | > 0 | 데이터 표시 |
| 조회 완료, 결과 없음 | true | 0 | "조회 결과가 없습니다." |

### 금지 패턴

```jsx
// ❌ 금지 – emptyMessage 없이 DataGrid 사용 → 조회 후에도 "조회 버튼을..." 표시
<DataGrid data={data} />

// ❌ 금지 – alert로 "데이터 없음" 처리 → 화면에 아무 반응 없어 보임
if (json.length === 0) { alert('데이터가 없습니다.'); return; }

// ✅ 올바른 패턴 – searched 분기 + emptyMessage
<DataGrid
  data={data}
  emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
/>
```
