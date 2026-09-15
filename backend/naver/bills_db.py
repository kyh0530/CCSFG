"""
naver/bills_db.py — 네이버 스마트플레이스 매출 조회 DB 함수 (조회 전용)

근거 문서: H:\\WORK\\naver\\작업\\webCC_매출조회_개발문서.md v2.7
            + webCC_변경요청_20260914.md (결제수단 한 줄 · 포인트 처리)
  - 조회는 2단 조건: bsn_dt 범위(클러스터드 PK 탐색) + B_TRN_DT 범위(잔여 필터)
  - bsn_mst 클러스터드 PK = (H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO), 비클러스터드 인덱스 없음
  - 응답 필드명은 네이버 규격 그대로 (billId, orderMenus, payments, billDiscounts ...)
  - 개인정보(BC_CARD_NB / BC_APV_NB / CS_CARD_NB)는 SELECT 자체를 금지 (§7)
  - 카드 실승인 판별은 승인번호가 아니라 BA_NO (>0 = POS 정식승인) — §8.1 회신
  - 카드 계열 미승인 건은 OTHER (2026-09-14 변경. 현금 매출과 섞이지 않게)
  - 포인트/적립금은 billDiscounts + menuDiscounts 양쪽에 적고 discountAmount 는 한 번만 셈

흐름 (총 DB 왕복 4회, 임시테이블 없음):
  ① bsn_mst 페이지 (TOP limit+1, 커서 페이징)
  ② bsn_gd + goods + goods_minor  ③ bsn_crg  ④ bsn_dst + discount
  → 파이썬에서 (h,s,shop,bsn_dt,bsn_no) 로 그룹핑해 중첩 조립
"""
from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

import pyodbc

logger = logging.getLogger(__name__)

# 자식 배치 조회 청크 (행 300개 → 최악 4×300+300 = 1,500 파라미터, pyodbc 2,100 한계 이내)
_CHILD_CHUNK = 300


# ══════════════════════════════ 공통 헬퍼 ══════════════════════════════

