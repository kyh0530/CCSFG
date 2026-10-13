"""
shop_direct/qr_router.py — cubeQR 전용 직접 호출 라우터

cubeQR (별도 서버, 카페24 호스팅) 가 webCC 마스터 데이터를 풀(pull) 하거나
주문 결과를 푸시할 때 사용. 매장 단위 QR 전용 토큰(SHOP_QR_API_TOKEN) 으로 인증.

인증:
  shop_token_auth.get_qr_shop_db (require_app("CUBEQR") + DB 연결)
  - X-Shop-App 헤더가 CUBEQR 인 요청만 통과
  - 다른 단말(CubeStation 등) 토큰으로 이 라우터 호출 시 403

엔드포인트:
  GET /api/shop-direct/qr/ping         토큰 검증/연결 확인용 (운영 단계 디버깅)
  GET /api/shop-direct/qr/table-board  테이블 전광판(CC STABLE 점유 상태) — 턴오버·이전 손님 차단·테이블 주문내역
  GET /api/shop-direct/qr/table-status 좌석 현황(분류·배치·점유·요약) — cubeQR 어드민 [좌석 현황] 배치도
  GET /api/shop-direct/qr/menu         고객 메뉴(분류·상품·세트 구성·번역·태블릿 설정) — cubeQR 이 매장별 1분 캐시
  GET /api/shop-direct/qr/goods-image  상품 원본 이미지 바이트 — cubeQR 이 gd_img_file_no 바뀐 상품만 호출
  (주문 콜백 등은 별도 PR 에서 추가)
"""
from __future__ import annotations

import ftplib
import logging

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Response

from common_db import get_pool_conn
from shop_token_auth import get_qr_shop_db, require_app
from shop_direct.qr_db import fetch_table_board, fetch_qr_menu, fetch_qr_goods_image_file
from business.rt_sales_mix_db import fetch_table_status
from master_data.goods_image_cret_router import _ftp_download

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/shop-direct/qr", tags=["매장직접-cubeQR"])


@router.get("/ping")
def qr_ping(ctx: dict = Depends(require_app("CUBEQR"))):
    """cubeQR 토큰 검증 확인용. 인증 성공 시 매장 식별자 echo.

    cubeQR 가 webCC 와 연결되었는지 헬스 체크할 때 호출.
    실제 로직은 없으므로 DB 연결도 잡지 않음 — 토큰 검증만.
    """
    return {
        "ok": True,
        "cc_id":   ctx["cc_id"],
        "h_id":    ctx["h_id"],
        "s_id":    ctx["s_id"],
        "shop_id": ctx["shop_id"],
        "app":     ctx["app"],
    }


@router.get("/table-board")
def qr_table_board(
    table_id: str = Query("", description="테이블 ID (빈값=매장 전체)"),
    ctx: dict = Depends(require_app("CUBEQR")),
    conn: pyodbc.Connection = Depends(get_qr_shop_db),
):
    """테이블 전광판 — CubeStation 이 올린 CC STABLE 점유 상태 (매장 토큰의 매장만).

    cubeQR 이 짧게 캐시해 테이블 턴오버·이전 손님 주문 차단·테이블 주문내역 표시에 쓴다.
    """
    try:
        tables = fetch_table_board(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], table_id or "")
        return {"ok": True, "tables": tables}
    except Exception as e:
        logger.exception("[shop-direct] qr/table-board 실패")
        raise HTTPException(status_code=500, detail=f"테이블 전광판 조회 오류: {e}") from e


