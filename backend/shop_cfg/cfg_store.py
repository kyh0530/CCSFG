"""
매장 POS 설정 - 저장소 (CUBE_ACCDT.SHOP_CFG_SNAPSHOT)

한 매장의 한 종류에 행이 둘이다.
  SRC_ST='SHOP'  매장본 — CubeStation 이 개점·마감에 올린 현재 값
  SRC_ST='WEBCC' 배포본 — 대리점이 webCC 에서 만든 내려보낼 값
두 방향이 서로 다른 행을 쓰므로 덮어쓰기 충돌이 없다.

★ 배포본은 반드시 '완전한 행' 이어야 한다.
  CubeStation 의 복원은 DELETE 후 INSERT 다(config_restore_db.py:167-186).
  화면이 편집하는 항목만 담아 보내면 나머지 컬럼이 전부 날아간다.
  그래서 저장할 때 항상 base(매장본 → 기존 배포본 → 템플릿) 위에 편집분을 덮어
  완전한 행을 만든다. base 가 하나도 없으면 배포본을 만들 수 없다.

직렬화는 CubeStation config_backup_trans.py 와 바이트 호환이어야 한다.
  {"<로컬 테이블명>": [ {"<소문자 컬럼>": 값}, ... ]}
  값 변환 규칙은 _conv (날짜는 'YYYY-MM-DD HH:MM:SS' 문자열, Decimal 은 int/float)
"""
import base64
import gzip
import hashlib
import json
from datetime import date, datetime, time, timedelta
from decimal import Decimal

import pyodbc

from shop_cfg import cfg_schema as S

FMT_JSON = "json"
FMT_GZIP = "json.gzip.b64"

# 이 크기를 넘으면 압축해서 넣는다 (평문이면 운영 지원 때 SQL 로 바로 열어볼 수 있다)
GZIP_THRESHOLD = 200_000

SRC_SHOP = "SHOP"
SRC_WEBCC = "WEBCC"

# 참조 관계상 이 순서로 적용해야 한다 (component 는 pos/shop 을 참조)
#
# ⚠ POS_GOODS_MINOR(POS별 상품분류 노출)는 여기 없다.
#   상품PLU관리 > [POS별 분류 설정]이 이미 센터 DB의 POS_GOODS_MINOR 에 등록하고
#   매장 마스터 수신으로 같은 매장 테이블을 채운다. 설정 배포까지 끼면 두 경로가
#   서로 덮으므로 원본을 하나로 둔다.
#
# ⚠ STABLE(테이블/좌석, stable + stable_minor)도 여기 없다. POS_GOODS_MINOR 와 같은 이유다.
#   stable / stable_minor 는 이미 **매장 마스터 수신 항목**이라 본사에서 매장으로 내려간다.
#   설정 배포까지 끼면 같은 테이블을 두 경로가 서로 덮는다. 원본을 하나로 둔다.
#
#   게다가 이 표는 순수 마스터도 아니다. 매장 POS 가 5분마다 좌석 현황을 덮어쓰고
#   (business/rt_sales_mix_db.py:359), 같은 행에 STB_USE_YN/STB_CRG_YN/BSN_NO/BSN_DT 같은
#   영업 중 값이 들어 있다(외부적용/db스키마/stable.sql). 매장의 복원은 DELETE 후 INSERT 라
#   내려보내면 영업 중인 좌석 상태까지 날아간다.
#
#   STABLE 은 재해복구 백업(CUBECENTER.SHOP_CFG_SNAPSHOT) 9종에만 있는 종류다.
#   이 설정 배포 경로(8종)와는 무관하니 "9종에 맞춘다" 며 되살리지 말 것.
KIND_ORDER = ["SHOP", "POS", "REGISTRY",
              "POS_PRINTER", "KIOSK_CFG", "TABLET_CFG", "COMPONENT", "PRINT_FORM"]

# 신규 설치 매장의 로컬 매장 아이디 (config.sample.ini [shop] shop_id 기본값)
DEFAULT_LOCAL_SHOP_ID = "SHOP1"

# 레지스트리 최상위 경로 (registry_io.REG_CUBE 와 같아야 한다)
REG_ROOT = "Software" + chr(92) + "CUBE"


# ══════════════════════════════════════════════════════════
#  직렬화
# ══════════════════════════════════════════════════════════
def conv(v):
    """DB 값 → JSON·MariaDB INSERT 호환 값.

    CubeStation config_backup_trans.py:47-65 _conv 와 동일 규칙.
    """
    if v is None:
        return None
    if isinstance(v, bool):
        return 1 if v else 0
    if isinstance(v, Decimal):
        return int(v) if v == int(v) else float(v)
    if isinstance(v, datetime):
        return v.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(v, date):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, time):
        return v.strftime("%H:%M:%S")
    if isinstance(v, timedelta):
        return str(v)
    if isinstance(v, (bytes, bytearray)):
        return bytes(v).decode("utf-8", "replace")
    return v


def pack(obj) -> tuple:
    """obj → (fmt, text, raw_bytes). 큰 것만 압축한다."""
    raw = json.dumps(obj, ensure_ascii=True).encode("ascii")
    if len(raw) > GZIP_THRESHOLD:
        return FMT_GZIP, base64.b64encode(gzip.compress(raw)).decode("ascii"), len(raw)
    return FMT_JSON, raw.decode("ascii"), len(raw)


