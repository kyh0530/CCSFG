"""
매장관리 (shop_mng) 대분류 DB 모듈
- CC 사용자 등록 (w_cc_user_cret)
- 모든 함수는 pyodbc.Connection 객체를 직접 받음 (get_db() Depends 패턴)
"""

import pyodbc
from common_db import get_conn


# ──────────────────────────────────────────────
# CC 사용자 목록 조회 (d_cc_user_cret_list)
# ──────────────────────────────────────────────
def fetch_cc_user_list(
    conn: pyodbc.Connection,
    h_id: str = "",
    s_id: str = "",
    b_id: str = "",
    shop_id: str = "ALL",
    ccu_st: str = "ALL",
    live_yn: str = "Y",
    p_id: str = "",
) -> list:
    """
    PB: d_cc_user_cret_list
    cc_user 테이블에서 사용자 목록 조회
    """
    sql = """
        SELECT isnull(cc_user.h_id, '') AS h_id,
               isnull(cc_user.s_id, '') AS s_id,
               isnull(cc_user.shop_id, '') AS shop_id,
               isnull((SELECT h_nm FROM HEADQUARTERS WITH(NOLOCK)
                        WHERE HEADQUARTERS.h_id = cc_user.h_id), '') AS h_nm,
               isnull((SELECT s_nm FROM SUBSIDIARY WITH(NOLOCK)
                        WHERE SUBSIDIARY.h_id = cc_user.h_id
                          AND SUBSIDIARY.s_id = cc_user.s_id), '') AS s_nm,
               isnull((SELECT b_nm FROM branch WITH(NOLOCK)
                        WHERE branch.h_id = cc_user.h_id
                          AND branch.s_id = cc_user.s_id
                          AND branch.b_id = cc_user.b_id), '') AS b_nm,
               isnull((SELECT shop_nm FROM SHOP WITH(NOLOCK)
                        WHERE SHOP.h_id = cc_user.h_id
                          AND SHOP.s_id = cc_user.s_id
                          AND SHOP.shop_id = cc_user.shop_id), '') AS shop_nm,
               cc_user.ccu_id,
               cc_user.ccu_pw,
               cc_user.ccu_st,
               cc_user.ccu_nm,
               cc_user.p_id,
               cc_user.ccu_in_dt,
               cc_user.ccu_in_pc,
               cc_user.ccu_in_cnt,
               isnull(cc_user.b_id, '') AS b_id,
               cc_user.ccu_out_dt,
               cc_user.shop_st,
               cc_user.ccu_bbs_wrt_yn,
               cc_user.ccu_fix_mac_ads,
               cc_user.ccu_fix_mac_ads2,
               cc_user.ccu_conn_hist_yn,
               cc_user.ccu_spvs_yn,
               cc_user.sctmr_id,
               cc_user.ccu_pwd_last_dt,
               cc_user.trd_id,
               cc_user.sct_id,
               isnull(cc_user.ccu_cf_yn, 'N') AS ccu_cf_yn,
               cc_user.live_yn,
               cc_user.if_id,
               cc_user.memo,
               cc_user.info,
               cc_user.sort_no,
               cc_user.cret_usrid,
               cc_user.cret_dt,
               cc_user.mod_usrid,
               cc_user.mod_dt,
               isnull(cc_user.ccu_rtv_st, '') AS ccu_rtv_st,
               isnull(cc_user.file_save_yn, 'Y') AS file_save_yn,   -- [CCSFG 2026-11-13] PB '파일 저장 권한'
               isnull(ccu_so_odr_yn, 'N') AS ccu_so_odr_yn,
               isnull(ccu_so_rcv_yn, 'N') AS ccu_so_rcv_yn,
               isnull(ccu_bbs_write_yn, 'N') AS ccu_bbs_write_yn,
               isnull(ccu_app_in_cnt, 0) AS ccu_app_in_cnt,
               isnull(dpt_id, '') AS dpt_id,
               isnull(dpte_admin_yn, 'N') AS dpte_admin_yn,
               isnull(suw_admin_yn, 'N') AS suw_admin_yn,
               isnull(epse_admin_yn, 'N') AS epse_admin_yn,
               isnull(sorder_admin_yn, 'N') AS sorder_admin_yn,
               isnull(ppcard_admin_yn, 'N') AS ppcard_admin_yn,
               isnull(shop_admin_yn, 'N') AS shop_admin_yn,
               isnull(stock_admin_yn, 'N') AS stock_admin_yn,
               isnull(shop_asset_yn, 'N') AS shop_asset_yn,
               isnull(ccu_mst_tel, '') AS ccu_mst_tel,
               isnull(ccu_in_version, '') AS ccu_in_version,
               isnull(ccu_mobile_rtv_yn, 'Y') AS ccu_mobile_rtv_yn,
               isnull(ccu_storeAudit_yn, 'N') AS ccu_storeaudit_yn,
               isnull(ccu_goods_cret_yn, 'N') AS ccu_goods_cret_yn,
               isnull(ccu_stable_rtv_yn, 'N') AS ccu_stable_rtv_yn
          FROM cc_user WITH(NOLOCK), headquarters WITH(NOLOCK)
         WHERE cc_user.h_id = headquarters.h_id
           AND isnull(headquarters.p_id, 'p_id') =
               CASE isnull(?, '') WHEN '' THEN isnull(headquarters.p_id, 'p_id') ELSE isnull(?, '') END
           AND isnull(cc_user.h_id, '') =
               CASE isnull(?, '') WHEN '' THEN isnull(cc_user.h_id, '') ELSE ? END
           AND isnull(s_id, '') =
               CASE isnull(?, '') WHEN '' THEN isnull(s_id, '') ELSE ? END
           AND isnull(b_id, '') =
               CASE isnull(?, '') WHEN '' THEN isnull(b_id, '') ELSE ? END
           AND isnull(shop_id, 'ALL') =
               CASE isnull(?, 'ALL') WHEN 'ALL' THEN isnull(shop_id, 'ALL') ELSE ? END
           AND isnull(ccu_st, 'ALL') =
               CASE isnull(?, 'ALL') WHEN 'ALL' THEN isnull(ccu_st, 'ALL') ELSE ? END
           AND cc_user.live_yn =
               CASE ? WHEN 'Y' THEN cc_user.live_yn ELSE 'Y' END
         ORDER BY cc_user.h_id, cc_user.s_id, cc_user.b_id,
                  cc_user.shop_id, cc_user.ccu_nm, cc_user.ccu_id
    """
    cur = conn.cursor()
    cur.execute(sql, (
        p_id, p_id,
        h_id, h_id,
        s_id, s_id,
        b_id, b_id,
        shop_id, shop_id,
        ccu_st, ccu_st,
        live_yn,
    ))
    cols = [c[0] for c in cur.description]
    rows = []
    for r in cur.fetchall():
        row = {}
        for i, v in enumerate(r):
            if v is None:
                row[cols[i]] = ""
            elif hasattr(v, "isoformat"):
                row[cols[i]] = v.isoformat()
            else:
                row[cols[i]] = v
        rows.append(row)
    return rows


