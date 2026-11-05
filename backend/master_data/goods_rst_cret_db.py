"""
goods_rst_cret_db.py  –  상품 예약 등록 DB 모듈 (상품관리 > 상품 예약 등록)  [CCSFG 2026-10-28]

PB 원본: w_goods_rst_cret (ccgoods.pbl) / 메뉴 m_goods_add_fct_cret (webCC '상품 추가기능' 화면 키와 이름이 같아 별칭 m_goods_rst_cret 로 연결)
  왼쪽 예약 목록 d_goods_rst_cret_mst_list (h, s, 시작, 끝 23:59:59) — 사용 중 예약만, 기간 처음 오늘~오늘(PB em_fm·em_to)
  오른쪽 위 예약 정보 d_goods_rst_cret_mst (h, s, 예약 번호) — 보기만 (PB 도 저장 안 함)
  오른쪽 아래 예약 상품 d_goods_rst_cret_dtl (h, s, 예약 번호, 매장 — 'ALL' 이면 전체)
  '복원데이터 보기' d_goods_rbk_cret_dtl (h, s, 복원 번호) — 예약 반영 전 상품 백업
1단계 저장 (PB ue_new · ue_dw_validation · ue_save · ue_delete · wf_goods_rst_cret_mst_delete):
  - 예약 상품 줄: 매장ID·상품ID·상품명·소분류 필수, 판매단가 0 이상 (PB 문구)
  - 새 줄: 줄 번호 = 그 예약의 최대 + 1 (차례로), 반영(rst_dtl_yn) 'N', 사용 'Y', cret / 고친 줄 mod / 지운 줄 DELETE
  - 반영된 예약(rst_yn 'Y')은 '이미 반영된 데이터는 신규 및 수정이 불가 합니다.' — PB 는 신규·삭제만 막았으나 웹은 고치기도 막음(PB 문구 뜻대로)
  - [취소] = 예약(MST) live_yn 'N' + mod, 반영된 예약은 '반영된 데이터는 수정할 수 없습니다!'
  - 웹 보강: 칸 한도(sys.columns SHOP_ID·GD_ID·GDMR_ID·GDSPT_ID 10 · GD_NM 100 바이트, GD_UC decimal(12,2), SORT_NO smallint)
2단계(2026-10-28):
  - [+] 엑셀로 예약 만들기(PB w_goods_rst_excel_cret): 예약일시(지금보다 뒤)·상품등록 허용여부(I/U) + 엑셀 A~H(매장ID·상품명·판매가·분류ID·상품ID·화면순서·유형·사용)
    → 필수 칸·매장(ALL 제외)·상품 소분류(그 매장) 확인 → 예약 번호 최대+1 · 줄 번호 1부터 · 반영 N · if_id = 상품ID · MST(백업번호 0·사용 Y·반영 N)
    웹 보강: 사용 칸이 비면 Y(PB 는 빈 값 → DB NOT NULL 오류), 동시에 만들어 예약 번호가 겹치면(키 중복) 다시 저장하라는 안내 — 채번은 PB 처럼 NOLOCK(잠금 금지 §0-2)
  - [복원](PB wf_goods_restore — '복원데이터 보기' 때만 보임): 예약 목록 '복원' 체크 줄마다 SP_GOODS_RBK_RESTORE(h, s, 백업번호)
"""

import pyodbc

from common_db import check_varchar_bytes
from pbdw import pbdw_db

DW_LIST, DW_MST, DW_DTL, DW_RBK = "d_goods_rst_cret_mst_list", "d_goods_rst_cret_mst", "d_goods_rst_cret_dtl", "d_goods_rbk_cret_dtl"
_DKEY = "h_id = ? AND s_id = ? AND rst_cret_no = ? AND rst_cret_dtl_no = ?"
ROW_COLS = [("shop_id", "매장ID", 10), ("gd_id", "상품ID", 10), ("gd_nm", "상품명", 100), ("gdmr_id", "상품 소분류", 10), ("gdspt_id", "상품 유형", 10)]


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def _grid(conn, dw, args):
    return {"dw": dw, "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, dw, args)], "nested": {}}


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, fm_dt: str, to_dt: str) -> dict:
    return _grid(conn, DW_LIST, {"arg_h_id": h_id, "arg_s_id": s_id, "arg_fm_dt": fm_dt, "arg_to_dt": f"{to_dt} 23:59:59"})


