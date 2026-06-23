"""
상품 이미지 등록 - FastAPI 라우터
/api/goods-image-cret 경로
이미지 파일 업로드 → FTP 전송 → DB 저장
"""
import os
import ftplib
import io
import pyodbc
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, Request, UploadFile, File
from fastapi.responses import StreamingResponse

from common_db import get_db
from master_data.goods_image_cret_db import (
    fetch_minor_list, fetch_goods_list, fetch_image_info,
    insert_file_dtl, update_file_dtl, delete_file_dtl,
)

router = APIRouter(prefix="/api/goods-image-cret", tags=["상품이미지등록"])

# ── FTP 접속 정보 ──
FTP_HOST = 'ccg.cube-tech.co.kr'
FTP_PORT = 119
FTP_USER = 'ccgftp'
FTP_PASS = 'ccGftp202#'

MAX_FILE_SIZE = 10 * 1024 * 1024   # 원본 10MB 허용 (리사이즈 후 100~200KB 수준)
MAX_WIDTH = 800
ASPECT_W, ASPECT_H = 4, 3
JPEG_QUALITY = 85


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _ftp_connect():
    """FTP 연결"""
    ftp = ftplib.FTP()
    ftp.connect(FTP_HOST, FTP_PORT, timeout=30)
    ftp.login(FTP_USER, FTP_PASS)
    ftp.encoding = 'utf-8'
    return ftp


def _ftp_ensure_dir(ftp, dirname):
    """FTP 디렉토리 존재 확인, 없으면 생성 (중첩 경로는 단계별 생성)

    대부분의 FTP 서버는 MKD 로 다단계 경로(예: 'CC/0001')를 한 번에 만들지 못해
    부모 폴더가 없으면 550(Could not create directory)을 반환한다.
    경로를 '/'로 나눠 각 단계마다 cwd 시도 → 없으면 mkd 후 진입.
    """
    for part in dirname.split('/'):
        if not part:
            continue
        try:
            ftp.cwd(part)
        except ftplib.error_perm:
            ftp.mkd(part)
            ftp.cwd(part)


def _ftp_upload(file_data: bytes, server_filename: str, folder: str):
    """FTP 파일 업로드"""
    ftp = _ftp_connect()
    try:
        _ftp_ensure_dir(ftp, folder)
        ftp.storbinary(f'STOR {server_filename}', io.BytesIO(file_data))
    finally:
        ftp.quit()


def _ftp_delete(server_filename: str, folder: str):
    """FTP 파일 삭제"""
    ftp = _ftp_connect()
    try:
        ftp.cwd(folder)
        ftp.delete(server_filename)
    except ftplib.error_perm:
        pass  # 파일 없으면 무시
    finally:
        ftp.quit()


def _ftp_download(server_filename: str, folder: str) -> bytes:
    """FTP 파일 다운로드"""
    ftp = _ftp_connect()
    try:
        pwd = ftp.pwd()
        print(f"[ftp-download] pwd={pwd}, folder={folder}, file={server_filename}")
        try:
            dirs = ftp.nlst()
            print(f"[ftp-download] root dirs: {dirs[:30]}")
        except Exception as e2:
            print(f"[ftp-download] nlst error: {e2}")
        ftp.cwd(folder)
        buf = io.BytesIO()
        ftp.retrbinary(f'RETR {server_filename}', buf.write)
        return buf.getvalue()
    finally:
        ftp.quit()


# ── 이미지 전처리 (CubeStation 매장 표시와 동일하게: EXIF 보정 + 4:3 크롭 + 800px 리사이즈) ──
def _prepare_image(file_bytes: bytes):
    """원본 바이트 → EXIF 보정 + RGB 변환 + 4:3 중앙 크롭 된 PIL Image"""
    # 지연 import: Pillow 미설치 환경에서도 앱(로그인 등) 기동을 막지 않도록 함수 내부에서 import
    from PIL import Image, ImageOps
    img = Image.open(io.BytesIO(file_bytes))
    try:
        img = ImageOps.exif_transpose(img)
    except Exception:
        pass
    if img.mode in ("RGBA", "P"):
        img = img.convert("RGB")
    w, h = img.size
    target_ratio = ASPECT_W / ASPECT_H
    current_ratio = w / h
    if abs(current_ratio - target_ratio) > 0.01:
        if current_ratio > target_ratio:
            # 가로가 넓음 → 좌우 자르기
            new_w = int(h * target_ratio)
            left = (w - new_w) // 2
            img = img.crop((left, 0, left + new_w, h))
        else:
            # 세로가 길음 → 상하 자르기
            new_h = int(w / target_ratio)
            top = (h - new_h) // 2
            img = img.crop((0, top, w, top + new_h))
    return img


def _resize_image(file_bytes: bytes) -> tuple[bytes, int, int]:
    """원본 → 4:3 크롭 + 800px 리사이즈 → JPEG bytes 반환"""
    from PIL import Image
    img = _prepare_image(file_bytes)
    if img.width > MAX_WIDTH:
        new_h = int(MAX_WIDTH * ASPECT_H / ASPECT_W)
        img = img.resize((MAX_WIDTH, new_h), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=JPEG_QUALITY)
    return buf.getvalue(), img.width, img.height


