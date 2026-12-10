"""
stt_bsn_crg_card_db.py  -  카드사별 분석 DB 모듈 (PB 양식)  [CCSFG 2026-12-10 PB 양식으로 다시 짬]

PB 원본: w_stt_bsn_crg_card (ccBsn_stt.pbl) - 탭 5개, 라디오마다 DataWindow 를 바꿔 끼운다. 인자 (h, s, shop, 시작, 끝), 단말기승인 내역만 b_id 추가
신화푸드 회신(2026-12-10): 전체(매출) 없음, 카드사 개수·이름·금액 불일치, 빌 평균 단가·VAN 명칭·승인일수·소계·매장명 없음 등
  -> 웹이 결제 원장(BSN_CRG)을 따로 집계하던 것을 PB SQL(집계 분석 전체 카드·매출은 마감 집계 STT_BSN_CRG) 그대로로 바꿈.
집계 분석 '매출'(d_stt_bsn_crg_acq): 양식에 조건이 없고 PB 창이 WHERE 를 새로 만들어 붙인다(SetSQLSelect).
  매장 'ALL' 이면 매장으로 나누지 않는 GROUP BY 로 바꾼다 - 여기서도 같게.

DB 부하 (CLAUDE.md §22): 매장 'ALL' 은 브랜드 매장 IN(seek_shops). '전체(매출)'은 PB 처럼 브랜드 없이도 조회 - 브랜드·매장을 목록(IN)으로 바꾼다.
"""

import re

import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

# kind -> DataWindow (탭_라디오)
DW = {
    "sum_all": "d_bsn_crg_card_sum_all", "sum_bsn_all": "d_stt_bsn_crg_sum_all", "sum_acq": "d_stt_bsn_crg_acq",
    "sum_bct": "d_bsn_crg_card_sum_bct", "sum_bec": "d_bsn_crg_card_sum_bec", "sum_ppc": "d_bsn_crg_card_sum_ppc",
    "acq_all": "d_bsn_crg_card_acq_all", "acq_bsn": "d_bsn_crg_card_acq", "acq_bec": "d_bsn_crg_card_acq_bec",
    "acq_bct": "d_bsn_crg_card_acq_bct", "acq_ppc": "d_bsn_crg_card_acq_ppc",
    "dtl_all": "d_bsn_crg_card_all", "dtl_bsn": "d_bsn_crg_card", "dtl_bec": "d_bsn_crg_card_bec",
    "dtl_bct": "d_bsn_crg_card_bct", "dtl_ppc": "d_bsn_crg_card_ppc",
    "mkr_dtl": "d_bsn_apv_mkr_dtl", "mkr_month": "d_bsn_apv_mkr_month",
}
NO_BRAND_OK = {"sum_bsn_all"}   # PB: '전체가 아니면 브랜드 선택 해야함'
_GROUP_BY = re.compile(r"\bGROUP\s+BY\b", re.I)
_WHERE = re.compile(r"\bWHERE\b", re.I)


def _in(prefix: str, ids: list, args: dict, types: dict) -> str:
    """매장·브랜드 목록 -> ':sh0, :sh1 …' (인자에 값 추가)"""
    for i, v in enumerate(ids):
        args[f"{prefix}{i}"] = v
        types[f"{prefix}{i}"] = "string"
    return ", ".join(f":{prefix}{i}" for i in range(len(ids))) or "NULL"


def _fetch_acq(conn, args: dict) -> list:
    """집계 분석 '매출' - PB ue_retrieve 가 만드는 SQL 과 같은 조건"""
    dw = DW["sum_acq"]
    base = load_spec(dw)["retrieve"]
    a, t = dict(args), {"h_id": "string", "s_id": "string", "fm_dt": "datetime", "to_dt": "datetime"}
    shops = _in("sh", shop_ids_for_seek(conn, args["h_id"], args["s_id"], args["shop_id"]), a, t)
    g = _GROUP_BY.search(base)
    select = base[:_WHERE.search(base).start()]
    group = base[g.start():] if args["shop_id"] != "ALL" else (
        "GROUP BY shop.h_id, shop.s_id, sbc_van_nm, isnull(stt_bsn_crg.isu_id, ''), card_nm, isnull(card_info.sort_no, 999)")
    where = f""" WHERE shop.h_id = stt_bsn_crg.h_id AND shop.s_id = stt_bsn_crg.s_id AND shop.shop_id = stt_bsn_crg.shop_id
       AND stt_bsn_crg.sbc_st = 'SDB' AND stt_bsn_crg.h_id = :h_id AND stt_bsn_crg.s_id = :s_id
       AND stt_bsn_crg.shop_id IN ({shops}) AND stt_bsn_crg.bsn_dt BETWEEN :fm_dt AND :to_dt """
    return pbdw_db.retrieve(conn, dw, a, sql=select + where + group, arg_types=t)


def _fetch_bsn_all(conn, args: dict) -> list:
    """집계 분석 '전체(매출)' - 브랜드를 안 골랐으면 본사 브랜드·매장을 목록(IN)으로 (PB 는 본사 전체를 훑음, 결과 같음)"""
    dw = DW["sum_bsn_all"]
    sql = load_spec(dw)["retrieve"]
    a, t = dict(args), {}
    brands = brand_ids_for_seek(conn, args["h_id"], "")
    shops = [x for b in brands for x in shop_ids_for_seek(conn, args["h_id"], b, "ALL")]
    if not shops:
        return []
    s_in, sh_in = _in("br", brands, a, t), _in("sh", sorted(set(shops)), a, t)
    sql, n1 = pbdw_db._SID_CASE.subn(lambda m: f"{m.group(1)} IN ({s_in})", sql)
    sql, n2 = pbdw_db._SHOP_CASE.subn(lambda m: f"{m.group(1)} IN ({sh_in})", sql)
    if not (n1 and n2):
        raise ValueError("d_stt_bsn_crg_sum_all: 브랜드·매장 조건을 찾지 못함")
    return pbdw_db.retrieve(conn, dw, a, sql=sql + "\nOPTION (RECOMPILE)", arg_types=t)


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    dw = DW[kind]
    shop_id = shop_id or "ALL"
    args = {"h_id": h_id, "s_id": s_id or "", "b_id": b_id or "", "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    if kind == "sum_acq":
        rows = _fetch_acq(conn, args)
    elif kind == "sum_bsn_all" and not s_id and shop_id == "ALL":
        rows = _fetch_bsn_all(conn, args)
    else:
        rows = pbdw_db.retrieve(conn, dw, args, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id))
    if kind.startswith(("acq_", "dtl_")):   # 건별 내역은 줄이 많다 - 화면이 쓰는 칸만
        keep = pbdw_db.visible_columns(dw, extra={"live_yn", "bsn_crg_live_yn", "apv_flag", "shop_memo", "acq_id"})
        keep |= {c for g in load_spec(dw)["groups"] for c in g["by"]}
        rows = [{k: v for k, v in r.items() if k in keep} for r in rows]
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}
