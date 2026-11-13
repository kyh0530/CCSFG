"""[CCSFG] A 대조 ② 칸 대조 — PB 창의 보이는 양식(숨긴 탭 제외)마다 보이는 칸 이름을 웹 jsx 칸 정의 key 와 맞대 같음/이름다름/없음 출력
사용: backend\venv\Scripts\python -X utf8 docs/tools/pb_compare_keys.py w_창=웹화면 ...  (2026-11-13)"""
import glob, re, sys, json
def rd(p): return open(p, 'rb').read().decode('utf-16').replace(chr(13), '')
res = {}
for pair in sys.argv[1:]:
    w, jsx = pair.split('=')
    t = rd(glob.glob(f'C:/CUBE/CUBE-C-SFG/export/*/{w}.srw')[0])
    webt = open(f'E:/PROJECTS/CCSFG/frontend/src/{jsx}.jsx', encoding='utf-8').read()
    web = {}
    for m in re.finditer(r"key:\s*'(\w+)'\s*,\s*label:\s*'([^']*)'", webt):
        web.setdefault(m.group(1).lower(), m.group(2))
    hidden = set()
    blocks = {}
    for m in re.finditer(r'\ntype (\w+) from [^\n]*?within (\w+)\n(.*?)\nend type', t, re.S):
        blocks[m.group(1)] = (m.group(2), m.group(3))
        if 'boolean visible = false' in m.group(3): hidden.add(m.group(1))
    def is_hidden(n):
        while n in blocks:
            if n in hidden: return True
            n = blocks[n][0]
        return False
    dws = []
    for n, (par, body) in blocks.items():
        d = re.search(r'string dataobject = "(\w+)"', body)
        if d and not is_hidden(n) and d.group(1) not in [x for x, _ in dws] and not d.group(1).endswith('dddw_rtv'):
            dws.append((d.group(1), n))
    print('##', w, jsx)
    for dw, ctl in dws:
        fs = glob.glob(f'C:/CUBE/CUBE-C-SFG/export/*/{dw}.srd')
        if not fs: continue
        s = rd(fs[0])
        heads = {}
        for m in re.finditer(r'\ntext\(band=(header|detail)[^\n]*', s):
            n = re.search(r'name=(\w+)', m.group(0)); tx = re.search(r'text="([^"]*)"', m.group(0))
            if n and tx: heads[n.group(1)] = tx.group(1).replace('~r~n', ' ').strip()
        same, ren, miss = 0, [], []
        for m in re.finditer(r'\ncolumn\(band=detail[^\n]*', s):
            g = m.group(0)
            if 'visible="1' not in g: continue
            n = re.search(r'name=(\w+)', g).group(1)
            h = heads.get(n + '_t', '')
            k = n.lower()
            parts = k.split('_'); cand = ['_'.join(parts[i:]) for i in range(len(parts)) if len('_'.join(parts[i:])) > 3]
            hit = next((c for c in cand if c in web), None)
            if hit is None: miss.append(f'{n}({h})')
            elif h and web[hit].replace(' ', '') != h.replace(' ', ''): ren.append(f'{hit}:{web[hit]}→{h}')
            else: same += 1
        print(f'   {dw} [{ctl}] 같음 {same} | 이름다름 {len(ren)} {ren} | 없음 {len(miss)} {miss}')