def unpack(fmt: str, text: str):
    """두 형식 모두 읽는다. CubeStation _unpack 과 대칭.

    본문이 중간에서 끊기면 json 오류가 그대로 화면에 뜨는데 원인을 알 수 없다.
    어디까지 읽혔는지 함께 알려 준다 (레거시 드라이버가 긴 텍스트를 자른 경우가 있었다).
    """
    if not text:
        return {}
    try:
        if fmt == FMT_GZIP:
            return json.loads(gzip.decompress(base64.b64decode(text)).decode("ascii"))
        return json.loads(text)
    except Exception as e:
        raise ValueError(
            f"설정 본문을 읽지 못했습니다 (형식 {fmt}, 받은 길이 {len(text):,}자). "
            f"본문이 중간에서 끊겼을 수 있습니다: {e}") from e


def etag_of(text: str) -> str:
    """본문 해시. SQL Server HASHBYTES 는 8000바이트 제한이 있어 못 쓴다."""
    return hashlib.sha1(text.encode("utf-8", "replace")).hexdigest()


def row_count(obj: dict) -> int:
    n = 0
    for k, v in (obj or {}).items():
        if k.startswith("_"):
            if k == "_registry":
                n += int(v.get("value_cnt") or 0)
            continue
        if isinstance(v, list):
            n += len(v)
    return n


# ══════════════════════════════════════════════════════════
#  조회
# ══════════════════════════════════════════════════════════
# 긴 텍스트를 한 번에 받으면 4096 경계에서 값이 깨진다(잘림/제어문자 혼입).
# 레거시 'SQL Server' 드라이버 + nvarchar(max) 조합 문제라 우리가 직접 잘라 읽는다.
# 연결 인코딩 설정으로 우회하지 않는다 - 그건 로그인 장애를 낸 전례가 있다.
TEXT_CHUNK = 4000


def _read_long_text(cur, table: str, where_sql: str, params: tuple,
                    col: str = "DATA_TEXT") -> str:
    """table.col(nvarchar(max)) 을 4000자씩 나눠 읽어 이어 붙인다.

    table / where_sql / col 은 이 모듈 안의 고정 문자열이다 (외부 입력 아님).
    """
    cur.execute(
        f"SELECT DATALENGTH({col}) / 2 FROM {table} WITH(NOLOCK) WHERE {where_sql}",
        params,
    )
    row = cur.fetchone()
    total = int(row[0]) if row and row[0] else 0
    if total <= 0:
        return ""

    parts = []
    pos = 1
    while pos <= total:
        cur.execute(
            f"SELECT SUBSTRING({col}, ?, ?) FROM {table} WITH(NOLOCK) WHERE {where_sql}",
            (pos, TEXT_CHUNK) + tuple(params),
        )
        r = cur.fetchone()
        parts.append(r[0] if r and r[0] else "")
        pos += TEXT_CHUNK
    return "".join(parts)


def _row_dict(cur):
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return {c: conv(v) for c, v in zip(columns, row)}


def load_kind(conn: pyodbc.Connection, accdt_id: str, kind: str,
              src_st: str = SRC_WEBCC) -> dict:
    """설정 한 종류를 읽어 메타 + 본문(payload) 을 돌려준다. 없으면 {}."""
    cur = conn.cursor()
    cur.execute(
        """
        -- 본문(DATA_TEXT) 은 여기서 읽지 않는다. _read_long_text 로 나눠 읽는다.
        SELECT DATA_FMT, ROW_CNT, RAW_BYTES, CFG_VER, CFG_ETAG,
               APPLY_ST, DN_VER, DN_DT, APL_VER, APL_DT, APL_MSG,
               SRC_ACCDT_ID, SRC_TPL_ID, BSN_DT, POS_ID, TRIGGER_KIND,
               CRET_USRID, CRET_DT, MOD_USRID, MOD_DT
          FROM SHOP_CFG_SNAPSHOT WITH(NOLOCK)
         WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ?
           AND LIVE_YN = 'Y'
        """,
        (accdt_id, kind, src_st),
    )
    meta = _row_dict(cur)
    if not meta:
        return {}
    text = _read_long_text(
        cur, "SHOP_CFG_SNAPSHOT",
        "SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ? AND LIVE_YN = 'Y'",
        (accdt_id, kind, src_st),
    )
    meta["payload"] = unpack(meta.pop("DATA_FMT"), text)
    return meta


def load_kinds_meta(conn: pyodbc.Connection, accdt_id: str) -> list:
    """본문을 뺀 종류별 메타. 목록/폴링용이라 가볍다."""
    cur = conn.cursor()
    cur.execute(
        """
        SELECT BACKUP_KIND, SRC_ST, CFG_VER, CFG_ETAG, ROW_CNT, APPLY_ST,
               DN_VER, DN_DT, APL_VER, APL_DT, MOD_DT
          FROM SHOP_CFG_SNAPSHOT WITH(NOLOCK)
         WHERE SHOP_ACCDT_ID = ? AND LIVE_YN = 'Y'
        """,
        accdt_id,
    )
    columns = [desc[0] for desc in cur.description]
    return [
        {c: conv(v) for c, v in zip(columns, row)}
        for row in cur.fetchall()
    ]


def load_common(conn: pyodbc.Connection, kind: str) -> dict:
    """전 매장 공용 배포본 (PRINTER / COMPONENT_ENTRY)"""
    cur = conn.cursor()
    cur.execute(
        """
        -- 본문은 _read_long_text 로 나눠 읽는다 (load_kind 주석 참고)
        SELECT DATA_FMT, ROW_CNT, CFG_VER, CFG_ETAG, APPLY_ST, MOD_DT
          FROM SHOP_CFG_COMMON WITH(NOLOCK)
         WHERE BACKUP_KIND = ? AND LIVE_YN = 'Y'
        """,
        kind,
    )
    meta = _row_dict(cur)
    if not meta:
        return {}
    text = _read_long_text(cur, "SHOP_CFG_COMMON",
                           "BACKUP_KIND = ? AND LIVE_YN = 'Y'", (kind,))
    meta["payload"] = unpack(meta.pop("DATA_FMT"), text)
    return meta


