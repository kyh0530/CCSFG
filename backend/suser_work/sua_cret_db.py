"""
sua_cret_db.py  –  일용직 관리 DB 모듈 (근태관리 > 일용직 관리)  [CCSFG 2026-10-26]

PB 원본: w_sua_cret (ccsuser_work.pbl) — 탭 7개 (모두 보임)
  1 일용직 등록      d_sua_cret (h, s, shop)                         SUSER_ARBEIT  — 저장(1단계)
  6 일자별 일용직 명단 d_sua_work_arbeit_cret (h, s, shop, 시작, 끝)    SUSER_WORK    — 명단 추가·저장은 2단계
  2 근태 확인        d_sua_work_cret (h, s, shop, 시작, 시작)          — PB 는 끝 날짜에도 시작일을 넘김(하루). [근태 자료 수신]은 2단계
  3 출금 확인        d_sua_work_dps_cret (h, s, shop, 시작, 끝)        — 저장은 2단계 (PB: 관리자 A·대리점 P·본사 H 만 탭 사용)
  4 이체 확인        d_sua_work_anum_rtv (h, s, shop, 시작, 끝, dps_yn, dps_dt) — [입금 정산]·[엑셀 다운로드]·저장은 2단계 (A·P·H 만)
  5 기간별 내역      d_sua_work_shop_sum_rtv (h, s, shop, 시작, 끝)
  7 근무 내역 등록    d_sua_work_anum_rtv (h, s, shop, 시작, 끝, 'N', 출금일 없음) — [엑셀 업로드]는 2단계
PB ue_retrieve 는 본사만 필수.

일용직 등록 저장 (PB ue_new·ue_dw_validation·ue_delete):
  - [신규]는 매장 필수(f_msg 401), 새 줄 = 고른 매장, live_yn 'Y'
  - 이름·근무구분 필수('N Line에 이름을 입력하세요!' / 'N Line에 근무구분을 반드시 선택하세요!'), 이름·예금주 앞뒤 공백 제거
  - ID 비면 'A' + 5자리(같은 본사·브랜드·매장에서 최대 + 1, 99999 면 오류), 새 줄 cret·sua_fm_dt(오늘), 고친 줄 mod
  - [삭제]는 새 줄만(저장된 줄은 PB f_msg(603) — 삭제 불가)
  칸 한도(sys.columns): 이름 50·연동ID 20·근무구분 10·주민번호 20·전화 20·은행명 50·계좌 50·예금주 50·주소 100·Memo 200·Info 200,
    기본금액 decimal(12,2)·기본근무시간 decimal(3,0)

개인정보: 등록 탭은 입력하는 화면이라 원래 값을 보낸다(계정 범위 안 — 매장 계정은 자기 매장만). 엑셀은 화면에서 가림(excelMask).
  다른 탭은 주민번호·전화·주소 꼴 칸을 가려서 보낸다(_mask_cols).
"""

import re
from datetime import date

import pyodbc

from mask_utils import mask_addr, mask_tel
from pbdw import pbdw_db

DW = {"reg": "d_sua_cret", "arbeit": "d_sua_work_arbeit_cret", "work": "d_sua_work_cret", "dps": "d_sua_work_dps_cret",
      "anum": "d_sua_work_anum_rtv", "sum": "d_sua_work_shop_sum_rtv", "excel": "d_sua_work_anum_rtv"}
MINOR_DW = "d_suser_minor_dddw_list"
ADMIN_TABS = {"dps", "anum"}   # PB open: ccu_st A·P·H 가 아니면 탭 사용 불가
_REG_EDIT = ("sua_nm", "suser_otd_id", "suamr_id", "live_yn", "sua_rgst_nb", "sua_tel_nb", "sua_bank_nm", "sua_anum",
             "sua_bank_onr_nm", "sua_bs_amt", "sua_bs_work_tm", "sua_ads", "memo", "info", "sua_tel_sub_nb")
