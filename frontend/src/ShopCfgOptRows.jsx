/**
 * ShopCfgOptRows - 설정 옵션표 부품 (섹션명 | 옵션명 | 값)
 *
 * CubeStation components/OptionTable.jsx + optionRows.jsx 를 옮겼다.
 * 매장 POS 설정의 프린터 상세(ShopCfgPrinterPanel)가 CubeStation 과 같은 모양으로 보이게 한다.
 *
 *   const opt = createOptionRows({ data: row, onChange, orig: shopRow });
 *   <OptTable>
 *     <OptSection title="기본 정보">
 *       {opt.input('KEY', '라벨')}
 *       {opt.radio('KEY', '라벨', OPTIONS)}
 *     </OptSection>
 *   </OptTable>
 *
 * orig 를 넘기면 값이 다른 행에 좌측 주황 막대가 붙는다. 매장 POS 설정에서는
 * "매장이 지금 쓰는 값"(매장본)을 넘겨 무엇이 바뀌어 내려가는지 보이게 한다.
 *
 * ⚠ 옵션 배열은 모듈 상수로 둔다. 인라인 배열은 렌더마다 새로 만들어져
 *   아래 WeakMap 캐시(폭 계산·정렬)가 매번 빗나간다.
 */
import InfoTip from './InfoTip';
import ToggleSwitch from './ToggleSwitch';
import { INPUT_STYLE } from './ClearableInput';
import './ToggleSwitch.css';
import './ShopCfgOptRows.css';

/* 입력·드롭다운은 webCC 공용 규격(INPUT_STYLE)을 쓴다. 폭만 화면마다 준다. */
export const inputStyle = (width = 200) => ({ ...INPUT_STYLE, width });

/* 행에 고친 값을 덮는다. 값이 실제로 바뀐 경우에만 _dirty 를 세운다 (CLAUDE.md §14).
   바뀐 게 없으면 같은 객체를 돌려줘 다시 그리지 않게 한다. */
export function patchChanged(row, patch) {
  const changed = Object.keys(patch).some(k => row[k] !== patch[k]);
  return changed ? { ...row, ...patch, _dirty: true } : row;
}

/* ── 표 루트 — 스크롤은 상위가 맡는다 (overflow 를 주면 섹션명 sticky 가 죽는다) ── */
export function OptTable({ children }) {
  return <div className="opt-table">{children}</div>;
}

/* ── 섹션 — 좌측 라벨 열 + 그 섹션의 행들 ── */
export function OptSection({ title, children }) {
  return (
    <section className="opt-sec">
      <div className="opt-sec-label">
        <span className="opt-sec-label-in">{title}</span>
      </div>
      <div className="opt-sec-rows">{children}</div>
    </section>
  );
}

/* ── 설정 행 ──
 * hint  : 라벨 아래 1줄 회색 안내
 * help  : 라벨 옆 InfoTip
 * tone  : 'warn' 이면 라벨 주황
 * dirty : 매장 값과 다른 행 — 좌측 주황 막대 */
export function OptRow({ label, hint, help, tone, dirty, children }) {
  const cls = ['opt-row'];
  if (tone === 'warn') cls.push('is-warn');
  if (dirty) cls.push('is-dirty');
  return (
    <div className={cls.join(' ')}>
      <div className="opt-row-head">
        <span className="opt-row-label">
          {label}
          {help && <InfoTip text={help} />}
        </span>
        {hint && <span className="opt-row-hint">{hint}</span>}
      </div>
      <div className="opt-row-ctrl">{children}</div>
    </div>
  );
}

/* ── 종속 항목 묶음 — disabled 면 안쪽 컨트롤을 전부 잠근다 (숨기지 않는다) ── */
export function OptGroup({ disabled, children }) {
  return (
    <fieldset className={`opt-group${disabled ? ' is-off' : ''}`} disabled={!!disabled}>
      {children}
    </fieldset>
  );
}

/* 편집 불가 입력 — 입력칸처럼 보여 고칠 수 있다고 오해하지 않게 흐리게 */
const READONLY_STYLE = { background: '#f1f5f9', color: '#94a3b8', cursor: 'not-allowed' };

