import React from 'react';

/**
 * BottomNav.jsx – 하단 탭 네비게이션
 * tabs: [{ id, label, icon }]
 * activeTab: 현재 선택된 탭 ID
 * onChange: (tabId) => void
 */

const BRAND = '#00c896';

const BottomNav = ({ tabs, activeTab, onChange }) => (
  <nav style={st.nav}>
    {tabs.map(tab => {
      const active = activeTab === tab.id;
      return (
        <div
          key={tab.id}
          style={{ ...st.tab, ...(active ? st.tabActive : {}) }}
          onClick={() => onChange(tab.id)}
        >
          <span style={{
            ...st.icon,
            color: active ? BRAND : '#9ca3af',
          }}>
            {tab.icon}
          </span>
          <span style={{
            ...st.label,
            color: active ? BRAND : '#9ca3af',
            fontWeight: active ? 700 : 500,
          }}>
            {tab.label}
          </span>
        </div>
      );
    })}
  </nav>
);

export default BottomNav;

const st = {
  nav: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-around',
    background: '#fff',
    borderTop: '1px solid #e5e7eb',
    paddingBottom: 'env(safe-area-inset-bottom)',
    flexShrink: 0,
  },
  tab: {
    flex: 1, display: 'flex', flexDirection: 'column',
    alignItems: 'center', gap: 2,
    padding: '10px 0 8px', cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
  },
  tabActive: {},
  icon: { fontSize: 22, lineHeight: 1 },
  label: { fontSize: 10, lineHeight: 1 },
};
