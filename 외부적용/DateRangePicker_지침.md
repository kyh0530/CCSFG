#### DateRangePicker.jsx 사용 패턴 (날짜 from~to 필수)

날짜 범위(from~to) 조회가 있는 화면은 반드시 DateRangePicker를 사용한다.
toolbar-date + input[type=date]를 직접 작성하지 않는다.

Props:
  - fromDate    : 시작일 (yyyy-mm-dd 문자열)
  - toDate      : 종료일 (yyyy-mm-dd 문자열)
  - onChange     : ({ fromDate, toDate }) => void
  - label       : 라벨 텍스트 (기본 '조회')
  - presets     : 프리셋 목록 커스텀 (기본: 임의지정/오늘/어제/이번주/이번달/지난달/지지난달)
  - showPreset  : 프리셋 드롭다운 표시 여부 (기본 true)

필수 코드 패턴:
```jsx
import DateRangePicker, { getDefaultDates } from './DateRangePicker';

// state 선언 (반드시 getDefaultDates() 사용)
const [dates, setDates] = useState(getDefaultDates());

// PageToolbar children에 삽입
<PageToolbar ...>
  <DateRangePicker
    fromDate={dates.fromDate}
    toDate={dates.toDate}
    onChange={setDates}
    label="기간"
  />
</PageToolbar>

// API 호출 시 파라미터 사용
const params = new URLSearchParams({
  ...filters,
  fm_dt: dates.fromDate,
  to_dt: dates.toDate,
});
```

금지 패턴:
  - const [fmDt, setFmDt] = useState(today()) 같은 개별 날짜 state 선언
  - toolbar-date 안에 input[type=date] 직접 배치
  - 날짜 초기값을 new Date().toISOString().slice(0,10) 등으로 직접 계산

프리셋 커스텀이 필요한 경우:
  화면별로 프리셋 항목이 다를 때만 presets prop에 배열을 넘긴다.
  프리셋 배열의 각 항목은 { label: string, calc: () => ({ fromDate, toDate }) | null } 형태이다.
  calc가 null을 반환하면 날짜를 변경하지 않는다 (임의지정).

```jsx
const MY_PRESETS = [
  { label: '임의지정', calc: () => null },
  { label: '오늘',    calc: () => { const t = fmt(new Date()); return { fromDate: t, toDate: t }; } },
  { label: '최근7일', calc: () => {
    const t = new Date();
    const d = new Date(t); d.setDate(d.getDate() - 6);
    return { fromDate: fmt(d), toDate: fmt(t) };
  }},
];

<DateRangePicker presets={MY_PRESETS} ... />
```

프리셋 드롭다운이 필요 없는 화면 (비교 기간 등):
```jsx
<DateRangePicker
  fromDate={compareDates.fromDate}
  toDate={compareDates.toDate}
  onChange={setCompareDates}
  label="대비"
  showPreset={false}
/>
```

from~to가 2세트인 화면 (기준 기간 + 대비 기간):
```jsx
const [dates, setDates] = useState(getDefaultDates());
const [compareDates, setCompareDates] = useState(getDefaultDates());

<PageToolbar ...>
  <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate}
    onChange={setDates} label="기준" />
  <DateRangePicker fromDate={compareDates.fromDate} toDate={compareDates.toDate}
    onChange={setCompareDates} label="대비" showPreset={false} />
</PageToolbar>
```