def fetch_detail(conn: pyodbc.Connection, h_id: str, s_id: str, rst_cret_no: int, shop_id: str, rbk_cret_no: int) -> dict:
    out = {"mst": _grid(conn, DW_MST, {"arg_h_id": h_id, "arg_s_id": s_id, "rst_cret_no": rst_cret_no}),
           "dtl": _grid(conn, DW_DTL, {"arg_h_id": h_id, "arg_s_id": s_id, "arg_rst_cret_no": rst_cret_no, "arg_shop_id": shop_id or "ALL"})}
    out["rbk"] = _grid(conn, DW_RBK, {"h_id": h_id, "s_id": s_id, "rbk_cret_no": rbk_cret_no}) if rbk_cret_no else None
    return out


def _mst_state(cur, h_id, s_id, no):
    cur.execute("SELECT ISNULL(rst_yn, 'N'), ISNULL(live_yn, 'Y') FROM goods_rst_cret_mst WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND rst_cret_no = ?",
                h_id, s_id, no)
    r = cur.fetchone()
    if not r:
        raise ValueError("예약 자료를 찾을 수 없습니다. 다시 조회하세요.")
    return r[0], r[1]


def _num(label, v, mx, integer=False, required=False):
    if v is None or str(v).strip() == "":
        if required:
            raise ValueError(f"{label}을(를) 입력하세요!")
        return None
    try:
        x = float(str(v).replace(",", "").strip())
    except ValueError:
        raise ValueError(f"{label}은(는) 숫자로 입력하세요.") from None
    if abs(x) > mx:
        raise ValueError(f"{label}이(가) 너무 큽니다.")
    return int(round(x)) if integer else round(x, 2)


def save_detail(conn: pyodbc.Connection, h_id: str, s_id: str, rst_cret_no: int, user_id: str, rows: list, deletes: list) -> dict:
    """rows: [{_line, _new, rst_cret_dtl_no, shop_id, gd_id, gd_nm, gdmr_id, gd_uc, gdspt_id, live_yn, sort_no}], deletes: [rst_cret_dtl_no…]"""
    cur = conn.cursor()
    ins = upd = dele = 0
    try:
        rst_yn, _ = _mst_state(cur, h_id, s_id, rst_cret_no)
        if rst_yn == "Y":
            raise ValueError("이미 반영된 데이터는 신규 및 수정이 불가 합니다.")   # PB 문구
        for no in deletes or []:
            cur.execute(f"DELETE goods_rst_cret_dtl WHERE {_DKEY}", h_id, s_id, rst_cret_no, int(no))
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        checked = []
        for i, r in enumerate(rows or [], 1):   # PB ue_dw_validation 순서: 매장ID → 상품ID → 상품명 → 소분류 → 판매단가
            ln = r.get("_line") or i
            vals = {}
            for c, label, n in ROW_COLS:
                v = None if r.get(c) is None or str(r.get(c)).strip() == "" else str(r.get(c)).strip()
                if v is not None:
                    check_varchar_bytes([(f"{ln}Line {label}", v, n)])
                vals[c] = v
            for c, msg in (("shop_id", "매장ID를"), ("gd_id", "상품ID를"), ("gd_nm", "상품명을"), ("gdmr_id", "상품 소분류")):
                if not vals[c]:
                    raise ValueError(f"{ln}Line에 {msg} 입력하세요!" if c != "gdmr_id" else f"{ln}Line에 상품 소분류 입력하세요!")
            uc = _num(f"{ln}Line 판매단가", r.get("gd_uc"), 9999999999.99)
            if uc is None or uc < 0:
                raise ValueError(f"{ln}Line에 상품 판매단가를 입력하세요!")   # PB 문구
            vals["gd_uc"] = uc
            vals["sort_no"] = _num(f"{ln}Line 순서", r.get("sort_no"), 32767, integer=True)
            vals["live_yn"] = "N" if str(r.get("live_yn") or "Y").upper() == "N" else "Y"
            checked.append((r, vals))
        nxt = None
        if any(r.get("_new") for r, _ in checked):
            cur.execute("SELECT ISNULL(MAX(rst_cret_dtl_no), 0) + 1 FROM goods_rst_cret_dtl WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND rst_cret_no = ?",
                        h_id, s_id, rst_cret_no)
            nxt = int(cur.fetchone()[0] or 1)
        cols = ["shop_id", "gd_id", "gd_nm", "gdmr_id", "gd_uc", "gdspt_id", "live_yn", "sort_no"]
        for r, v in checked:
            if r.get("_new"):
                if nxt > 32767:
                    raise ValueError("예약 상품 줄 번호가 너무 많습니다. 담당자에게 문의바랍니다.")
                cur.execute(f"INSERT INTO goods_rst_cret_dtl (h_id, s_id, rst_cret_no, rst_cret_dtl_no, {', '.join(cols)}, rst_dtl_yn, cret_usrid, cret_dt) "
                            f"VALUES (?, ?, ?, ?, {', '.join('?' * len(cols))}, 'N', ?, GETDATE())",
                            h_id, s_id, rst_cret_no, nxt, *[v[c] for c in cols], user_id)
                nxt += 1
                ins += 1
            else:
                cur.execute(f"UPDATE goods_rst_cret_dtl SET {', '.join(f'{c} = ?' for c in cols)}, mod_usrid = ?, mod_dt = GETDATE() WHERE {_DKEY}",
                            *[v[c] for c in cols], user_id, h_id, s_id, rst_cret_no, int(r.get("rst_cret_dtl_no")))
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}