_REG_TEXT = {"sua_nm": ("이름", 50), "suser_otd_id": ("연동ID", 20), "suamr_id": ("근무구분", 10), "sua_rgst_nb": ("주민번호", 20),
             "sua_tel_nb": ("대표번호", 20), "sua_bank_nm": ("은행명", 50), "sua_anum": ("계좌번호", 50), "sua_bank_onr_nm": ("예금주", 50),
             "sua_ads": ("주소", 100), "memo": ("Memo", 200), "info": ("Info", 200), "sua_tel_sub_nb": ("전화1", 20)}


def mask_rgst(v):
    """주민번호 꼴(숫자 13자리)이면 앞 6자리만"""
    s = "" if v is None else str(v).strip()
    digits = "".join(c for c in s if c.isdigit())
    return digits[:6] + "-*******" if len(digits) == 13 else v


def _mask_cols(r: dict) -> dict:
    for k, v in list(r.items()):
        if not v:
            continue
        if "rgst_nb" in k:
            r[k] = mask_rgst(v)
        elif "tel" in k and k.endswith("_nb"):
            r[k] = mask_tel(v)
        elif k.endswith("_ads") or k == "sua_ads":
            r[k] = mask_addr(v)
    return r


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def fetch_tab(conn: pyodbc.Connection, tab: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str,
              dps_yn: str = "N", dps_dt: str = None) -> dict:
    dw = DW[tab]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id}
    if tab == "work":
        args.update({"fm_dt": fm_dt, "to_dt": fm_dt})          # PB: 근태 확인은 시작일 하루
    elif tab == "anum":
        args.update({"fm_dt": fm_dt, "to_dt": to_dt, "suw_dps_yn": dps_yn, "suw_dps_dt": dps_dt})
    elif tab == "excel":
        args.update({"fm_dt": fm_dt, "to_dt": to_dt, "suw_dps_yn": "N", "suw_dps_dt": None})   # PB tabpage_7
    elif tab != "reg":
        args.update({"fm_dt": fm_dt, "to_dt": to_dt})
    seek = pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id) if shop_id == "ALL" else None
    keep = pbdw_db.visible_columns(dw) | {"h_id", "s_id", "shop_id", "sua_id", "suser_id", "suw_dt", "suw_no", "suw_dps_dt",
            "suser_work_s_id", "suser_work_shop_id", "suser_work_suser_id", "suser_work_suw_dt", "suser_work_suw_no",
            "suw_arbeit_req_yn", "suw_arbeit_proc_yn", "suw_arbeit_finish_yn", "suser_work_info", "be_no", "suser_work_suw_bs_amt",
            "sua_anum", "sua_bank_nm", "sua_bank_onr_nm", "shop_memo", "suw_crg_st", "suw_dps_st", "suser_nm"}   # 저장 키·거르기·엑셀
    rows = []
    for r in pbdw_db.retrieve(conn, dw, args, seek_shops=seek):
        d = _iso({k: v for k, v in r.items() if k in keep})
        rows.append(d if tab == "reg" else _mask_cols(d))
    return {"dw": dw, "args": {k: (v if not hasattr(v, "isoformat") else v.isoformat()) for k, v in args.items()}, "rows": rows, "nested": {}}


def fetch_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """근무구분 목록 (PB idwc_suamr_id.Retrieve(h, s, shop, 'E'))"""
    rows = pbdw_db.retrieve(conn, MINOR_DW, {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "susermr_st": "E"})
    return [{"value": r.get("susermr_id") or "", "label": r.get("susermr_nm") or ""} for r in rows]


def _txt(label, v, n):
    from common_db import check_varchar_bytes
    s = None if v is None else str(v)
    check_varchar_bytes([(label, s, n)])
    return s if (s or "") != "" else None


def _dec(label, v, maxv, scale=2):
    if v is None or str(v).strip() == "":
        return None
    try:
        f = round(float(str(v).replace(",", "")), scale)
    except (TypeError, ValueError):
        raise ValueError(f"{label}은(는) 숫자만 입력할 수 있습니다. ('{v}')") from None
    if abs(f) > maxv:
        raise ValueError(f"{label}이(가) 너무 큽니다. ('{v}')")
    return f