# ══════════════════════════════════════════════════════════
#  폼 ↔ 페이로드
# ══════════════════════════════════════════════════════════
def _effective_row(rows: list, alt_key: str = "") -> dict:
    """여러 행 중 '지금 적용되는' 행 하나.

    키오스크·태블릿 설정은 전체 기본값('ALL') 행과 개별 지정 행이 함께 있을 수 있다.
    개별 지정 행이 우선한다 — CubeStation 의 조회 순서와 같은 판정이다.
    """
    if not rows:
        return {}
    if alt_key:
        for r in rows:
            v = str(r.get(alt_key) or "").upper()
            if v and v != "ALL":
                return dict(r)
    return dict(rows[0])


def _reg_get(payload: dict, path: str, name: str):
    entries = ((payload or {}).get("_registry") or {}).get("keys", {}).get(path) or []
    for e in entries:
        if e.get("n") == name:
            return e.get("v")
    return None


def _phone_scn_on(scn_value: str, pos: int) -> str:
    """POS_SCN_VALUE 의 pos 번째 자리가 'T' 면 그 자릿수 자동검색 ON.

    customer_option_db.py:63-66 과 같은 판정.
    """
    s = scn_value or ""
    return "Y" if len(s) >= pos and s[pos - 1] == "T" else "N"


def _pick_row(rows: list, key: str, row_id: str) -> dict:
    for r in rows:
        if str(r.get(key) or "") == str(row_id):
            return dict(r)
    return {}


def list_selectable_rows(payloads: dict, gid: str) -> list:
    """행을 골라 편집하는 그룹의 선택 목록 (POS 드롭다운)"""
    sel = S.row_select_of(gid)
    if not sel:
        return []
    out = []
    for kind in S.kinds_of(gid):
        p = payloads.get(kind) or {}
        for tbl in S.KIND_TABLES.get(kind, []):
            for r in (p.get(tbl) or []):
                rid = str(r.get(sel["key"]) or "")
                if not rid:
                    continue
                out.append({"id": rid, "name": r.get(sel.get("name_key") or "") or rid})
    out.sort(key=lambda x: x["id"])
    return out


def _rows_by_table(payloads: dict, gid: str, row_id: str = "") -> dict:
    """그룹이 다루는 종류들에서 테이블별 편집 대상 행을 뽑는다.

    행을 골라 편집하는 그룹이면 고른 행, 아니면 '지금 적용되는' 행.
    """
    sel = S.row_select_of(gid)
    out = {}
    for kind in S.kinds_of(gid):
        p = payloads.get(kind) or {}
        alt = S.KIND_ROW_KEY.get(kind, "")
        for tbl in S.KIND_TABLES.get(kind, []):
            rows = p.get(tbl) or []
            if sel and row_id:
                out[tbl] = _pick_row(rows, sel["key"], row_id)
            else:
                out[tbl] = _effective_row(rows, alt)
    return out


def form_from_payloads(payloads: dict, gid: str = "", row_id: str = "") -> dict:
    """{kind: payload} → 화면 폼 dict.

    payloads 에 없는 항목은 스키마 기본값으로 채운다.
    row_id 는 행을 골라 편집하는 그룹(POS별 설정)에서 대상 행을 정한다.
    """
    form = dict(S.defaults(gid))
    rows = _rows_by_table(payloads, gid, row_id)
    reg_payload = payloads.get("REGISTRY") or {}
    pos_row = rows.get("pos") or {}

    for f in S.fields_of(gid):
        key = f["key"]
        if f.get("virt") == "phone_scn":
            form[key] = _phone_scn_on(pos_row.get("pos_scn_value") or "", f["pos"])
            continue
        if f.get("reg"):
            v = _reg_get(reg_payload, f["reg"]["path"], f["reg"].get("name") or key)
            if v is not None:
                form[key] = str(v)
            continue
        src = rows.get(f.get("tbl")) or {}
        if key.lower() in src:
            v = src[key.lower()]
            form[key] = "" if v is None else str(v)
    return form


def _overlay_table_row(row: dict, values: dict) -> dict:
    """행 하나에 편집값을 덮는다. 키는 소문자(페이로드 규약)."""
    out = dict(row)
    for col, val in values.items():
        out[col.lower()] = val
    return out


def _apply_phone_scn(pos_row: dict, form: dict) -> dict:
    """PHONE_SCN*_YN 가상 항목을 pos.pos_scn_value 문자열로 되돌린다.

    실컬럼이 아니라 20자리 문자열의 4/8/11번째 자리다
    (customer_option_db.py:50-60). 의사키를 새로 만들지 않고 실컬럼으로 환원한다.
    """
    keys = [f for f in S.SHOP_OPT_FIELDS if f.get("virt") == "phone_scn"]
    if not any(f["key"] in form for f in keys):
        return pos_row
    s = list((pos_row.get("pos_scn_value") or "").ljust(20, "X")[:20])
    for f in keys:
        if f["key"] not in form:
            continue
        s[f["pos"] - 1] = "T" if form.get(f["key"]) == "Y" else "X"
    out = dict(pos_row)
    out["pos_scn_value"] = "".join(s)
    return out


