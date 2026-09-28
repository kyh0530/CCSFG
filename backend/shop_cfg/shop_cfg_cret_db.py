"""
매장 옵션 설정 등록 - DB 함수

화면(ShopCfgCret) 한 건의 조회·저장·가져오기를 조립한다.
실제 저장 규칙은 cfg_store, 항목 정의와 검증은 cfg_schema 가 갖는다.
"""
import pyodbc

from shop_cfg import cfg_schema as S
from shop_cfg import cfg_store as C
from shop_cfg.cfg_accdt_db import (fetch_shop_one, fetch_token_state,
                                   rows_to_dicts)


def fetch_detail(conn: pyodbc.Connection, shop: dict, gid: str = "",
                 row_id: str = "") -> dict:
    """매장 한 곳의 매장본·배포본을 함께 읽어 화면에 필요한 것을 모두 돌려준다.

    - shop_form  : 지금 매장이 쓰고 있는 값 (매장본)
    - webcc_form : 내려보낼 값 (배포본). 없으면 매장본을 그대로 출발점으로 쓴다.
    - diff       : 두 값이 다른 항목만
    """
    accdt_id = shop["accdt_id"]

    shop_payloads, webcc_payloads = {}, {}
    for kind in S.kinds_of(gid):
        rec = C.load_kind(conn, accdt_id, kind, C.SRC_SHOP)
        if rec:
            shop_payloads[kind] = rec.get("payload") or {}
        rec = C.load_kind(conn, accdt_id, kind, C.SRC_WEBCC)
        if rec:
            webcc_payloads[kind] = rec.get("payload") or {}
    # 새 매장 때 저장한 '모든 POS 공통' 행은 매장이 올린 POS 목록에 펼쳐 보여준다
    if "POS" in webcc_payloads:
        webcc_payloads["POS"] = C.expand_pos_wildcard(webcc_payloads["POS"],
                                                      shop_payloads.get("POS"))

    has_webcc = bool(webcc_payloads)
    meta = C.load_kinds_meta(conn, accdt_id)

    # 표로 다루는 설정(프린터·출력물 양식·화면 버튼)은 폼이 아니라 행 목록이다
    if S.mode_of(gid) == "grid":
        src = webcc_payloads if has_webcc else shop_payloads
        return {
            "shop": shop,
            "mode": "grid",
            "group": S.group(gid)["id"],
            "rows": C.rows_from_payloads(src, gid),
            "shop_rows": C.rows_from_payloads(shop_payloads, gid),
            "refs": fetch_grid_refs(conn, shop, gid),
            "meta": meta,
            "token": fetch_token_state(conn, accdt_id),
            "has_shop_base": bool(shop_payloads),
            "has_webcc": has_webcc,
            "can_save": True,      # 표는 행 전체를 다시 쓰므로 기준본이 없어도 만들 수 있다
        }

    # 행을 골라 편집하는 그룹(POS별 설정)은 고를 목록을 함께 내려준다
    sel_rows = C.list_selectable_rows(webcc_payloads or shop_payloads, gid)
    if sel_rows and not row_id:
        row_id = sel_rows[0]["id"]

    shop_form = C.form_from_payloads(shop_payloads, gid, row_id)
    webcc_form = (C.form_from_payloads(webcc_payloads, gid, row_id)
                  if has_webcc else dict(shop_form))

    # 매장본·배포본이 하나도 없는 새 매장. 옵션 칸만 담은 행으로 저장할 수 있다(save_detail).
    # 단, 단말을 골라 고치는 그룹(POS별 설정)은 매장이 올린 POS 목록(고를 단말)이 있어야 한다.
    fresh = not (shop_payloads or webcc_payloads)
    need_pos_list = bool(S.row_select_of(gid)) and not sel_rows

    return {
        "mode": "form",
        "select_rows": sel_rows,
        "row_id": row_id,
        "shop": shop,
        "form": webcc_form,
        "shop_form": shop_form,
        "diff": C.diff_forms(shop_form, webcc_form, gid),
        "group": S.group(gid)["id"],
        "token": fetch_token_state(conn, accdt_id),
        # 잘못 만지면 매장 POS 가 안 도는 항목 — 저장 전에 한 번 더 확인한다
        "danger_keys": sorted(S.danger_keys(gid)),
        "meta": meta,
        "has_shop_base": bool(shop_payloads),
        "has_webcc": has_webcc,
        # 새 매장이면 화면이 "화면 값이 그대로 매장에 적용된다" 고 한 번 더 확인한다
        "fresh": fresh,
        "can_save": not need_pos_list,
    }


