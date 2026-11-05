/**
 * gen-manual-menu.mjs – 사용자 매뉴얼의 "메뉴 안내" 데이터 자동 생성
 *
 * 읽는 것
 *   - ../db_scripts/ccsfg_menu.sql          : CCSFG 메뉴 트리 (PB 메뉴 그대로, 1차/2차 표시)
 *   - src/Mdi.jsx 의 PAGE_MAP + src/ccsfgMenuMap.js 의 CCSFG_MENU_ALIAS : 화면이 연결된 메뉴 = 사용 가능
 *   - public/manual/screens/<메뉴ID>.html  : 화면별 사용법 페이지가 있으면 링크
 * 쓰는 것
 *   - public/manual/menu-status.json       : manual/index.html 이 읽어 메뉴 표를 그린다
 *
 * 실행: npm run dev / npm run build 때 자동(predev·prebuild). 수동: node scripts/gen-manual-menu.mjs
 * 규칙: CLAUDE.md §21 (화면 추가·수정 시 매뉴얼 반영)
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FRONT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SQL = join(FRONT, '..', 'db_scripts', 'ccsfg_menu.sql');
const OUT = join(FRONT, 'public', 'manual', 'menu-status.json');
const SCREENS = join(FRONT, 'public', 'manual', 'screens');

const read = (p) => readFileSync(p, 'utf8').replace(/^﻿/, '');

// 1) 메뉴 트리
const sql = read(SQL);
const re = /VALUES \('CCSFG', 'ALL', 'P', N'([^']*)', N'([^']*)', '([YN])', (?:N'([^']*)'|NULL), (\d+), (\d+),[^;]*;(?:[ \t]*--[ \t]*([^\r\n]*))?/g;
const menus = [];
for (const m of sql.matchAll(re)) {
  const [, id, nm, parentYn, parent, sort, grp, note = ''] = m;
  const phase = (note.match(/^(\d)차/) || [])[1] || '';
  menus.push({ id, nm, top: parentYn === 'Y', parent: parent || null, sort: +sort, grp: +grp, phase });
}

// 2) 화면 연결 상태
const mdi = read(join(FRONT, 'src', 'Mdi.jsx'));
const pageKeys = new Set([...mdi.matchAll(/^\s+(m_\w+):\s*\w+,/gm)].map(x => x[1]));
const mapJs = read(join(FRONT, 'src', 'ccsfgMenuMap.js')).split('CCSFG_ICON_ALIAS')[0];
const alias = Object.fromEntries([...mapJs.matchAll(/'([^']+)':\s*(?:'([^']+)'|null)/g)].map(x => [x[1], x[2] ?? null]));
const pages = existsSync(SCREENS) ? new Set(readdirSync(SCREENS).filter(f => f.endsWith('.html')).map(f => f.slice(0, -5))) : new Set();

// PB uo_menu: 본사 수발주·재고 유형으로 꺼지는 대메뉴 (신화푸드 SORDER_ENV_ST=H, STOCK_ENV_ST=H) — docs/ccsfg-spec.md §5
const HIDDEN_BY_ENV = { m_newsorder: '본사 설정상 표시 안 됨', m_stock: '본사 설정상 표시 안 됨' };

for (const m of menus) {
  if (m.top) { m.envNote = HIDDEN_BY_ENV[m.id] || ''; continue; }
  m.ok = (m.id in alias) ? (alias[m.id] !== null && pageKeys.has(alias[m.id])) : pageKeys.has(m.id);   // Mdi.jsx resolvePage 와 같은 규칙
  m.page = pages.has(m.id) ? `screens/${m.id}.html` : '';
}
const leaf = menus.filter(m => !m.top);
const data = {
  generated: new Date().toISOString().slice(0, 16).replace('T', ' '),
  counts: { total: leaf.length, ok: leaf.filter(m => m.ok).length, phase1: leaf.filter(m => m.phase === '1').length, pages: leaf.filter(m => m.page).length },
  menus,
};
writeFileSync(OUT, JSON.stringify(data, null, 1), 'utf8');
console.log(`[manual] 메뉴 ${data.counts.total}개 · 사용 가능 ${data.counts.ok} · 사용법 페이지 ${data.counts.pages} → public/manual/menu-status.json`);
