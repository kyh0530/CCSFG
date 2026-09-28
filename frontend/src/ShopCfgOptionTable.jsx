/**
 * ShopCfgOptionTable - 항목 정의 기반 옵션표 렌더러
 *
 * 항목 정의는 백엔드(shop_cfg/cfg_schema.py)가 유일한 원본이고 화면은
 * /api/shop-cfg-cret/schema 로 받아서 그린다. 화면에 항목을 하드코딩하지 않는다.
 * (CubeStation 에서 같은 선택지 상수를 두 화면이 복사해 두 벌로 갈라진 전례가 있다)
 *
 * 종류가 늘어도 이 파일 하나로 그린다 — POS·프린터, 태블릿·키오스크 화면도 재사용.
 */
import { useMemo } from 'react';
import ToggleSwitch from './ToggleSwitch';
import InfoTip from './InfoTip';
import { INPUT_STYLE } from './ClearableInput';
import './ToggleSwitch.css';

/* 종속 조건 판정 — dep: {key, eq} / {key, ne} / {key, in: [값...]} */
function isDisabled(field, form) {
  const dep = field.dep;
  if (!dep) return false;
  const v = form[dep.key] ?? '';
  if ('eq' in dep) return v !== dep.eq;
  if ('ne' in dep) return v === dep.ne;
  if ('in' in dep) return !dep.in.includes(v);
  return false;
}

/* 다른 항목 값에 따라 라벨 교체 — label_by: {key, map: {값: 라벨}} (같은 컬럼이 모드별로 뜻이 다를 때) */
function labelOfField(field, form) {
  const lb = field.label_by;
  return (lb && lb.map[form[lb.key] ?? '']) || field.label;
}

const CELL = {
  sec:   { width: 120, padding: '6px 8px', fontSize: 12, fontWeight: 700, color: '#374151',
           background: '#f9fafb', borderRight: '1px solid #e5e7eb', verticalAlign: 'top' },
  label: { width: 240, padding: '5px 10px', fontSize: 12, color: '#111827', whiteSpace: 'nowrap' },
  value: { padding: '4px 10px' },
};

function RadioPills({ field, value, disabled, onChange }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {(field.opts || []).map(o => {
        const on = (value ?? '') === o.v;
        return (
          <button
            key={o.v} type="button" disabled={disabled}
            onClick={() => onChange(field.key, o.v)}
            style={{
              minWidth: 68, height: 26, padding: '0 10px', fontSize: 12,
              borderRadius: 3, cursor: disabled ? 'default' : 'pointer',
              border: `1px solid ${on ? '#2563eb' : '#ccc'}`,
              background: on ? '#2563eb' : '#fff',
              color: on ? '#fff' : (disabled ? '#9ca3af' : '#374151'),
              fontWeight: on ? 700 : 400,
              opacity: disabled ? 0.55 : 1,
            }}
          >{o.l}</button>
        );
      })}
    </div>
  );
}

function Control({ field, value, disabled, onChange }) {
  if (field.ctl === 'toggle') {
    return (
      <ToggleSwitch
        checked={(value ?? '') === 'Y'} disabled={disabled}
        onChange={v => onChange(field.key, v ? 'Y' : 'N')}
      />
    );
  }
  if (field.ctl === 'radio') {
    return <RadioPills field={field} value={value} disabled={disabled} onChange={onChange} />;
  }
  if (field.ctl === 'color') {
    const v = value || '';
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <input
          type="color" value={/^#[0-9a-fA-F]{6}$/.test(v) ? v : '#ffffff'}
          disabled={disabled}
          onChange={e => onChange(field.key, e.target.value.toUpperCase())}
          style={{ width: 34, height: 26, padding: 0, border: '1px solid #ccc',
                   borderRadius: 3, cursor: disabled ? 'default' : 'pointer' }}
        />
        <input
          type="text" value={v} disabled={disabled} placeholder="#RRGGBB"
          maxLength={field.len || 10} className="placeholder-faint"
          onChange={e => onChange(field.key, e.target.value)}
          style={{ ...INPUT_STYLE, width: 96, opacity: disabled ? 0.55 : 1 }}
        />
      </span>
    );
  }
  if (field.ctl === 'select') {
    return (
      <select
        value={value ?? ''} disabled={disabled}
        onChange={e => onChange(field.key, e.target.value)}
        style={{ ...INPUT_STYLE, width: 140, opacity: disabled ? 0.55 : 1 }}
      >
        {(field.opts || []).map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    );
  }
  const numeric = field.type === 'int' || field.type === 'dec';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <input
        type={numeric ? 'number' : 'text'}
        value={value ?? ''} disabled={disabled}
        placeholder={field.ph || ''}
        maxLength={field.type === 'str' ? field.len : undefined}
        onChange={e => onChange(field.key, e.target.value)}
        className="placeholder-faint"
        style={{ ...INPUT_STYLE, width: numeric ? 110 : 220, opacity: disabled ? 0.55 : 1 }}
      />
      {field.unit && (
        <span style={{ fontSize: 11, color: '#6b7280' }}>{field.unit}</span>
      )}
    </span>
  );
}