def _next_id(cur, h_id, s_id, shop_id) -> int:
    cur.execute("SELECT MAX(sua_id) FROM suser_arbeit WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? "
                "AND LEFT(sua_id, 1) = 'A' AND SUBSTRING(sua_id, 2, 5) > '0' AND SUBSTRING(sua_id, 2, 5) < '99999'", h_id, s_id, shop_id)
    r = cur.fetchone()
    mx = r[0] if r and isinstance(r[0], str) else "A00000"
    try:
        return int(mx[1:6]) + 1
    except ValueError:
        return 1


def save_reg(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, scope_check=None) -> dict:
    """rows: 새 줄 {_new, _line, s_id, shop_id, sua_id?, 칸…} / 고친 줄 {_line, s_id, shop_id, sua_id, 칸…}"""
    upd = ins = 0
    cur = conn.cursor()
    next_id = {}
    try:
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            sid, shop = str(r.get("s_id") or "").strip(), str(r.get("shop_id") or "").strip()
            if not sid or not shop or shop == "ALL":
                raise ValueError(f"{ln}Line 매장을 선택하세요.")   # PB f_msg(401)
            if scope_check:
                scope_check(h_id, sid, shop)
            nm = str(r.get("sua_nm") or "").strip()
            if not nm:
                raise ValueError(f"{ln}Line에 이름을 입력하세요!")                 # PB 문구
            if not str(r.get("suamr_id") or "").strip():
                raise ValueError(f"{ln}Line에 근무구분을 반드시 선택하세요!")     # PB 문구
            vals = {}
            for k, (label, n) in _REG_TEXT.items():
                v = r.get(k)
                if k in ("sua_nm", "sua_bank_onr_nm") and v is not None:
                    v = str(v).strip()                                           # PB trim
                vals[k] = _txt(f"{ln}Line {label}", v, n)
            vals["live_yn"] = "Y" if str(r.get("live_yn") or "Y").upper() == "Y" else "N"
            vals["sua_bs_amt"] = _dec(f"{ln}Line 기본금액", r.get("sua_bs_amt"), 9999999999.99)
            vals["sua_bs_work_tm"] = _dec(f"{ln}Line 기본근무시간", r.get("sua_bs_work_tm"), 999, 0)
            cols = list(vals.keys())
            if r.get("_new"):
                sua = str(r.get("sua_id") or "").strip()
                if sua:
                    _txt(f"{ln}Line ID", sua, 10)
                    if not re.fullmatch(r"[0-9A-Za-z_\-]+", sua):
                        raise ValueError(f"{ln}Line ID 는 영문·숫자로 입력하세요. ('{sua}')")
                    cur.execute("SELECT COUNT(*) FROM suser_arbeit WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sua_id = ?",
                                h_id, sid, shop, sua)
                    c = cur.fetchone()
                    if c and c[0]:
                        raise ValueError(f"{ln}Line ID {sua} 는 이미 있습니다.")
                else:
                    key = (sid, shop)
                    if key not in next_id:
                        next_id[key] = _next_id(cur, h_id, sid, shop)
                    if next_id[key] >= 99999:
                        raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")   # PB 문구
                    sua = f"A{next_id[key]:05d}"
                    next_id[key] += 1
                cur.execute(f"INSERT INTO suser_arbeit (h_id, s_id, shop_id, sua_id, {', '.join(cols)}, sua_fm_dt, cret_usrid, cret_dt) "
                            f"VALUES (?, ?, ?, ?, {', '.join('?' for _ in cols)}, ?, ?, GETDATE())",
                            h_id, sid, shop, sua, *[vals[c] for c in cols], date.today().isoformat(), user_id)
                ins += 1
                continue
            sua = str(r.get("sua_id") or "").strip()
            if not sua:
                raise ValueError(f"{ln}Line 키가 없습니다. 다시 조회해 주세요.")
            cur.execute(f"UPDATE suser_arbeit SET {', '.join(f'{c} = ?' for c in cols)}, mod_usrid = ?, mod_dt = GETDATE() "
                        "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sua_id = ?",
                        *[vals[c] for c in cols], user_id, h_id, sid, shop, sua)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd, "inserted": ins}


