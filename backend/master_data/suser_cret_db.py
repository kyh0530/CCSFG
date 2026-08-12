"""직원 등록 - DB 함수"""
import pyodbc
from decimal import Decimal


def _cv(val):
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows(cur):
    cols = [d[0] for d in cur.description]
    return [{c: _cv(v) for c, v in zip(cols, row)} for row in cur.fetchall()]


def fetch_suser_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_yn: str = 'Y'):
    """직원 목록 조회"""
    cur = conn.cursor()
    cur.execute("""
        SELECT
            suser_id, suser_nm,
            ISNULL(susermr_bsn_id, '')    AS susermr_bsn_id,
            ISNULL(susermr_emp_id, '')    AS susermr_emp_id,
            ISNULL(suser_sct_st,   'P')   AS suser_sct_st,
            ISNULL(suser_sct_pw,   '')    AS suser_sct_pw,
            ISNULL(suser_card_nb,  '')    AS suser_card_nb,
            ISNULL(sct_id,         '1')   AS sct_id,
            ISNULL(suser_mst_yn,   'N')   AS suser_mst_yn,
            ISNULL(suser_open_amt,  0)    AS suser_open_amt,
            ISNULL(suser_img,      '')    AS suser_img,
            ISNULL(suser_dlr_yn,   'N')   AS suser_dlr_yn,
            ISNULL(suser_sex,      'M')   AS suser_sex,
            ISNULL(suser_emp_st,   'E')   AS suser_emp_st,
            CONVERT(varchar(10), suser_fm_dt, 23) AS suser_fm_dt,
            CONVERT(varchar(10), suser_to_dt, 23) AS suser_to_dt,
            ISNULL(suser_rgst_nb,  '')    AS suser_rgst_nb,
            ISNULL(suser_bir_yr,   '')    AS suser_bir_yr,
            ISNULL(suser_bir_md,   '')    AS suser_bir_md,
            ISNULL(suser_bir_sl,   'S')   AS suser_bir_sl,
            ISNULL(suser_tel_nb,   '')    AS suser_tel_nb,
            ISNULL(suser_tel_sub_nb,'')   AS suser_tel_sub_nb,
            ISNULL(suser_ads,      '')    AS suser_ads,
            ISNULL(suser_hcard_nb, '')    AS suser_hcard_nb,
            CONVERT(varchar(10), suser_hcard_fm_dt, 23) AS suser_hcard_fm_dt,
            CONVERT(varchar(10), suser_hcard_to_dt, 23) AS suser_hcard_to_dt,
            ISNULL(live_yn,        'Y')   AS live_yn,
            ISNULL(if_id,          '')    AS if_id,
            ISNULL(memo,           '')    AS memo,
            ISNULL(info,           '')    AS info,
            ISNULL(sort_no,         0)    AS sort_no,
            cret_usrid, cret_dt, mod_usrid, mod_dt,
            ISNULL(suser_otd_id,   '')    AS suser_otd_id,
            ISNULL(suser_style_id, '')    AS suser_style_id,
            ISNULL(suser_attb_id1, '')    AS suser_attb_id1,
            ISNULL(suser_attb_id2, '')    AS suser_attb_id2,
            ISNULL(suser_attb_id3, '')    AS suser_attb_id3,
            ISNULL(suser_attb_id4, '')    AS suser_attb_id4,
            ISNULL(suser_prd_yn,   'N')   AS suser_prd_yn,
            h_id, s_id, shop_id
        FROM suser WITH(NOLOCK)
        WHERE h_id   = ?
          AND s_id   = ?
          AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
          AND live_yn = CASE ? WHEN 'Y' THEN 'Y' WHEN 'N' THEN 'N' ELSE live_yn END
        ORDER BY live_yn DESC, sort_no, suser_nm
    """, (h_id, s_id, shop_id, shop_id, live_yn))
    return _rows(cur)