/**
 * props
 *   fields    항목 정의 배열 (해당 탭 것만 걸러서 넘긴다)
 *   form      현재 값
 *   shopForm  매장이 지금 쓰는 값 (비교 표시용, 없으면 비교 열 숨김)
 *   diffOnly  값이 다른 항목만 보기
 *   onChange  (key, value) => void
 */
export default function ShopCfgOptionTable({ fields, form, shopForm, diffOnly, onChange }) {
  const rows = useMemo(() => {
    let list = fields || [];
    if (diffOnly && shopForm) {
      list = list.filter(f => (form[f.key] ?? '') !== (shopForm[f.key] ?? ''));
    }
    return list;
  }, [fields, form, shopForm, diffOnly]);

  const sections = useMemo(() => {
    const map = new Map();
    rows.forEach(f => {
      const k = f.sec || '';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(f);
    });
    return [...map.entries()];
  }, [rows]);

  if (!rows.length) {
    return (
      <div style={{ padding: 24, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
        {diffOnly ? '매장 값과 다른 항목이 없습니다.' : '표시할 항목이 없습니다.'}
      </div>
    );
  }

  const labelOf = (f, v) => {
    const o = (f.opts || []).find(x => x.v === v);
    return o ? o.l : (v ?? '');
  };

  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <colgroup>
        <col style={{ width: 120 }} />
        <col style={{ width: 240 }} />
        <col />
        {shopForm && <col style={{ width: 160 }} />}
      </colgroup>
      <tbody>
        {sections.map(([sec, list]) => list.map((f, i) => {
          const disabled = isDisabled(f, form);
          const changed = shopForm && (form[f.key] ?? '') !== (shopForm[f.key] ?? '');
          return (
            <tr key={f.key} style={{ borderBottom: '1px solid #f1f5f9' }}>
              {i === 0 && (
                <td rowSpan={list.length} style={CELL.sec}>{sec}</td>
              )}
              <td style={{ ...CELL.label, color: disabled ? '#9ca3af' : '#111827' }}>
                {labelOfField(f, form)}
                {f.danger && (
                  <span title="잘못 만지면 매장 POS 동작에 영향이 큽니다"
                        style={{ marginLeft: 4, color: '#dc2626' }}>⚠</span>
                )}
                {f.tip && <InfoTip text={f.tip} />}
                {changed && (
                  <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: '#d97706' }}>
                    변경
                  </span>
                )}
              </td>
              <td style={CELL.value}>
                <Control field={f} value={form[f.key]} disabled={disabled} onChange={onChange} />
              </td>
              {shopForm && (
                <td style={{ padding: '4px 10px', fontSize: 11, color: '#6b7280', whiteSpace: 'nowrap',
                             overflow: 'hidden', textOverflow: 'ellipsis' }}
                    title={`매장 현재 값: ${labelOf(f, shopForm[f.key])}`}>
                  {labelOf(f, shopForm[f.key])}
                </td>
              )}
            </tr>
          );
        }))}
      </tbody>
    </table>
  );
}
