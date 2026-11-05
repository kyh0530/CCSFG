"""
pos_printer_cret_db.py  –  포스 프린터 관리 DB 모듈 (환경관리 > 포스 프린터 관리)  [CCSFG 2026-11-05]

PB 원본: w_pos_printer_cret (ccshop.pbl, 조상 w_ihr_dw_dw_vtc) / 메뉴 m_pos_printer_cret
  왼쪽 d_pos_printer_cret(h, s, shop, live_yn) — 매장 프린터 목록 (POS_PRINTER, PK h·s·shop·pprt_id · 1천여 행)
  오른쪽 d_pos_printer_sub_cret — 고른 프린터의 기초 정보·환경 설정 (자유 배치, 화면이 고른 줄을 보여 줌)
  브랜드 필수(PB 402), 매장은 위쪽 매장 그대로('전체'면 ALL 줄), '전체조회'(처음 켜짐) = 사용 안 함 포함
  드롭다운: 연결된 포스 d_pos_dddw_list(그 매장 POS) · 프린터 종류 d_printer_dddw_list(PRINTER 표)
저장 (PB ue_save · ue_dw_validation · ue_new):
  - 이름(pprt_nm) 필수 'NLine에 이름을 입력하세요!', 새 줄 ID 비면 채번, 새 줄 cret / 고친 줄 mod
  - 삭제 없음 (PB 조상 ue_delete 가 첫 줄에서 f_msg(603) 후 끝)
웹에서 바로잡은 것:
  - 채번: PB 는 LEFT(pprt_id, 1) = 'CC' (항상 거짓) → 늘 'P0001' 이라 두 번째 새 프린터부터 키가 겹침
    → 웹은 그 매장 'P' + 4자리 중 최대 + 1
  - 웹 보강: 칸 한도(sys.columns 바이트)·숫자(smallint), ID 중복 확인, ID 는 새 줄만 입력
"""

import pyodbc

from common_db import check_varchar_bytes
from pbdw import pbdw_db

DW = "d_pos_printer_cret"
_KEY = "h_id = ? AND s_id = ? AND shop_id = ? AND pprt_id = ?"
# 저장 칸: (화면 이름, 종류) — 바이트 한도 int · 'yn'(값 2개: on/off) · 'int'(smallint) · ('opt', 허용값)
COLS = {
    "pprt_nm": ("프린터 명칭", 50), "pos_id": ("연결된 포스", 10), "prt_id": ("프린터 종류", 10), "pprt_st": ("Pprt St", 1),
    "pprt_port_st": ("포트 종류", ("opt", ("S", "P", "D"))), "pprt_port": ("포트 번호", "int"),
    "pprt_port_bdt": ("속도", ("opt", ("9600", "19200", "38400", "115200"))),
    "pprt_driver_nm": ("윈도우 방식", 50), "pprt_driver_psr_nm": ("PSR 정의", 50),
    "pprt_csx_yn": ("돈 통 연결", ("Y", "N")), "pprt_logo_yn": ("로고 출력 사용", ("Y", "N")),
    "pprt_odr_beep_yn": ("멜로디 사용", ("Y", "N")), "pprt_odr_beep_sec": ("작동 시간", "int"),
    "pprt_odr_yn": ("주문서 출력 사용", ("Y", "N")), "pprt_odr_qty": ("주문서 매수", "int"),
    "pprt_odr_shop_yn": ("주문서 매장", ("H", "N")), "pprt_odr_pkg_yn": ("주문서 포장", ("Y", "N")), "pprt_odr_dlr_yn": ("주문서 배달", ("D", "N")),
    "pprt_bill_yn": ("계산서 출력 사용", ("Y", "N")), "pprt_bill_qty": ("계산서 매수", "int"),
    "pprt_bill_auto_st": ("계산서 출력 방법", ("opt", ("N", "Y", "O"))),
    "pprt_rct_yn": ("영수증 출력 사용", ("Y", "N")), "pprt_rct_qty": ("영수증 매수", "int"),
    "live_yn": ("사용", ("Y", "N")), "sort_no": ("순서", "int"),
}


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_all: bool) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "live_yn": "Y" if live_all else "N"}
    rows = []
    for r in pbdw_db.retrieve(conn, DW, args):
        r = dict(r)
        for k, v in r.items():
            if hasattr(v, "isoformat"):
                r[k] = v.isoformat()
        rows.append(r)
    cur = conn.cursor()
    cur.execute("SELECT pos_id, pos_nm FROM pos WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND ISNULL(live_yn, 'Y') = 'Y' "
                "ORDER BY sort_no, pos_nm, pos_id", h_id, s_id, shop_id or "ALL")
    pos = {str(a).strip(): str(b or "").strip() for a, b in cur.fetchall()}
    cur.execute("SELECT prt_id, MAX(prt_nm) FROM printer WITH(NOLOCK) WHERE ISNULL(live_yn, 'Y') = 'Y' GROUP BY prt_id ORDER BY prt_id")
    prt = {str(a).strip(): str(b or "").strip() for a, b in cur.fetchall()}
    return {"dw": DW, "args": args, "rows": rows, "dddw": {"pos_id": pos, "prt_id": prt}, "nested": {}}