def _payload_of(conn: pyodbc.Connection, accdt_id: str, kind: str) -> dict:
    """한 종류의 본문. 배포본 > 매장본 순 (내려갈 값 기준으로 보여준다)."""
    # POS 는 '모든 POS 공통' 행을 매장 POS 목록에 펼친 것 (base_payloads 와 같은 규칙)
    return C.base_payloads(conn, accdt_id, kinds=[kind]).get(kind) or {}


def _fmt_biz_no(v) -> str:
    """사업자번호 10자리 → 123-45-67890 (CubeStation fmt_biz_no 와 같은 모양)"""
    s = "".join(ch for ch in str(v or "") if ch.isdigit())
    return f"{s[:3]}-{s[3:5]}-{s[5:]}" if len(s) == 10 else str(v or "")


def fetch_grid_refs(conn: pyodbc.Connection, shop: dict, gid: str = "") -> dict:
    """표 화면이 목록·드롭다운·미리보기에 쓰는 참조 자료.

    매장 로컬 DB 에 직접 붙을 수 없으므로 매장이 올린 설정본과 POS 공용 마스터에서 읽는다.
      PRINTER     POS 목록(연결 POS) + 프린터 기종(공용 마스터 PRINTER)
      PRINT_FORM  미리보기 치환용 매장 정보 (CubeStation fetch_shop_info_for_preview 와 같은 키)
      COMPONENT   POS 목록(화면 유형) + 기능 카탈로그(공용 마스터 COMPONENT_ENTRY)
    """
    g = S.group(gid)["id"]
    accdt_id = shop["accdt_id"]
    refs = {}

    pos_rows = []
    if g in ("PRINTER", "PRINT_FORM", "COMPONENT"):
        pos_rows = _payload_of(conn, accdt_id, "POS").get("pos") or []
    if g in ("PRINTER", "COMPONENT"):
        refs["pos_list"] = sorted(
            ({"pos_id": str(p.get("pos_id") or ""), "pos_nm": p.get("pos_nm") or "",
              "pos_run_st": p.get("pos_run_st") or "", "pos_st": p.get("pos_st") or "",
              "pos_mst_yn": p.get("pos_mst_yn") or "N", "live_yn": p.get("live_yn") or "Y"}
             for p in pos_rows if p.get("pos_id")),
            key=lambda p: p["pos_id"])

    if g == "PRINTER":
        rec = C.load_common(conn, "PRINTER")
        prt = ((rec or {}).get("payload") or {}).get("printer") or []
        refs["prt_list"] = [
            {"prt_id": str(p.get("prt_id") or ""), "prt_nm": p.get("prt_nm") or ""}
            for p in sorted(prt, key=lambda p: (p.get("sort_no") or 0, str(p.get("prt_id") or "")))
            if p.get("prt_id")
        ]

    if g == "COMPONENT":
        rec = C.load_common(conn, "COMPONENT_ENTRY")
        ce = ((rec or {}).get("payload") or {}).get("component_entry") or []
        refs["entries"] = [
            {"cmnp_id": e.get("cmnp_id") or "", "cmn_id": str(e.get("cmn_id") or ""),
             "ce_name": e.get("ce_name") or "", "ce_image": e.get("ce_image") or "",
             "ce_image_on": e.get("ce_image_on") or "", "if_id": e.get("if_id") or "",
             "sort_no": e.get("sort_no") or 0, "live_yn": e.get("live_yn") or "Y"}
            for e in ce if e.get("cmn_id")
        ]

    if g == "PRINT_FORM":
        s = (_payload_of(conn, accdt_id, "SHOP").get("shop") or [{}])[0]
        mst = next((p for p in pos_rows if p.get("pos_mst_yn") == "Y"),
                   pos_rows[0] if pos_rows else {})
        refs["shop_info"] = {
            "SHOP_NM": s.get("shop_nm") or shop.get("shop_nm") or "",
            "SHOP_ONR_NM": s.get("shop_onr_nm") or "",
            "SHOP_KEY_TEL": s.get("shop_key_tel") or "",
            "SHOP_ADS_INFO": s.get("shop_ads_info") or "",
            "BIZ_NO": _fmt_biz_no(s.get("shop_biz_no") or shop.get("biz_no")),
            "SHOP_BCDT": s.get("shop_bcdt") or "",
            "SHOP_BCTR": s.get("shop_bctr") or "",
            "POS_ID": mst.get("pos_nm") or "",
        }
    return refs