# ═════════ 2단계 저장 (2026-10-26) ═════════
# 근무 표 SUSER_WORK 키 (h, s, shop, suser_id, suw_dt, suw_no) — 일용직은 suw_no 999 (PB 하드코딩)
_WK = "h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ? AND suw_dt = ? AND suw_no = ?"


def _key(r: dict, h_id: str, ln):
    try:
        k = (h_id, str(r["s_id"]).strip(), str(r["shop_id"]).strip(), str(r["suser_id"]).strip(), str(r["suw_dt"])[:10], int(r.get("suw_no") or 999))
    except (KeyError, TypeError, ValueError):
        raise ValueError(f"{ln}Line 키가 없습니다. 다시 조회해 주세요.") from None
    if not all(k[:5]):
        raise ValueError(f"{ln}Line 키가 없습니다. 다시 조회해 주세요.")
    return k


def _run(conn, fn):
    cur = conn.cursor()
    try:
        out = fn(cur)
        conn.commit()
        return out
    except Exception:
        conn.rollback()
        raise


def save_dps(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, scope_check=None) -> dict:
    """탭 '출금 확인' — rows: [{s_id, shop_id, suser_id, suw_dt, suw_no, suw_dps_st, suw_dps_dt, orig_dps_dt, memo, _line}]
    PB ue_dw_validation: 출금 형태 필수, 확인(Y)이면 출금일 필수, 확인인데 출금일을 과거로 바꾸면 막음. 확인 → 요청(suw_arbeit_req_yn) 'Y',
    확인이 아니면서 요청 'Y' 였으면 'N'."""
    today = date.today().isoformat()

    def go(cur):
        n = 0
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            k = _key(r, h_id, ln)
            if scope_check:
                scope_check(h_id, k[1], k[2])
            st = str(r.get("suw_dps_st") or "").strip()
            if not st:
                raise ValueError(f"{ln}Line에 출금 형태를 입력하세요!")          # PB 문구
            if st not in ("Y", "H", "N"):
                raise ValueError(f"{ln}Line 출금 형태를 목록에서 고르세요.")
            dps = str(r.get("suw_dps_dt") or "")[:10] or None
            if st == "Y" and not dps:
                raise ValueError(f"{ln}Line에 출금일자를 입력하세요!")          # PB 문구
            if dps and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", dps):
                raise ValueError(f"{ln}Line 출금일자 형식 오류 (YYYY-MM-DD)")
            if st == "Y" and dps < today and dps != str(r.get("orig_dps_dt") or "")[:10]:
                raise ValueError(f"{ln}Line에 출금일자는 과거를 지정할 수 없습니다.")   # PB 문구
            memo = _txt(f"{ln}Line Memo", r.get("memo"), 200)
            cur.execute("UPDATE suser_work SET suw_dps_st = ?, suw_dps_dt = ?, memo = ?, "
                        "suw_arbeit_req_yn = CASE WHEN ? = 'Y' THEN 'Y' WHEN suw_arbeit_req_yn = 'Y' THEN 'N' ELSE suw_arbeit_req_yn END, "
                        f"mod_usrid = ?, mod_dt = GETDATE() WHERE {_WK}", st, dps, memo, st, user_id, *k)
            n += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        return {"updated": n}
    return _run(conn, go)


def save_anum(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, scope_check=None) -> dict:
    """탭 '이체 확인' — PB 저장 칸: 내용(info)·요청·진행·완료·통장 번호(be_no). 계좌·예금주 칸은 PB 에서도 저장되지 않는 칸(일용직 표)이라 뺌"""
    def go(cur):
        n = 0
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            k = _key(r, h_id, ln)
            if scope_check:
                scope_check(h_id, k[1], k[2])
            yn = [("Y" if str(r.get(c) or "N").upper() == "Y" else "N") for c in ("suw_arbeit_req_yn", "suw_arbeit_proc_yn", "suw_arbeit_finish_yn")]
            be = r.get("be_no")
            try:
                be = None if be in (None, "") else int(be)
            except (TypeError, ValueError):
                raise ValueError(f"{ln}Line 통장 번호는 숫자만 입력할 수 있습니다. ('{be}')") from None
            cur.execute("UPDATE suser_work SET info = ?, suw_arbeit_req_yn = ?, suw_arbeit_proc_yn = ?, suw_arbeit_finish_yn = ?, be_no = ?, "
                        f"mod_usrid = ?, mod_dt = GETDATE() WHERE {_WK}",
                        _txt(f"{ln}Line 내용", r.get("suser_work_info"), 200), *yn, be, user_id, *k)
            n += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        return {"updated": n}
    return _run(conn, go)