def _apply_registry(base: dict, values: dict, gid: str = "") -> dict:
    """레지스트리 페이로드에 편집값을 덮는다. 없던 경로·이름은 새로 만든다."""
    out = json.loads(json.dumps(base)) if base else {}
    out.setdefault("root", REG_ROOT)
    keys = out.setdefault("keys", {})

    for f in S.fields_of(gid):
        if not f.get("reg") or f["key"] not in values:
            continue
        val = values[f["key"]]
        path = f["reg"]["path"]
        name = f["reg"].get("name") or f["key"]
        entries = keys.setdefault(path, [])
        text = "" if val is None else str(val)
        for e in entries:
            if e.get("n") == name:
                e["v"] = text
                e["t"] = 1          # REG_SZ
                e["b64"] = False
                break
        else:
            entries.append({"n": name, "t": 1, "v": text, "b64": False})

    out["value_cnt"] = sum(len(v) for v in keys.values())
    return out


def build_payloads(form: dict, base: dict, gid: str = "", row_id: str = "") -> dict:
    """검증된 폼 + base 페이로드 → 종류별 완전한 페이로드.

    base 는 {kind: payload}. 편집 항목만 덮고 나머지 컬럼은 base 를 그대로 둔다.
    이래야 매장에서 DELETE→INSERT 복원해도 컬럼이 날아가지 않는다.

    한 테이블에 행이 여럿이면 모든 행에 같은 값을 덮는다. 매장 단위 설정이라
    단말별로 갈라지면 안 된다.
    단, 행을 골라 편집하는 그룹(POS별 설정)은 고른 행에만 덮는다.
    """
    sel = S.row_select_of(gid)
    per_table, reg_vals = {}, {}
    for f in S.fields_of(gid):
        key = f["key"]
        if key not in form:
            continue
        if f.get("reg"):
            reg_vals[key] = form[key]
            continue
        if f.get("virt"):
            continue                     # 아래에서 실컬럼으로 환원
        per_table.setdefault(f["tbl"], {})[key] = form[key]

    out = {}
    for kind in S.kinds_of(gid):
        if kind == "REGISTRY":
            if reg_vals or (base.get("REGISTRY") or {}).get("_registry"):
                out["REGISTRY"] = {
                    "_registry": _apply_registry(
                        (base.get("REGISTRY") or {}).get("_registry") or {}, reg_vals, gid)
                }
            continue

        base_p = base.get(kind) or {}
        payload = {}
        for tbl in S.KIND_TABLES.get(kind, []):
            vals = per_table.get(tbl, {})
            rows = base_p.get(tbl) or []
            if rows and sel and row_id:
                # 고른 단말 행에만 덮는다. 나머지 행은 그대로 둔다.
                new_rows = [
                    _overlay_table_row(r, vals)
                    if str(r.get(sel["key"]) or "") == str(row_id) else dict(r)
                    for r in rows
                ]
            elif rows:
                new_rows = [_overlay_table_row(r, vals) for r in rows]
            elif vals:
                new_rows = [_overlay_table_row({}, vals)]
            else:
                continue
            if tbl == "shop":
                for r in new_rows:
                    r.setdefault("shop_id", DEFAULT_LOCAL_SHOP_ID)
            if tbl == "pos":
                new_rows = [_apply_phone_scn(r, form) for r in new_rows]
            payload[tbl] = new_rows
        if payload:
            out[kind] = payload
    return out


def base_payloads(conn: pyodbc.Connection, accdt_id: str, kinds=None,
                  gid: str = "") -> dict:
    """저장에 쓸 base. 기존 배포본 > 매장본 순.

    매장본이 있으면 그것이 매장의 실제 현재 값이므로 신뢰도가 높지만,
    이미 만들어 둔 배포본이 있으면 그 위에 이어서 편집해야 한다.
    """
    kinds = kinds or list(S.kinds_of(gid))
    out = {}
    for kind in kinds:
        rec = load_kind(conn, accdt_id, kind, SRC_WEBCC)
        if rec and kind == "POS" and is_pos_wildcard((rec.get("payload") or {}).get("pos")):
            shop_rec = load_kind(conn, accdt_id, kind, SRC_SHOP)
            if shop_rec:
                out[kind] = expand_pos_wildcard(rec.get("payload") or {},
                                                shop_rec.get("payload") or {})
                continue
        if not rec:
            rec = load_kind(conn, accdt_id, kind, SRC_SHOP)
        if rec:
            out[kind] = rec.get("payload") or {}
    return out


# 새 매장(매장본·배포본이 하나도 없는 매장)의 저장 바탕 — 옵션 칸만 담는 최소 행.
#   매장은 shop·pos·cube_env 를 '선언된 옵션 컬럼만 UPDATE'(로컬에 행이 없을 때만 INSERT)하고,
#   kiosk_cfg·tablet_cfg 는 기본키 UPSERT 한다 (CubeStation shop_cfg_recv_db.APPLY_MODE).
#   그래서 완전한 행이 없어도 옵션 칸만 있으면 적용된다.
#   가져오기 원본 매장의 행을 바탕으로 쓰지 않는다 — 매장명·사업자번호 같은 고유값과
#   남의 POS 목록이 딸려 가기 때문이다.
#   pos 는 여기 없다 — POS 목록을 모르므로 build_payloads 가 pos_id 없는 행 하나를 만든다.
#   매장은 pos_id 없는 행을 그 매장의 모든 POS 에 UPDATE 한다(_apply_cols 의 WHERE shop_id).
#   이 '모든 POS 공통' 행은 매장이 POS 목록을 올리면 expand_pos_wildcard 가 단말마다 펼친다.
FRESH_KEY_ROWS = {
    "shop":       lambda sid: {"shop_id": sid},     # 매장 적용 전 검증이 shop_id 를 대조한다
    "cube_env":   lambda sid: {},                   # 매장에 반드시 한 행 — UPDATE 만 한다
    "kiosk_cfg":  lambda sid: {"pos_id": "ALL"},    # POS_ID='ALL' = 매장 전체 기본값 행
    "tablet_cfg": lambda sid: {"h_id": "", "s_id": "", "shop_id": "ALL"},  # SHOP_ID='ALL' = 전 매장 기본값 행
}


