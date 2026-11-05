"""
shop_info_rtv_db.py  –  매장 정보 조회 DB·FTP 모듈 (환경관리 > 매장 정보 조회)  [CCSFG 2026-11-04]

PB 원본: w_shop_info_cret (ccshop.pbl) / 메뉴 m_매장정보조회 — 보이는 탭 '매장 기본 문서' 1개 (부서·지사 탭 숨김)
  d_ftp_shop(h_id) — 첨부 문서가 있는 매장(SHOP.iff_no = IF_FTP.iff_no, iff_st 'SHOP') · 사업자번호 · 매장정보 · 첨부파일 1~5
  버튼 [다운로드]·[미리보기] (dw_1.buttonclicked) → FTP 에서 받음. [올리기]는 PB 에서도 '업로드 기능을 사용할 수 없습니다.', 삭제 버튼 없음
  FTP 접속 정보: COMMON (h_id, CMNM_ID 'IF_FTP', CMN_ID 'SHOP') — CMN_NM IP · CMN_VALUE1 포트 · CMN_VALUE2 ID · CMN_VALUE3 비밀번호
                 없으면 PB '등록된 FTP 정보가 없습니다. FTP 환경 설정을 확인하세요.'
  FTP 폴더: f_ftp_gets — '{본사ID}\\SHOP' (CC-AK 센터만 'SHOP')
  PB 메뉴는 CC1 센터에서만 열림(m_main_menu) — 웹은 센터로 막지 않고 FTP 정보가 없으면 위 안내
웹: 비밀번호 등 접속 정보는 화면에 보내지 않는다. 파일 이름은 DB 값만 쓰고 경로 문자(/ \\ ..)가 섞이면 거절.
"""

import ftplib
import io

import pyodbc

from pbdw import pbdw_db

DW = "d_ftp_shop"
FTP_TIMEOUT = 30
MAX_BYTES = 50 * 1024 * 1024   # 한 파일 50MB 까지


def fetch_list(conn: pyodbc.Connection, h_id: str) -> dict:
    args = {"h_id": h_id}
    return {"dw": DW, "args": args, "rows": [dict(r) for r in pbdw_db.retrieve(conn, DW, args)], "nested": {}}


def fetch_target(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, no: int):
    """(FTP 접속 정보 dict 또는 None, 파일 이름) — no 1~5"""
    col = f"iff_file_0{int(no)}"   # 1~5 는 라우터가 확인
    cur = conn.cursor()
    cur.execute(f"SELECT ISNULL(f.{col}, '') FROM shop s WITH(NOLOCK) JOIN if_ftp f WITH(NOLOCK) "
                "ON f.h_id = s.h_id AND f.iff_no = s.iff_no AND f.iff_st = 'SHOP' "
                "WHERE s.h_id = ? AND s.s_id = ? AND s.shop_id = ?", h_id, s_id, shop_id)
    r = cur.fetchone()
    name = str(r[0] or "").strip() if r else ""
    cur.execute("SELECT TOP 1 cmn_nm, cmn_value1, cmn_value2, cmn_value3 FROM common WITH(NOLOCK) "
                "WHERE h_id = ? AND cmnm_id = 'IF_FTP' AND cmn_id = 'SHOP'", h_id)
    c = cur.fetchone()
    cfg = None
    if c and str(c[0] or "").strip():
        cfg = {"host": str(c[0]).strip(), "port": str(c[1] or "").strip(), "user": str(c[2] or "").strip(), "pw": str(c[3] or "")}
    return cfg, name


def safe_name(name: str) -> bool:
    return bool(name) and not any(x in name for x in ("/", "\\", "..")) and "\x00" not in name


def ftp_get(cfg: dict, h_id: str, name: str) -> bytes:
    """PB f_ftp_gets — '{본사}\\SHOP' 폴더에서 받기. 파일 이름은 PB(Windows) 가 cp949 로 올렸으므로 cp949 먼저, 안 되면 utf-8"""
    port = int(cfg["port"]) if cfg["port"].isdigit() else 21
    folders = [h_id, "SHOP"]   # PB: CC-AK 센터만 본사 폴더 없이 'SHOP' — 신화 센터는 해당 없음
    last = None
    for enc in ("cp949", "utf-8"):
        ftp = ftplib.FTP(timeout=FTP_TIMEOUT, encoding=enc)
        try:
            ftp.connect(cfg["host"], port)
            ftp.login(cfg["user"], cfg["pw"])
            for f in folders:
                ftp.cwd(f)
            buf = io.BytesIO()

            def put(b):
                if buf.tell() + len(b) > MAX_BYTES:
                    raise ValueError("파일이 너무 큽니다 (50MB 까지).")
                buf.write(b)
            ftp.retrbinary(f"RETR {name}", put)
            return buf.getvalue()
        except ftplib.error_perm as e:   # 550 = 폴더·파일 없음 → 다른 글자 방식으로 한 번 더
            last = e
        finally:
            try:
                ftp.quit()
            except Exception:
                ftp.close()
    raise last
