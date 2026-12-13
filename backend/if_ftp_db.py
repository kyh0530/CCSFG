"""
if_ftp_db.py  –  첨부파일(FTP) 공용 모듈  [CCSFG 2026-11-09]

PB 원본: w_if_ftp_cret (ccCommonObj.pbl, '첨부 파일관리' 창) — 여러 화면이 같이 쓰는 공용 창 → 웹도 하나로
  - 한 건(입출금 내역 줄 등)에 파일 5개 (IF_FTP.iff_file_01~05). 그 건의 IFF_NO 칸이 IF_FTP (h_id, iff_st, iff_no) 를 가리킨다
  - FTP 접속 정보: COMMON (h_id, CMNM_ID 'IF_FTP', CMN_ID = 종류) — CMN_NM IP · CMN_VALUE1 포트 · CMN_VALUE2 ID · CMN_VALUE3 비밀번호
                   없으면 PB '등록된 FTP 정보가 없습니다. FTP 환경 설정을 확인하세요.'
  - FTP 폴더: '{본사}/{종류}' (f_ftp_trans·f_ftp_gets·f_ftp_del, CC-AK 센터만 본사 폴더 없음 — 신화 센터는 해당 없음)
  - 올리기(f_ftp_trans): 서버 파일 이름 = 첫 '.' 앞 + 'YYMMDDhhmmssfff' + 첫 '.' 부터 (여러 매장 같은 이름 겹침 방지)
  - 새 IF_FTP 행: iff_no = 본사·종류 MAX+1, s_id·shop_id 'ALL', live_yn 'Y' (ue_dw_validation)
  - 저장 뒤 그 건의 IFF_NO 를 IF_FTP 번호로, 파일이 하나도 없으면 NULL (ue_save)
웹: 접속 정보는 화면에 보내지 않는다. 파일 이름은 DB 값만 쓰고 경로 문자(/ \\ ..)가 섞이면 거절. 이름은 PB(Windows)와 같게 cp949 로 올림
FTP 를 쓰는 동안 센터 DB 연결을 잡지 않는다 — 라우터가 DB 작업만 get_pool_conn 으로 짧게 나눠 부른다.
사용: if_ftp_router.py (입출금 내역 등록 · 기안 관리 고정비 등록·조회·증빙 일괄 다운로드) · master_data/shop_info_rtv (매장 정보 조회 내려받기 — ftp_get)
"""

import ftplib
import io
from datetime import datetime

import pyodbc

from common_db import check_varchar_bytes

FTP_TIMEOUT = 30
MAX_BYTES = 50 * 1024 * 1024   # 한 파일 50MB 까지
SLOTS = (1, 2, 3, 4, 5)

# 첨부를 다는 건(종류)별 — 표 이름·키 칸(웹 요청 이름 → DB 칸). 화면을 붙일 때 여기에 한 줄 추가 (PB ue_save 의 Choose Case)
KINDS = {
    "EXPENSE_ENTRY": {"table": "expense_entry", "keys": (("s_id", "s_id"), ("shop_id", "shop_id"), ("dt", "bsn_dt"), ("no", "eps_no")),
                      "title": "입출금 내역"},
    # 기안 관리 > 고정비 등록 (PB tabpage_4 dw_4 clicked cpt_iff_no — pk_no = dptf_no) [2026-11-10]
    "DEPARTMENT_FIXED": {"table": "department_fixed", "keys": (("no", "dptf_no"),), "title": "고정비"},
    # 기안 관리 > 조회 탭 첨부파일(cal_iff_no)·증빙 조회 (PB pk_dt = dpte_dt, pk_no = dpte_no) [2026-11-10]
    "DEPARTMENT_ENTRY": {"table": "department_entry", "keys": (("dt", "dpte_dt"), ("no", "dpte_no")), "title": "기안"},
    # 매장 등록 (PB w_shop_cret dw_1 cal_iff_no) [2026-11-10]
    "SHOP": {"table": "shop", "keys": (("s_id", "s_id"), ("shop_id", "shop_id")), "title": "매장"},
    # 일용직 관리 > 일용직 등록 (PB w_sua_cret cal_iff_no, pk_id = sua_id) [2026-11-10]
    #   PB w_if_ftp_cret: 저장 때 파일이 2개 이상이면 사용 'Y', 아니면 'N' (li_file_chk > 1) · 내려받기·미리보기·지우기는 근태 관리자만(wf_security)
    "SUSER_ARBEIT": {"table": "suser_arbeit", "keys": (("s_id", "s_id"), ("shop_id", "shop_id"), ("id", "sua_id")), "title": "일용직",
                     "live_by_count": 2, "admin": "suw_admin_yn"},
    # 일용직 관리 > 근태 (PB w_sua_cret 근태 줄 cal_iff_no, pk_id = suser_id · pk_dt = suw_dt · pk_no = suw_no) [2026-11-10]
    "SUSER_WORK": {"table": "suser_work", "keys": (("s_id", "s_id"), ("shop_id", "shop_id"), ("dt", "suw_dt"), ("id", "suser_id"), ("no", "suw_no")),
                   "title": "일용직 근태"},
}