# ──────────────────────────────────────────────
# CC 사용자 ID 중복 확인
# ──────────────────────────────────────────────
def check_cc_user_id(conn: pyodbc.Connection, ccu_id: str) -> bool:
    """
    PB: b_cf_yn 이벤트
    Returns: True=사용 가능(미존재), False=이미 존재
    """
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM cc_user WITH(NOLOCK) WHERE ccu_id = ?", (ccu_id,))
    cnt = cur.fetchone()[0]
    return cnt == 0


# ──────────────────────────────────────────────
# CC 사용자 저장 (cc_user + CCA_USER 동기화)
# PB: ue_save 이벤트
# ──────────────────────────────────────────────
def save_cc_user(
    conn: pyodbc.Connection,
    auth_conn_str: str,
    rows: list,
    login_user: str,
    cc_id: str,
) -> dict:
    """
    conn          : 센터 DB 연결 (get_db()에서 주입)
    auth_conn_str : 인증 DB (CUBE_USER) 연결 문자열 (별도 DB이므로 문자열로 연결)
    rows          : [{ ccu_id, ..., _status: 'new'|'modified'|'deleted' }]
    """
    # 인증 DB (CUBE_USER) — 별도 서버이므로 get_conn()으로 직접 연결
    auth_conn = None
    if auth_conn_str:
        try:
            auth_conn = get_conn(auth_conn_str)
        except Exception:
            auth_conn = None

    try:
        cur = conn.cursor()
        auth_cur = auth_conn.cursor() if auth_conn else None
        saved = 0

        for row in rows:
            status = row.get("_status", "")
            ccu_id = (row.get("ccu_id") or "").strip()
            if not ccu_id:
                continue

            if status == "deleted":
                cur.execute("DELETE FROM cc_user WHERE ccu_id = ?", (ccu_id,))
                saved += 1
                continue

            if status == "new":
                cur.execute("""
                    INSERT INTO cc_user (
                        ccu_id, ccu_pw, ccu_nm, ccu_st, h_id, s_id, b_id, shop_id,
                        live_yn, memo, info, sort_no, p_id, sct_id, shop_st, trd_id,
                        dpt_id, ccu_cf_yn,
                        dpte_admin_yn, suw_admin_yn, epse_admin_yn,
                        sorder_admin_yn, ppcard_admin_yn, shop_admin_yn,
                        ccu_so_odr_yn, ccu_so_rcv_yn,
                        stock_admin_yn, shop_asset_yn,
                        ccu_bbs_write_yn, ccu_mobile_rtv_yn,
                        ccu_storeaudit_yn, ccu_goods_cret_yn, ccu_stable_rtv_yn,
                        ccu_rtv_st, file_save_yn,
                        cret_usrid, cret_dt
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?, ?, ?,
                        ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, ?,
                        ?, ?,
                        ?, ?,
                        ?, ?, ?,
                        ?, ?,
                        ?, GETDATE()
                    )
                """, (
                    ccu_id, row.get("ccu_pw", ""), row.get("ccu_nm", ""),
                    row.get("ccu_st", ""), row.get("h_id", ""), row.get("s_id", ""),
                    row.get("b_id", ""), row.get("shop_id", ""),
                    row.get("live_yn", "Y"), row.get("memo", ""), row.get("info", ""),
                    row.get("sort_no", 0), row.get("p_id", ""), row.get("sct_id", ""),
                    row.get("shop_st", "Y"), row.get("trd_id", ""),
                    row.get("dpt_id", ""), row.get("ccu_cf_yn", "N"),
                    row.get("dpte_admin_yn", "N"), row.get("suw_admin_yn", "N"),
                    row.get("epse_admin_yn", "N"),
                    row.get("sorder_admin_yn", "N"), row.get("ppcard_admin_yn", "N"),
                    row.get("shop_admin_yn", "N"),
                    row.get("ccu_so_odr_yn", "N"), row.get("ccu_so_rcv_yn", "N"),
                    row.get("stock_admin_yn", "N"), row.get("shop_asset_yn", "N"),
                    row.get("ccu_bbs_write_yn", "N"), row.get("ccu_mobile_rtv_yn", "Y"),
                    row.get("ccu_storeaudit_yn", "N"), row.get("ccu_goods_cret_yn", "N"),
                    row.get("ccu_stable_rtv_yn", "N"),
                    row.get("ccu_rtv_st", ""),
                    "N" if row.get("file_save_yn") == "N" else "Y",
                    login_user,
                ))

            elif status == "modified":
                cur.execute("""
                    UPDATE cc_user SET
                        ccu_pw = ?, ccu_nm = ?, ccu_st = ?,
                        h_id = ?, s_id = ?, b_id = ?, shop_id = ?,
                        live_yn = ?, memo = ?, info = ?, sort_no = ?,
                        p_id = ?, sct_id = ?, shop_st = ?, trd_id = ?,
                        dpt_id = ?, ccu_cf_yn = ?,
                        dpte_admin_yn = ?, suw_admin_yn = ?, epse_admin_yn = ?,
                        sorder_admin_yn = ?, ppcard_admin_yn = ?, shop_admin_yn = ?,
                        ccu_so_odr_yn = ?, ccu_so_rcv_yn = ?,
                        stock_admin_yn = ?, shop_asset_yn = ?,
                        ccu_bbs_write_yn = ?, ccu_mobile_rtv_yn = ?,
                        ccu_storeaudit_yn = ?, ccu_goods_cret_yn = ?,
                        ccu_stable_rtv_yn = ?,
                        ccu_rtv_st = ?, file_save_yn = ?,
                        mod_usrid = ?, mod_dt = GETDATE()
                    WHERE ccu_id = ?
                """, (
                    row.get("ccu_pw", ""), row.get("ccu_nm", ""), row.get("ccu_st", ""),
                    row.get("h_id", ""), row.get("s_id", ""), row.get("b_id", ""),
                    row.get("shop_id", ""),
                    row.get("live_yn", "Y"), row.get("memo", ""), row.get("info", ""),
                    row.get("sort_no", 0),
                    row.get("p_id", ""), row.get("sct_id", ""), row.get("shop_st", "Y"),
                    row.get("trd_id", ""),
                    row.get("dpt_id", ""), row.get("ccu_cf_yn", "N"),
                    row.get("dpte_admin_yn", "N"), row.get("suw_admin_yn", "N"),
                    row.get("epse_admin_yn", "N"),
                    row.get("sorder_admin_yn", "N"), row.get("ppcard_admin_yn", "N"),
                    row.get("shop_admin_yn", "N"),
                    row.get("ccu_so_odr_yn", "N"), row.get("ccu_so_rcv_yn", "N"),
                    row.get("stock_admin_yn", "N"), row.get("shop_asset_yn", "N"),
                    row.get("ccu_bbs_write_yn", "N"), row.get("ccu_mobile_rtv_yn", "Y"),
                    row.get("ccu_storeaudit_yn", "N"), row.get("ccu_goods_cret_yn", "N"),
                    row.get("ccu_stable_rtv_yn", "N"),
                    row.get("ccu_rtv_st", ""),
                    "N" if row.get("file_save_yn") == "N" else "Y",
                    login_user, ccu_id,
                ))

            # ── CCA_USER 동기화 (인증 DB) ──
            if auth_cur and status in ("new", "modified"):
                cca_pw = row.get("ccu_pw", "")
                cca_nm = row.get("ccu_nm", "")
                live = row.get("live_yn", "Y")
                memo = row.get("memo", "")
                info = row.get("info", "")
                s_no = row.get("sort_no", 0)

                auth_cur.execute(
                    "SELECT CCA_ID FROM CCA_USER WITH(NOLOCK) WHERE CCA_ID = ?",
                    (ccu_id,),
                )
                exists = auth_cur.fetchone()

                if not exists:
                    auth_cur.execute("""
                        INSERT INTO CCA_USER
                            (CCA_ID, CCA_PW, CCA_NM, CC_ID, LIVE_YN,
                             MEMO, INFO, SORT_NO, CRET_USRID, CRET_DT)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE())
                    """, (ccu_id, cca_pw, cca_nm, cc_id, live, memo, info, s_no, login_user))
                else:
                    auth_cur.execute("""
                        UPDATE CCA_USER SET
                            CCA_PW = ?, CCA_NM = ?, CC_ID = ?, LIVE_YN = ?,
                            MEMO = ?, INFO = ?, SORT_NO = ?,
                            MOD_USRID = ?, MOD_DT = GETDATE()
                        WHERE CCA_ID = ?
                    """, (cca_pw, cca_nm, cc_id, live, memo, info, s_no, login_user, ccu_id))

            saved += 1

        conn.commit()
        if auth_conn:
            auth_conn.commit()
        return {"saved": saved, "success": True}

    except Exception as e:
        conn.rollback()
        if auth_conn:
            auth_conn.rollback()
        raise e
    finally:
        # auth_conn만 직접 close (센터 conn은 get_db()가 관리)
        if auth_conn:
            auth_conn.close()


