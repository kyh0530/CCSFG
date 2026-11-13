"""
if_ftp_router.py  –  첨부파일(FTP) 공용 API  [CCSFG 2026-11-09]
PB 원본: w_if_ftp_cret ('첨부 파일관리' 공용 창) / DB·FTP: if_ftp_db.py / 화면: frontend/src/IfFtpDialog.jsx
  GET  /api/if-ftp/files   — 그 건의 첨부 5칸
  POST /api/if-ftp/upload  — 한 칸 올리기 (multipart: kind·h_id·…·slot·file)
  POST /api/if-ftp/delete  — 한 칸 지우기
  GET  /api/if-ftp/file    — 내려받기 / view=true 면 브라우저에서 열기(미리보기)
그 건 = kind(종류) + h_id + 키(s_id·shop_id·dt·no …, if_ftp_db.KINDS). 권한: 그 건의 본사·브랜드·매장이 로그인 범위인지(check_session_scope)
예외: Depends(get_db) 대신 풀 연결을 짧게 빌린다 — FTP 주고받기(최대 30초) 동안 센터 DB 세션을 잡지 않게 (CLAUDE.md §0-4)
"""

import ftplib
import logging
import mimetypes
from urllib.parse import quote

from fastapi import APIRouter, Body, File, Form, HTTPException, Query, Request, Response, UploadFile

from common_db import _extract_cc_id_from_request, check_session_scope, get_pool_conn, is_cc_user
from if_ftp_db import (KINDS, MAX_BYTES, SLOTS, check_upload_name, fetch_files, ftp_config, ftp_delete, ftp_get, ftp_put,
                       kind_of, safe_name, save_slot)
from pbdw.pbdw_db import _conv_arg

router = APIRouter(prefix="/api/if-ftp", tags=["첨부파일"])
logger = logging.getLogger(__name__)


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _target(request: Request, kind: str, h_id: str, raw: dict):
    """(session, keys) — 종류 확인 + 키 값 변환 + 권한"""
    session = _session(request)
    try:
        k = kind_of(kind)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    keys = {}
    for nm, _ in k["keys"]:
        v = str(raw.get(nm) or "").strip()
        if not v:
            raise HTTPException(status_code=400, detail="내역 저장 후 파일 등록이 가능합니다. 파일 등록을 하려면 내역을 먼저 저장하세요.")   # PB 문구
        if nm == "dt":
            v = _conv_arg(v[:10], "datetime")
        elif nm == "no":
            try:
                v = int(v)
            except ValueError:
                raise HTTPException(status_code=400, detail="번호 값 오류") from None
        keys[nm] = v
    check_session_scope(session, h_id, str(raw.get("s_id") or session.get("s_id") or ""), str(raw.get("shop_id") or "ALL"))
    return session, keys


def _admin_check(session: dict, kind: str):
    """PB wf_security — 종류에 관리자 칸이 있으면(SUSER_ARBEIT: 근태 관리자) 내려받기·미리보기·지우기는 그 관리자만. CC 계정은 통과"""
    col = KINDS.get(kind, {}).get("admin")
    if col and not is_cc_user(session) and str(session.get(col) or "N").strip().upper() != "Y":
        raise HTTPException(status_code=403, detail="권한이 없어 해당 기능을 사용할 수 없습니다. 관리자에게 문의해 주세요.")   # PB 문구


def _cfg(request: Request, h_id: str, kind: str):
    with get_pool_conn(_extract_cc_id_from_request(request)) as conn:
        cfg = ftp_config(conn, h_id, kind)
    if not cfg:
        raise HTTPException(status_code=404, detail="등록된 FTP 정보가 없습니다.\nFTP 환경 설정을 확인하세요.")   # PB 문구
    return cfg


def _ftp_error(e: Exception, where: str):
    if isinstance(e, ftplib.error_perm) and str(e).startswith("530"):
        return HTTPException(status_code=502, detail="FTP 로그인에 실패했습니다. FTP 환경 설정(아이디·비밀번호)을 확인하세요.")
    if isinstance(e, ValueError):
        return HTTPException(status_code=400, detail=str(e))
    logger.exception("[if-ftp] %s 실패", where)
    return HTTPException(status_code=502, detail=f"FTP 접속에 실패 하였습니다! 인터넷 및 서버 환경을 점검하세요. ({e})")


