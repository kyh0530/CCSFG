"""
POS 공용 마스터 - DB 함수

전 매장이 같은 목록을 쓰는 두 가지를 다룬다. 매장에 속하지 않으므로
매장별 설정(SHOP_CFG_SNAPSHOT)이 아니라 SHOP_CFG_COMMON 에 한 벌만 둔다.

  PRINTER         프린터 기종별 제어코드   (로컬 테이블 printer)
  COMPONENT_ENTRY POS 기능 카탈로그        (로컬 테이블 component_entry)

컬럼 정의 근거: H:\\a.dev\\CubeStation\\참조\\posdb\\전체table.sql
"""
import pyodbc

from shop_cfg import cfg_store as C

# 종류 → (로컬 테이블명, 화면에 보일 컬럼 정의)
#   key   : 로컬 컬럼명(소문자, 페이로드 규약)
#   label : 화면 헤더
#   len   : 문자열 최대 길이 (실물 DDL 기준)
COMMON_KINDS = {
    "PRINTER": {
        "table": "printer",
        "label": "프린터 기종",
        "pk": "prt_id",
        "columns": [
            {"key": "prt_id",           "label": "기종 코드",   "len": 10,  "width": 90,  "required": True},
            {"key": "prt_nm",           "label": "기종명",      "len": 50,  "width": 150},
            {"key": "prt_row_cp",       "label": "한줄 자릿수", "type": "num", "width": 90},
            {"key": "prt_spc_cp",       "label": "공백 자릿수", "type": "num", "width": 90},
            {"key": "prt_bs_val",       "label": "기본값",      "len": 30,  "width": 100},
            {"key": "prt_nml_val",      "label": "보통",        "len": 30,  "width": 90},
            {"key": "prt_dbl_val",      "label": "확대",        "len": 30,  "width": 90},
            {"key": "prt_wdt_val",      "label": "가로확대",    "len": 30,  "width": 90},
            {"key": "prt_hgt_val",      "label": "세로확대",    "len": 30,  "width": 90},
            {"key": "prt_cut_val",      "label": "커팅",        "len": 30,  "width": 90},
            {"key": "prt_aln_l_val",    "label": "왼쪽정렬",    "len": 30,  "width": 90},
            {"key": "prt_aln_c_val",    "label": "중앙정렬",    "len": 30,  "width": 90},
            {"key": "prt_aln_r_val",    "label": "오른쪽정렬",  "len": 30,  "width": 90},
            {"key": "prt_logo_val",     "label": "로고",        "len": 30,  "width": 90},
            {"key": "prt_line_u_val",   "label": "밑줄",        "len": 30,  "width": 90},
            {"key": "prt_beep_on_val",  "label": "부저 켬",     "len": 30,  "width": 90},
            {"key": "prt_beep_off_val", "label": "부저 끔",     "len": 30,  "width": 90},
            {"key": "prt_csx_val",      "label": "돈통",        "len": 30,  "width": 90},
            {"key": "prt_invert_val",   "label": "반전",        "len": 30,  "width": 90},
            {"key": "prt_bold_val",     "label": "굵게",        "len": 30,  "width": 90},
            {"key": "prt_barcode_val",  "label": "바코드",      "len": 50,  "width": 110},
            {"key": "sort_no",          "label": "순번",        "type": "num", "width": 70},
            {"key": "live_yn",          "label": "사용",        "len": 1,   "width": 60},
            {"key": "memo",             "label": "메모",        "len": 200, "width": 160},
        ],
        "tip": "제어코드는 3자리 10진수를 이어 붙인 문자열입니다 (예: 027064).",
    },
    "COMPONENT_ENTRY": {
        "table": "component_entry",
        "label": "기능 카탈로그",
        "pk": "pk",
        "columns": [
            {"key": "pk",           "label": "번호",     "type": "num", "width": 70, "readonly": True},
            {"key": "cmnp_id",      "label": "영역",     "len": 20,  "width": 170, "required": True},
            {"key": "cmn_id",       "label": "기능 코드", "len": 20,  "width": 150, "required": True},
            {"key": "ce_name",      "label": "표시명",   "len": 100, "width": 170},
            {"key": "ce_image",     "label": "이미지",   "len": 100, "width": 140},
            {"key": "ce_image_on",  "label": "이미지(눌림)", "len": 100, "width": 140},
            {"key": "sort_no",      "label": "순번",     "type": "num", "width": 70},
            {"key": "live_yn",      "label": "사용",     "len": 1,   "width": 60},
            {"key": "memo",         "label": "메모",     "len": 200, "width": 160},
        ],
        "tip": "영역(CMNP_ID)이 화면 위치, 기능 코드(CMN_ID)가 버튼 동작입니다. "
               "화면 버튼 설정의 기능 선택지가 이 목록에서 나옵니다.",
    },
}