# ──────────────────────────────────────────────
# 부서 목록 조회 (d_department_dddw_list)
# ──────────────────────────────────────────────
def fetch_department_list(conn: pyodbc.Connection, h_id: str) -> list:
    cur = conn.cursor()
    cur.execute("""
        SELECT dpt_id, dpt_nm
          FROM department WITH(NOLOCK)
         WHERE h_id = ? AND live_yn = 'Y'
         ORDER BY dpt_nm
    """, (h_id,))
    return [{"dpt_id": r[0] or "", "dpt_nm": r[1] or ""} for r in cur.fetchall()]


# ──────────────────────────────────────────────
# 화면보안 목록 조회 (idwc_sct_id)
# ──────────────────────────────────────────────
def fetch_sct_list(conn: pyodbc.Connection, h_id: str, s_id: str = "ALL") -> list:
    # security 테이블은 h_id 단위로 관리 (s_id 컬럼 없음) → s_id 인자는 호환용
    cur = conn.cursor()
    cur.execute("""
        SELECT sct_id, sct_nm
          FROM security WITH(NOLOCK)
         WHERE h_id = ?
           AND ISNULL(live_yn, 'Y') = 'Y'
         ORDER BY sort_no, sct_nm
    """, (h_id,))
    return [{"sct_id": r[0] or "", "sct_nm": r[1] or ""} for r in cur.fetchall()]


# ──────────────────────────────────────────────
# 업체(거래처) 목록 조회 (uo_trader_rtv)
# ──────────────────────────────────────────────
def fetch_trader_list(conn: pyodbc.Connection, h_id: str, s_id: str) -> list:
    cur = conn.cursor()
    cur.execute("""
        SELECT trd_id, trd_nm, trd_biz_no
          FROM trader WITH(NOLOCK)
         WHERE h_id = ?
           AND s_id = ?
           AND shop_id = 'ALL'
           AND live_yn = 'Y'
         ORDER BY trd_nm
    """, (h_id, s_id))
    return [{"trd_id": r[0] or "", "trd_nm": r[1] or "", "trd_biz_no": r[2] or ""}
            for r in cur.fetchall()]
