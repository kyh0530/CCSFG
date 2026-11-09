"""
gen_menu_bundle.py — db_scripts/ccsfg_menu.sql → backend/menu_bundle.py  [CCSFG 2026-11-05]

PB 는 메뉴가 프로그램 안(m_main_menu)에 있어 어느 센터 DB 에 붙어도 전체 메뉴가 나온다.
웹은 SYS_MENU(H_ID='CCSFG') 에서 읽으므로, 그 행이 없는 DB(신규 DB 서버 등)에서는 메뉴가 비었다
→ 같은 메뉴 정의를 프로그램에 넣어 두고 menu_db.fetch_menus 가 DB 행이 없을 때 이것을 쓴다.

사용: ccsfg_menu.sql 을 고친 뒤  python docs/tools/gen_menu_bundle.py
"""
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'db_scripts', 'ccsfg_menu.sql')
DST = os.path.join(ROOT, 'backend', 'menu_bundle.py')
# PB 메뉴 원본 (UTF-16) — 메뉴가 여는 화면 이름 → 파일 저장 권한 키(PB wf_check_permission: 'm' + 화면 이름[1:])
PB_MENU = r'C:\CUBE\CUBE-C-SFG\export\cube_center.pbl\m_main_menu.srm'

_S = r"N?'((?:[^']|'')*)'"
PAT = re.compile(
    r"VALUES \('CCSFG', 'ALL', '(P|M)', " + _S + r", " + _S + r", '([YN])', (NULL|" + _S + r"), "
    r"(\d+), (\d+), '([YN])', '([A-Z]+)', '([YN])', '([YN])', '([YN])'\);"
)


def main():
    text = open(SRC, encoding='utf-8-sig').read()
    rows = []
    for m in PAT.finditer(text):
        g = m.groups()
        parent_id = None if g[4] == 'NULL' else g[5].replace("''", "'")
        rows.append((g[0], g[1].replace("''", "'"), g[2].replace("''", "'"), g[3], parent_id,
                     int(g[6]), int(g[7]), g[8], g[9], g[10], g[11], g[12]))
    n_ins = len(re.findall(r'^INSERT INTO SYS_MENU', text, re.M))
    assert rows and len(rows) == n_ins, f'해석 {len(rows)}행 ≠ INSERT {n_ins}행 — 정규식 확인'
    out = [
        '"""',
        'menu_bundle.py — CCSFG 기본 메뉴 (자동 생성, 손대지 않는다)',
        '원본: db_scripts/ccsfg_menu.sql → 생성: python docs/tools/gen_menu_bundle.py',
        '사용: menu_db.fetch_menus — 센터 DB SYS_MENU 에 CCSFG 메뉴 행이 없을 때',
        '"""',
        '# (PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, MENU_GROUP, SHOP_RTV_YN, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)',
        'MENU_ROWS = [',
    ]
    out += [f'    {r!r},' for r in rows]
    out.append(']')
    # 메뉴ID 와 PB 파일 저장 권한 키가 다른 것만 (예: m_54 → m_bsn_mst_day)
    t = open(PB_MENU, 'rb').read().decode('utf-16-le', 'ignore')
    keys, cur = {}, None
    for line in t.splitlines():
        mm = re.match(r'type (m_\w+) from menu within', line)
        if mm:
            cur = mm.group(1)
        elif cur and 'opensheet' in line.lower() and not line.strip().startswith('//'):
            w = re.findall(r'\bw_\w+', line)
            if w and cur not in keys and cur != 'm' + w[0][1:]:
                keys[cur] = 'm' + w[0][1:]
    menu_ids = {r[1] for r in rows}
    keys = {k: v for k, v in sorted(keys.items()) if k in menu_ids}
    out += ['', '# 메뉴ID → PB 파일 저장 권한 키 (PB 는 SECURITY_DISPLAY 를 이 키로 확인, 권한 등록은 메뉴ID 로 저장 — 둘 다 본다)',
            'FILE_SAVE_KEYS = {']
    out += [f'    {k!r}: {v!r},' for k, v in keys.items()]
    out.append('}')
    open(DST, 'w', encoding='utf-8').write('\n'.join(out) + '\n')
    print(f'{DST}: {len(rows)}행, 파일 저장 키 {len(keys)}개')


if __name__ == '__main__':
    main()
