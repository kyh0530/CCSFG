"""
customer_base_mng_db.py  –  고객 기본 설정 DB 모듈 (고객관리 > 고객 기본 설정)  [CCSFG 2026-10-26]

PB 원본: w_customer_base_mng (ccCustomer.pbl) — 보이는 탭은 '포인트 원인' 하나(탭2 '기본환경'은 PB 에서 숨김)
  d_customer_use_style_cret (CUSTOMER_USE_STYLE, 키 h_id·s_id·shop_id·csus_id) — Retrieve(h_id), 정렬 sort_no
  [신규] 새 줄: s_id·shop_id 'ALL', live_yn 'Y', csus_st 'A'(이벤트적립)
  [저장] ue_dw_validation: 명칭 필수('N Line에 이름을 입력하세요!'), ID 가 비면 'S' + 5자리 자동(최대 + 1, 99999 이면 오류), cret/mod 기록
  [삭제] 고른 줄 확인 후 바로 DELETE (ue_delete → ue_save('D'))
  칸 길이(sys.columns): csus_id varchar(10), csus_nm 50, memo 200, csus_use_pnt·sort_no smallint

바로잡음(사용자 보고 대상):
  - PB 는 자동 ID 의 최댓값을 '화면에서 고른 브랜드·매장'에서 찾지만 새 줄은 'ALL'·'ALL' 로 들어간다 → 고른 곳이 다르면
    이미 있는 ID 를 다시 만들어 키 중복 오류가 난다. 웹은 새 줄이 들어가는 (본사, 'ALL', 'ALL') 에서 최댓값을 찾는다.
  - PB 는 이미 저장된 줄의 ID 도 고칠 수 있다(키 수정). 고객 이벤트 내역이 이 ID 로 이어져 있어 웹은 새 줄에서만 ID 를 입력받는다.
"""

import re

import pyodbc

from pbdw import pbdw_db

DW = "d_customer_use_style_cret"
CSUS_ST = {"A": "이벤트적립", "U": "포인트사용"}   # PB csus_st ddlb
_COLS = ("h_id", "s_id", "shop_id", "csus_id", "csus_st", "csus_nm", "csus_use_pnt", "sort_no", "live_yn", "memo",
         "cret_usrid", "cret_dt", "mod_usrid", "mod_dt")


def fetch_list(conn: pyodbc.Connection, h_id: str) -> dict:
    rows = []
    for r in pbdw_db.retrieve(conn, DW, {"h_id": h_id}):
        d = {k: r.get(k) for k in _COLS}
        for k in ("cret_dt", "mod_dt"):
            if hasattr(d.get(k), "isoformat"):
                d[k] = d[k].isoformat()
        rows.append(d)
    rows.sort(key=lambda x: (x["sort_no"] is None, x["sort_no"] or 0))   # PB sort="sort_no A"
    return {"rows": rows}


def _small(label: str, v):
    if v is None or str(v).strip() == "":
        return None
    try:
        n = int(float(str(v).replace(",", "")))
    except (TypeError, ValueError):
        raise ValueError(f"{label}은(는) 숫자만 입력할 수 있습니다. ('{v}')") from None
    if not -32768 <= n <= 32767:
        raise ValueError(f"{label}은(는) -32,768 ~ 32,767 사이로 입력하세요. ('{v}')")
    return n


def _txt(label: str, v, max_bytes: int):
    from common_db import check_varchar_bytes
    s = None if v is None else str(v)
    check_varchar_bytes([(label, s, max_bytes)])
    return s if (s or "") != "" else None


def _next_id(cur, h_id: str) -> int:
    """PB ue_dw_validation 의 자동 ID — 'S' + 5자리 중 최대 + 1. 새 줄이 들어가는 (h, 'ALL', 'ALL') 에서 (키 앞부분 Seek)"""
    cur.execute("SELECT MAX(csus_id) FROM customer_use_style WITH(NOLOCK) "
                "WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND LEFT(csus_id, 1) = 'S' "
                "AND SUBSTRING(csus_id, 2, 5) > '0' AND SUBSTRING(csus_id, 2, 5) < '99999'", h_id)
    r = cur.fetchone()
    mx = r[0] if r and isinstance(r[0], str) else "S00000"
    try:
        return int(mx[1:6]) + 1
    except ValueError:
        return 1