def settle(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, dps_dt: str,
           keys: list, user_id: str, apply: bool) -> dict:
    """[입금 정산] PB pb_6 — 화면에 보이는 이체 확인 줄(keys) 중 완료 아닌 것을 출금일의 통장 거래와 맞춤.
    1차: 줄 하나 = 통장 한 건 (be_tr_nm = 내용(info), 출금액 = 금액). 2차: 같은 내용끼리 합친 금액 = 통장 한 건.
    맞으면 근무 줄 be_no·완료 'Y', 통장 be_finish_yn 'Y'·be_finish_id 'SUSER_WORK_ARBEIT'.
    웹 보강: PB 는 한 통장 거래를 여러 줄에 거듭 맞출 수 있음 → 한 번 쓴 통장 거래는 다시 쓰지 않음.
    apply=False 면 맞는 건수만 돌려준다(PB 의 '저장 하시겠습니까?' 확인 전 단계)."""
    from business import shop_bankbook_rtv_db as bb   # 통장 거래(d_bank_entry_cret) 매장 조건 OVERRIDE 를 함께 씀
    want = {(str(k.get("s_id")), str(k.get("shop_id")), str(k.get("suser_id")), str(k.get("suw_dt"))[:10], int(k.get("suw_no") or 999))
            for k in keys or []}
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt, "suw_dps_yn": "Y", "suw_dps_dt": dps_dt}
    seek = pbdw_db.seek_shops_for(conn, DW["anum"], h_id, s_id, shop_id) if shop_id == "ALL" else None
    work = []
    for r in pbdw_db.retrieve(conn, DW["anum"], args, seek_shops=seek):
        k = (str(r.get("suser_work_s_id")), str(r.get("suser_work_shop_id")), str(r.get("suser_work_suser_id")),
             str(r.get("suser_work_suw_dt"))[:10], int(r.get("suser_work_suw_no") or 999))
        if k in want and r.get("suw_arbeit_finish_yn") != "Y":
            work.append((k, str(r.get("suser_work_info") or ""), float(r.get("suser_work_suw_bs_amt") or 0)))
    bank = [b for b in bb.fetch_list(conn, h_id, s_id, "", shop_id, dps_dt, dps_dt)["rows"]]
    used = set()

    def find(nm, amt):
        for i, b in enumerate(bank):
            if i not in used and str(b.get("be_tr_nm") or "") == nm and float(b.get("be_out_amt") or 0) == amt:
                return i
        return None
    hits = []                     # (근무 키들, 통장 줄)
    rest = {}
    for k, nm, amt in work:
        i = find(nm, amt)
        if i is not None:
            used.add(i); hits.append(([k], bank[i]))
        else:
            g = rest.setdefault(nm, [0.0, []]); g[0] += amt; g[1].append(k)
    for nm, (amt, ks) in rest.items():
        i = find(nm, amt)
        if i is not None:
            used.add(i); hits.append((ks, bank[i]))
    if not apply:
        return {"matched": len(hits), "bank_rows": len(bank)}

    def go(cur):
        for ks, b in hits:
            for k in ks:
                cur.execute(f"UPDATE suser_work SET be_no = ?, suw_arbeit_finish_yn = 'Y', mod_usrid = ?, mod_dt = GETDATE() WHERE {_WK}",
                            b.get("be_no"), user_id, h_id, *k)
            cur.execute("UPDATE bank_entry SET be_finish_yn = 'Y', be_finish_id = 'SUSER_WORK_ARBEIT', mod_usrid = ?, mod_dt = GETDATE() "
                        "WHERE h_id = ? AND biz_id = ? AND be_no = ?", user_id, h_id, b.get("biz_id"), b.get("be_no"))
        return {"matched": len(hits), "bank_rows": len(bank)}
    return _run(conn, go)


