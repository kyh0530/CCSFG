#### InfoTip 툴팁 사용 패턴 (KPI·차트 대시보드 필수)

KPI 카드나 차트가 있는 대시보드 화면은 **모든 헤더(KPI 라벨, 차트 타이틀)에 InfoTip 툴팁을 필수 추가**한다.
사용자가 지표의 산출 방법·해석 방법을 즉시 파악할 수 있도록 한다.

---

## InfoTip 컴포넌트

`position: fixed` + `getBoundingClientRect()`로 위치를 계산한다.
부모의 `overflow: hidden/auto`와 무관하게 항상 최상위에 표시된다.

```jsx
const InfoTip = ({ text }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = React.useRef(null);

  const handleEnter = () => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setPos({ top: rect.top - 8, left: rect.left + rect.width / 2 });
    }
    setShow(true);
  };

  return (
    <span ref={ref} style={{ display:'inline-flex', alignItems:'center', marginLeft:4 }}
          onMouseEnter={handleEnter} onMouseLeave={() => setShow(false)}>
      <span style={{
        width:14, height:14, borderRadius:'50%', background:'#e5e7eb',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        fontSize:9, fontWeight:700, color:'#6b7280', cursor:'help', lineHeight:1,
      }}>?</span>
      {show && (
        <div style={{
          position:'fixed', top: pos.top, left: pos.left,
          transform:'translate(-50%, -100%)',
          background:'#1f2937', color:'#f9fafb', fontSize:11, lineHeight:'1.5',
          padding:'8px 12px', borderRadius:8, whiteSpace:'pre-line', width:240,
          boxShadow:'0 4px 16px rgba(0,0,0,.2)', zIndex:9999, fontWeight:400,
          pointerEvents:'none',
        }}>
          {text}
          <div style={{
            position:'absolute', top:'100%', left:'50%', transform:'translateX(-50%)',
            width:0, height:0, borderLeft:'5px solid transparent',
            borderRight:'5px solid transparent', borderTop:'5px solid #1f2937',
          }} />
        </div>
      )}
    </span>
  );
};
```

---

## 핵심 규칙: position: fixed 필수

대시보드 레이아웃은 `overflow: hidden`, `overflow: auto` 영역이 중첩되어 있다.
`position: absolute`로 툴팁을 띄우면 부모 overflow에 잘려서 화면 뒤로 숨는다.

| 방식 | 동작 | 사용 여부 |
|---|---|---|
| `position: absolute` | 부모 overflow에 잘림 | ❌ 금지 |
| `position: fixed` + `getBoundingClientRect()` | 뷰포트 기준 고정, 잘리지 않음 | ✅ 필수 |

---

## 적용 대상 (KPI·차트 대시보드 화면 전체)

### 1. KPI 카드 — 라벨 옆에 InfoTip 추가

```jsx
const KpiCard = ({ label, value, unit, sub, color, barColor, tooltip }) => (
  <div style={{ ... }}>
    <div style={{ fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3,
                  display:'flex', alignItems:'center' }}>
      {label}{tooltip && <InfoTip text={tooltip} />}
    </div>
    ...
  </div>
);
```

사용 시 tooltip prop에 설명 텍스트를 전달한다:
```jsx
<KpiCard
  label="SSSG (동일점포 성장률)"
  tooltip={"산출식: (당기매출 - 전기매출) / 전기매출 × 100\n동일점포만 대상으로 측정"}
  value={...}
  ...
/>
```

### 2. 차트 카드 — 타이틀 옆에 InfoTip 추가

```jsx
<div style={{ fontSize:13, fontWeight:700 }}>
  📈 월별 SSSG 추이 <InfoTip text={"기준·비교 각 월을 순번 매칭하여 산출\n점선은 3개월 이동평균"} />
</div>
```

---

## 툴팁 텍스트 작성 규칙

줄바꿈은 `\n`으로 표현한다. 240px 너비에 맞게 간결하게 작성한다.

| 유형 | 포함할 내용 | 예시 |
|---|---|---|
| KPI 지표 | 산출식, 대상 범위, 해석 힌트 | "산출식: (당기-전기)/전기×100\n동일점포만 대상" |
| 추이 차트 | 축 의미, 비교 기준, 보조선 설명 | "X축: 기준기간 월, Y축: 증감률\n점선은 3M 이동평균" |
| 분포 차트 | 버킷 기준, 색상 의미 | "초록=성장(0%이상), 빨강=역성장\n우측 몰림=전반적 성장세" |
| 매트릭스 | 축 의미, 사분면 분류 기준 | "X축: 매출규모, Y축: 성장률\n중앙값 기준 4사분면 분류" |
| 랭킹 테이블 | 정렬 기준, 강조 색상 의미 | "SSSG 높은 순 정렬\n상위3(초록) 하위3(빨강)" |

---

## 필수 체크리스트

대시보드 화면 작성 시 아래 항목을 확인한다:

- [ ] InfoTip 컴포넌트를 파일 상단에 정의했는가
- [ ] 모든 KPI 카드에 tooltip prop을 전달했는가
- [ ] 모든 차트 카드 타이틀에 InfoTip을 추가했는가
- [ ] InfoTip은 `position: fixed` 방식인가 (absolute 금지)
- [ ] `zIndex: 9999`로 최상위 표시되는가
- [ ] 툴팁 텍스트에 산출 방법·해석 방법이 포함되어 있는가

---

## 금지 패턴

```jsx
// ❌ 금지 – position: absolute → overflow에 잘림
<div style={{ position:'absolute', bottom:'calc(100% + 6px)', ... }}>

// ❌ 금지 – zIndex 낮은 값 → 다른 요소에 가려짐
zIndex: 10

// ❌ 금지 – KPI·차트에 툴팁 없이 수치만 표시
<div style={cardTitleStyle}>📈 월별 SSSG 추이</div>

// ❌ 금지 – title 속성으로 대체 → 스타일 커스텀 불가, 모바일 미지원
<span title="설명 텍스트">?</span>

// ❌ 금지 – 툴팁 텍스트 없이 빈 값
<InfoTip text="" />

// ✅ 올바른 패턴
<div style={cardTitleStyle}>
  📈 월별 SSSG 추이 <InfoTip text={"기준·비교 각 월을 순번 매칭\n점선은 3개월 이동평균"} />
</div>
```

---

## KpiCard에 overflow: visible 필수

KpiCard의 최외곽 div는 `overflow: 'visible'`이어야 한다.
`overflow: 'hidden'`이면 fixed 팝업의 트리거 영역 계산에 문제가 생길 수 있다.

```jsx
// ✅ 필수 – overflow: visible (또는 생략)
<div style={{
  background: '#fff', borderRadius: 12, padding: '14px 12px 12px',
  position: 'relative', overflow: 'visible',
  ...
}}>

// ❌ 금지 – overflow: hidden
<div style={{ ..., overflow: 'hidden' }}>
```