def fresh_base(gid: str, shop_id: str) -> dict:
    """새 매장 저장용 base. 키 칸만 있는 행 → build_payloads 가 옵션 칸을 덮는다."""
    out = {}
    for kind in S.kinds_of(gid):
        tables = {tbl: [FRESH_KEY_ROWS[tbl](shop_id)]
                  for tbl in S.KIND_TABLES.get(kind, []) if tbl in FRESH_KEY_ROWS}
        if tables:
            out[kind] = tables
    return out


def is_pos_wildcard(rows: list) -> bool:
    """POS 행이 전부 pos_id 없는 '모든 POS 공통' 행인지 (새 매장 때 저장한 배포본)"""
    return bool(rows) and all(not str(r.get("pos_id") or "").strip() for r in rows)


def expand_pos_wildcard(webcc_p: dict, shop_p: dict) -> dict:
    """'모든 POS 공통' 행을 매장이 올린 POS 목록에 펼친다.

    새 매장 때 POS 목록 없이 저장한 배포본이, 매장이 POS 목록을 올린 뒤에도 그대로 남아
    배포본 우선 규칙 때문에 [POS별 설정]의 단말 목록이 비는 것을 막는다.
    매장 POS 행(단말 고유값 포함) 위에 공통 행의 옵션 칸만 덮는다.
    """
    rows = (webcc_p or {}).get("pos") or []
    shop_rows = (shop_p or {}).get("pos") or []
    if not is_pos_wildcard(rows) or not shop_rows:
        return webcc_p
    common = {k: v for k, v in rows[0].items() if k not in ("pos_id", "shop_id")}
    out = dict(webcc_p)
    out["pos"] = [{**r, **common} for r in shop_rows]
    return out


# ══════════════════════════════════════════════════════════
#  저장
# ══════════════════════════════════════════════════════════
def _meta_cols(shop: dict) -> tuple:
    return (
        shop.get("biz_no"), shop.get("split_no"), shop.get("shop_biz_no"),
        shop.get("h_id"), shop.get("s_id"),
    )


def _fill_blank_meta(cur, shop: dict, kind: str, src_st: str) -> None:
    """참조값(H_ID/S_ID) 중 비어 있는 것만 채운다.

    소속은 나중에 알게 되는 값이다 - ASP 자동등록 없이 인증받은 매장은 인증 등록에
    소속이 없고(accdt auth_list.php), 매장이 설정을 올릴 때 본문에서야 알 수 있다.
    그런데 내용이 그대로면 save_kind 가 UPDATE 자체를 건너뛰므로, 설정이 안정된 매장은
    참조값이 영영 비어 있게 된다. 그 경우에도 이 한 줄은 메운다.

    이미 값이 있으면 건드리지 않는다.
    """
    h_id = shop.get("h_id")
    s_id = shop.get("s_id")
    if not (h_id or s_id):
        return
    cur.execute(
        "UPDATE SHOP_CFG_SNAPSHOT "
        "   SET H_ID = CASE WHEN ISNULL(H_ID, '') = '' THEN ? ELSE H_ID END, "
        "       S_ID = CASE WHEN ISNULL(S_ID, '') = '' THEN ? ELSE S_ID END "
        " WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ? "
        "   AND ((H_ID IS NULL OR H_ID = '') OR (S_ID IS NULL OR S_ID = ''))",
        (h_id, s_id, shop["accdt_id"], kind, src_st),
    )


def save_kind(conn: pyodbc.Connection, shop: dict, kind: str, payload: dict,
              username: str, src_st: str = SRC_WEBCC,
              src_accdt_id: str = None, src_tpl_id: str = None) -> dict:
    """설정 한 종류를 UPSERT.

    내용이 그대로면 아무것도 하지 않는다(CFG_VER 을 헛되이 올리지 않는다).
    config_backup_trans.py:279 의 unchanged 판정과 같은 사상.

    반환: {changed: bool, ver: int}
    """
    accdt_id = shop["accdt_id"]
    fmt, text, raw_bytes = pack(payload)
    tag = etag_of(text)
    cnt = row_count(payload)

    cur = conn.cursor()
    cur.execute(
        "SELECT CFG_VER, CFG_ETAG FROM SHOP_CFG_SNAPSHOT WITH(NOLOCK) "
        "WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ?",
        (accdt_id, kind, src_st),
    )
    row = cur.fetchone()

    if row and (row[1] or "") == tag:
        # 본문은 그대로여도 참조값은 뒤늦게 알게 될 수 있다 (_fill_blank_meta 주석)
        _fill_blank_meta(cur, shop, kind, src_st)
        return {"changed": False, "ver": int(row[0] or 1)}

    if row:
        ver = int(row[0] or 1) + 1
        cur.execute(
            """
            UPDATE SHOP_CFG_SNAPSHOT
               SET DATA_FMT = ?, DATA_TEXT = ?, ROW_CNT = ?, RAW_BYTES = ?,
                   CFG_VER = ?, CFG_ETAG = ?, SCH_VER = ?,
                   SHOP_ID = ?, SHOP_ID_SPLIT_NO = ?, SHOP_BIZ_NO = ?, H_ID = ?, S_ID = ?,
                   SRC_ACCDT_ID = ?, SRC_TPL_ID = ?,
                   LIVE_YN = 'Y', MOD_USRID = ?, MOD_DT = GETDATE()
             WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ?
            """,
            (fmt, text, cnt, raw_bytes, ver, tag, S.SCHEMA_VER,
             *_meta_cols(shop), src_accdt_id, src_tpl_id,
             username, accdt_id, kind, src_st),
        )
    else:
        ver = 1
        cur.execute(
            """
            INSERT INTO SHOP_CFG_SNAPSHOT
              (SHOP_ACCDT_ID, BACKUP_KIND, SRC_ST,
               SHOP_ID, SHOP_ID_SPLIT_NO, SHOP_BIZ_NO, H_ID, S_ID,
               DATA_FMT, DATA_TEXT, ROW_CNT, RAW_BYTES,
               CFG_VER, CFG_ETAG, SCH_VER, APPLY_ST,
               SRC_ACCDT_ID, SRC_TPL_ID, LIVE_YN, CRET_USRID, CRET_DT)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT',
                    ?, ?, 'Y', ?, GETDATE())
            """,
            (accdt_id, kind, src_st, *_meta_cols(shop),
             fmt, text, cnt, raw_bytes, ver, tag, S.SCHEMA_VER,
             src_accdt_id, src_tpl_id, username),
        )

    write_log(cur, accdt_id, kind, "PUB" if src_st == SRC_WEBCC else "UP",
              ver, username=username)
    return {"changed": True, "ver": ver}