def _hm(label, v):
    s = str(v or "").strip()
    m = re.fullmatch(r"(\d{1,2}):(\d{2})(?::\d{2})?", s[-8:] if "T" in s or " " in s else s)
    if not m:
        raise ValueError(f"{label} 시간은 HH:MM 으로 입력하세요. ('{v}')")
    h, mi = int(m.group(1)), int(m.group(2))
    if h > 23 or mi > 59:
        raise ValueError(f"{label} 시간이 잘못되었습니다. ('{v}')")
    return f"{h:02d}:{mi:02d}"


def save_arbeit(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, suw_admin: bool, scope_check=None) -> dict:
    """탭 '일자별 일용직 명단' — 새 줄(명단 추가, suw_no 999) INSERT · 고친 줄 UPDATE. PB ue_dw_validation:
    근무 형태·결제 구분 필수, 금액 0 이면 막음, 근태 관리자가 아니면 오늘 자료만, 새 줄 출근 ≤ 퇴근, 실제 출퇴근 = 입력값, cret·suw_crg_cret_dt"""
    today = date.today().isoformat()

    def go(cur):
        upd = ins = 0
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            k = _key({**r, "suw_no": 999 if r.get("_new") else r.get("suw_no")}, h_id, ln)
            if scope_check:
                scope_check(h_id, k[1], k[2])
            if not str(r.get("sud_wk_st") or "").strip():
                raise ValueError(f"{ln}Line에 근무 형태를 입력하세요!")     # PB 문구
            if str(r.get("sud_wk_st")) not in ("A", "P", "F"):
                raise ValueError(f"{ln}Line 근무 형태를 목록에서 고르세요.")
            if not str(r.get("suw_crg_st") or "").strip():
                raise ValueError(f"{ln}Line에 결제 구분을 입력하세요!")     # PB 문구
            if str(r.get("suw_crg_st")) not in ("C", "O"):
                raise ValueError(f"{ln}Line 결제 구분을 목록에서 고르세요.")
            amt = _dec(f"{ln}Line 금액", r.get("suw_bs_amt"), 9999999999, 0)
            if not amt:
                raise ValueError(f"{ln}Line에 금액을 입력하세요!")          # PB 문구
            if not suw_admin and k[4] != today:
                raise ValueError(f"{ln}Line {k[4]} 자료는 저장할 수 없습니다. 오늘 자료만 저장할 수 있습니다. 본사 담당자에게 문의 바랍니다.")
            fm = f"{k[4]} {_hm(f'{ln}Line 출근', r.get('suw_fm_tm'))}:00" if r.get("suw_fm_tm") else None
            to = f"{k[4]} {_hm(f'{ln}Line 퇴근', r.get('suw_to_tm'))}:00" if r.get("suw_to_tm") else None
            if fm and to and fm > to:
                raise ValueError("출근 시간은 퇴근시간 보다 클 수 없습니다.")   # PB 문구
            memo = _txt(f"{ln}Line Memo", r.get("memo"), 200)
            live = "Y" if str(r.get("live_yn") or "Y").upper() == "Y" else "N"
            if r.get("_new"):
                cur.execute(f"SELECT COUNT(*) FROM suser_work WITH(NOLOCK) WHERE {_WK}", *k)
                c = cur.fetchone()
                if c and c[0]:
                    raise ValueError(f"{ln}Line에 이미 등록 되었습니다.")       # PB 문구
                dps_st = "Y" if (r.get("sua_anum") and r.get("sua_bank_nm") and r.get("sua_bank_onr_nm")) else "H"   # PB ue_new
                cur.execute("INSERT INTO suser_work (h_id, s_id, shop_id, suser_id, suw_dt, suw_no, suw_bs_amt, suw_fm_tm, suw_to_tm, "
                            "suw_real_fm_tm, suw_real_to_tm, sud_wk_st, suw_crg_st, memo, live_yn, suw_dps_st, cret_usrid, cret_dt, suw_crg_cret_dt) "
                            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), GETDATE())",
                            *k, amt, fm, to, fm, to, r.get("sud_wk_st"), r.get("suw_crg_st"), memo, live, dps_st, user_id)
                ins += 1
                continue
            cur.execute("UPDATE suser_work SET suw_bs_amt = ?, suw_fm_tm = ?, suw_to_tm = ?, sud_wk_st = ?, suw_crg_st = ?, memo = ?, live_yn = ?, "
                        f"mod_usrid = ?, mod_dt = GETDATE() WHERE {_WK}",
                        amt, fm, to, r.get("sud_wk_st"), r.get("suw_crg_st"), memo, live, user_id, *k)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        return {"updated": upd, "inserted": ins}
    return _run(conn, go)


