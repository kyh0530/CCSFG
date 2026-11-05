"""
table_cret_common.py  –  PB 원본 편집형(한 표 등록) 저장 공용 모듈  [CCSFG 2026-11-04]

PB DataWindow Update 처럼 키 칸까지 고칠 수 있는 등록 화면의 저장(추가·수정·키 변경·삭제)을 한 번에 처리한다.
사용 화면: 공통코드 등록(commoncd_cret_db — COMMON·COMMON_PATTERN, 본사 키), VAN 등록·카드사 등록(sys_master_cret_db — VAN·CARD_INFO, 본사 없음)

cfg:
  table     저장 표
  h_key     True 면 본사(h_id)가 키 앞에 붙고 화면이 고른 본사로 고정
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


def save_rows(conn: pyodbc.Connection, cfg: dict, h_id: str, user_id: str, rows: list, deletes: list) -> dict:
    """rows: [{_line, _new, _orig{키}, 칸…}] · deletes: [{키…}]"""
    t, keys, cols = cfg["table"], cfg["keys"], list(cfg["cols"])
    hk = bool(cfg.get("h_key"))
    kw = " AND ".join((["h_id = ?"] if hk else []) + [f"{k} = ?" for k in keys])
    hp = [h_id] if hk else []
    cur = conn.cursor()
    ins = upd = dele = 0
    try:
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
                cl = (["h_id"] if hk else []) + cols
                cur.execute(f"INSERT INTO {t} ({', '.join(cl)}, cret_usrid, cret_dt) VALUES ({', '.join('?' * len(cl))}, ?, GETDATE())",
                            *hp, *[v[c] for c in cols], user_id)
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