def cancel(conn: pyodbc.Connection, h_id: str, s_id: str, rst_cret_no: int, user_id: str) -> int:
    """PB wf_goods_rst_cret_mst_delete — 예약 취소(사용 'N')"""
    cur = conn.cursor()
    try:
        rst_yn, _ = _mst_state(cur, h_id, s_id, rst_cret_no)
        if rst_yn == "Y":
            raise ValueError("반영된 데이터는 수정할 수 없습니다!")   # PB 문구
        cur.execute("UPDATE goods_rst_cret_mst SET live_yn = 'N', mod_usrid = ?, mod_dt = GETDATE() WHERE h_id = ? AND s_id = ? AND rst_cret_no = ?",
                    user_id, h_id, s_id, rst_cret_no)
        n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return n


# ── 2단계 (2026-10-28) ─────────────────────────────────────────────
XL_COLS = ["shop_id", "gd_nm", "gd_uc", "gdmr_id", "gd_id", "sort_no", "gdspt_id", "live_yn"]   # PB d_goods_rst_cret_dtl_excel_external 칸 순서 (A~H)


def create_from_excel(conn: pyodbc.Connection, h_id: str, s_id: str, user_id: str, rst_dt: str, rst_st: str, rows: list) -> dict:
    """PB w_goods_rst_excel_cret.ue_save — 엑셀 줄로 새 예약(MST 1 + DTL n)을 만든다.
    rst_dt: 'YYYY-MM-DD HH:MM' (지금보다 뒤), rst_st: 'I' 신규 상품만 / 'U' 신규·중복 상품 가능
    rows: [{_line(엑셀 줄), shop_id, gd_nm, gd_uc, gdmr_id, gd_id, sort_no, gdspt_id, live_yn}]"""
    from datetime import datetime
    if not rows:
        raise ValueError("저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        when = datetime.strptime(str(rst_dt or "").strip()[:16].replace("T", " "), "%Y-%m-%d %H:%M")
    except ValueError:
        raise ValueError("예약일시를 입력하세요!") from None   # PB 문구
    if when <= datetime.now():
        raise ValueError("예약일시는 현재 일자보다 커야 합니다!")   # PB 문구
    if rst_st not in ("I", "U"):
        raise ValueError("상품등록 허용여부를 선택 하세요!" if not rst_st else "상품등록 허용여부 선택이 잘못되었습니다!")   # PB 문구
    if len(rows) > 32767:
        raise ValueError("엑셀은 한 번에 32,767줄까지 등록할 수 있습니다.")
    cur = conn.cursor()
    vals = []
    for i, r in enumerate(rows, 1):   # PB wf_insert_excel(필수 칸) + ue_save(이름·분류)
        ln = r.get("_line") or i + 1
        v = {}
        for c, label, n in ROW_COLS:
            x = None if r.get(c) is None or str(r.get(c)).strip() == "" else str(r.get(c)).strip()
            if x is not None:
                if c in ("gd_id", "shop_id"):
                    x = x.upper() if c == "gd_id" else x
                check_varchar_bytes([(f"엑셀파일의 {ln}Line {label}", x, n)])
            v[c] = x
        for c, label in (("shop_id", "매장코드를"), ("gd_nm", "상품명을"), ("gdmr_id", "상품분류ID를"), ("gd_id", "상품ID를")):
            if not v[c]:
                raise ValueError(f"엑셀파일의 {ln}Line항목 중 {label} 입력하세요.")   # PB 문구
        v["gd_uc"] = _num(f"엑셀파일의 {ln}Line 판매가", r.get("gd_uc"), 9999999999.99)
        v["sort_no"] = _num(f"엑셀파일의 {ln}Line 화면순서", r.get("sort_no"), 32767, integer=True)
        lv = str(r.get("live_yn") or "").strip().upper()
        v["live_yn"] = "N" if lv == "N" else "Y"
        vals.append((ln, v))
    try:
        shop_ok, minor_ok = {}, {}
        for ln, v in vals:   # PB ue_save — 매장(ALL 제외)·상품 소분류가 있는지
            sh = v["shop_id"]
            if sh != "ALL":
                if sh not in shop_ok:
                    cur.execute("SELECT COUNT(*) FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, sh)
                    shop_ok[sh] = bool(cur.fetchone()[0])
                if not shop_ok[sh]:
                    raise ValueError(f"{ln}Line 의 매장 코드 [{sh}] 는 존재 하지 않은 매장 ID 입니다.\n\n매장 코드를 확인해 주세요!")
            k = (sh, v["gdmr_id"])
            if k not in minor_ok:
                cur.execute("SELECT COUNT(*) FROM goods_minor WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?",
                            h_id, s_id, sh, v["gdmr_id"])
                minor_ok[k] = bool(cur.fetchone()[0])
            if not minor_ok[k]:
                raise ValueError(f"{ln}Line 의 상품소분류 코드 [{v['gdmr_id']}] 는 존재 하지 않은  ID 입니다.\n\n상품 소분류 코드를 확인해 주세요!")
        cur.execute("SELECT ISNULL(MAX(rst_cret_no), 0) + 1 FROM goods_rst_cret_mst WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", h_id, s_id)
        no = int(cur.fetchone()[0])
        cols = ["shop_id", "gd_id", "gd_nm", "gdmr_id", "gd_uc", "gdspt_id", "live_yn", "sort_no"]
        for i, (ln, v) in enumerate(vals, 1):
            cur.execute(f"INSERT INTO goods_rst_cret_dtl (h_id, s_id, rst_cret_no, rst_cret_dtl_no, {', '.join(cols)}, rst_dtl_yn, if_id, cret_usrid, cret_dt) "
                        f"VALUES (?, ?, ?, ?, {', '.join('?' * len(cols))}, 'N', ?, ?, GETDATE())",
                        h_id, s_id, no, i, *[v[c] for c in cols], v["gd_id"], user_id)
        cur.execute("INSERT INTO goods_rst_cret_mst (h_id, s_id, rst_cret_no, rbk_cret_no, rst_dt, rst_yn, rst_st, live_yn, cret_usrid, cret_dt) "
                    "VALUES (?, ?, ?, 0, ?, 'N', ?, 'Y', ?, GETDATE())", h_id, s_id, no, when, rst_st, user_id)
        conn.commit()
    except pyodbc.IntegrityError:
        conn.rollback()
        raise ValueError("다른 사용자가 같은 때 예약을 만들어 예약 번호가 겹쳤습니다. [저장]을 한 번 더 눌러 주세요.") from None
    except Exception:
        conn.rollback()
        raise
    return {"rst_cret_no": no, "rows": len(vals)}


def restore(conn: pyodbc.Connection, h_id: str, s_id: str, rbk_nos: list) -> int:
    """PB wf_goods_restore — 고른 예약의 백업으로 상품을 되돌림 (SP_GOODS_RBK_RESTORE, 하나씩 커밋 — PB 처럼)
    PB 는 소스에 적힌 관리자 계정으로 따로 접속해 실행했으나 웹은 평소 연결(백엔드 계정)로 실행한다 — SP 실행 권한 필요"""
    from common_db import exec_long_sp
    n = 0
    for no in rbk_nos or []:
        no = int(no)
        if no <= 0:
            continue
        exec_long_sp(conn, "EXEC dbo.SP_GOODS_RBK_RESTORE ?, ?, ?", h_id, s_id, no)
        n += 1
    return n