def kind_of(kind: str) -> dict:
    k = KINDS.get(kind)
    if not k:
        raise ValueError("첨부파일 종류 값 오류")
    return k


def safe_name(name: str) -> bool:
    return bool(name) and not any(x in name for x in ("/", "\\", "..")) and "\x00" not in name


def ftp_config(conn: pyodbc.Connection, h_id: str, kind: str):
    """COMMON IF_FTP 접속 정보 — 없으면 None"""
    cur = conn.cursor()
    cur.execute("SELECT TOP 1 cmn_nm, cmn_value1, cmn_value2, cmn_value3 FROM common WITH(NOLOCK) "
                "WHERE h_id = ? AND cmnm_id = 'IF_FTP' AND cmn_id = ?", h_id, kind)
    c = cur.fetchone()
    if not c or not str(c[0] or "").strip():
        return None
    return {"host": str(c[0]).strip(), "port": str(c[1] or "").strip(), "user": str(c[2] or "").strip(), "pw": str(c[3] or "")}


def _where(k: dict, keys: dict):
    """그 건의 WHERE (h_id 포함) — 값 목록은 부르는 쪽이 h_id 를 앞에 붙인다"""
    return " AND ".join(["h_id = ?"] + [f"{col} = ?" for _, col in k["keys"]]), [keys[nm] for nm, _ in k["keys"]]


def fetch_files(conn: pyodbc.Connection, h_id: str, kind: str, keys: dict) -> dict:
    """그 건의 첨부 목록 {exists, iff_no, files[5]} — IFF_NO 는 DB 에서 읽는다(화면 값 안 믿음)"""
    k = kind_of(kind)
    where, vals = _where(k, keys)
    cur = conn.cursor()
    cur.execute(f"SELECT iff_no FROM {k['table']} WITH(NOLOCK) WHERE {where}", h_id, *vals)
    r = cur.fetchone()
    if not r:
        return {"exists": False, "iff_no": None, "files": [""] * 5}
    iff_no = r[0]
    files = [""] * 5
    if iff_no:
        cur.execute("SELECT ISNULL(iff_file_01,''), ISNULL(iff_file_02,''), ISNULL(iff_file_03,''), ISNULL(iff_file_04,''), ISNULL(iff_file_05,'') "
                    "FROM if_ftp WITH(NOLOCK) WHERE h_id = ? AND iff_st = ? AND iff_no = ?", h_id, kind, iff_no)
        f = cur.fetchone()
        if f:
            files = [str(x or "").strip() for x in f]
    return {"exists": True, "iff_no": iff_no, "files": files}


def server_name(name: str, now: datetime = None) -> str:
    """PB f_ftp_trans 앞 단계: 첫 '.' 앞 + YYMMDDhhmmssfff + 첫 '.' 부터 (점이 없으면 시각 + 이름)"""
    now = now or datetime.now()
    ts = now.strftime("%y%m%d%H%M%S") + f"{now.microsecond // 1000:03d}"
    i = name.find(".")
    return ts + name if i < 0 else name[:i] + ts + name[i:]