def save_rows(conn: pyodbc.Connection, shop: dict, rows: list,
              username: str, gid: str = "") -> dict:
    """표로 다루는 설정을 저장한다 (배포본, DRAFT).

    행 전체를 다시 쓴다. 표에 없는 컬럼은 검증 단계에서 원본을 살려 두었다.
    매장 INSERT 가 깨지지 않게 shop_id·등록자·컬럼 모양을 맞춘다 (finalize_grid_rows).
    """
    clean = S.validate_rows(rows, gid)
    if gid.upper() == "COMPONENT":
        clean = C.renumber_component(clean)
    clean = C.finalize_grid_rows(clean, gid, C.local_shop_id(conn, shop["accdt_id"], gid),
                                 username)

    payloads = C.build_rows_payload(clean, gid)
    saved, unchanged = [], []
    for kind, body in payloads.items():
        r = C.save_kind(conn, shop, kind, body, username)
        (saved if r["changed"] else unchanged).append(kind)

    C.refresh_state(conn, shop)
    conn.commit()
    return {"saved": saved, "unchanged": unchanged, "rows": len(clean)}


def save_detail(conn: pyodbc.Connection, shop: dict, form: dict,
                username: str, gid: str = "", row_id: str = "") -> dict:
    """폼을 검증해 배포본으로 저장한다 (아직 내려가지는 않는다 = DRAFT).

    base(기존 배포본 → 매장본) 위에 편집분을 덮어 완전한 행을 만든다.

    새 매장(base 없음)은 옵션 칸만 담은 최소 행으로 저장한다(cfg_store.fresh_base).
    [가져오기]로 채운 값이든 기본값이든 화면 값이 그대로 들어간다 — 화면이 저장 전에 확인한다.
    """
    values = S.validate(form, gid)
    accdt_id = shop["accdt_id"]
    local_sid = C.local_shop_id(conn, accdt_id)

    base = C.base_payloads(conn, accdt_id, gid=gid)
    fresh = not base

    sel = S.row_select_of(gid)
    if sel:
        # 단말을 골라 고치는 그룹은 고른 단말 행이 실제로 있어야 한다.
        # 없으면 '모든 POS 공통' 행에 덮여 마스터 POS 같은 단말 값이 전 POS 에 걸린다.
        pos_rows = [r for kind in S.kinds_of(gid)
                    for tbl in S.KIND_TABLES.get(kind, [])
                    for r in ((base.get(kind) or {}).get(tbl) or [])]
        if not row_id or not any(str(r.get(sel["key"]) or "") == str(row_id) for r in pos_rows):
            raise ValueError(
                "POS별 설정은 매장 POS가 POS 목록을 올린 뒤에 만들 수 있습니다. "
                "매장에서 개점이나 마감을 한 번 하면 올라옵니다."
            )
    if fresh:
        base = C.fresh_base(gid, local_sid)

    pos_known = bool((base.get("POS") or {}).get("pos"))
    payloads = C.build_payloads(values, base, gid, row_id)

    skipped = []
    pos_p = payloads.get("POS") or {}
    if pos_p.get("pos") and not pos_known:
        # POS 목록을 몰라 만든 '모든 POS 공통' 행 — 매장은 모든 POS 에 옵션 칸을 UPDATE 한다.
        # 핸드폰 자동검색(POS_SCN_VALUE)은 자리마다 다른 기능(할인바코드·고객카드)이 있어
        # 전체 문자열을 모르면 다른 자리를 지우므로 쓰지 않고 알린다.
        for r in pos_p["pos"]:
            r.pop("pos_scn_value", None)
        skipped = [f.get("label") or f["key"] for f in S.fields_of(gid)
                   if f.get("virt") == "phone_scn"]

    # 새 매장 때 설치 기본값(SHOP1)으로 저장해 둔 매장 아이디를, 매장이 설정을 올린 뒤
    # 실제 값으로 바로잡는다. 매장은 적용 전에 shop_id 가 자기 것인지 대조한다.
    if local_sid != C.DEFAULT_LOCAL_SHOP_ID:
        for r in (payloads.get("SHOP") or {}).get("shop") or []:
            if str(r.get("shop_id") or "") in ("", C.DEFAULT_LOCAL_SHOP_ID):
                r["shop_id"] = local_sid

    saved, unchanged = [], []
    for kind in S.kinds_of(gid):
        if kind not in payloads:
            continue
        r = C.save_kind(conn, shop, kind, payloads[kind], username)
        (saved if r["changed"] else unchanged).append(kind)

    C.refresh_state(conn, shop)
    conn.commit()
    return {"saved": saved, "unchanged": unchanged, "fresh": fresh, "skipped": skipped}