# 그리드에 안 보이지만 매장 복원에 필요한 컬럼 — 저장 시 기존 값을 보존한다
_KEEP_COLUMNS = {
    "PRINTER": ["if_id", "info", "cret_usrid", "cret_dt", "mod_usrid", "mod_dt"],
    "COMPONENT_ENTRY": ["if_id", "info", "cret_usrid", "cret_dt", "mod_usrid", "mod_dt"],
}


def kind_meta() -> list:
    """화면이 그리드를 그릴 때 쓰는 정의"""
    return [
        {"kind": k, "table": v["table"], "label": v["label"],
         "pk": v["pk"], "columns": v["columns"], "tip": v.get("tip", "")}
        for k, v in COMMON_KINDS.items()
    ]


def fetch_common(conn: pyodbc.Connection, kind: str) -> dict:
    """공용 마스터 한 종류를 행 목록으로 돌려준다."""
    spec = COMMON_KINDS.get(kind)
    if not spec:
        raise ValueError(f"알 수 없는 종류입니다: {kind}")

    rec = C.load_common(conn, kind)
    rows = (rec.get("payload") or {}).get(spec["table"]) or [] if rec else []
    return {
        "kind": kind, "table": spec["table"],
        "rows": rows,
        "ver": rec.get("CFG_VER") if rec else None,
        "apply_st": rec.get("APPLY_ST") if rec else None,
        "row_cnt": rec.get("ROW_CNT") if rec else 0,
        "mod_dt": rec.get("MOD_DT") if rec else None,
        "exists": bool(rec),
    }


def _validate_rows(kind: str, rows: list) -> list:
    """길이·필수·중복을 확인하고 정규화한다.

    JSON 저장이라 DB 가 검사해주지 않으므로 여기서 막는다. 매장에 내려간 뒤
    로컬 INSERT 에서 터지면 원인을 찾기 어렵다.
    """
    spec = COMMON_KINDS[kind]
    by_key = {c["key"]: c for c in spec["columns"]}
    pk = spec["pk"]

    out, seen, errors = [], set(), []
    for i, raw in enumerate(rows or [], start=1):
        row = {}
        for key, col in by_key.items():
            if col.get("readonly") and key not in raw:
                continue
            val = raw.get(key)
            if val is None or val == "":
                row[key] = None
                if col.get("required"):
                    errors.append(f"{i}행 {col['label']}: 반드시 입력해야 합니다")
                continue
            if col.get("type") == "num":
                try:
                    row[key] = int(float(val))
                except (TypeError, ValueError):
                    errors.append(f"{i}행 {col['label']}: 숫자만 입력할 수 있습니다")
                continue
            text = str(val).strip()
            if col.get("len") and len(text) > col["len"]:
                errors.append(
                    f"{i}행 {col['label']}: {col['len']}자를 넘을 수 없습니다 (현재 {len(text)}자)")
                continue
            row[key] = text

        # 그리드에 없는 컬럼은 원본 값을 그대로 살린다 (매장 복원에 필요)
        for key in _KEEP_COLUMNS.get(kind, []):
            if key in raw:
                row[key] = raw[key]

        key_val = row.get(pk)
        if key_val is not None:
            if key_val in seen:
                errors.append(f"{i}행 {by_key[pk]['label']}: 중복된 값입니다 ({key_val})")
            seen.add(key_val)
        out.append(row)

    if errors:
        raise ValueError(" / ".join(errors[:5]))
    return out


def save_common_rows(conn: pyodbc.Connection, kind: str, rows: list,
                     username: str) -> dict:
    """공용 마스터 저장. 저장은 항상 DRAFT — 배포는 따로 눌러야 한다."""
    spec = COMMON_KINDS.get(kind)
    if not spec:
        raise ValueError(f"알 수 없는 종류입니다: {kind}")

    clean = _validate_rows(kind, rows)
    payload = {spec["table"]: clean}
    r = C.save_common(conn, kind, payload, username)
    conn.commit()
    return {"changed": r["changed"], "ver": r["ver"], "rows": len(clean)}


def publish_common_kind(conn: pyodbc.Connection, kind: str, username: str) -> dict:
    if kind not in COMMON_KINDS:
        raise ValueError(f"알 수 없는 종류입니다: {kind}")
    n = C.publish_common(conn, kind, username)
    conn.commit()
    return {"published": n}
