"""
table_cret_common.py  –  PB 원본 편집형(한 표 등록) 저장 공용 모듈  [CCSFG 2026-11-04]

PB DataWindow Update 처럼 키 칸까지 고칠 수 있는 등록 화면의 저장(추가·수정·키 변경·삭제)을 한 번에 처리한다.
사용 화면: 공통코드 등록(commoncd_cret_db — COMMON·COMMON_PATTERN, 본사 키), VAN 등록·카드사 등록(sys_master_cret_db — VAN·CARD_INFO, 본사 없음),
          [2026-11-18] 프린터 장치 등록·MSR 장치 등록(sys_master_cret_db — PRINTER·CARDREADER, 본사·브랜드·매장 키)

cfg:
  table     저장 표
  h_key     True 면 본사(h_id)가 키 앞에 붙고 화면이 고른 본사로 고정
  shop_key  True 면 (h_id, s_id, shop_id) 가 키 앞에 붙고 scope 로 고정, 새 줄에 scope 의 b_id 도 넣음 — scope 인자 필수
            (프린터·MSR 장치는 본사 공용: scope = (h_id, 'ALL', 'ALL', b_id ''))
  auto_id   (칸, 머리 글자, 자릿수) — 새 줄의 그 칸이 비면 같은 범위의 '머리글자+숫자' 최대+1 (PB ue_dw_validation 'A'+5자리)
  keys      키 칸 (h_id 제외)
  cols      {칸: (화면 이름, 종류)} — 종류: 바이트 한도(int) · 'yn' · 'int'(smallint) · ('dec', 최대값, 소수 자리)
  empty_ok  '' 를 허용하는 키 칸
  required  {칸: 안내} — 안내에 {ln} 이 있으면 줄 번호
  del_block (칸, 값, 안내) — 그 칸이 값이면 삭제 막기 (예: 공통코드 sys_yn 'Y')
"""

import pyodbc

from common_db import check_varchar_bytes


def _val(cfg, ln, col, v):
    label, kind = cfg["cols"][col]
    s = None if v is None else str(v).strip()
    if kind == "yn":
        return "N" if (s or "Y").upper() == "N" else "Y"
    if kind == "int" or isinstance(kind, tuple):
        if not s:
            return None
        try:
            x = float(s.replace(",", ""))
        except ValueError:
            raise ValueError(f"{ln}Line {label}은(는) 숫자로 입력하세요.") from None
        mx = 32767 if kind == "int" else kind[1]
        if abs(x) > mx:
            raise ValueError(f"{ln}Line {label}이(가) 너무 큽니다.")
        return int(round(x)) if kind == "int" else round(x, kind[2])
    if s == "":
        s = "" if col in cfg.get("empty_ok", ()) else None
    if s:
        check_varchar_bytes([(f"{ln}Line {label}", s, kind)])
    return s


def _auto_ids(cur, cfg, kw_scope, hp, rows):
    """새 줄의 빈 ID 를 '머리글자+숫자' 최대+1 로 채운다 (PB: MAX(ID) WHERE LEFT(ID,1)='A' → Mid(2)+1, 99999 면 오류)"""
    col, pre, width = cfg["auto_id"]
    todo = [r for r in rows or [] if r.get("_new") and not str(r.get(col) or "").strip()]
    if not todo:
        return
    where = (kw_scope + " AND " if kw_scope else "") + f"LEFT({col}, 1) = ? AND LEN({col}) = ?"
    cur.execute(f"SELECT MAX({col}) FROM {cfg['table']} WITH(NOLOCK) WHERE {where}", *hp, pre, len(pre) + width)
    mx = cur.fetchone()[0]
    try:
        n = int(str(mx)[len(pre):]) if mx else 0
    except ValueError:
        n = 0
    used = {str(r.get(col) or "").strip().upper() for r in rows or []}
    for r in todo:
        n += 1
        while f"{pre}{n:0{width}d}".upper() in used:
            n += 1
        if n >= 10 ** width - 1:
            raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")   # PB 문구
        r[col] = f"{pre}{n:0{width}d}"