def publish_detail(conn: pyodbc.Connection, shop: dict, username: str,
                   gid: str = "") -> dict:
    """배포본을 READY 로 올려 매장이 받아갈 수 있게 한다."""
    n = C.publish(conn, shop["accdt_id"], list(S.kinds_of(gid)), username)
    state = C.refresh_state(conn, shop)
    conn.commit()
    return {"published": n, "cfg_seq": state["cfg_seq"]}


def preview_copy(conn: pyodbc.Connection, src_accdt_id: str = "",
                 tpl_id: str = "", gid: str = "") -> dict:
    """가져오기 미리보기. 저장하지 않고 폼만 돌려준다.

    매장 고유값(결제 대행사 식별자·매장비서 자격·장비 포트 등)은 빠진 상태다.
    """
    if tpl_id:
        result = C.load_template(conn, tpl_id, gid)
        label = "템플릿"
    else:
        result = C.copy_from_shop(conn, src_accdt_id, gid=gid)
        src = fetch_shop_one(conn, src_accdt_id)
        label = src.get("shop_nm") or src_accdt_id
    if not result["found"]:
        raise ValueError(f"{label}에 가져올 설정이 없습니다.")
    result["source_label"] = label
    if S.mode_of(gid) == "grid":
        rows = C.strip_grid_uncopyable(C.rows_from_payloads(result.get("payloads") or {}, gid), gid)
        if gid.upper() == "COMPONENT":
            rows = C.renumber_component(rows)
        result["mode"] = "grid"
        result["rows"] = rows
        result.pop("form", None)
        result["excluded"] = sorted(S.grid_copy_excluded(gid))
    else:
        result["mode"] = "form"
        result["excluded"] = sorted(S.copy_excluded_keys(gid))
    return result