def save_excel(conn: pyodbc.Connection, h_id: str, user_id: str, work_dt: str, rows: list, scope_check=None) -> dict:
    """탭 '근무 내역 등록' [엑셀 업로드] PB dw_7_excel.ue_excel + 저장(dw_7·dw_7_sua) —
    rows: 엑셀 줄 {_line, shop_nm, sua_nm, sua_amt, bank_nm, bank_anum, sua_owner_nm, sua_work_desc(근무일자), sua_pay_st(온라인/현금)}
    - 근무일자는 조회 시작일과 같아야 함(PB), 매장명 필수·본사의 사용 매장에서 이름으로 찾음
    - 일용직: (매장, 이름, 계좌, 예금주) 가 같으면 그 사람, 없으면 'W' + 5자리(본사 전체 최대 + 1)로 새로 등록
    - 근무 줄 (h, s, shop, 일용직, 근무일자, 999): 있으면 고침(mod), 없으면 추가(cret) — 출금일 = 근무일자, 출금 형태 'Y', 요청 'Y',
      내용 '일용' + 이름, 결제 구분 온라인 O·현금 C, Memo = 근무일자 글자(PB 그대로)"""
    def go(cur):
        cur.execute("SELECT s_id, shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ? AND live_yn = 'Y'", h_id)
        shops = {}
        for s_id, shop_id, nm in cur.fetchall():
            shops.setdefault(str(nm or "").strip(), (s_id, shop_id))
        cur.execute("SELECT s_id, shop_id, sua_id, sua_nm, sua_anum, sua_bank_onr_nm FROM suser_arbeit WITH(NOLOCK) WHERE h_id = ?", h_id)
        suas = {(sh, str(nm or "").strip(), str(an or "").strip(), str(on or "").strip()): sid
                for _s, sh, sid, nm, an, on in cur.fetchall()}
        next_w = None
        ins = upd = new_sua = 0
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            desc = str(r.get("sua_work_desc") or "").strip()
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", desc):
                raise ValueError("근무일자의 날짜 형식이 잘못 되었습니다. 확인 후 다시 등록하시기 바랍니다.")   # PB 문구
            if desc != work_dt:
                raise ValueError("근무일자는 조회일자와 동일한 날짜만 등록 가능합니다.")                        # PB 문구
            shop_nm = str(r.get("shop_nm") or "").strip()
            if not shop_nm:
                raise ValueError("매장명은 필수값 입니다.")                                                    # PB 문구
            if shop_nm not in shops:
                raise ValueError(f"{ln} 라인의 매장 ID가 잘못 되었습니다.\n확인 하시기 바랍니다.")                # PB 문구
            s_id, shop_id = shops[shop_nm]
            if scope_check:
                scope_check(h_id, s_id, shop_id)
            nm = _txt(f"{ln}라인 이름", str(r.get("sua_nm") or "").strip(), 50) or ""
            if not nm:
                raise ValueError(f"{ln}라인 이름이 없습니다.")
            anum = _txt(f"{ln}라인 계좌번호", str(r.get("bank_anum") or "").strip(), 50) or ""
            onr = _txt(f"{ln}라인 예금주", str(r.get("sua_owner_nm") or "").strip(), 50) or ""
            bank_nm = _txt(f"{ln}라인 은행명", str(r.get("bank_nm") or "").strip(), 50)
            amt = _dec(f"{ln}라인 금액", r.get("sua_amt"), 9999999999, 0)
            key = (shop_id, nm, anum, onr)
            sua = suas.get(key)
            if not sua:                                                       # PB wf_sua_check — 새 일용직
                if next_w is None:
                    cur.execute("SELECT MAX(sua_id) FROM suser_arbeit WITH(NOLOCK) WHERE h_id = ? AND LEFT(sua_id, 1) = 'W' "
                                "AND SUBSTRING(sua_id, 2, 5) > '0' AND SUBSTRING(sua_id, 2, 5) < '99999'", h_id)
                    m = cur.fetchone()
                    mx = m[0] if m and isinstance(m[0], str) else "W00000"
                    next_w = int(mx[1:6]) + 1
                if next_w >= 99999:
                    raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")
                sua = f"W{next_w:05d}"
                next_w += 1
                cur.execute("INSERT INTO suser_arbeit (h_id, s_id, shop_id, sua_id, sua_nm, sua_anum, sua_bank_nm, sua_bank_onr_nm, live_yn, "
                            "cret_usrid, cret_dt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Y', ?, GETDATE())",
                            h_id, s_id, shop_id, sua, nm, anum or None, bank_nm, onr or None, user_id)
                suas[key] = sua
                new_sua += 1
            crg = {"온라인": "O", "현금": "C"}.get(str(r.get("sua_pay_st") or "").strip())
            k = (h_id, s_id, shop_id, sua, desc, 999)
            cur.execute(f"SELECT COUNT(*) FROM suser_work WITH(NOLOCK) WHERE {_WK}", *k)
            c = cur.fetchone()
            vals = [desc, amt, "일용" + nm, crg, desc]
            if c and c[0]:
                cur.execute("UPDATE suser_work SET suw_dps_dt = ?, suw_dps_st = 'Y', suw_bs_amt = ?, info = ?, suw_arbeit_req_yn = 'Y', live_yn = 'Y', "
                            "suw_crg_cret_dt = GETDATE(), suw_crg_st = ISNULL(?, suw_crg_st), memo = ?, mod_usrid = ?, mod_dt = GETDATE() "
                            f"WHERE {_WK}", *vals, user_id, *k)
                upd += 1
            else:
                cur.execute("INSERT INTO suser_work (h_id, s_id, shop_id, suser_id, suw_dt, suw_no, suw_dps_dt, suw_dps_st, suw_bs_amt, info, "
                            "suw_arbeit_req_yn, live_yn, suw_crg_cret_dt, suw_crg_st, memo, cret_usrid, cret_dt) "
                            "VALUES (?, ?, ?, ?, ?, ?, ?, 'Y', ?, ?, 'Y', 'Y', GETDATE(), ?, ?, ?, GETDATE())", *k, *vals, user_id)
                ins += 1
        return {"inserted": ins, "updated": upd, "new_arbeit": new_sua}
    return _run(conn, go)


RCV_SP_HQ = ("SHINHWA", "CC18005")   # PB: 이 두 본사만 근태 자료 수신을 실행


def receive_work(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, work_dt: str) -> dict:
    """[근태 자료 수신] PB pb_1 — 센터 DB 의 SP_SHINHWA_MANUAL_SUSER_WORK_BY_CAPS_SUA(h, s, shop, 날짜) 실행.
    PB 는 소스에 적힌 관리자 계정으로 따로 접속해 실행 — 웹은 평소 DB 연결(백엔드 계정)로 실행. 최장 10분(PB 안내) → 이 호출만 제한 시간 600초."""
    if h_id not in RCV_SP_HQ:
        raise ValueError("이 본사는 근태 자료 수신 대상이 아닙니다.")
    from common_db import exec_long_sp
    exec_long_sp(conn, "EXEC dbo.SP_SHINHWA_MANUAL_SUSER_WORK_BY_CAPS_SUA ?, ?, ?, ?", h_id, s_id, shop_id, work_dt)
    return {"ok": True}
