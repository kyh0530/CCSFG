"""
테이블 등록 - DB 함수
stable 테이블 CRUD + stable_minor 드롭다운
매장 고유 데이터 → 분배 기능 없음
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


def _rows_to_dicts(cur):
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def fetch_list(conn: pyodbc.Connection,
               h_id: str, s_id: str, shop_id: str,
               live_yn: str, stbmr_id: str,
               hide_space: str = 'N'):
    """테이블 목록 조회

    hide_space='Y' 면 공백 칸(stb_dp_spc_yn='Y')을 뺀다.
    공백 칸 = 테이블 배치 화면을 그리려고 넣은 빈칸(화장실·벽·통로 등, POS 스키마 주석
    '화면 공백 여부(가상)'). 주문을 받지 않으니 QR 카드를 붙일 일이 없다.
    모바일 [테이블 QR카드 등록] 화면 전용이고, PC 테이블등록 화면은 편집 대상이라
    전부 보여야 하므로 기본값 'N'(안 뺌)을 그대로 쓴다.
    stb_dp_spc_yn 은 nullable 이고 'N'(CubeStation 등록 기본값)·NULL 은 일반 테이블이라 남긴다.

    shop_qr_card_on = 매장이 테이블 QR카드를 쓰는지 (매장 등록 [QR등록기능 사용]).
    매장 등록 화면이 이 스위치를 켤 수 있는 조건(QR 오더 사용 + 유형 찬다/큐브QR, 매장비서 제외)을
    그대로 따진다. PC 테이블 등록은 이 값이 'Y' 인 매장에서만 [QR카드] 컬럼을 보여준다.
    """
    dp_filter = ("AND (stb_dp_spc_yn IS NULL OR stb_dp_spc_yn <> 'Y')"
                 if hide_space == 'Y' else "")
    sql = f"""
    SELECT h_id, s_id, shop_id, stb_id, stb_nm, stbmr_id,
        sort_no, live_yn, if_id, memo, info,
        stb_qr_code, stb_dp_spc_yn,
        cret_usrid, cret_dt, mod_usrid, mod_dt,
        (SELECT CASE WHEN ISNULL(sh.qr_order_yn, 'N') = 'Y'
                      AND ISNULL(sh.shop_qr_card_yn, 'N') = 'Y'
                      AND ISNULL(sh.shop_qr_type, '') <> 'STORESEC'
                     THEN 'Y' ELSE 'N' END
           FROM shop sh WITH(NOLOCK)
          WHERE sh.h_id = stable.h_id AND sh.s_id = stable.s_id
            AND sh.shop_id = stable.shop_id) AS shop_qr_card_on
    FROM stable WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
      AND stbmr_id = CASE ISNULL(?, '') WHEN '' THEN stbmr_id ELSE ? END
      {dp_filter}
    ORDER BY sort_no, stb_nm, stb_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn, stbmr_id, stbmr_id))
    return _rows_to_dicts(cur)