def save_rows(conn: pyodbc.Connection, cfg: dict, h_id: str, user_id: str, rows: list, deletes: list, scope: dict = None) -> dict:
    """rows: [{_line, _new, _orig{키}, 칸…}] · deletes: [{키…}] · scope: shop_key 표의 {h_id, s_id, shop_id, b_id}"""
    t, keys, cols = cfg["table"], cfg["keys"], list(cfg["cols"])
    hk = bool(cfg.get("h_key"))
    sk = bool(cfg.get("shop_key"))
    if sk:
        if not scope or not scope.get("h_id"):
            raise ValueError("본사를 선택하세요.")
        if not scope.get("s_id") or not scope.get("shop_id"):
            raise ValueError("브랜드와 매장을 선택하세요.")
        scope_cols, hp = ["h_id", "s_id", "shop_id"], [scope["h_id"], scope["s_id"], scope["shop_id"]]
    else:
        scope_cols, hp = (["h_id"], [h_id]) if hk else ([], [])
    kw_scope = " AND ".join(f"{c} = ?" for c in scope_cols)
    kw = " AND ".join([f"{c} = ?" for c in scope_cols] + [f"{k} = ?" for k in keys])
    cur = conn.cursor()
    ins = upd = dele = 0
    try:
        if cfg.get("auto_id"):
            _auto_ids(cur, cfg, kw_scope, hp, rows)
        for d in deletes or []:
            kv = [str(d.get(k) or "").strip() for k in keys]
            if cfg.get("del_block"):
                col, val, msg = cfg["del_block"]
                cur.execute(f"SELECT {col} FROM {t} WITH(NOLOCK) WHERE {kw}", *hp, *kv)
                r = cur.fetchone()
                if r and str(r[0] or "").upper() == val:
                    raise ValueError(msg)
            cur.execute(f"DELETE {t} WHERE {kw}", *hp, *kv)
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for col, msg in cfg.get("required", {}).items():   # PB ue_dw_validation — 이름 먼저
            for i, r in enumerate(rows or [], 1):
                if not str(r.get(col) or "").strip():
                    raise ValueError(msg.format(ln=r.get("_line") or i))
        seen = set()
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            v = {c: _val(cfg, ln, c, r.get(c)) for c in cols}
            for k in keys:
                if v[k] is None or (v[k] == "" and k not in cfg.get("empty_ok", ())):
                    raise ValueError(f"{ln}Line {cfg['cols'][k][0]} 을(를) 입력하세요.")
            kv = [v[k] for k in keys]
            kk = tuple(x.upper() for x in kv)
            if kk in seen:
                raise ValueError(f"{ln}Line 같은 키({' / '.join(kv)})가 두 번 있습니다.")
            seen.add(kk)
            orig = r.get("_orig") or {}
            ov = [str(orig.get(k) if orig.get(k) is not None else "").strip() for k in keys]
            if r.get("_new") or [x.upper() for x in ov] != [x.upper() for x in kv]:
                cur.execute(f"SELECT COUNT(*) FROM {t} WITH(NOLOCK) WHERE {kw}", *hp, *kv)
                if cur.fetchone()[0]:
                    raise ValueError(f"{ln}Line 같은 키({' / '.join(kv)})가 이미 있습니다.")
            if r.get("_new"):
                pre_cols, pre_vals = list(scope_cols), list(hp)
                if sk:   # b_id: 매장의 지사 (CARDREADER 는 NOT NULL → 없으면 '')
                    pre_cols.append("b_id"); pre_vals.append(scope.get("b_id") or "")
                cl = pre_cols + cols
                cur.execute(f"INSERT INTO {t} ({', '.join(cl)}, cret_usrid, cret_dt) VALUES ({', '.join('?' * len(cl))}, ?, GETDATE())",
                            *pre_vals, *[v[c] for c in cols], user_id)
                ins += 1
            else:
                sets = ", ".join(f"{c} = ?" for c in cols)
                cur.execute(f"UPDATE {t} SET {sets}, mod_usrid = ?, mod_dt = GETDATE() WHERE {kw}", *[v[c] for c in cols], user_id, *hp, *ov)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}
