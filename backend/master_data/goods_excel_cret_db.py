"""
상품 엑셀 등록 - DB 함수
엑셀 데이터 일괄 INSERT/UPDATE (SQL Server)
h_id: 세션, s_id: 툴바, shop_id: 엑셀 행별 (ALL=본사상품)
"""
import pyodbc
from decimal import Decimal


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


# 엑셀 저장 허용 컬럼 (PK 제외)
ALLOWED = {
    "GD_NM", "GD_PRT_NM", "GDMR_ID", "GDSPT_ID",
    "GD_UC_ST", "GD_UC", "GD_PKG_UC", "GD_DLR_UC", "GD_CS_UC",
    "GD_TAX_ST", "GD_TAX_PER", "UNIT_ID",
    "GD_DP_YN", "GD_DP_SPC_YN", "GD_ST",
    "GD_CUT_YN", "GD_EA_CUT_YN", "GD_NM_MOD_YN",
    "GD_QTY_MOD_YN", "GD_UC_MOD_YN", "GD_UC_INPUT_YN",
    "GD_DST_YN", "GD_OPT_ST", "GD_OPT_YN",
    "GD_PGR_YN", "GD_COOK_YN",
    "STK_ST", "GD_BARCODE", "GD_KR_NM",
    "GD_ENG_NM", "GD_CHN_NM", "GD_JPN_NM", "GD_IF_NM",
    "GD_ORIGIN_NM", "GD_REF_ID",
    "IF_ID", "MEMO", "SORT_NO", "LIVE_YN",
    "GD_ENV_CRG_ST", "GD_ENV_CRG_DVAL",
    "GD_SVC_CRG_ST", "GD_SVC_CRG_DVAL",
    "GD_PNT_YN", "GD_PNT", "GD_PNT_CRG_YN",
    "GD_EVT_PRT_YN", "GD_KDS_YN",
    "GD_PRS_YN", "GD_PRS_UC",
    "GD_SCALE_YN", "GD_SPL_ST", "TRD_ID",
    "GD_BSN_YN",
}


def fetch_existing_gd_ids_grouped(conn: pyodbc.Connection, h_id: str, s_id: str) -> dict:
    """기존 상품 ID 목록 조회 (shop_id별 그룹)
    반환: { "ALL": ["C00001", ...], "001": [...], ... }"""
    cur = conn.cursor()
    cur.execute(
        "SELECT SHOP_ID, GD_ID FROM goods WITH(NOLOCK) "
        "WHERE H_ID = ? AND S_ID = ?",
        h_id, s_id,
    )
    result = {}
    for row in cur.fetchall():
        result.setdefault(row[0], []).append(row[1])
    return result


def fetch_valid_gdmr_ids_grouped(conn: pyodbc.Connection, h_id: str, s_id: str) -> dict:
    """유효한 소분류 ID 목록 (shop_id별 그룹)
    반환: { "ALL": {"MR01", ...}, "001": {...}, ... }"""
    cur = conn.cursor()
    cur.execute(
        "SELECT SHOP_ID, GDMR_ID FROM goods_minor WITH(NOLOCK) "
        "WHERE H_ID = ? AND S_ID = ? AND ISNULL(LIVE_YN, 'Y') = 'Y'",
        h_id, s_id,
    )
    result = {}
    for row in cur.fetchall():
        result.setdefault(row[0], set()).add(row[1])
    return result


def validate_s_id(conn: pyodbc.Connection, h_id: str, s_id: str) -> bool:
    """브랜드 ID 유효성 검증"""
    cur = conn.cursor()
    cur.execute(
        "SELECT TOP 1 1 FROM SUBSIDIARY WITH(NOLOCK) WHERE H_ID = ? AND S_ID = ?",
        h_id, s_id,
    )
    return cur.fetchone() is not None


def validate_shop_ids(conn: pyodbc.Connection, h_id: str, s_id: str, shop_ids: set) -> set:
    """매장 ID 유효성 검증 — 존재하지 않는 shop_id set 반환 (ALL은 항상 유효)"""
    check_ids = {s for s in shop_ids if s != 'ALL'}
    if not check_ids:
        return set()
    invalid = set()
    cur = conn.cursor()
    for sid in check_ids:
        cur.execute(
            "SELECT TOP 1 1 FROM shop WITH(NOLOCK) "
            "WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?",
            h_id, s_id, sid,
        )
        if cur.fetchone() is None:
            invalid.add(sid)
    return invalid


def _next_gd_id_num(conn: pyodbc.Connection, h_id: str, s_id: str) -> int:
    """다음 GD_ID 채번 기준값 (C00001~C99999)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(gd_id), 'C00000')
        FROM goods WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND LEFT(gd_id, 1) = 'C'
          AND LEN(gd_id) = 6
          AND SUBSTRING(gd_id, 2, 5) > '0'
          AND SUBSTRING(gd_id, 2, 5) <= '99999'
    """, h_id, s_id)
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'C00000'
    return int(max_id[1:]) + 1