def fetch_stbmr_options(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str):
    """stable_minor 분류 드롭다운"""
    sql = """
    SELECT stbmr_id, stbmr_nm, sort_no
    FROM stable_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
      AND ISNULL(live_yn, 'Y') = 'Y'
    UNION ALL
    SELECT '', '!분류없음!', 0
    ORDER BY sort_no, stbmr_nm, stbmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def _gen_next_stb_id(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str) -> str:
    """CC + 3자리 자동 채번 (CC001~CC999, 초과 시 CC1000 ...)"""
    sql = """
    SELECT ISNULL(MAX(stb_id), 'CC000')
    FROM stable WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
      AND stb_id LIKE 'CC%'
      AND SUBSTRING(stb_id, 3, 5) > '0'
      AND SUBSTRING(stb_id, 3, 5) < '99999'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'CC000'
    try:
        num = int(max_id[2:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 99999:
        raise ValueError("테이블 ID가 최대값(99999)에 도달했습니다. 관리자에게 문의하세요.")
    return f'CC{num:03d}' if num < 1000 else f'CC{num}'


def save_list(conn: pyodbc.Connection,
              h_id: str, s_id: str, shop_id: str,
              rows: list, username: str):
    """테이블 저장 (신규=INSERT / 기존=UPDATE)

    공백(stb_dp_spc_yn): 신규는 'Y'/'N'(CubeStation 등록 기본값 'N'). 기존 행은 화면이 'Y'/'N' 을
    보냈을 때만 고친다 — 한 번도 체크하지 않은 NULL 행을 다른 칸만 고쳐 저장해도 NULL 그대로 둔다.
    """
    cur = conn.cursor()
    saved = 0
    for r in rows:
        stb_id = (r.get('stb_id') or '').strip()
        is_new = not stb_id
        spc_yn = r.get('stb_dp_spc_yn')
        spc_yn = spc_yn if spc_yn in ('Y', 'N') else None

        if is_new:
            stb_id = _gen_next_stb_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO stable (h_id, s_id, shop_id, stb_id,
                    stb_nm, stbmr_id, sort_no, live_yn, stb_dp_spc_yn, if_id, memo, info,
                    cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, stb_id,
                  r.get('stb_nm', ''), r.get('stbmr_id', ''),
                  r.get('sort_no', 0), r.get('live_yn', 'Y'), spc_yn or 'N',
                  r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                  username, username))
        else:
            # 공백 값이 없으면 SET 에서 빼서 기존 값을 건드리지 않는다 (NULL 바인딩 대신 SQL 분기)
            spc_set = "stb_dp_spc_yn = ?," if spc_yn else ""
            spc_param = (spc_yn,) if spc_yn else ()
            cur.execute(f"""
                UPDATE stable
                SET stb_nm = ?, stbmr_id = ?, sort_no = ?,
                    live_yn = ?, {spc_set} if_id = ?, memo = ?, info = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stb_id = ?
            """, (r.get('stb_nm', ''), r.get('stbmr_id', ''),
                  r.get('sort_no', 0), r.get('live_yn', 'Y'), *spc_param,
                  r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                  username,
                  h_id, s_id, shop_id, stb_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


def delete_stable(conn: pyodbc.Connection,
                  h_id: str, s_id: str, shop_id: str, stb_id: str):
    """테이블 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM stable
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stb_id = ?
    """, (h_id, s_id, shop_id, stb_id))
    conn.commit()
    return {"deleted": cur.rowcount}


# ──────────────────────────────────────────────────────────────
# 사전제작 QR 카드 바인딩 (역방향 QR)
#
# 카드는 매장·테이블을 모르는 채 인쇄소에 선발주하고, 설치 시점에
# 모바일 앱 [테이블 QR카드 등록] 화면에서 카메라로 스캔해 테이블에 붙인다.
# 저장 위치는 stable.STB_QR_CODE (db_scripts/stable_qr_code_alter.sql).
#
# ※ save_list 는 이 컬럼을 건드리지 않는다. PC 테이블등록 화면이 보내는
#   dirty 행에는 stb_qr_code 가 없어서, save 에 컬럼을 넣으면 테이블명만
#   고쳐 저장해도 카드 바인딩이 지워진다. 바인딩은 아래 전용 함수로만 한다.
# ──────────────────────────────────────────────────────────────

# Crockford Base32 — I·L·O·U 제외 (사람이 헷갈리는 글자 없음)
_QR_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
_QR_CODE_LEN = 12          # 발행일 3 + 난수 8 + 검증문자 1


def _qr_check_char(payload: str) -> str:
    """검증문자 — 앞 11자의 가중합 mod 32.

    생성 쪽은 cubeQR scripts/gen_qr_cards.py 의 check_char() 이다.
    한쪽만 바꾸면 기존에 발행된 카드가 전부 등록 불가가 되므로 같이 바꿔야 한다.
    """
    return _QR_ALPHABET[
        sum(_QR_ALPHABET.index(c) * (i + 1) for i, c in enumerate(payload)) % 32
    ]


def normalize_qr_code(raw: str) -> str:
    """스캔 결과(URL 또는 코드)를 카드 코드 12자로 정규화 + 검증문자 확인.

    - 스캐너는 URL 전체(https://qr.cube-tech.co.kr/q/07SA7K3M9P2X)를 돌려주므로 '/q/' 뒤만 취한다
      2026-09-08 도메인 변경 전 카드(https://www.cube-tech.co.kr/qr-app/q/...)도 '/q/' 뒤를
      취하는 방식이라 그대로 통과한다 — 이미 인쇄된 카드를 버릴 필요 없다
    - 대문자화, 공백·하이픈 제거 (카드 표기 07S-A7K3M9P2-X 를 그대로 쳐도 통과)
    - Crockford 관례상 I·L → 1, O → 0 으로 치환 (수기 입력 오독 보정)
    - 실패 시 ValueError → 라우터가 400 으로 변환
    """
    s = (raw or "").strip()
    if not s:
        raise ValueError("QR 카드 코드가 비어 있습니다.")

    # URL 이면 /q/ 뒤만 사용
    if "/q/" in s:
        s = s.split("/q/", 1)[1]
    s = s.split("?")[0].split("#")[0].strip("/")

    s = s.upper().replace("-", "").replace(" ", "")
    s = s.replace("I", "1").replace("L", "1").replace("O", "0")

    if len(s) != _QR_CODE_LEN or any(c not in _QR_ALPHABET for c in s):
        raise ValueError("QR 카드 코드가 올바르지 않습니다.")
    if _qr_check_char(s[:-1]) != s[-1]:
        raise ValueError("QR 카드 코드가 올바르지 않습니다.")
    return s


def bind_qr_code(conn: pyodbc.Connection,
                 h_id: str, s_id: str, shop_id: str, stb_id: str,
                 raw_code: str, username: str):
    """사전제작 QR 카드를 테이블에 바인딩. 한 카드 = 한 테이블 (최신 바인딩 우선)."""
    code = normalize_qr_code(raw_code)
    cur = conn.cursor()
    try:
        # 같은 코드를 쓰던 다른 테이블 해제 (카드 이동). IX_STABLE_QR_CODE 사용
        cur.execute("""
            UPDATE stable
               SET stb_qr_code = NULL, mod_usrid = ?, mod_dt = GETDATE()
             WHERE h_id = ?
               AND stb_qr_code = ?
               AND NOT (s_id = ? AND shop_id = ? AND stb_id = ?)
        """, (username, h_id, code, s_id, shop_id, stb_id))
        released = cur.rowcount or 0

        cur.execute("""
            UPDATE stable
               SET stb_qr_code = ?, mod_usrid = ?, mod_dt = GETDATE()
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stb_id = ?
        """, (code, username, h_id, s_id, shop_id, stb_id))
        if cur.rowcount == 0:
            conn.rollback()
            raise ValueError("테이블을 찾을 수 없습니다.")
        conn.commit()
    except ValueError:
        raise
    except Exception:
        conn.rollback()
        raise
    return {"stb_id": stb_id, "stb_qr_code": code, "released": released}


def unbind_qr_code(conn: pyodbc.Connection,
                   h_id: str, s_id: str, shop_id: str, stb_id: str,
                   username: str):
    """테이블에 붙은 QR 카드 연결 해제."""
    cur = conn.cursor()
    try:
        cur.execute("""
            UPDATE stable
               SET stb_qr_code = NULL, mod_usrid = ?, mod_dt = GETDATE()
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stb_id = ?
        """, (username, h_id, s_id, shop_id, stb_id))
        if cur.rowcount == 0:
            conn.rollback()
            raise ValueError("테이블을 찾을 수 없습니다.")
        conn.commit()
    except ValueError:
        raise
    except Exception:
        conn.rollback()
        raise
    return {"stb_id": stb_id, "stb_qr_code": None}
