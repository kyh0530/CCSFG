"""
code_cret_common.py  –  PB '코드표 등록' 창 공통 저장 절차  [CCSFG 2026-10-28]

PB w_unit_cret · w_goods_pattern_cret 처럼 (h, s, shop, ID) 키의 코드표를 표 하나로 등록하는 창은 저장 규칙이 같다 (ue_dw_validation):
  ① 이름 칸이 빈 줄이 있으면 'N Line에 이름을 입력하세요!'
  ② 새 줄 ID 가 비면 접두어 + 5자리 채번 — 같은 본사·브랜드·매장에서 접두어로 시작하는 최대 + 1 (PB SQL 의 SUBSTRING 시작 위치는 창마다 다름),
     99999 면 '아이디 등록 오류입니다. 업체에 문의바랍니다.'
  ③ 새 줄 INSERT(+ SRD initial 기본값, cret), 고친 줄 UPDATE(+ mod)
  웹 보강: 칸 한도(바이트), ID 직접 입력 시 중복 확인, 숫자 칸 형식
  cfg['hq_key'] = True: 키가 (h_id, ID) 뿐인 표 (예: SHOP_PATTERN) — 찾기·채번·중복 확인은 본사로만, 새 줄의 s_id·shop_id 는 'ALL' (PB)
사용: master_data/unit_cret_db.py(단위 등록), master_data/goods_pattern_cret_db.py(상품 유형 등록), master_data/shoppt_cret_db.py(매장 유형 등록), master_data/customer_style_cret_db.py(방문객 유형 등록)
"""

from common_db import check_varchar_bytes


def _txt(label, v, n):
    s = None if v is None else str(v).strip()
    if s == "":
        s = None
    if s is not None:
        check_varchar_bytes([(label, s, n)])
    return s


def _val(kind, label, v):
    """kind: ('txt', 바이트) · 'yn' · ('int', 최대)"""
    if kind == "yn":
        return None if v is None or str(v).strip() == "" else ("Y" if str(v).upper() == "Y" else "N")
    if kind[0] == "int":
        if v is None or str(v).strip() == "":
            return None
        try:
            x = int(round(float(str(v).replace(",", "").strip())))
        except ValueError:
            raise ValueError(f"{label}은(는) 숫자로 입력하세요.") from None
        if abs(x) > kind[1]:
            raise ValueError(f"{label}이(가) 너무 큽니다.")
        return x
    return _txt(label, v, kind[1])


def _key(cfg):
    """(한 줄 키 조건, 범위 조건) — hq_key 면 본사로만"""
    idc = cfg["id_col"]
    if cfg.get("hq_key"):
        return f"h_id = ? AND {idc} = ?", "h_id = ?"
    return f"h_id = ? AND s_id = ? AND shop_id = ? AND {idc} = ?", "h_id = ? AND s_id = ? AND shop_id = ?"


def delete_code_row(conn, cfg: dict, h_id: str, s_id: str, shop_id: str, uid: str) -> int:
    """한 줄 삭제 (PB ue_delete → ue_save('D'))"""
    key, _ = _key(cfg)
    args = (h_id, uid) if cfg.get("hq_key") else (h_id, s_id, shop_id, uid)
    cur = conn.cursor()
    try:
        cur.execute(f"DELETE {cfg['table']} WHERE {key}", *args)
        n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return n


def save_code_rows(conn, cfg: dict, h_id: str, s_id: str, shop_id: str, user_id: str, rows: list) -> dict:
    """cfg = {table, id_col, id_bytes, prefix, seq_from(SUBSTRING 시작), name_col,
              cols: {칸: (화면 이름, kind)} — name_col 포함, 새 줄·고친 줄 모두 저장,
              defaults: {칸: SQL 값} — 새 줄에만 (SRD initial)}
    rows: [{_line, _new, <id_col>, <cols…>}]"""
    t, idc, name, pre = cfg["table"], cfg["id_col"], cfg["name_col"], cfg["prefix"]
    hq = bool(cfg.get("hq_key"))
    key, scope = _key(cfg)
    kv = (lambda uid: (h_id, uid)) if hq else (lambda uid: (h_id, s_id, shop_id, uid))
    cur = conn.cursor()
    ins = upd = 0
    try:
        for i, r in enumerate(rows or [], 1):   # ① 이름 먼저 전부 확인 (PB find)
            if not str(r.get(name) or "").strip():
                raise ValueError(f"{r.get('_line') or i}Line에 이름을 입력하세요!")
        seq = None
        if any(r.get("_new") and not str(r.get(idc) or "").strip() for r in rows or []):   # ② PB 채번 SQL
            cur.execute(f"SELECT ISNULL(MAX({idc}), ?) FROM {t} WITH(NOLOCK) WHERE {scope} "
                        f"AND LEFT({idc}, 1) = ? AND SUBSTRING({idc}, {cfg['seq_from']}, 5) > '0' AND SUBSTRING({idc}, {cfg['seq_from']}, 5) < '99999'",
                        pre + "00000", *kv(None)[:-1], pre)
            mx = str(cur.fetchone()[0] or "").strip()
            seq = int(mx[1:]) if mx[1:].isdigit() else 0
        cols = list(cfg["cols"].items())
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            dflt = cfg.get("defaults", {})
            vals = [_val(kind, f"{ln}Line {label}", r.get(c)) for c, (label, kind) in cols]
            vals = [dflt[c] if v is None and c in dflt else v for (c, _), v in zip(cols, vals)]   # 비면 SRD initial (사용 'Y' 등)
            if r.get("_new"):
                uid = _txt(f"{ln}Line ID", r.get(idc), cfg["id_bytes"])
                if uid:
                    uid = uid.upper()
                    cur.execute(f"SELECT COUNT(*) FROM {t} WITH(NOLOCK) WHERE {key}", *kv(uid))
                    if cur.fetchone()[0]:
                        raise ValueError(f"{ln}Line ID {uid} 은(는) 이미 등록되어 있습니다.")
                else:
                    seq += 1
                    if seq >= 99999:
                        raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")   # PB 문구
                    uid = f"{pre}{seq:05d}"
                extra = [c for c in dflt if c not in cfg["cols"]]   # 화면에 없는 칸의 SRD initial (unit_bs_yn 'Y' 등)
                ins_cols = [c for c, _ in cols] + extra
                ins_vals = vals + [dflt[c] for c in extra]
                cur.execute(f"INSERT INTO {t} (h_id, s_id, shop_id, {idc}, {', '.join(ins_cols)}, cret_usrid, cret_dt) "
                            f"VALUES (?, ?, ?, ?, {', '.join('?' * len(ins_cols))}, ?, GETDATE())",
                            h_id, "ALL" if hq else s_id, "ALL" if hq else shop_id, uid, *ins_vals, user_id)
                ins += 1
            else:
                uid = str(r.get(idc) or "").strip()
                sets = ", ".join(f"{c} = ?" for c, _ in cols)
                cur.execute(f"UPDATE {t} SET {sets}, mod_usrid = ?, mod_dt = GETDATE() WHERE {key}", *vals, user_id, *kv(uid))
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}