def check_upload_name(name: str) -> str:
    name = (name or "").replace("\\", "/").rsplit("/", 1)[-1].strip()   # 브라우저가 경로를 붙여 보내도 이름만
    if not safe_name(name):
        raise ValueError("파일 이름을 확인하세요.")
    try:
        name.encode("cp949")
    except UnicodeEncodeError:
        raise ValueError("파일 이름에 쓸 수 없는 글자(이모지 등)가 있습니다. 이름을 바꿔 올려 주세요.") from None
    svr = server_name(name)
    check_varchar_bytes([("저장되는 파일 이름(뒤에 시각 15자가 붙음)", svr, 100)])   # IF_FTP.IFF_FILE_0N varchar(100)
    return svr


# ── FTP (PB nvo_ftp) ──
class _FTP(ftplib.FTP):
    """서버 응답 줄을 못 읽는 글자가 있어도 멈추지 않게 읽는다 [2026-12-14]
    FileZilla 서버는 cp949 이름으로 받아도 '150 … "/SHINHWA/SHOP/신화….pdf"' 처럼 응답 속 경로를 UTF-8 로 돌려준다.
    ftplib 기본은 응답을 cp949 로 엄격히 읽어 UnicodeDecodeError → 파일은 오는데 받기가 실패했다(매장 정보 조회 미리보기·다운로드).
    응답 줄은 상태 코드만 쓰므로 못 읽는 글자는 바꿔 넣는다. 보내는 명령(파일 이름)의 글자 방식은 그대로(enc)."""

    def getline(self):
        raw = self.file.buffer.readline(self.maxline + 1)
        if len(raw) > self.maxline:
            raise ftplib.Error("got more than %d bytes" % self.maxline)
        if not raw:
            raise EOFError
        line = raw.decode(self.encoding, "replace")
        if line[-2:] == "\r\n":
            line = line[:-2]
        elif line[-1:] in "\r\n":
            line = line[:-1]
        return line


def _open(cfg: dict, enc: str) -> ftplib.FTP:
    port = int(cfg["port"]) if cfg["port"].isdigit() else 21
    ftp = _FTP(timeout=FTP_TIMEOUT, encoding=enc)
    ftp.connect(cfg["host"], port)
    ftp.login(cfg["user"], cfg["pw"])
    return ftp


def _close(ftp):
    try:
        ftp.quit()
    except Exception:
        ftp.close()


def _cwd(ftp, h_id: str, kind: str):
    try:
        ftp.cwd(h_id)
        ftp.cwd(kind)
    except ftplib.error_perm as e:
        raise ValueError(f"FTP 경로를 찾을 수 없습니다. FTP 접속 경로는 [{h_id}/{kind}] 입니다.") from e   # PB f_ftp_trans 문구


def ftp_get(cfg: dict, h_id: str, kind: str, name: str) -> bytes:
    """PB f_ftp_gets — '{본사}/{종류}' 에서 받기. PB(Windows)가 cp949 로 올렸으므로 cp949 먼저, 안 되면 utf-8"""
    last = None
    for enc in ("cp949", "utf-8"):
        ftp = _open(cfg, enc)
        try:
            ftp.cwd(h_id)
            ftp.cwd(kind)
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
            _close(ftp)
    raise last


def ftp_put(cfg: dict, h_id: str, kind: str, name: str, data: bytes):
    """PB f_ftp_trans — '{본사}/{종류}' 에 올리기 (이름 cp949, 폴더가 없으면 PB 처럼 오류)"""
    ftp = _open(cfg, "cp949")
    try:
        _cwd(ftp, h_id, kind)
        ftp.storbinary(f"STOR {name}", io.BytesIO(data))
    finally:
        _close(ftp)


def ftp_delete(cfg: dict, h_id: str, kind: str, name: str) -> bool:
    """PB f_ftp_del — 지우기. 이미 없는 파일(550)이면 False (목록에서는 지운다 — 웹)"""
    for enc in ("cp949", "utf-8"):
        ftp = _open(cfg, enc)
        try:
            _cwd(ftp, h_id, kind)
            ftp.delete(name)
            return True
        except ftplib.error_perm as e:
            if not str(e).startswith("550"):
                raise
        finally:
            _close(ftp)
    return False