def publish(conn: pyodbc.Connection, accdt_id: str, kinds: list, username: str) -> int:
    """배포본을 READY 로 올린다. READY 인 것만 매장으로 내려간다."""
    cur = conn.cursor()
    n = 0
    for kind in kinds:
        cur.execute(
            "UPDATE SHOP_CFG_SNAPSHOT SET APPLY_ST = 'READY', "
            "       MOD_USRID = ?, MOD_DT = GETDATE() "
            " WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ? "
            "   AND LIVE_YN = 'Y' AND APPLY_ST <> 'READY'",
            (username, accdt_id, kind, SRC_WEBCC),
        )
        n += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
    return n


def refresh_state(conn: pyodbc.Connection, shop: dict) -> dict:
    """SHOP_CFG_STATE 를 다시 계산한다. 저장·배포 뒤에 반드시 부른다.

    CubeStation 이 폴링에서 PK 1행만 읽고 끝내기 위한 요약이다.
    """
    accdt_id = shop["accdt_id"]
    cur = conn.cursor()
    cur.execute(
        "SELECT BACKUP_KIND, CFG_VER, APPLY_ST FROM SHOP_CFG_SNAPSHOT WITH(NOLOCK) "
        " WHERE SHOP_ACCDT_ID = ? AND SRC_ST = ? AND LIVE_YN = 'Y'",
        (accdt_id, SRC_WEBCC),
    )
    rows = cur.fetchall()
    ready = [(r[0], int(r[1] or 1)) for r in rows if (r[2] or "") == "READY"]
    ready.sort()
    tag = etag_of(";".join(f"{k}:{v}" for k, v in ready))

    cur.execute("SELECT CFG_SEQ, CFG_ETAG FROM SHOP_CFG_STATE WITH(NOLOCK) "
                " WHERE SHOP_ACCDT_ID = ?", accdt_id)
    cur_row = cur.fetchone()

    if cur_row is None:
        cur.execute(
            "INSERT INTO SHOP_CFG_STATE "
            "  (SHOP_ACCDT_ID, SHOP_ID, SHOP_ID_SPLIT_NO, CFG_SEQ, CFG_ETAG, "
            "   READY_KIND_CNT, LAST_MOD_DT, CRET_DT) "
            "VALUES (?, ?, ?, 1, ?, ?, GETDATE(), GETDATE())",
            (accdt_id, shop.get("biz_no"), shop.get("split_no"), tag, len(ready)),
        )
        return {"cfg_seq": 1, "etag": tag}

    seq = int(cur_row[0] or 0)
    if (cur_row[1] or "") == tag:
        return {"cfg_seq": seq, "etag": tag}

    seq += 1
    cur.execute(
        "UPDATE SHOP_CFG_STATE "
        "   SET CFG_SEQ = ?, CFG_ETAG = ?, READY_KIND_CNT = ?, "
        "       LAST_MOD_DT = GETDATE(), MOD_DT = GETDATE() "
        " WHERE SHOP_ACCDT_ID = ?",
        (seq, tag, len(ready), accdt_id),
    )
    return {"cfg_seq": seq, "etag": tag}


def write_log(cur, accdt_id: str, kind: str, act: str, ver=None,
              pos_id: str = None, tool_ver: str = None, client_ip: str = None,
              username: str = None, msg: str = None) -> None:
    cur.execute(
        "INSERT INTO SHOP_CFG_LOG "
        "  (SHOP_ACCDT_ID, BACKUP_KIND, ACT_ST, CFG_VER, POS_ID, TOOL_VER, "
        "   CLIENT_IP, USRID, MSG) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (accdt_id, kind, act, ver, pos_id, tool_ver, client_ip, username, msg),
    )