@router.get("/files")
def get_files(request: Request, kind: str = Query(..., description="종류 (EXPENSE_ENTRY …)"), h_id: str = Query(..., description="본사 ID"),
              s_id: str = Query("", description="브랜드 ID"), shop_id: str = Query("", description="매장 ID"),
              dt: str = Query("", description="일자"), no: str = Query("", description="번호"),
              id: str = Query("", description="ID (일용직 sua_id · 근태 suser_id)")):
    session, keys = _target(request, kind, h_id, {"s_id": s_id, "shop_id": shop_id, "dt": dt, "no": no, "id": id})
    try:
        with get_pool_conn(_extract_cc_id_from_request(request)) as conn:
            d = fetch_files(conn, h_id, kind, keys)
            d["ftp_ready"] = ftp_config(conn, h_id, kind) is not None
        col = KINDS.get(kind, {}).get("admin")   # 창이 내려받기·지우기 버튼을 막을지
        d["can_read"] = not col or is_cc_user(session) or str(session.get(col) or "N").strip().upper() == "Y"
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/upload")
async def post_upload(request: Request, kind: str = Form(...), h_id: str = Form(...), s_id: str = Form(""), shop_id: str = Form(""),
                      dt: str = Form(""), no: str = Form(""), id: str = Form(""), slot: int = Form(...), file: UploadFile = File(...)):
    # 파일 받기(UploadFile.read)만 async — DB·FTP 는 아래 동기 함수에서 (CLAUDE.md §2 def 원칙의 예외: 업로드 본문 읽기)
    data = await file.read(MAX_BYTES + 1)
    return _upload(request, kind, h_id, {"s_id": s_id, "shop_id": shop_id, "dt": dt, "no": no, "id": id}, slot, file.filename or "", data)


def _upload(request, kind, h_id, raw, slot, filename, data):
    session, keys = _target(request, kind, h_id, raw)
    if slot not in SLOTS:
        raise HTTPException(status_code=400, detail="파일 칸 번호 오류 (1~5)")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="파일이 너무 큽니다 (50MB 까지).")
    if not data:
        raise HTTPException(status_code=400, detail="빈 파일은 올릴 수 없습니다.")
    try:
        svr = check_upload_name(filename)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    with get_pool_conn(_extract_cc_id_from_request(request)) as conn:   # 그 건이 있는지 먼저 (FTP 에 올리기 전에)
        cur = fetch_files(conn, h_id, kind, keys)
    if not cur["exists"]:
        raise HTTPException(status_code=400, detail="내역 저장 후 파일 등록이 가능합니다. 파일 등록을 하려면 내역을 먼저 저장하세요.")
    if cur["files"][slot - 1]:
        raise HTTPException(status_code=400, detail="이미 파일이 있는 칸입니다. 지운 뒤 올리세요.")
    cfg = _cfg(request, h_id, kind)
    try:
        ftp_put(cfg, h_id, kind, svr, data)
    except Exception as e:
        raise _ftp_error(e, "올리기") from e
    try:
        with get_pool_conn(_extract_cc_id_from_request(request)) as conn:
            return save_slot(conn, h_id, kind, keys, slot, svr, session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"첨부파일을 저장하는 도중 오류가 발생하였습니다. 잠시 후 다시 시도하세요. ({e})") from e


@router.post("/delete")
def post_delete(request: Request, body: dict = Body(...)):
    """{kind, h_id, s_id, shop_id, dt, no, id, slot}"""
    kind, h_id = str(body.get("kind") or ""), str(body.get("h_id") or "")
    session, keys = _target(request, kind, h_id, body)
    _admin_check(session, kind)
    try:
        slot = int(body.get("slot"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="파일 칸 번호 오류 (1~5)") from None
    if slot not in SLOTS:
        raise HTTPException(status_code=400, detail="파일 칸 번호 오류 (1~5)")
    with get_pool_conn(_extract_cc_id_from_request(request)) as conn:
        cur = fetch_files(conn, h_id, kind, keys)
    name = cur["files"][slot - 1] if cur["exists"] else ""
    if not name:
        raise HTTPException(status_code=404, detail="파일이 존재 하지 않습니다!")   # PB 문구
    if safe_name(name):
        cfg = _cfg(request, h_id, kind)
        try:
            ftp_delete(cfg, h_id, kind, name)   # FTP 에 이미 없으면(550) 목록에서만 지운다
        except Exception as e:
            raise _ftp_error(e, "지우기") from e
    try:
        with get_pool_conn(_extract_cc_id_from_request(request)) as conn:
            return save_slot(conn, h_id, kind, keys, slot, "", session.get("username", ""))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"첨부파일을 저장하는 도중 오류가 발생하였습니다. 잠시 후 다시 시도하세요. ({e})") from e