# ── DB 저장 (PB ue_dw_validation · ue_save) ──
def save_slot(conn: pyodbc.Connection, h_id: str, kind: str, keys: dict, slot: int, name: str, username: str) -> dict:
    """slot(1~5) 에 파일 이름 저장('' 이면 지움) → IF_FTP 행 만들기·고치기 + 그 건의 IFF_NO. 한 트랜잭션"""
    k = kind_of(kind)
    where, vals = _where(k, keys)
    col = f"iff_file_0{int(slot)}"
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    try:
        cur.execute(f"SELECT iff_no FROM {k['table']} WITH(NOLOCK) WHERE {where}", h_id, *vals)
        r = cur.fetchone()
        if not r:
            raise ValueError("내역 저장 후 파일 등록이 가능합니다. 파일 등록을 하려면 내역을 먼저 저장하세요.")   # PB 문구
        iff_no = r[0]
        if iff_no:
            cur.execute("SELECT 1 FROM if_ftp WITH(NOLOCK) WHERE h_id = ? AND iff_st = ? AND iff_no = ?", h_id, kind, iff_no)
            if not cur.fetchone():
                iff_no = None   # 가리키는 IF_FTP 행이 없으면 새로
        if not iff_no:
            if not name:
                return fetch_files(conn, h_id, kind, keys)
            cur.execute("SELECT ISNULL(MAX(iff_no), 0) + 1 FROM if_ftp WITH(NOLOCK) WHERE h_id = ? AND iff_st = ?", h_id, kind)
            iff_no = int(cur.fetchone()[0])
            cur.execute(f"""INSERT INTO if_ftp (h_id, s_id, shop_id, iff_st, iff_no, iff_id, {col}, live_yn, cret_usrid, cret_dt)
                            VALUES (?, 'ALL', 'ALL', ?, ?, '', ?, 'Y', ?, ?)""", h_id, kind, iff_no, name, username, now)
        else:
            cur.execute(f"UPDATE if_ftp SET {col} = ?, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND iff_st = ? AND iff_no = ?",
                        name, username, now, h_id, kind, iff_no)
        cur.execute("SELECT ISNULL(iff_file_01,'') + ISNULL(iff_file_02,'') + ISNULL(iff_file_03,'') + ISNULL(iff_file_04,'') + ISNULL(iff_file_05,'') "
                    "FROM if_ftp WITH(NOLOCK) WHERE h_id = ? AND iff_st = ? AND iff_no = ?", h_id, kind, iff_no)
        left = cur.fetchone()
        has_any = bool(left and str(left[0] or "").strip())
        if k.get("live_by_count"):   # SUSER_ARBEIT — 파일 수에 따라 사용 여부 (PB 그대로)
            cur.execute("SELECT CASE WHEN ISNULL(iff_file_01,'') <> '' THEN 1 ELSE 0 END + CASE WHEN ISNULL(iff_file_02,'') <> '' THEN 1 ELSE 0 END"
                        " + CASE WHEN ISNULL(iff_file_03,'') <> '' THEN 1 ELSE 0 END + CASE WHEN ISNULL(iff_file_04,'') <> '' THEN 1 ELSE 0 END"
                        " + CASE WHEN ISNULL(iff_file_05,'') <> '' THEN 1 ELSE 0 END FROM if_ftp WITH(NOLOCK) WHERE h_id = ? AND iff_st = ? AND iff_no = ?",
                        h_id, kind, iff_no)
            cnt = int((cur.fetchone() or [0])[0] or 0)
            cur.execute(f"UPDATE {k['table']} SET iff_no = ?, live_yn = ? WHERE {where}", iff_no if has_any else None,
                        "Y" if cnt >= k["live_by_count"] else "N", h_id, *vals)
        else:
            cur.execute(f"UPDATE {k['table']} SET iff_no = ? WHERE {where}", iff_no if has_any else None, h_id, *vals)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return fetch_files(conn, h_id, kind, keys)