@router.get("/table-status")
def qr_table_status(
    ctx: dict = Depends(require_app("CUBEQR")),
    conn: pyodbc.Connection = Depends(get_qr_shop_db),
):
    """좌석 현황 — 실시간 판매 분석 [테이블] 탭과 같은 데이터 (매장 토큰의 매장만).

    분류(minors)·좌석 배치·점유 상태(seats)·요약(summary). cubeQR 어드민 [좌석 현황] 이
    webCC 와 같은 배치도를 그릴 때 쓴다. 실시간 테이블 현황을 끈 매장은 enabled=False.
    """
    try:
        data = fetch_table_status(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"])
        return {"ok": True, **data}
    except Exception as e:
        logger.exception("[shop-direct] qr/table-status 실패")
        raise HTTPException(status_code=500, detail=f"좌석 현황 조회 오류: {e}") from e


@router.get("/menu")
def qr_menu(
    ctx: dict = Depends(require_app("CUBEQR")),
    conn: pyodbc.Connection = Depends(get_qr_shop_db),
):
    """고객 메뉴 — 분류(categories)·상품(goods)·세트 구성(set_items) 한 번에 (매장 토큰의 매장만).

    노출 = 상품 등록 "QR 연동" + 소분류 QR 연동, 태블릿 상품 관리(goods_tablet)는 덮어쓰기·숨기기만.
    goods[].tablet 은 goods_tablet 행이 없으면 null. 쿼리 파라미터 없음.
    """
    try:
        data = fetch_qr_menu(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"])
        return {"ok": True, **data}
    except Exception as e:
        logger.exception("[shop-direct] qr/menu 실패")
        raise HTTPException(status_code=500, detail=f"메뉴 조회 오류: {e}") from e


# 파일 앞부분(매직 넘버)으로 실제 형식 판별 — 확장자와 내용이 다른 파일 대비
_IMAGE_SIGNATURES = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
    (b"BM", "image/bmp"),
)
_IMAGE_EXT_TYPES = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
                    "gif": "image/gif", "bmp": "image/bmp", "webp": "image/webp"}


def _image_media_type(data: bytes, file_nm: str) -> str:
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    for sig, media_type in _IMAGE_SIGNATURES:
        if data.startswith(sig):
            return media_type
    ext = file_nm.rsplit(".", 1)[-1].lower() if "." in file_nm else ""
    return _IMAGE_EXT_TYPES.get(ext, "application/octet-stream")


@router.get("/goods-image")
def qr_goods_image(
    gd_id: str = Query(..., description="상품 ID"),
    ctx: dict = Depends(require_app("CUBEQR")),
):
    """상품 원본 이미지 바이트 (매장 토큰의 매장 상품만, 크기 조절 없음).

    상품이 없거나 이미지 미등록·FTP 에 파일 없음 → 404. 파일 찾는 방법은 상품 이미지 등록 화면과 같다
    (FTP {h_id}/{shop_id}/ 아래 goods.gd_img_path, 비어 있으면 sys_file_dtl).
    """
    h_id, s_id, shop_id = ctx["h_id"], ctx["s_id"], ctx["shop_id"]
    # 예외: get_qr_shop_db(Depends) 대신 풀 연결을 짧게 빌린다.
    # Depends 연결은 응답이 끝날 때까지 잡혀 있어 FTP 내려받기(최대 30초) 동안 센터 DB 세션을 점유하게 된다.
    try:
        with get_pool_conn(ctx["cc_id"]) as conn:
            file_nm = fetch_qr_goods_image_file(conn, h_id, s_id, shop_id, gd_id.strip())
    except Exception as e:
        logger.exception("[shop-direct] qr/goods-image 조회 실패")
        raise HTTPException(status_code=500, detail=f"상품 이미지 조회 오류: {e}") from e

    # 파일명은 매장 폴더 안의 이름만 허용 (경로가 섞인 값으로 다른 매장 폴더를 읽지 않도록)
    if not file_nm or "/" in file_nm or "\\" in file_nm or ".." in file_nm:
        raise HTTPException(status_code=404, detail="상품 이미지가 없습니다.")

    try:
        data = _ftp_download(file_nm, f"{h_id}/{shop_id}")
    except ftplib.error_perm as e:
        if str(e).startswith("550"):   # 폴더·파일 없음
            raise HTTPException(status_code=404, detail="상품 이미지 파일이 없습니다.") from e
        logger.exception("[shop-direct] qr/goods-image FTP 실패")
        raise HTTPException(status_code=500, detail=f"상품 이미지 다운로드 오류: {e}") from e
    except Exception as e:
        logger.exception("[shop-direct] qr/goods-image FTP 실패")
        raise HTTPException(status_code=500, detail=f"상품 이미지 다운로드 오류: {e}") from e

    if not data:
        raise HTTPException(status_code=404, detail="상품 이미지 파일이 비어 있습니다.")
    return Response(content=data, media_type=_image_media_type(data, file_nm))