def _val(ln, col, v):
    label, kind = COLS[col]
    s = None if v is None else str(v).strip()
    if s == "":
        s = None
    if kind == "int":
        if s is None:
            return None
        try:
            x = int(round(float(s.replace(",", ""))))
        except ValueError:
            raise ValueError(f"{ln}Line {label}은(는) 숫자로 입력하세요.") from None
        if not -32768 <= x <= 32767:
            raise ValueError(f"{ln}Line {label}이(가) 너무 큽니다.")
        return x
    if isinstance(kind, tuple) and kind and kind[0] == "opt":
        if s is not None and s not in kind[1]:
            raise ValueError(f"{ln}Line {label} 값이 올바르지 않습니다.")
        return s
    if isinstance(kind, tuple):   # 체크 (on, off)
        return kind[0] if s == kind[0] else kind[1]
    if s is not None:
        check_varchar_bytes([(f"{ln}Line {label}", s, kind)])
    return s


def save(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, user_id: str, rows: list) -> dict:
    """rows: [{_line, _new, pprt_id, <COLS…>}]"""
    shop_id = shop_id or "ALL"
    cur = conn.cursor()
    ins = upd = 0
    cols = list(COLS)
    try:
        for i, r in enumerate(rows or [], 1):   # PB ue_dw_validation — 이름 먼저
            if not str(r.get("pprt_nm") or "").strip():
                raise ValueError(f"{r.get('_line') or i}Line에 이름을 입력하세요!")
        next_no = None
        seen = set()
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            v = {c: _val(ln, c, r.get(c)) for c in cols}
            pid = str(r.get("pprt_id") or "").strip().upper()
            if r.get("_new"):
                if not pid:
                    if next_no is None:   # PB 채번 버그 바로잡음 — 그 매장 'P' + 4자리 최대 + 1
                        cur.execute("SELECT MAX(pprt_id) FROM pos_printer WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? "
                                    "AND pprt_id LIKE 'P[0-9][0-9][0-9][0-9]'", h_id, s_id, shop_id)
                        m = cur.fetchone()
                        last = str(m[0] or "") if m else ""
                        next_no = (int(last[1:]) if last[1:].isdigit() else 0) + 1
                    if next_no > 9999:
                        raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")   # PB 문구
                    pid = f"P{next_no:04d}"
                    next_no += 1
                else:
                    check_varchar_bytes([(f"{ln}Line ID", pid, 10)])
                if pid in seen:
                    raise ValueError(f"{ln}Line ID {pid} 가 두 번 있습니다.")
                seen.add(pid)
                cur.execute(f"SELECT COUNT(*) FROM pos_printer WITH(NOLOCK) WHERE {_KEY}", h_id, s_id, shop_id, pid)
                if cur.fetchone()[0]:
                    raise ValueError(f"{ln}Line ID {pid} 은(는) 이미 등록되어 있습니다.")
                cur.execute(f"INSERT INTO pos_printer (h_id, s_id, shop_id, pprt_id, {', '.join(cols)}, cret_usrid, cret_dt) "
                            f"VALUES (?, ?, ?, ?, {', '.join('?' * len(cols))}, ?, GETDATE())",
                            h_id, s_id, shop_id, pid, *[v[c] for c in cols], user_id)
                ins += 1
            else:
                if not pid:
                    raise ValueError(f"{ln}Line ID 를 알 수 없습니다. 다시 조회하세요.")
                sets = ", ".join(f"{c} = ?" for c in cols)
                cur.execute(f"UPDATE pos_printer SET {sets}, mod_usrid = ?, mod_dt = GETDATE() WHERE {_KEY}",
                            *[v[c] for c in cols], user_id, h_id, s_id, shop_id, pid)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}