def _apply_defaults(row: dict) -> dict:
    """신규 등록 시 기본값 적용 (상품등록 doNew 기준)"""
    defaults = {
        "LIVE_YN": "Y", "SORT_NO": 0,
        "GD_UC": 0, "GD_PKG_UC": 0, "GD_DLR_UC": 0, "GD_CS_UC": 0, "GD_PRS_UC": 0,
        "GD_UC_ST": "N", "GD_TAX_ST": "V", "GD_TAX_PER": 10, "UNIT_ID": "EA", "STK_ST": "N",
        "GD_DP_YN": "Y", "GD_DP_SPC_YN": "N", "GD_CUT_YN": "N", "GD_EA_CUT_YN": "N",
        "GD_NM_MOD_YN": "N", "GD_QTY_MOD_YN": "N", "GD_UC_MOD_YN": "N", "GD_UC_INPUT_YN": "N",
        "GD_DST_YN": "Y", "GD_ST": "N", "GD_SPL_ST": "N",
        "GD_OPT_ST": "N", "GD_OPT_YN": "N", "GD_PGR_YN": "N",
        "GD_PNT_YN": "N", "GD_PNT": 0, "GD_PNT_CRG_YN": "Y",
        "GD_SCALE_YN": "N", "GD_PRS_YN": "N", "GD_KDS_YN": "N",
        "GD_TEXT_BOLD_YN": "Y", "GD_TEXT_SIZE": 0,
        "GD_EVT_PRT_YN": "N",
        "GD_ENV_CRG_ST": "N", "GD_ENV_CRG_DVAL": 0,
        "GD_SVC_CRG_ST": "N", "GD_SVC_CRG_DVAL": 0,
        "GD_BSN_YN": "Y",
    }
    merged = dict(defaults)
    for k, v in row.items():
        if v is not None and v != "":
            merged[k] = v
    return merged


def bulk_save_goods(conn: pyodbc.Connection, h_id: str, s_id: str,
                    rows: list, username: str) -> dict:
    """상품 일괄 저장 (신규 INSERT / 기존 UPDATE)
    각 행의 SHOP_ID별 처리, ALL=본사상품"""
    cur = conn.cursor()

    # 행에서 사용된 shop_id 수집
    row_shop_ids = set()
    for row in rows:
        shop_id = str(row.get("SHOP_ID", "")).strip()
        if shop_id:
            row_shop_ids.add(shop_id)

    # shop_id 유효성 검증 (ALL 제외)
    invalid_shops = validate_shop_ids(conn, h_id, s_id, row_shop_ids)

    # 기존 상품 조회 (shop_id, gd_id) set
    existing_map = fetch_existing_gd_ids_grouped(conn, h_id, s_id)
    existing = set()
    for sid, ids in existing_map.items():
        for gd_id in ids:
            existing.add((sid, gd_id))

    # 소분류 유효성 (shop_id별)
    valid_gdmr = fetch_valid_gdmr_ids_grouped(conn, h_id, s_id)

    next_id = _next_gd_id_num(conn, h_id, s_id)

    inserted = 0
    updated = 0
    errors = []

    for idx, row in enumerate(rows, 1):
        shop_id = str(row.get("SHOP_ID", "")).strip()
        gd_id = str(row.get("GD_ID", "")).strip()
        gd_nm = str(row.get("GD_NM", "")).strip()
        gdmr_id = str(row.get("GDMR_ID", "")).strip()

        # 매장코드 필수
        if not shop_id:
            errors.append(f"{idx}행 [{gd_nm}]: 매장코드 필수 (ALL 또는 실매장코드)")
            continue
        # 매장코드 검증
        if shop_id in invalid_shops:
            errors.append(f"{idx}행 [{gd_nm}]: 매장코드 '{shop_id}' 없음")
            continue

        # 분류코드 검증
        if not gdmr_id:
            errors.append(f"{idx}행 [{gd_nm}]: 분류코드 필수")
            continue
        shop_gdmr = valid_gdmr.get(shop_id, set())
        if gdmr_id not in shop_gdmr:
            errors.append(f"{idx}행 [{gd_nm}]: 분류코드 '{gdmr_id}' 없음 (매장: {shop_id})")
            continue

        if gd_id and (shop_id, gd_id) in existing:
            # ── UPDATE ──
            updates = {k: v for k, v in row.items() if k in ALLOWED}
            if not updates:
                continue
            set_parts = [f"{k} = ?" for k in updates]
            set_parts.append("MOD_USRID = ?")
            set_parts.append("MOD_DT = GETDATE()")
            vals = list(updates.values())
            vals.append(username)
            vals.extend([h_id, s_id, shop_id, gd_id])
            cur.execute(
                f"UPDATE goods SET {', '.join(set_parts)} "
                f"WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND GD_ID = ?",
                vals,
            )
            updated += 1
        else:
            # ── INSERT ──
            merged = _apply_defaults(row)
            updates = {k: v for k, v in merged.items() if k in ALLOWED}
            if not gd_id:
                if next_id > 99999:
                    errors.append(f"{idx}행 [{gd_nm}]: 상품ID 상한(C99999) 초과")
                    continue
                gd_id = f'C{next_id:05d}'
                next_id += 1

            # PB validation: gd_prt_nm 비어있으면 gd_nm 복사
            gd_st = str(updates.get('GD_ST', '') or '').strip()
            if gd_st != 'M' and not str(updates.get('GD_PRT_NM', '') or '').strip():
                updates['GD_PRT_NM'] = gd_nm
            if not str(updates.get('IF_ID', '') or '').strip():
                updates['IF_ID'] = gd_id

            updates["H_ID"] = h_id
            updates["S_ID"] = s_id
            updates["SHOP_ID"] = shop_id
            updates["GD_ID"] = gd_id
            updates["CRET_USRID"] = username
            updates["MOD_USRID"] = username
            updates.setdefault("GD_SVC_CRG_DVAL", 0)
            updates.setdefault("GD_ENV_CRG_DVAL", 0)
            updates.setdefault("STK_QTY", 0)

            cols = list(updates.keys())
            vals = list(updates.values())
            placeholders = ", ".join(["?"] * len(cols))
            cur.execute(
                f"INSERT INTO goods ({', '.join(cols)}, CRET_DT, MOD_DT) "
                f"VALUES ({placeholders}, GETDATE(), GETDATE())",
                vals,
            )
            existing.add((shop_id, gd_id))
            inserted += 1

    conn.commit()
    return {"inserted": inserted, "updated": updated, "errors": errors}