@router.get("/file")
def get_file(request: Request, kind: str = Query(...), h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query(""),
             dt: str = Query(""), no: str = Query(""), id: str = Query(""), slot: int = Query(..., ge=1, le=5),
             view: bool = Query(False, description="true = 브라우저에서 열기(미리보기)")):
    session, keys = _target(request, kind, h_id, {"s_id": s_id, "shop_id": shop_id, "dt": dt, "no": no, "id": id})
    _admin_check(session, kind)
    with get_pool_conn(_extract_cc_id_from_request(request)) as conn:
        cur = fetch_files(conn, h_id, kind, keys)
    name = cur["files"][slot - 1] if cur["exists"] else ""
    if not name:
        raise HTTPException(status_code=404, detail="파일이 존재 하지 않습니다!")   # PB 문구
    if not safe_name(name):
        raise HTTPException(status_code=400, detail="파일 이름이 올바르지 않습니다.")
    cfg = _cfg(request, h_id, kind)
    try:
        data = ftp_get(cfg, h_id, kind, name)
    except ftplib.error_perm as e:
        if str(e).startswith("530"):
            raise _ftp_error(e, "받기") from e
        raise HTTPException(status_code=404, detail=f"FTP 에 파일이 없습니다. ({h_id}/{kind}/{name})") from e
    except Exception as e:
        raise _ftp_error(e, "받기") from e
    ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
    disp = "inline" if view else "attachment"
    return Response(content=data, media_type=ctype,
                    headers={"Content-Disposition": f"{disp}; filename*=UTF-8''{quote(name)}", "Cache-Control": "no-store"})


ZIP_MAX_ITEMS = 300
ZIP_MAX_BYTES = 500 * 1024 * 1024   # 한 번에 500MB 까지


@router.post("/zip")
def post_zip(request: Request, body: dict = Body(...)):
    """일괄 다운로드 (PB 기안 관리 증빙 조회 pb_dn) — {kind, h_id, items: [{s_id, shop_id, dt, no, prefix}]}
    → 고른 건들의 첨부를 zip 하나로. 파일 이름 = prefix + '_' + 파일 (PB bill_no + '_' + 파일). 못 받은 파일은 zip 안 '_못받은파일.txt'"""
    import io
    import zipfile
    kind = str(body.get("kind") or "")
    h_id = str(body.get("h_id") or "")
    items = list(body.get("items") or [])
    if not items:
        raise HTTPException(status_code=400, detail="다운로드 할 자료가 없습니다.")   # PB 문구
    if len(items) > ZIP_MAX_ITEMS:
        raise HTTPException(status_code=400, detail=f"한 번에 {ZIP_MAX_ITEMS}건까지 받을 수 있습니다. 나눠서 받으세요.")
    targets = []
    for it in items:
        session, keys = _target(request, kind, h_id, it)
        _admin_check(session, kind)
        targets.append((keys, str(it.get("prefix") or "").strip()))
    with get_pool_conn(_extract_cc_id_from_request(request)) as conn:
        found = [(fetch_files(conn, h_id, kind, k), p) for k, p in targets]
    names = [(p, n) for f, p in found if f["exists"] for n in f["files"] if n]
    if not names:
        raise HTTPException(status_code=404, detail="다운로드 할 자료가 없습니다.")   # PB 문구
    cfg = _cfg(request, h_id, kind)
    buf = io.BytesIO()
    total, ok, fail, used = 0, 0, [], set()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for prefix, name in names:
            if not safe_name(name):
                fail.append(f"{name} (이름 오류)")
                continue
            try:
                data = ftp_get(cfg, h_id, kind, name)
            except Exception as e:   # 없는 파일·연결 오류 — 나머지는 계속
                fail.append(f"{name} ({e})")
                continue
            total += len(data)
            if total > ZIP_MAX_BYTES:
                raise HTTPException(status_code=400, detail="받을 파일이 너무 큽니다(500MB 초과). 나눠서 받으세요.")
            arc = f"{prefix}_{name}" if prefix else name
            base, n = arc, 1
            while arc in used:   # 같은 이름이면 (2) 붙임
                n += 1
                arc = f"({n}) {base}"
            used.add(arc)
            z.writestr(arc, data)
            ok += 1
        if fail:
            z.writestr("_못받은파일.txt", "\r\n".join(fail).encode("utf-8-sig"))
    if not ok:
        raise HTTPException(status_code=404, detail="FTP 에서 받은 파일이 없습니다.\n" + "\n".join(fail[:5]))
    return Response(content=buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(kind + '_첨부.zip')}",
                             "X-File-Count": str(ok), "X-File-Fail": str(len(fail)), "Cache-Control": "no-store"})