def save_common(conn: pyodbc.Connection, kind: str, payload: dict,
                username: str, memo: str = None) -> dict:
    """전 매장 공용 배포본 UPSERT (PRINTER / COMPONENT_ENTRY).

    매장에 속하지 않고 한 벌만 존재한다. 매장 수만큼 복제하지 않기 위한 자리다.
    내용이 그대로면 버전을 올리지 않는다. 저장은 항상 DRAFT — 전 매장에 영향을
    주므로 CC 마스터가 배포를 눌러야 READY 가 된다.
    """
    fmt, text, raw_bytes = pack(payload)
    tag = etag_of(text)
    cnt = row_count(payload)

    cur = conn.cursor()
    cur.execute(
        "SELECT CFG_VER, CFG_ETAG FROM SHOP_CFG_COMMON WITH(NOLOCK) WHERE BACKUP_KIND = ?",
        kind,
    )
    row = cur.fetchone()
    if row and (row[1] or "") == tag:
        return {"changed": False, "ver": int(row[0] or 1)}

    if row:
        ver = int(row[0] or 1) + 1
        cur.execute(
            "UPDATE SHOP_CFG_COMMON "
            "   SET DATA_FMT = ?, DATA_TEXT = ?, ROW_CNT = ?, RAW_BYTES = ?, "
            "       CFG_VER = ?, CFG_ETAG = ?, APPLY_ST = 'DRAFT', MEMO = ?, "
            "       LIVE_YN = 'Y', MOD_USRID = ?, MOD_DT = GETDATE() "
            " WHERE BACKUP_KIND = ?",
            (fmt, text, cnt, raw_bytes, ver, tag, memo, username, kind),
        )
    else:
        ver = 1
        cur.execute(
            "INSERT INTO SHOP_CFG_COMMON "
            "  (BACKUP_KIND, DATA_FMT, DATA_TEXT, ROW_CNT, RAW_BYTES, "
            "   CFG_VER, CFG_ETAG, APPLY_ST, MEMO, LIVE_YN, CRET_USRID, CRET_DT) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, 'Y', ?, GETDATE())",
            (kind, fmt, text, cnt, raw_bytes, ver, tag, memo, username),
        )
    return {"changed": True, "ver": ver}


def publish_common(conn: pyodbc.Connection, kind: str, username: str) -> int:
    """공용 배포본을 READY 로 올린다. 전 매장이 다음 폴링에 받아간다."""
    cur = conn.cursor()
    cur.execute(
        "UPDATE SHOP_CFG_COMMON SET APPLY_ST = 'READY', MOD_USRID = ?, MOD_DT = GETDATE() "
        " WHERE BACKUP_KIND = ? AND LIVE_YN = 'Y' AND APPLY_ST <> 'READY'",
        (username, kind),
    )
    return cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0


# ══════════════════════════════════════════════════════════
#  가져오기 (다른 매장 / 템플릿)
# ══════════════════════════════════════════════════════════
def strip_uncopyable(form: dict, gid: str = "") -> dict:
    """다른 매장에서 가져올 때 매장 고유값을 걷어낸다.

    이게 없으면 가져오기가 사고를 낸다 — 결제 대행사 식별자, 매장비서 자격,
    장비 포트 같은 값이 그대로 넘어간다.
    """
    excluded = S.copy_excluded_keys(gid)
    return {k: v for k, v in (form or {}).items() if k not in excluded}


def copy_from_shop(conn: pyodbc.Connection, src_accdt_id: str,
                   src_st: str = SRC_WEBCC, gid: str = "") -> dict:
    """다른 매장의 설정을 폼 형태로 읽어온다 (고유값 제외).

    사업자가 바뀌어 인증번호가 새로 발급된 경우에도 이 경로로 옛 인증행에서
    그대로 이어받는다.
    """
    payloads = {}
    for kind in S.kinds_of(gid):
        rec = load_kind(conn, src_accdt_id, kind, src_st)
        if not rec:
            rec = load_kind(conn, src_accdt_id, kind,
                            SRC_SHOP if src_st == SRC_WEBCC else SRC_WEBCC)
        if rec:
            payloads[kind] = rec.get("payload") or {}
    return {
        "form": strip_uncopyable(form_from_payloads(payloads, gid), gid),
        "payloads": payloads,
        "found": bool(payloads),
    }


def load_template(conn: pyodbc.Connection, tpl_id: str, gid: str = "") -> dict:
    """표준 템플릿을 폼 형태로 읽어온다."""
    cur = conn.cursor()
    cur.execute(
        "SELECT BACKUP_KIND, DATA_FMT FROM SHOP_CFG_TPL WITH(NOLOCK) "
        " WHERE TPL_ID = ? AND LIVE_YN = 'Y' AND BACKUP_KIND <> '_ROOT'",
        tpl_id,
    )
    payloads = {}
    want = set(S.kinds_of(gid))
    # 본문은 종류별로 나눠 읽는다 (커서를 다시 쓰므로 목록을 먼저 확정)
    rows = [(k, f) for k, f in cur.fetchall() if k in want]
    for kind, fmt in rows:
        text = _read_long_text(
            cur, "SHOP_CFG_TPL",
            "TPL_ID = ? AND BACKUP_KIND = ? AND LIVE_YN = 'Y'", (tpl_id, kind))
        payloads[kind] = unpack(fmt, text)
    return {
        "form": strip_uncopyable(form_from_payloads(payloads, gid), gid),
        "payloads": payloads,
        "found": bool(payloads),
    }


def list_templates(conn: pyodbc.Connection, gid: str = "") -> list:
    """표준 템플릿 목록. gid 를 주면 그 설정 종류가 들어 있는 템플릿만.

    템플릿은 저장할 때 고른 설정 종류만 담는다(save_as_template). 종류를 가리지 않고
    보여주면 고른 뒤에야 "템플릿에 가져올 설정이 없습니다." 가 뜬다.
    """
    sql = ("SELECT r.TPL_ID, r.TPL_NM, r.BSN_TYPE, r.SORT_NO, r.MEMO "
           "  FROM SHOP_CFG_TPL r WITH(NOLOCK) "
           " WHERE r.BACKUP_KIND = '_ROOT' AND r.LIVE_YN = 'Y' ")
    params: list = []
    if gid:
        kinds = list(S.kinds_of(gid))
        sql += ("   AND EXISTS (SELECT 1 FROM SHOP_CFG_TPL k WITH(NOLOCK) "
                "                WHERE k.TPL_ID = r.TPL_ID AND k.LIVE_YN = 'Y' "
                f"                 AND k.BACKUP_KIND IN ({', '.join('?' * len(kinds))})) ")
        params += kinds
    sql += " ORDER BY r.SORT_NO, r.TPL_ID"
    cur = conn.cursor()
    cur.execute(sql, params)
    columns = [desc[0] for desc in cur.description]
    return [dict(zip(columns, row)) for row in cur.fetchall()]