def save_as_template(conn: pyodbc.Connection, accdt_id: str, tpl_id: str,
                     tpl_nm: str, bsn_type: str, username: str,
                     gid: str = "") -> dict:
    """이 매장의 설정을 표준 템플릿으로 저장한다.

    값을 손으로 적은 스크립트를 만들지 않고, 잘 돌아가는 실매장을 떠서
    템플릿으로 삼는다 (운영 DB 직접 INSERT 금지 원칙).
    """
    cur = conn.cursor()
    n = 0
    for kind in S.kinds_of(gid):
        rec = C.load_kind(conn, accdt_id, kind, C.SRC_WEBCC)
        if not rec:
            rec = C.load_kind(conn, accdt_id, kind, C.SRC_SHOP)
        if not rec:
            continue
        fmt, text, raw = C.pack(rec["payload"])
        cnt = C.row_count(rec["payload"])
        cur.execute(
            "SELECT 1 FROM SHOP_CFG_TPL WITH(NOLOCK) WHERE TPL_ID = ? AND BACKUP_KIND = ?",
            (tpl_id, kind),
        )
        if cur.fetchone():
            cur.execute(
                "UPDATE SHOP_CFG_TPL SET TPL_NM = ?, BSN_TYPE = ?, DATA_FMT = ?, "
                "       DATA_TEXT = ?, ROW_CNT = ?, TPL_VER = TPL_VER + 1, "
                "       LIVE_YN = 'Y', MOD_USRID = ?, MOD_DT = GETDATE() "
                " WHERE TPL_ID = ? AND BACKUP_KIND = ?",
                (tpl_nm, bsn_type, fmt, text, cnt, username, tpl_id, kind),
            )
        else:
            cur.execute(
                "INSERT INTO SHOP_CFG_TPL "
                "  (TPL_ID, BACKUP_KIND, TPL_NM, BSN_TYPE, DATA_FMT, DATA_TEXT, "
                "   ROW_CNT, LIVE_YN, CRET_USRID) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, 'Y', ?)",
                (tpl_id, kind, tpl_nm, bsn_type, fmt, text, cnt, username),
            )
        n += 1

    if not n:
        raise ValueError("이 매장에 템플릿으로 저장할 설정이 없습니다.")

    # 템플릿 머리행(_ROOT) 도 살려 목록에 보이게 한다
    cur.execute(
        "SELECT 1 FROM SHOP_CFG_TPL WITH(NOLOCK) WHERE TPL_ID = ? AND BACKUP_KIND = '_ROOT'",
        tpl_id,
    )
    if cur.fetchone():
        cur.execute(
            "UPDATE SHOP_CFG_TPL SET TPL_NM = ?, BSN_TYPE = ?, LIVE_YN = 'Y', "
            "       MOD_USRID = ?, MOD_DT = GETDATE() "
            " WHERE TPL_ID = ? AND BACKUP_KIND = '_ROOT'",
            (tpl_nm, bsn_type, username, tpl_id),
        )
    else:
        cur.execute(
            "INSERT INTO SHOP_CFG_TPL "
            "  (TPL_ID, BACKUP_KIND, TPL_NM, BSN_TYPE, DATA_FMT, DATA_TEXT, "
            "   ROW_CNT, SORT_NO, LIVE_YN, CRET_USRID) "
            "VALUES (?, '_ROOT', ?, ?, 'json', '{}', 0, 99, 'Y', ?)",
            (tpl_id, tpl_nm, bsn_type, username),
        )

    conn.commit()
    return {"kinds": n}


def fetch_log(conn: pyodbc.Connection, accdt_id: str, limit: int = 100) -> list:
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT TOP {int(limit)}
               LOG_SEQ, BACKUP_KIND, ACT_ST, CFG_VER, POS_ID, TOOL_VER,
               USRID, MSG, REG_DT
          FROM SHOP_CFG_LOG WITH(NOLOCK)
         WHERE SHOP_ACCDT_ID = ?
         ORDER BY LOG_SEQ DESC
        """,
        accdt_id,
    )
    return rows_to_dicts(cur)