def _all(cur: pyodbc.Cursor) -> List[Dict[str, Any]]:
    """다건 SELECT → list[dict]. columns 를 fetch 전에 추출 (cur.description 위치 주의)."""
    cols = [c[0].lower() for c in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def _s(v) -> str:
    """None 안전 문자열 (trim)."""
    return "" if v is None else str(v).strip()


def _i(v) -> int:
    """Decimal/None → int (금액·수량)."""
    return 0 if v is None else int(round(float(v)))


def _f(v) -> float:
    """Decimal/None → float (할인율)."""
    return 0.0 if v is None else float(v)


def _iso(dt_str, offset: str = "+09:00") -> Optional[str]:
    """'YYYY-MM-DD HH:MM:SS' → 'YYYY-MM-DDTHH:MM:SS+09:00'.

    DB 값은 KST naive 라 서버 TZ 에 의존하는 astimezone() 을 쓰지 않고
    상수 오프셋을 붙인다. 빈값/1900-01-01 은 미기록으로 보고 None.
    """
    s = _s(dt_str)
    if not s or s.startswith("1900-01-01"):
        return None
    return s.replace(" ", "T") + offset


def _chunks(seq: list, size: int):
    for i in range(0, len(seq), size):
        yield seq[i : i + size]


# ══════════════════════════════ 커서 ══════════════════════════════
# 생성: hId/sId/shopId/YYYYMMDD/bsnNo (5분할, 정렬 키 순서)
# 파싱: 5분할 + 문서 §4 의 3분할(shopId/YYYYMMDD/bsnNo) 둘 다 수용

def make_cursor(row: Dict[str, Any]) -> str:
    """페이지 마지막 행 → next 커서 문자열."""
    ymd = _s(row["bsn_dt"]).replace("-", "")
    return f"{row['h_id']}/{row['s_id']}/{row['shop_id']}/{ymd}/{int(row['bsn_no'])}"


def parse_cursor(after: str, shops: List[Dict[str, str]]) -> Tuple[str, str, str, str, int]:
    """after → (h_id, s_id, shop_id, 'YYYY-MM-DD', bsn_no). 형식 오류 시 ValueError."""
    parts = [p.strip() for p in _s(after).split("/")]
    if len(parts) == 5:
        h, s, shop, ymd, no = parts
    elif len(parts) == 3:
        # 3분할이면 shops[] 에서 hId/sId 보완 — shop_id 만으로는 매장이 유일하지 않음(§8)
        shop, ymd, no = parts
        matches = [x for x in shops if x["shopId"] == shop]
        if len(matches) != 1:
            raise ValueError(
                f"after 의 shopId '{shop}' 가 shops 안에서 {len(matches)}건 매칭됩니다. 5분할 커서를 쓰세요."
            )
        h, s = matches[0]["hId"], matches[0]["sId"]
    else:
        raise ValueError("after 형식 오류 (hId/sId/shopId/YYYYMMDD/bsnNo)")
    if len(ymd) != 8 or not ymd.isdigit() or not no.isdigit():
        raise ValueError("after 의 날짜/번호 형식 오류")
    return h, s, shop, f"{ymd[:4]}-{ymd[4:6]}-{ymd[6:]}", int(no)


# ══════════════════════ 매장 필터 (인덱스 친화) ══════════════════════
# 클러스터드 PK 가 (h_id, s_id, shop_id, bsn_dt, bsn_no) 이므로
# (hId, sId) 그룹 + shop_id IN 절 → 매장마다 range seek (문서 §4 "허용" 형태)

def _shop_groups(shops: List[Dict[str, str]]) -> List[Tuple[str, str, List[str]]]:
    """정렬된 shops → [(h_id, s_id, [shop_id, ...])] 인접 그룹핑."""
    groups: List[Tuple[str, str, List[str]]] = []
    for x in shops:
        h, s, sp = x["hId"], x["sId"], x["shopId"]
        if groups and groups[-1][0] == h and groups[-1][1] == s:
            groups[-1][2].append(sp)
        else:
            groups.append((h, s, [sp]))
    return groups


def _shop_scope_sql(shops: List[Dict[str, str]]) -> Tuple[str, list]:
    parts, params = [], []
    for h, s, splist in _shop_groups(shops):
        ph = ",".join("?" * len(splist))
        parts.append(f"(bm.h_id = ? AND bm.s_id = ? AND bm.shop_id IN ({ph}))")
        params.extend([h, s, *splist])
    return "(" + " OR ".join(parts) + ")", params


def _shop_scope_sql_after(
    shops: List[Dict[str, str]], cur: Tuple[str, str, str, str, int]
) -> Tuple[Optional[str], list]:
    """커서 적용 매장 필터 — 이미 끝난 매장을 IN 절에서 제거해 스캔량을 줄인다.

    ① 커서 매장: (bsn_dt, bsn_no) 이후만  ② 정렬상 커서보다 뒤인 매장 전체
    둘 다 비면 (None, []) → 호출부에서 빈 결과 반환.
    """
    ch, cs, cshop, cdt, cno = cur
    parts, params = [], []
    if any((x["hId"], x["sId"], x["shopId"]) == (ch, cs, cshop) for x in shops):
        parts.append(
            "(bm.h_id = ? AND bm.s_id = ? AND bm.shop_id = ?"
            " AND (bm.bsn_dt > ? OR (bm.bsn_dt = ? AND bm.bsn_no > ?)))"
        )
        params.extend([ch, cs, cshop, cdt, cdt, cno])
    remain = [x for x in shops if (x["hId"], x["sId"], x["shopId"]) > (ch, cs, cshop)]
    if remain:
        sql2, p2 = _shop_scope_sql(remain)
        parts.append(sql2)
        params.extend(p2)
    if not parts:
        return None, []
    return "(" + " OR ".join(parts) + ")", params


def _bill_keys_sql(rows: List[Dict[str, Any]], a: str) -> Tuple[str, list]:
    """페이지 행 키셋 → 자식 테이블 배치 필터 (N+1 회피).

    (h,s,shop,bsn_dt) 인접 그룹 + bsn_no IN 절. bsn_dt 는 쿼리①이 뽑은
    'YYYY-MM-DD' 문자열 그대로 바인딩 (receipt_db.py 의 검증된 방식).
    """
    groups: List[Tuple[tuple, List[int]]] = []
    for r in rows:
        k = (r["h_id"], r["s_id"], r["shop_id"], r["bsn_dt"])
        if groups and groups[-1][0] == k:
            groups[-1][1].append(int(r["bsn_no"]))
        else:
            groups.append((k, [int(r["bsn_no"])]))
    parts, params = [], []
    for (h, s, sp, dt), nos in groups:
        ph = ",".join("?" * len(nos))
        parts.append(
            f"({a}.h_id = ? AND {a}.s_id = ? AND {a}.shop_id = ? AND {a}.bsn_dt = ? AND {a}.bsn_no IN ({ph}))"
        )
        params.extend([h, s, sp, dt, *nos])
    return "(" + " OR ".join(parts) + ")", params


# ══════════════════════════════ SQL (조회 전용) ══════════════════════════════
# ⚠ BC_CARD_NB / BC_APV_NB / CS_CARD_NB 는 어떤 쿼리에도 넣지 않는다 (§7).
# ⚠ live_yn 은 NOT NULL — ISNULL 없이 = 'Y' 비교.

# ① 매출 마스터 페이지. ORDER BY = 클러스터드 PK 순서 → Sort 없음.
#    b_trn_dt 는 NULL 관용 — CC 서버 채움 보증이 없어, 누락보다 중복(네이버 덮어쓰기)이 안전.
SQL_BILLS = """
SELECT TOP (?)
       bm.h_id, bm.s_id, bm.shop_id,
       CONVERT(VARCHAR(10), bm.bsn_dt, 23)       AS bsn_dt,
       bm.bsn_no,
       ISNULL(bm.b_rtn_st, '')                   AS b_rtn_st,
       ISNULL(bm.b_odr_st, '')                   AS b_odr_st,
       CONVERT(VARCHAR(19), bm.b_crg_dt, 120)    AS b_crg_dt,
       CONVERT(VARCHAR(19), bm.b_odr_dt, 120)    AS b_odr_dt,
       CONVERT(VARCHAR(10), bm.b_rtn_bsn_dt, 23) AS b_rtn_bsn_dt,
       ISNULL(bm.b_rtn_bsn_no, 0)                AS b_rtn_bsn_no,
       ISNULL(bm.b_rtn_amt,    0)                AS b_rtn_amt,
       ISNULL(bm.b_gd_dst_amt, 0)                AS b_gd_dst_amt,
       ISNULL(bm.b_dst_amt,    0)                AS b_dst_amt,
       ISNULL(bm.b_real_amt,   0)                AS b_real_amt
  FROM bsn_mst bm WITH(NOLOCK)
 WHERE {scope}
   AND bm.bsn_dt >= ? AND bm.bsn_dt < ?
   AND ( bm.b_trn_dt IS NULL
         OR (bm.b_trn_dt >= ? AND bm.b_trn_dt < ?) )
   AND bm.live_yn = 'Y'
 ORDER BY bm.h_id, bm.s_id, bm.shop_id, bm.bsn_dt, bm.bsn_no
"""

# ② 메뉴/옵션. goods 는 LEFT JOIN — inner 로 하면 마스터 삭제된 과거 매출의
#    메뉴가 통째로 사라진다(매출 누락 금지). 상품명은 스냅샷(bg_new_gd_nm) 우선.
SQL_GOODS = """
SELECT bg.h_id, bg.s_id, bg.shop_id,
       CONVERT(VARCHAR(10), bg.bsn_dt, 23)  AS bsn_dt,
       bg.bsn_no,
       bg.bg_no,
       ISNULL(bg.bg_upp_bg_no, 0)           AS bg_upp_bg_no,
       ISNULL(bg.gd_id, '')                 AS gd_id,
       CASE WHEN LEN(ISNULL(bg.bg_new_gd_nm, '')) < 1
            THEN ISNULL(g.gd_nm, '')
            ELSE bg.bg_new_gd_nm END        AS gd_nm,
       ISNULL(g.gdmr_id, '')                AS gdmr_id,
       ISNULL(gm.gdmr_nm, '')               AS gdmr_nm,
       ISNULL(bg.bg_qty, 0)                 AS bg_qty,
       ISNULL(bg.bg_uc, 0)                  AS bg_uc,
       ISNULL(g.gd_uc, 0)                   AS gd_uc,
       ISNULL(bg.bg_gd_dst_amt, 0)          AS bg_gd_dst_amt,
       ISNULL(bg.bg_dst_amt, 0)             AS bg_dst_amt,
       ISNULL(bg.bg_real_amt, 0)            AS bg_real_amt
  FROM bsn_gd bg WITH(NOLOCK)
  LEFT JOIN shop sh WITH(NOLOCK)
         ON sh.h_id = bg.h_id AND sh.s_id = bg.s_id AND sh.shop_id = bg.shop_id
  LEFT JOIN goods g WITH(NOLOCK)
         ON g.h_id = bg.h_id AND g.s_id = bg.s_id AND g.gd_id = bg.gd_id
        AND g.shop_id = CASE WHEN ISNULL(sh.dn_goods, 'S') = 'S' THEN bg.shop_id ELSE 'ALL' END
  LEFT JOIN goods_minor gm WITH(NOLOCK)
         ON gm.h_id = g.h_id AND gm.s_id = g.s_id AND gm.shop_id = g.shop_id AND gm.gdmr_id = g.gdmr_id
 WHERE {keys}
   AND bg.live_yn = 'Y'
   AND ISNULL(bg.bg_odr_st, '') <> 'D'
 ORDER BY bg.h_id, bg.s_id, bg.shop_id, bg.bsn_dt, bg.bsn_no, bg.bg_no
"""

# ③ 결제. bc_amt <> 0 필터를 걸지 않는다 — 0원 결제도 보낸다(§6①).
#    승인 판별용 BA_NO 만 가져오고 승인번호·카드번호는 가져오지 않는다.
SQL_CRG = """
SELECT bc.h_id, bc.s_id, bc.shop_id,
       CONVERT(VARCHAR(10), bc.bsn_dt, 23)  AS bsn_dt,
       bc.bsn_no,
       bc.bc_no,
       ISNULL(bc.bc_st, '')                 AS bc_st,
       ISNULL(bc.bc_kd_st, '')              AS bc_kd_st,
       ISNULL(bc.bc_crg_pt, '')             AS bc_crg_pt,
       ISNULL(bc.ba_no, 0)                  AS ba_no,
       ISNULL(bc.acq_id, '')                AS acq_id,
       ISNULL(bc.bc_otd_id, '')             AS bc_otd_id,
       ISNULL(bc.bc_amt, 0)                 AS bc_amt,
       CONVERT(VARCHAR(19), bc.bc_dt, 120)      AS bc_dt,
       CONVERT(VARCHAR(19), bc.bc_apv_dt, 120)  AS bc_apv_dt,
       bc.live_yn                           AS live_yn
  FROM bsn_crg bc WITH(NOLOCK)
 WHERE {keys}
 ORDER BY bc.h_id, bc.s_id, bc.shop_id, bc.bsn_dt, bc.bsn_no, bc.bc_no
"""

# ④ 할인. 유형(쿠폰/정액/정률)은 discount 마스터 조인으로 판별.
#    discount_coupon 은 조인하지 않는다 — 역링크에 bsn_dt 가 없어 매칭 불가.
SQL_DST = """
SELECT bd.h_id, bd.s_id, bd.shop_id,
       CONVERT(VARCHAR(10), bd.bsn_dt, 23)  AS bsn_dt,
       bd.bsn_no,
       bd.bd_no,
       ISNULL(bd.bg_no, 0)                  AS bg_no,
       ISNULL(bd.dst_id, '')                AS dst_id,
       ISNULL(bd.bd_amt, 0)                 AS bd_amt,
       ISNULL(bd.bd_per, 0)                 AS bd_per,
       ISNULL(d.dst_nm, '')                 AS dst_nm,
       ISNULL(d.dst_st, '')                 AS dst_st,
       ISNULL(d.dst_otd_st, '')             AS dst_otd_st,
       ISNULL(d.dstmr_id, '')               AS dstmr_id
  FROM bsn_dst bd WITH(NOLOCK)
  LEFT JOIN shop sh WITH(NOLOCK)
         ON sh.h_id = bd.h_id AND sh.s_id = bd.s_id AND sh.shop_id = bd.shop_id
  LEFT JOIN discount d WITH(NOLOCK)
         ON d.h_id = bd.h_id AND d.s_id = bd.s_id AND d.dst_id = bd.dst_id
        AND d.shop_id = CASE WHEN ISNULL(sh.dn_discount, 'S') = 'S' THEN bd.shop_id ELSE 'ALL' END
 WHERE {keys}
   AND bd.live_yn = 'Y'
   AND ISNULL(bd.bd_amt, 0) <> 0
 ORDER BY bd.h_id, bd.s_id, bd.shop_id, bd.bsn_dt, bd.bsn_no, bd.bd_no
"""


# ══════════════════════ 네이버 열거값 매핑 ══════════════════════

_ORDER_TYPE = {"H": "FNB_DINE_IN", "P": "FNB_TAKEOUT", "D": "FNB_DELIVERY"}

# bsn_crg 유효행: (live_yn + bc_crg_pt) 2문자 연접 — stt_bsn_crg_db.py 의
# ('YLY','YCY','RCY') 에서 bsn_mst.live_yn='Y'(쿼리①에서 보장) 를 뺀 형태
_VALID_CRG = ("YL", "YC", "RC")

# 포인트(M)·적립금(T) 은 결제가 아니라 할인으로 보낸다 (§6②)
_POINT_LIKE = ("M", "T")


def _payment_method(bc_st: str, ba_no: int, bc_kd_st: str, acq_id: str, bc_otd_id: str) -> Optional[str]:
    """paymentMethodType 판정 (문서 v2.7 §6③ — 실제 승인 통신 여부 기준).

    핵심: BA_NO > 0 = POS 정식승인 / NULL·0 = 단말기 임의결제·가승인.
    승인 통신이 없었으면 CARD 로 보내지 않는다 (네이버 어뷰징 차단 규칙).
    미지의 코드는 None — 네이버가 미상으로 처리(§5 nullable).

    2026-09-14 변경 — 카드 계열 미승인 건은 `CASH` 가 아니라 **`OTHER`**.
      단말기 임의결제가 사업주 매출 통계에서 실제 현금 매출과 섞이지 않게 하려는 것.
      현금·수표(C/B)와 POS 자체 상품권은 **그대로 CASH** — 바뀐 것은 카드 한 줄뿐이다.
    """
    apv = ba_no > 0
    if bc_st == "D":                          # 신용카드
        # BC_KD_ST='X' 는 카드 집계 제외 행이라 실승인으로 보지 않는다
        return "CARD" if (apv and bc_kd_st != "X") else "OTHER"
    if bc_kd_st == "X":                       # 카드 외 계열의 집계 제외 행
        return "CASH"
    if bc_st == "P":                          # 간편결제
        if not apv:
            return "CASH"                     # 임의등록
        if acq_id == "KK":
            return "DIGITAL_WALLET"           # 카카오페이
        if bc_otd_id == "PAYPRO":
            return "CARD"                     # 일반카드 취급 (PB 관례)
        return "DIGITAL_WALLET"
    if bc_st in ("C", "B"):                   # 현금·수표
        return "CASH"
    if bc_st in ("G", "V", "E"):              # 상품권·쿠폰·식권
        return "GIFT_VOUCHER" if apv else "CASH"   # POS 자체 발행은 CASH (§6③)
    if bc_st in ("S", "L", "Y"):              # 선불카드·한국선불·T-Money
        return "CARD" if apv else "CASH"
    if bc_st == "O":                          # 온라인(배달앱 등)
        return "CARD" if apv else "OTHER"
    if bc_st == "R":                          # 미수(외상)
        return "OTHER"
    logger.info("[naver] 미지의 결제수단 코드 bc_st=%s → paymentMethodType=None", bc_st)
    return None


def _discount_entry(r: Dict[str, Any]) -> Dict[str, Any]:
    """bsn_dst 행 → 네이버 Discount 항목.

    COUPON 은 couponName 필수(§5) — 이름이 비면 PRICE 로 강등한다.
    (열거값 위반 시 네이버 400 → 재전송 금지 → 매출 유실)
    """
    dst_nm = _s(r["dst_nm"])
    is_coupon = r["dst_otd_st"] == "C" and r["dstmr_id"] == "_DCPN" and bool(dst_nm)
    pct = _f(r["bd_per"])
    return {
        "discountType": "COUPON" if is_coupon else "PRICE",
        "discountAmount": abs(_i(r["bd_amt"])),
        "discountPercentage": pct if (r["dst_st"] in ("R", "X") and pct > 0) else None,
        "couponId": _s(r["dst_id"]) if is_coupon else None,
        "couponName": dst_nm if is_coupon else None,
    }


def _price_discount(amount: int, base: int = 0) -> Dict[str, Any]:
    """금액 할인(PRICE) 한 건. 포인트·적립금 전환분에 쓴다.

    base(상품 총액)를 주면 할인율도 채운다 — §6②(a) 의 `discountPercentage` 20.0
    (10,000원 상품에 포인트 2,000원). 메뉴쪽 분배분에는 문서 표대로 넣지 않는다.
    """
    return {
        "discountType": "PRICE",
        "discountAmount": amount,
        "discountPercentage": round(amount * 100 / base, 1) if base > 0 else None,
        "couponId": None,
        "couponName": None,
    }


def _distribute(total: int, basis: List[int]) -> List[int]:
    """전체 할인을 메뉴에 나눈다 (문서 §6② 배분 규칙).

    - 비율: 메뉴 **결제대상 금액** 비율
    - 소수점: **원단위 절삭(버림)**
    - 잔액: **최고가 메뉴에 흡수**. 같은 값이면 배열 **마지막 항목**

    예) A 4,000 · B 6,000 · C 11,000 (합 21,000) / 포인트 2,100 → 400 / 600 / 1,100
    """
    n = len(basis)
    if n == 0 or total <= 0:
        return [0] * n
    safe = [b if b > 0 else 0 for b in basis]
    s = sum(safe)
    if s <= 0:
        # 기준 금액이 모두 0(전액 할인된 매출 등) — 나눌 근거가 없으니 마지막 항목이 전액 흡수
        return [0] * (n - 1) + [total]
    out = [total * b // s for b in safe]                      # 절삭
    rest = total - sum(out)
    if rest:
        # 최고가 메뉴. 동률이면 인덱스가 큰 쪽(배열 마지막)이 이긴다
        out[max(range(n), key=lambda i: (safe[i], i))] += rest
    return out


# ══════════════════════════════ 조립 ══════════════════════════════

def _bill_id(bsn_dt: str, bsn_no) -> str:
    """billId = YYYYMMDD-bsnNo. 접두 없음(cubenp 가 붙임), 제로패딩 없음."""
    return f"{_s(bsn_dt).replace('-', '')}-{int(bsn_no)}"


def _build_menu(r: Dict[str, Any]) -> Dict[str, Any]:
    gd_uc = _i(r["gd_uc"])
    return {
        "menuId": _s(r["gd_id"]),
        "menuName": _s(r["gd_nm"]) or "미등록 상품",
        "menuCategoryId": _s(r["gdmr_id"]) or None,
        "menuCategoryName": _s(r["gdmr_nm"]) or None,
        "count": _i(r["bg_qty"]),
        "price": _i(r["bg_uc"]),                                 # 문서의 BG_PRC 는 미존재 → BG_UC
        "normalPrice": gd_uc if gd_uc > 0 else None,             # 마스터 정가
        "paidAmount": _i(r["bg_real_amt"]) - _i(r["bg_dst_amt"]),  # Σ메뉴 == bill.paidAmount 성립
        "refundAmount": None,
        "menuOptions": [],
        "menuDiscounts": [],
    }


def _build_option(r: Dict[str, Any]) -> Dict[str, Any]:
    gd_uc = _i(r["gd_uc"])
    return {
        "menuOptionId": _s(r["gd_id"]),
        "menuOptionName": _s(r["gd_nm"]) or "미등록 상품",
        "count": _i(r["bg_qty"]),
        "price": _i(r["bg_uc"]),
        "normalPrice": gd_uc if gd_uc > 0 else None,
        "totalPrice": _i(r["bg_real_amt"]),
    }


def _build_bill(
    bm: Dict[str, Any],
    gd_rows: List[Dict[str, Any]],
    crg_rows: List[Dict[str, Any]],
    dst_rows: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """bsn_mst 1행 + 자식 행들 → 네이버 bill 1건."""
    bill_id = _bill_id(bm["bsn_dt"], bm["bsn_no"])
    is_refund = _s(bm["b_rtn_st"]) == "C"

    # billDateTime: 결제시각 → 주문시각 → 영업일 00:00 순 폴백. businessDate 는 bsn_dt 그대로(§5).
    bill_dt = _iso(bm["b_crg_dt"]) or _iso(bm["b_odr_dt"]) or f"{bm['bsn_dt']}T00:00:00+09:00"

    original_bill_id = None
    if is_refund:
        rtn_dt, rtn_no = _s(bm["b_rtn_bsn_dt"]), _i(bm["b_rtn_bsn_no"])
        if rtn_dt and not rtn_dt.startswith("1900-01-01") and rtn_no > 0:
            original_bill_id = _bill_id(rtn_dt, rtn_no)

    odr_st = _s(bm["b_odr_st"])
    if odr_st not in _ORDER_TYPE:
        logger.warning("[naver] 미지의 주문형태 b_odr_st=%s billId=%s → DINE_IN 처리", odr_st, bill_id)

    # bsn_gd 라인 합(옵션 포함) — 아래 정합 검증용. 전표 금액과 맞아야 한다
    line_total = sum(_i(r["bg_real_amt"]) - _i(r["bg_dst_amt"]) for r in gd_rows)

    # ── 메뉴/옵션 중첩 (bg_upp_bg_no: long, 0 = 상위 메뉴) ──
    menus: Dict[int, Dict[str, Any]] = {}      # bg_no → 메뉴 dict
    owner: Dict[int, int] = {}                 # bg_no → 소속 상위 메뉴의 bg_no (할인 배치용)
    option_rows = []
    for r in gd_rows:
        if _i(r["bg_upp_bg_no"]) == 0:
            no = int(r["bg_no"])
            menus[no] = _build_menu(r)
            owner[no] = no
        else:
            option_rows.append(r)
    for r in option_rows:
        upp, no = _i(r["bg_upp_bg_no"]), int(r["bg_no"])
        if upp in menus:
            menus[upp]["menuOptions"].append(_build_option(r))
            owner[no] = upp
        else:
            # 고아 옵션(상위가 취소 등으로 없음) — 버리면 매출 누락이라 메뉴로 승격
            logger.warning("[naver] 고아 옵션 승격 billId=%s bg_no=%s upp=%s", bill_id, no, upp)
            menus[no] = _build_menu(r)
            owner[no] = no

    # ── 할인 배치: bg_no>0 → 그 메뉴의 menuDiscounts / 0 → billDiscounts ──
    bill_discounts: List[Dict[str, Any]] = []
    for r in dst_rows:
        entry = _discount_entry(r)
        bg_no = _i(r["bg_no"])
        if bg_no > 0:
            top = owner.get(bg_no)
            if top is not None:
                menus[top]["menuDiscounts"].append(entry)
            else:
                # 할인 대상 메뉴가 결과에 없음(취소 라인 등) — 버리지 않고 주문 할인으로
                logger.warning("[naver] 메뉴할인 대상 없음 billId=%s bg_no=%s → billDiscounts", bill_id, bg_no)
                bill_discounts.append(entry)
        else:
            bill_discounts.append(entry)

    # ── 결제: 유효행만. 포인트/적립금은 payments 가 아니라 할인으로 (§6②) ──
    payments: List[Dict[str, Any]] = []
    point_parts: List[int] = []   # 포인트 건별 금액 — 상품총액을 안 뒤 아래에서 billDiscounts 에 적는다
    point_bc_no = 0               # 전액 포인트 사용 시 0원 payments 의 paymentId 용
    point_dt: Optional[str] = None
    for r in crg_rows:
        if (_s(r["live_yn"]) + _s(r["bc_crg_pt"])) not in _VALID_CRG:
            continue
        bc_st, bc_amt = _s(r["bc_st"]), _i(r["bc_amt"])
        if bc_st in _POINT_LIKE:
            if point_bc_no == 0:
                point_bc_no = int(r["bc_no"])
                point_dt = _iso(r["bc_dt"]) or _iso(r["bc_apv_dt"])
            if bc_amt != 0:
                point_parts.append(abs(bc_amt))
            continue
        payments.append({
            "paymentId": f"{bill_id}-{int(r['bc_no'])}",   # 접두 없음(§5)
            "originalPaymentId": None,                     # 원본 역참조 컬럼 없음 → nullable
            "status": "REFUNDED" if is_refund else "PAID",
            "paymentDateTime": _iso(r["bc_dt"]) or _iso(r["bc_apv_dt"]) or bill_dt,
            "paidAmount": bc_amt,                          # 0원 결제도 포함(§6①)
            "refundAmount": abs(bc_amt) if is_refund else None,
            "paymentMethodType": _payment_method(
                bc_st, _i(r["ba_no"]), _s(r["bc_kd_st"]), _s(r["acq_id"]), _s(r["bc_otd_id"])
            ),
        })

    ordered_menus = [menus[k] for k in sorted(menus.keys())]
    point_amt = sum(point_parts)

    # 상품 총액 — 검산식 좌변이자 포인트 할인율의 분모
    product_total = (sum(m["price"] * m["count"] for m in ordered_menus)
                     + sum(o["totalPrice"] for m in ordered_menus for o in m["menuOptions"]))

    # B_REAL_AMT 에는 주문할인이 차감돼 있지 않고, 포인트는 POS 가 결제로 잡아 둔 금액이라 함께 뺀다.
    #   paidAmount     = Σ(price × count) − discountAmount
    #   discountAmount = 서로 다른 할인의 합 (양쪽에 적은 포인트는 한 번만)
    paid_amount = _i(bm["b_real_amt"]) - _i(bm["b_dst_amt"]) - point_amt
    discount_amount = _i(bm["b_gd_dst_amt"]) + _i(bm["b_dst_amt"]) + point_amt

    # ── 포인트를 billDiscounts 와 menuDiscounts 양쪽에 적는다 (§6② — 셈은 한 번) ──
    if point_amt > 0:
        for part in point_parts:
            bill_discounts.append(_price_discount(part, product_total))
        if ordered_menus:
            # 메뉴 결제대상 금액 비율로 분배. 절삭 잔액은 최고가(동률이면 마지막)가 흡수
            basis = [m["paidAmount"] for m in ordered_menus]
            for menu, share in zip(ordered_menus, _distribute(point_amt, basis)):
                if share <= 0:
                    continue
                menu["menuDiscounts"].append(_price_discount(share))
                menu["paidAmount"] -= share
        else:
            logger.warning("[naver] 포인트 사용분을 나눌 메뉴가 없음 billId=%s 포인트=%s",
                           bill_id, point_amt)

    # ── 결제액이 0원이어도 payments 를 비우지 않는다 (§6① / §6②(b) 전액 포인트 사용) ──
    if not payments:
        payments.append({
            "paymentId": f"{bill_id}-{point_bc_no}",
            "originalPaymentId": None,
            "status": "REFUNDED" if is_refund else "PAID",
            "paymentDateTime": point_dt or bill_dt,
            "paidAmount": 0,
            "refundAmount": 0 if is_refund else None,
            "paymentMethodType": "OTHER",
        })

    # 금액 정합 검증 로그 — 응답은 그대로 내고 어긋난 건만 남긴다 (§6② 「맞아야 하는 식」)
    if not is_refund:
        crg_sum = sum(p["paidAmount"] for p in payments)
        if crg_sum != paid_amount:
            logger.warning("[naver] 결제 합 불일치 billId=%s paidAmount=%s Σpayments=%s",
                           bill_id, paid_amount, crg_sum)
        if ordered_menus and product_total - discount_amount != paid_amount:
            logger.warning(
                "[naver] 검산식 불일치 billId=%s 상품총액=%s − 할인=%s ≠ paidAmount=%s",
                bill_id, product_total, discount_amount, paid_amount)
        if gd_rows and line_total != paid_amount + point_amt:
            logger.warning("[naver] 라인 합 불일치 billId=%s 전표=%s Σbsn_gd=%s",
                           bill_id, paid_amount + point_amt, line_total)

    return {
        "shopId": _s(bm["shop_id"]),
        "billId": bill_id,
        "originalBillId": original_bill_id,
        "type": "REFUND" if is_refund else "PURCHASE",
        "orderType": _ORDER_TYPE.get(odr_st, "FNB_DINE_IN"),
        "billDateTime": bill_dt,
        "initOrderDateTime": _iso(bm["b_odr_dt"]),
        "businessDate": _s(bm["bsn_dt"]),                  # bsn_dt 그대로 — billDateTime 에서 자르지 않음
        "discountAmount": discount_amount,
        "paidAmount": paid_amount,
        "refundAmount": _i(bm["b_rtn_amt"]) if is_refund else None,
        "billDiscounts": bill_discounts,
        "orderMenus": ordered_menus,
        "payments": payments,
    }


# ══════════════════════════════ 메인 조회 ══════════════════════════════

def _fetch_children(conn: pyodbc.Connection, sql_tpl: str, alias: str,
                    rows: List[Dict[str, Any]]) -> Dict[tuple, List[Dict[str, Any]]]:
    """자식 테이블 배치 조회 → (h,s,shop,bsn_dt,bsn_no) 키로 그룹핑."""
    grouped: Dict[tuple, List[Dict[str, Any]]] = defaultdict(list)
    for chunk in _chunks(rows, _CHILD_CHUNK):
        keys_sql, params = _bill_keys_sql(chunk, alias)
        cur = conn.cursor()
        cur.execute(sql_tpl.format(keys=keys_sql), params)
        for r in _all(cur):
            grouped[(r["h_id"], r["s_id"], r["shop_id"], r["bsn_dt"], int(r["bsn_no"]))].append(r)
    return grouped


def fetch_bills(
    conn: pyodbc.Connection,
    shops: List[Dict[str, str]],
    bsn_fm: str,            # 'YYYY-MM-DD' (businessDateFrom)
    bsn_to_excl: str,       # 'YYYY-MM-DD' (businessDateTo + 1일, 반개구간)
    trn_fm: str,            # 'YYYY-MM-DD HH:MM:SS' (from)
    trn_to_excl: str,       # 'YYYY-MM-DD HH:MM:SS' (to, 반개구간 상한)
    after: Optional[Tuple[str, str, str, str, int]],
    limit: int,
) -> Dict[str, Any]:
    """네이버 매출 조회 본체. shops 는 (hId,sId,shopId) 정렬·중복제거 완료 상태로 받는다."""
    # ① 매출 마스터 페이지
    if after:
        scope_sql, scope_params = _shop_scope_sql_after(shops, after)
        if scope_sql is None:
            return {"items": [], "next": None}   # 커서 이후 매장 없음 → 구간 끝
    else:
        scope_sql, scope_params = _shop_scope_sql(shops)

    cur = conn.cursor()
    cur.execute(
        SQL_BILLS.format(scope=scope_sql),
        [limit + 1, *scope_params, bsn_fm, bsn_to_excl, trn_fm, trn_to_excl],
    )
    rows = _all(cur)

    has_more = len(rows) > limit
    rows = rows[:limit]
    if not rows:
        return {"items": [], "next": None}

    # ②③④ 자식 배치 조회 (각 1회, 청크 초과 시 자동 분할)
    gd_map = _fetch_children(conn, SQL_GOODS, "bg", rows)
    crg_map = _fetch_children(conn, SQL_CRG, "bc", rows)
    dst_map = _fetch_children(conn, SQL_DST, "bd", rows)

    items = []
    for bm in rows:
        k = (bm["h_id"], bm["s_id"], bm["shop_id"], bm["bsn_dt"], int(bm["bsn_no"]))
        items.append(_build_bill(bm, gd_map.get(k, []), crg_map.get(k, []), dst_map.get(k, [])))

    return {"items": items, "next": make_cursor(rows[-1]) if has_more else None}


# ══════════════ import 시점 자체 검사 — 개인정보·쓰기 혼입 방지 ══════════════
# 누군가 나중에 금지 컬럼이나 DML 을 추가하면 서버 기동이 실패해 즉시 발견된다.
# (문서 §7 / 저장소 CLAUDE.md 0번 원칙)

_FORBIDDEN_TOKENS = (
    "bc_card_nb", "bc_apv_nb", "cs_card_nb", "card_nb", "apv_nb",
    "cs_mst_tel", "cs_nm", "customer",
)
_WRITE_KEYWORDS = (
    "insert ", "update ", "delete ", "merge ", "truncate ",
    "drop ", "alter ", "exec ", "select *",
)


def _assert_sql_safe(name: str, sql: str) -> None:
    low = sql.lower()
    for t in _FORBIDDEN_TOKENS:
        if t in low:
            raise RuntimeError(f"[naver] {name}: 개인정보 컬럼 '{t}' 포함 금지 (개발문서 §7)")
    for k in _WRITE_KEYWORDS:
        if k in low:
            raise RuntimeError(f"[naver] {name}: 조회 전용 위반 '{k.strip()}'")


for _n, _q in (("SQL_BILLS", SQL_BILLS), ("SQL_GOODS", SQL_GOODS),
               ("SQL_CRG", SQL_CRG), ("SQL_DST", SQL_DST)):
    _assert_sql_safe(_n, _q)