# ══════════════════════════════════════════════════════════
#  매장본 vs 배포본 비교
# ══════════════════════════════════════════════════════════
def diff_forms(shop_form: dict, webcc_form: dict, gid: str = "") -> list:
    """값이 다른 항목만 추려 돌려준다. 화면에서 나란히 보여준다."""
    out = []
    for f in S.fields_of(gid):
        k = f["key"]
        a = shop_form.get(k)
        b = webcc_form.get(k)
        if (a or "") == (b or ""):
            continue
        out.append({
            "key": k, "label": f.get("label", k),
            "tab": f.get("tab"), "sec": f.get("sec"),
            "shop_val": a, "webcc_val": b,
            "shop_label": _opt_label(f, a), "webcc_label": _opt_label(f, b),
        })
    return out


def _opt_label(f: dict, val) -> str:
    for o in (f.get("opts") or []):
        if o["v"] == val:
            return o["l"]
    return "" if val is None else str(val)


# ══════════════════════════════════════════════════════════
#  표로 다루는 설정 (프린터 / 출력물 양식 / 화면 버튼)
# ══════════════════════════════════════════════════════════
def rows_from_payloads(payloads: dict, gid: str) -> list:
    """{kind: payload} → 표에 뿌릴 행 목록"""
    gr = S.grid_of(gid)
    if not gr:
        return []
    return list((payloads.get(gr["kind"]) or {}).get(gr["table"]) or [])


def build_rows_payload(rows: list, gid: str) -> dict:
    """검증된 행 목록 → 종류별 페이로드.

    표는 행 전체를 다시 쓰므로 base 를 덮을 필요가 없다. 다만 표에 없는 컬럼은
    검증 단계에서 원본을 살려 두었다(cfg_schema.validate_rows 의 keep).
    """
    gr = S.grid_of(gid)
    return {gr["kind"]: {gr["table"]: rows}}


def strip_grid_uncopyable(rows: list, gid: str) -> list:
    """다른 매장에서 가져올 때 장비 고유값(포트 등)을 비운다."""
    excluded = S.grid_copy_excluded(gid)
    if not excluded:
        return rows
    return [{k: (None if k in excluded else v) for k, v in r.items()} for r in rows]


def renumber_component(rows: list) -> list:
    """화면 버튼의 번호를 페이로드 안에서 다시 매긴다.

    component.CPT_NO 는 자동 증가 대리키이고 어디서도 참조하지 않는다.
    다른 매장에서 가져오면 번호가 겹칠 수 있으므로 1부터 새로 매긴다.
    """
    out = []
    for i, r in enumerate(rows, start=1):
        nr = dict(r)
        nr["cpt_no"] = i
        out.append(nr)
    return out


def local_shop_id(conn: pyodbc.Connection, accdt_id: str, gid: str = "") -> str:
    """매장 로컬 DB 의 매장 아이디 (CubeStation config.ini [shop] shop_id).

    표로 다루는 설정은 매장에서 'shop_id 범위 DELETE → INSERT' 로 적용된다
    (CubeStation shop_cfg_recv_db._apply_replace). 행의 shop_id 가 매장 것과 다르면
    지운 뒤 다른 매장 행으로 들어가 매장 화면에서 사라진다. 다른 매장에서 가져온
    행도 그 매장의 아이디를 달고 오므로 반드시 대상 매장 것으로 바꿔야 한다.

    매장이 직접 올린 매장본에서 읽는다. 하나도 없으면 설치 기본값.
    """
    gr = S.grid_of(gid) if gid else None
    cands = [(gr["kind"], gr["table"])] if gr else []
    cands += [("POS", "pos"), ("SHOP", "shop")]
    for kind, tbl in cands:
        rec = load_kind(conn, accdt_id, kind, SRC_SHOP)
        for r in ((rec or {}).get("payload") or {}).get(tbl) or []:
            v = str(r.get("shop_id") or "").strip()
            if v:
                return v
    return DEFAULT_LOCAL_SHOP_ID


def finalize_grid_rows(rows: list, gid: str, shop_id: str, username: str) -> list:
    """검증을 마친 표 행을 매장 INSERT 에 맞게 다듬는다.

    - 모든 행이 같은 컬럼을 갖게 한다. 매장은 첫 행의 컬럼 목록으로 전 행을 INSERT 하므로
      (_apply_replace 의 rows[0].keys()) 첫 행이 새 행이면 다른 행의 좌표·이미지 등이 날아간다.
    - shop_id 를 대상 매장 것으로 맞춘다 (local_shop_id 참고).
    - NOT NULL 인데 기본값이 없는 등록자·등록일을 새 행에 채운다. 비어 있으면 매장
      INSERT 가 실패해 그 종류 전체가 적용되지 않는다.
    """
    gr = S.grid_of(gid) or {}
    fill = gr.get("fill") or {}
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    user = (username or "WEBCC")[:20]

    keys = {"shop_id", "cret_usrid", "cret_dt"} | set(fill)
    for r in rows:
        keys.update(r.keys())

    out = []
    for r in rows:
        nr = {k: r.get(k) for k in keys}
        nr["shop_id"] = shop_id
        if not nr.get("cret_usrid"):
            nr["cret_usrid"] = user
        if not nr.get("cret_dt"):
            nr["cret_dt"] = now
        for k, v in fill.items():
            if nr.get(k) is None:
                nr[k] = v
        out.append(nr)
    return out