# ── 소분류 목록 조회 ──
@router.get("/minor-list")
def get_minor_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


# ── 상품 목록 조회 ──
@router.get("/goods-list")
def get_goods_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 조회 오류: {e}") from e


# ── 상품 이미지 정보 조회 ──
@router.get("/image-info")
def get_image_info(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gd_id:   str = Query(..., description="상품 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_image_info(conn, h_id, s_id, shop_id, gd_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"이미지 정보 조회 오류: {e}") from e


# ── 이미지 파일 다운로드 (FTP → 프론트 프록시) ──
@router.get("/image-download")
def download_image(
    request: Request,
    server_file_nm: str = Query(..., description="서버 파일명"),
    h_id:           str = Query(..., description="본사 ID"),
    shop_id:        str = Query(..., description="매장 ID (FTP 폴더)"),
):
    _get_username(request)
    try:
        ftp_folder = f"{h_id}/{shop_id}"
        print(f"[image-download] folder={ftp_folder}, file={server_file_nm}")
        data = _ftp_download(server_file_nm, ftp_folder)
        # 확장자로 content-type 판별
        ext = server_file_nm.rsplit('.', 1)[-1].lower() if '.' in server_file_nm else 'jpg'
        ct_map = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png',
                  'gif': 'image/gif', 'bmp': 'image/bmp'}
        content_type = ct_map.get(ext, 'image/jpeg')
        return StreamingResponse(io.BytesIO(data), media_type=content_type)
    except Exception as e:
        print(f"[image-download] ERROR: {e}")
        raise HTTPException(status_code=500, detail=f"이미지 다운로드 오류: {e}") from e


# ── 이미지 업로드 (파일 → FTP 전송 → DB 저장) ──
@router.post("/upload")
def upload_image(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gd_id:   str = Query(..., description="상품 ID"),
    file: UploadFile = File(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        # 원본 읽기 (크기 검증: 원본 10MB 상한)
        raw_bytes = file.file.read()
        if len(raw_bytes) > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=400,
                detail=f"원본 파일이 10MB를 초과합니다. (현재: {len(raw_bytes) // 1024}KB)")

        # 4:3 중앙 크롭 + 800px 리사이즈 (JPEG q85) — CubeStation 매장 표시와 동일하게 전처리
        try:
            processed_bytes, _w, _h = _resize_image(raw_bytes)
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"이미지 처리 실패: {e}") from e
        file_size = len(processed_bytes)

        # 서버 파일명: shop_id + 날짜시간 + .jpg 강제 (원본 확장자 무시)
        original_name = file.filename or 'image.jpg'   # 사용자 원본 파일명 (히스토리용)
        now_str = datetime.now().strftime('%y%m%d%H%M%S%f')[:17]
        server_filename = f"{shop_id}{now_str}.jpg"

        # 기존 이미지 정보 조회
        existing = fetch_image_info(conn, h_id, s_id, shop_id, gd_id)

        # FTP 업로드 (리사이즈된 결과를 업로드, 폴더: h_id/shop_id)
        ftp_folder = f"{h_id}/{shop_id}"
        _ftp_upload(processed_bytes, server_filename, ftp_folder)

        if existing and existing.get('file_dtl_no'):
            # 기존 이미지가 있으면 → FTP에서 이전 파일 삭제 + DB UPDATE
            old_server_file = existing.get('server_file_nm', '')
            if old_server_file:
                try:
                    _ftp_delete(old_server_file, ftp_folder)
                except Exception:
                    pass
            update_file_dtl(conn, existing['file_dtl_no'],
                            original_name, server_filename, file_size, username,
                            h_id, s_id, shop_id, gd_id)
            file_dtl_no = existing['file_dtl_no']
        else:
            # 신규 INSERT
            file_dtl_no = insert_file_dtl(conn, h_id, s_id, shop_id, gd_id,
                                          original_name, server_filename,
                                          file_size, username)

        return {"success": True, "file_dtl_no": file_dtl_no,
                "server_file_nm": server_filename, "file_size": file_size}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"이미지 업로드 오류: {e}") from e


# ── 이미지 삭제 (FTP 삭제 + DB 삭제) ──
@router.delete("/delete")
def delete_image(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gd_id:   str = Query(..., description="상품 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        existing = fetch_image_info(conn, h_id, s_id, shop_id, gd_id)
        if not existing or not existing.get('file_dtl_no'):
            raise HTTPException(status_code=400, detail="삭제할 이미지가 없습니다.")

        # FTP 파일 삭제 (폴더: h_id/shop_id)
        ftp_folder = f"{h_id}/{shop_id}"
        server_file_nm = existing.get('server_file_nm', '')
        if server_file_nm:
            try:
                _ftp_delete(server_file_nm, ftp_folder)
            except Exception:
                pass

        # DB 삭제
        delete_file_dtl(conn, existing['file_dtl_no'], h_id, s_id, shop_id, gd_id)

        return {"success": True, "message": "이미지가 삭제되었습니다."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"이미지 삭제 오류: {e}") from e