def save(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, deletes: list) -> dict:
    """rows: 새 줄 {_new, _line, csus_id?, 칸…} / 고친 줄 {s_id, shop_id, csus_id, 칸…}, deletes: [{s_id, shop_id, csus_id}] — 한 트랜잭션"""
    upd = ins = dele = 0
    cur = conn.cursor()
    next_id = None
    try:
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            nm = str(r.get("csus_nm") or "")
            if not nm.strip():
                raise ValueError(f"{ln}Line에 이름을 입력하세요!")   # PB 문구
            st = str(r.get("csus_st") or "").strip()
            if st and st not in CSUS_ST:
                raise ValueError(f"{ln}Line 유형을 목록에서 고르세요.")
            vals = [st or None, _txt(f"{ln}Line 명칭", nm, 50), _small(f"{ln}Line 포인트", r.get("csus_use_pnt")),
                    _small(f"{ln}Line 순서", r.get("sort_no")),
                    "Y" if str(r.get("live_yn") or "Y").upper() == "Y" else "N", _txt(f"{ln}Line Memo", r.get("memo"), 200)]
            if r.get("_new"):
                cid = str(r.get("csus_id") or "").strip()
                if cid:
                    _txt(f"{ln}Line ID", cid, 10)
                    if not re.fullmatch(r"[0-9A-Za-z_\-]+", cid):
                        raise ValueError(f"{ln}Line ID 는 영문·숫자로 입력하세요. ('{cid}')")
                    cur.execute("SELECT COUNT(*) FROM customer_use_style WITH(NOLOCK) "
                                "WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND csus_id = ?", h_id, cid)
                    c = cur.fetchone()
                    if c and c[0]:
                        raise ValueError(f"{ln}Line ID {cid} 는 이미 있습니다.")
                else:
                    if next_id is None:
                        next_id = _next_id(cur, h_id)
                    if next_id >= 99999:
                        raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")   # PB 문구
                    cid = f"S{next_id:05d}"
                    next_id += 1
                cur.execute("INSERT INTO customer_use_style (h_id, s_id, shop_id, csus_id, csus_st, csus_nm, csus_use_pnt, sort_no, "
                            "live_yn, memo, cret_usrid, cret_dt) VALUES (?, 'ALL', 'ALL', ?, ?, ?, ?, ?, ?, ?, ?, GETDATE())",
                            h_id, cid, *vals, user_id)
                ins += 1
                continue
            sid, shop, cid = (str(r.get(k) or "").strip() for k in ("s_id", "shop_id", "csus_id"))
            if not (sid and shop and cid):
                raise ValueError(f"{ln}Line 키가 없습니다. 다시 조회해 주세요.")
            cur.execute("UPDATE customer_use_style SET csus_st = ?, csus_nm = ?, csus_use_pnt = ?, sort_no = ?, live_yn = ?, memo = ?, "
                        "mod_usrid = ?, mod_dt = GETDATE() WHERE h_id = ? AND s_id = ? AND shop_id = ? AND csus_id = ?",
                        *vals, user_id, h_id, sid, shop, cid)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for d in deletes or []:
            sid, shop, cid = (str(d.get(k) or "").strip() for k in ("s_id", "shop_id", "csus_id"))
            if not (sid and shop and cid):
                raise ValueError("삭제할 줄의 키가 없습니다.")
            cur.execute("DELETE FROM customer_use_style WHERE h_id = ? AND s_id = ? AND shop_id = ? AND csus_id = ?", h_id, sid, shop, cid)
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd, "inserted": ins, "deleted": dele}