/* ── 라디오 pill 폭 통일 — 한 행 안의 pill 을 가장 넓은 것에 맞춘다 ── */
const WIDE_CHAR_RE = /[ᄀ-ᇿ　-〿㄰-㆏가-힯＀-￯]/;
const _radioWidthCache = new WeakMap();
const radioMinWidth = (options) => {
  const cached = _radioWidthCache.get(options);
  if (cached !== undefined) return cached;
  const textW = (s) => [...String(s ?? '')].reduce((a, ch) => a + (WIDE_CHAR_RE.test(ch) ? 13 : 7.5), 0);
  const w = Math.max(72, Math.ceil(Math.max(...options.map(o => textW(o.label)))) + 24);
  _radioWidthCache.set(options, w);
  return w;
};

/* 지금 값이 선택지에 없으면(매장에 남은 옛 코드) 끝에 붙여 보여준다.
   그대로 두면 드롭다운이 첫 항목을 고른 것처럼 보여 값을 잘못 읽게 된다. */
export function withCurrent(options, value) {
  const v = value ?? '';
  if (v === '' || options.some(o => String(o.value) === String(v))) return options;
  return [...options, { value: v, label: `${v} (기존 값)` }];
}

/**
 * 렌더 헬퍼 묶음. 컴포넌트 렌더 본문에서 호출한다.
 * @param data     현재 편집 중인 행
 * @param onChange (key, value) => void
 * @param orig     비교 기준 행(매장본). 없으면 변경 표시를 하지 않는다.
 */
export function createOptionRows({ data, onChange, orig }) {
  const cur = data || {};
  const isDirty = (...keys) => (
    orig ? keys.some(k => String(cur[k] ?? '') !== String(orig[k] ?? '')) : false
  );

  const radio = (key, label, options, opts = {}) => {
    const minWidth = radioMinWidth(options);
    const v = cur[key] ?? '';
    return (
      <OptRow label={label} help={opts.tip} hint={opts.hint} tone={opts.tone} dirty={isDirty(key)}>
        {withCurrent(options, v).map(o => (
          <label key={o.value} style={{ minWidth }}
                 className={`pos-radio-item${String(v) === String(o.value) ? ' active' : ''}`}>
            <input type="radio" name={key} value={o.value}
                   checked={String(v) === String(o.value)}
                   onChange={() => onChange(key, o.value)} />
            <span className="pos-radio-label">{o.label}</span>
          </label>
        ))}
      </OptRow>
    );
  };

  const toggle = (key, label, opts = {}) => (
    <OptRow label={label} help={opts.tip} hint={opts.hint} tone={opts.tone} dirty={isDirty(key)}>
      <ToggleSwitch compact checked={cur[key] === 'Y'}
                    onChange={v => onChange(key, v ? 'Y' : 'N')} />
    </OptRow>
  );

  const input = (key, label, opts = {}) => (
    <OptRow label={label} help={opts.tip} hint={opts.hint} tone={opts.tone} dirty={isDirty(key)}>
      <input
        type={opts.type || 'text'}
        className="placeholder-faint"
        style={{ ...inputStyle(opts.width), ...(opts.readOnly ? READONLY_STYLE : null) }}
        value={cur[key] ?? ''}
        onChange={e => onChange(key, opts.numeric ? (Number(e.target.value) || 0) : e.target.value)}
        placeholder={opts.placeholder}
        readOnly={opts.readOnly}
        maxLength={opts.maxLength}
      />
      {opts.unit && <span className="opt-unit">{opts.unit}</span>}
    </OptRow>
  );

  const select = (key, label, options, opts = {}) => (
    <OptRow label={label} help={opts.tip} hint={opts.hint} tone={opts.tone} dirty={isDirty(key)}>
      <select
        style={inputStyle(opts.width)}
        value={cur[key] ?? ''}
        onChange={e => onChange(key, e.target.value)}
      >
        {opts.emptyLabel && <option value="">{opts.emptyLabel}</option>}
        {withCurrent(options, cur[key]).map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </OptRow>
  );

  /* 서로 독립적인 Y/N 여러 개를 한 행에서 중복 체크 */
  const checkGroup = (label, items, opts = {}) => {
    const minWidth = radioMinWidth(items) + 13;
    return (
      <OptRow label={label} help={opts.tip} hint={opts.hint}
              dirty={isDirty(...items.map(i => i.key))}>
        {items.map(it => (
          <label key={it.key} style={{ minWidth }}
                 className={`pos-radio-item opt-check${cur[it.key] === 'Y' ? ' active' : ''}`}>
            <input type="checkbox" checked={cur[it.key] === 'Y'}
                   onChange={e => onChange(it.key, e.target.checked ? 'Y' : 'N')} />
            <span className="pos-radio-label">{it.label}</span>
          </label>
        ))}
      </OptRow>
    );
  };

  return { isDirty, radio, toggle, input, select, checkGroup };
}
