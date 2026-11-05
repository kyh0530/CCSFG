"""
card_loan_compare_db.py  –  카드승인 입금 현황 DB 모듈 (경영관리 > 카드승인 입금 현황)  [CCSFG 2026-10-23]

PB 원본: w_card_loan_compare (ccBussiness_Etc.pbl) — 보이는 탭은 '일자별 비교 내역' 하나 (탭2~5 는 PB 에서 숨김)
  d_card_loan_day (h, s, shop, 시작, 끝) — 교차표(processing=4)
    columns = card_nm(카드사), rows = (bsn_dt 일자, shop_nm 매장명), values = sbc_sum_amt(CC: POS 카드 승인)·buyamt(여신: 카드사 입금)·cal_amt(차액)
    POS 쪽 = STT_BSN_CRG 카드 승인 + BSN_CS_TICK 외상 카드 입금 + PREPAID_CARD_ENTRY 선불카드 카드 충전 (' 합계 ' 줄 포함)
    카드사 입금 = ERP 연결 서버 SH_KRP...V_CREFIAT_CUBETECH (BIZCODE = SHOP.SHOP_ERP_IF_ID 로 매장 연결)
  PB 조건: 브랜드·매장 필수(f_msg 402·401), 기간 31일 넘으면 '조회 기간은 1개월을 초과할 수 없습니다.'
  [2026-10-23 사용자 결정] PB 그대로 개발 — 연결 서버(SH_KRP)가 지금 센터 DB 에서 초기화되지 않아(7303) 조회가 실패하면 안내 문구로 알린다.

교차표 펼치기: PB 교차표는 카드사 이름 순(오름차순, ' 합계 ' 가 맨 앞)으로 칸을 만들고 카드사마다 CC·여신·차액 3칸 → _pivot.
DB 부하 (CLAUDE.md §22): 매장 'ALL' 이면 브랜드 매장 목록 IN(seek_shops). STT_BSN_CRG 쪽은 PB 가 매장 같음 조건(:SHOP_ID)이라 그대로.
"""

import pyodbc

from pbdw import pbdw_db

DW = "d_card_loan_day"
LINK_ERR = "카드사 입금 자료(ERP 연결 서버 SH_KRP)에 접속할 수 없습니다. 전산 담당자에게 연결 서버 상태 확인을 요청해 주세요."


def is_link_error(e: Exception) -> bool:
    s = str(e)
    return "SH_KRP" in s or "7303" in s or "7399" in s or "7391" in s


def _n(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def _pivot(src: list) -> dict:
    cards = sorted({str(r.get("card_nm") if r.get("card_nm") is not None else "") for r in src})
    idx = {c: i for i, c in enumerate(cards)}
    rows = {}
    for r in src:
        dt = r.get("bsn_dt")
        dt = dt.isoformat()[:10] if hasattr(dt, "isoformat") else str(dt or "")[:10]
        key = (dt, r.get("shop_nm") or "")
        row = rows.setdefault(key, {"bsn_dt": key[0], "shop_nm": key[1]})
        i = idx[str(r.get("card_nm") if r.get("card_nm") is not None else "")]
        for col, k in (("sbc_sum_amt", "cc"), ("buyamt", "buy"), ("cal_amt", "gap")):
            row[f"c{i}_{k}"] = row.get(f"c{i}_{k}", 0) + _n(r.get(col))
    out = sorted(rows.values(), key=lambda x: (x["bsn_dt"], x["shop_nm"]))   # PB sort: bsn_dt A shop_nm A
    for row in out:
        for k, v in list(row.items()):
            if isinstance(v, float) and v == int(v):
                row[k] = int(v)
    return {"cards": [c.strip() for c in cards], "rows": out}


def fetch_day(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    src = pbdw_db.retrieve(conn, DW, args, by_name=True, seek_shops=pbdw_db.seek_shops_for(conn, DW, h_id, s_id, shop_id))
    return {"dw": DW, "args": args, **_pivot(src)}