def fetch_suser_options(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """드롭다운 옵션 조회 (분류/속성/담당자)"""
    cur = conn.cursor()
    result = {}

    # 분류 / 속성 (common 테이블)
    for key, kind in [
        ('style', 'SUSER_STYLE'),
        ('attb1', 'SUSER_ATTB1'),
        ('attb2', 'SUSER_ATTB2'),
        ('attb3', 'SUSER_ATTB3'),
        ('attb4', 'SUSER_ATTB4'),
    ]:
        cur.execute("""
            SELECT cmn_id, cmn_nm
            FROM common WITH(NOLOCK)
            WHERE h_id = ? AND s_id = 'ALL' AND cmnm_id = ?
              AND ISNULL(live_yn, 'Y') = 'Y'
            ORDER BY sort_no, cmn_id
        """, (h_id, kind))
        result[key] = [{'value': r[0], 'label': r[1]} for r in cur.fetchall()]

    # 담당자 목록 (활성 직원)
    cur.execute("""
        SELECT suser_id, suser_nm
        FROM suser WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND ISNULL(live_yn, 'Y') = 'Y'
        ORDER BY sort_no, suser_nm
    """, (h_id, s_id, shop_id))
    result['mgr'] = [{'value': r[0], 'label': r[1]} for r in cur.fetchall()]

    # 판매분류 (susermr_st = 'B' 또는 'A'=전체) — 자기매장 + 본사(ALL) 공통
    # PB d_suser_minor_dddw_list.srd 기준: 자기매장/ALL 분류 + '전체(A)' 타입 포함
    cur.execute("""
        SELECT susermr_id, susermr_nm
        FROM suser_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND shop_id IN (?, 'ALL')
          AND (susermr_st = 'A' OR susermr_st = 'B')
          AND (live_yn IS NULL OR live_yn = 'Y')
        ORDER BY sort_no, susermr_nm
    """, (h_id, s_id, shop_id))
    result['minor_bsn'] = [{'value': r[0], 'label': r[1]} for r in cur.fetchall()]

    # 근태분류 (susermr_st = 'E' 또는 'A'=전체) — 자기매장 + 본사(ALL) 공통
    cur.execute("""
        SELECT susermr_id, susermr_nm
        FROM suser_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND shop_id IN (?, 'ALL')
          AND (susermr_st = 'A' OR susermr_st = 'E')
          AND (live_yn IS NULL OR live_yn = 'Y')
        ORDER BY sort_no, susermr_nm
    """, (h_id, s_id, shop_id))
    result['minor_emp'] = [{'value': r[0], 'label': r[1]} for r in cur.fetchall()]

    return result


def _get_next_suser_id(cur: pyodbc.Cursor, h_id: str, s_id: str, shop_id: str) -> int:
    """다음 직원 ID 순번 반환 (S00001 형식)"""
    cur.execute("""
        SELECT ISNULL(MAX(suser_id), 'S00000')
        FROM suser WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND LEFT(suser_id, 1) = 'S'
          AND SUBSTRING(suser_id, 2, 5) > '0'
          AND SUBSTRING(suser_id, 2, 5) < '99999'
    """, (h_id, s_id, shop_id))
    row = cur.fetchone()
    last_id = row[0] if row else 'S00000'
    return int(last_id[1:]) + 1


def _suser_id_exists(cur: pyodbc.Cursor, h_id: str, s_id: str, shop_id: str, suser_id: str) -> bool:
    """직원 ID 중복 여부 (사용자가 직접 입력한 ID 검증용)"""
    cur.execute("""
        SELECT 1
        FROM suser WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ?
    """, (h_id, s_id, shop_id, suser_id))
    return cur.fetchone() is not None


def save_suser(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
               rows: list, username: str) -> int:
    """직원 저장 (신규 INSERT / 수정 UPDATE, dirty 행만)"""
    cur = conn.cursor()
    next_id = None
    saved = 0
    seen_ids = set()  # 이번 저장 배치 내에서 사용된 신규 ID (중복 방지)

    for row in rows:
        suser_id = (row.get('suser_id') or '').strip()
        is_new = row.get('_isNew', False)

        if is_new and suser_id:
            # 사용자가 직접 입력한 ID → 중복 검증
            if suser_id in seen_ids or _suser_id_exists(cur, h_id, s_id, shop_id, suser_id):
                raise ValueError(f"직원 ID '{suser_id}'가 이미 존재합니다. 다른 ID를 입력하세요.")

        # 신규 행 ID 자동 채번 (비어 있을 때만)
        if is_new and not suser_id:
            if next_id is None:
                next_id = _get_next_suser_id(cur, h_id, s_id, shop_id)
            # 같은 배치에서 수동 입력한 ID와 겹치지 않도록 건너뜀
            while next_id <= 99999 and f'S{next_id:05d}' in seen_ids:
                next_id += 1
            if next_id > 99999:
                raise ValueError("직원 ID가 최대치(S99999)를 초과했습니다.")
            suser_id = f'S{next_id:05d}'
            next_id += 1

        if is_new:
            seen_ids.add(suser_id)

        def v(key, default=''):
            val = row.get(key)
            return val if val is not None else default

        def vn(key):
            val = row.get(key)
            return val if val and str(val).strip() else None

        params_common = (
            v('suser_nm'),
            vn('susermr_bsn_id'), vn('susermr_emp_id'),
            v('suser_sct_st', 'P'), v('suser_sct_pw'), v('suser_card_nb'),
            v('sct_id', '1'), v('suser_mst_yn', 'N'),
            row.get('suser_open_amt') or 0,
            v('suser_dlr_yn', 'N'), v('suser_sex', 'M'), v('suser_emp_st', 'E'),
            vn('suser_fm_dt'), vn('suser_to_dt'),
            v('suser_rgst_nb'), v('suser_bir_yr'), v('suser_bir_md'), v('suser_bir_sl', 'S'),
            v('suser_tel_nb'), v('suser_tel_sub_nb'), v('suser_ads'),
            v('suser_hcard_nb'), vn('suser_hcard_fm_dt'), vn('suser_hcard_to_dt'),
            v('live_yn', 'Y'), (v('if_id') or '').strip(), v('memo'), v('info'),
            row.get('sort_no') or 0,
            v('suser_otd_id'), vn('suser_style_id'),
            vn('suser_attb_id1'), vn('suser_attb_id2'),
            vn('suser_attb_id3'), vn('suser_attb_id4'),
            v('suser_prd_yn', 'N'),
        )

        if is_new:
            cur.execute("""
                INSERT INTO suser (
                    h_id, s_id, shop_id, suser_id, suser_nm,
                    susermr_bsn_id, susermr_emp_id,
                    suser_sct_st, suser_sct_pw, suser_card_nb,
                    sct_id, suser_mst_yn, suser_open_amt,
                    suser_dlr_yn, suser_sex, suser_emp_st,
                    suser_fm_dt, suser_to_dt,
                    suser_rgst_nb, suser_bir_yr, suser_bir_md, suser_bir_sl,
                    suser_tel_nb, suser_tel_sub_nb, suser_ads,
                    suser_hcard_nb, suser_hcard_fm_dt, suser_hcard_to_dt,
                    live_yn, if_id, memo, info, sort_no,
                    suser_otd_id, suser_style_id,
                    suser_attb_id1, suser_attb_id2, suser_attb_id3, suser_attb_id4,
                    suser_prd_yn,
                    cret_usrid, cret_dt, mod_usrid, mod_dt
                ) VALUES (
                    ?,?,?,?,?,
                    ?,?,
                    ?,?,?,
                    ?,?,?,
                    ?,?,?,
                    ?,?,
                    ?,?,?,?,
                    ?,?,?,
                    ?,?,?,
                    ?,?,?,?,?,
                    ?,?,
                    ?,?,?,?,
                    ?,
                    ?,GETDATE(),?,GETDATE()
                )
            """, (h_id, s_id, shop_id, suser_id) + params_common + (username, username))
        else:
            cur.execute("""
                UPDATE suser SET
                    suser_nm        = ?,
                    susermr_bsn_id  = ?, susermr_emp_id   = ?,
                    suser_sct_st    = ?, suser_sct_pw     = ?, suser_card_nb    = ?,
                    sct_id          = ?, suser_mst_yn     = ?, suser_open_amt   = ?,
                    suser_dlr_yn    = ?, suser_sex        = ?, suser_emp_st     = ?,
                    suser_fm_dt     = ?, suser_to_dt      = ?,
                    suser_rgst_nb   = ?, suser_bir_yr     = ?, suser_bir_md     = ?, suser_bir_sl = ?,
                    suser_tel_nb    = ?, suser_tel_sub_nb = ?, suser_ads        = ?,
                    suser_hcard_nb  = ?, suser_hcard_fm_dt= ?, suser_hcard_to_dt= ?,
                    live_yn         = ?, if_id            = ?, memo             = ?,
                    info            = ?, sort_no          = ?,
                    suser_otd_id    = ?, suser_style_id   = ?,
                    suser_attb_id1  = ?, suser_attb_id2   = ?,
                    suser_attb_id3  = ?, suser_attb_id4   = ?,
                    suser_prd_yn    = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ?
            """, params_common + (username, h_id, s_id, shop_id, suser_id))

        saved += 1

    conn.commit()
    return saved


def delete_suser(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, suser_id: str) -> int:
    """직원 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM suser
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ?
    """, (h_id, s_id, shop_id, suser_id))
    deleted = cur.rowcount
    conn.commit()
    return deleted
