"""
stock_alert.py – 재고 부족 알림 스케줄러

동작:
  1. CUBE_ACCDT에서 push_subscription (alert_stock_yn='Y') 구독자 조회
  2. 구독자의 shop_ids별로 센터 DB에서 재고 부족 상품 조회
     (stk_st='Y' AND gd_safety_stk_qty > 0 AND stk_qty <= gd_safety_stk_qty)
  3. pywebpush로 푸시 알림 발송
  4. 중복 알림 방지: 같은 상품에 대해 하루에 1회만 발송

실행:
  python stock_alert.py            (직접 실행)
  Windows 작업 스케줄러에 등록      (정기 실행)

환경변수 (.env):
  WEBCC_AUTH_DB_CONN_STR   : CUBE_ACCDT 연결
  WEBCC_CENTER_IDS         : 센터 ID 목록 (CC1,CC2,...)
  WEBCC_CENTER_DB_CONN_STR_XX : 센터별 업무 DB 연결
  VAPID_PUBLIC_KEY         : VAPID 공개키
  VAPID_PRIVATE_KEY        : VAPID 비밀키
"""

import os
import sys
import json
import logging
from datetime import datetime, date

# .env 로드 (backend/ 디렉토리 기준)
script_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, script_dir)

from dotenv import load_dotenv
load_dotenv(os.path.join(script_dir, '.env'))

import pyodbc
from pywebpush import webpush, WebPushException

# ── 로깅 설정 ──
log_dir = os.path.join(script_dir, 'logs')
os.makedirs(log_dir, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.FileHandler(
            os.path.join(log_dir, f'stock_alert_{date.today().strftime("%Y%m%d")}.log'),
            encoding='utf-8'
        ),
        logging.StreamHandler(),
    ]
)
logger = logging.getLogger(__name__)


# ── DB 연결 헬퍼 ──

def _connect(conn_str: str):
    conn = pyodbc.connect(conn_str, timeout=30)
    # cp949로 먼저 시도, 실패 시 utf-16-le (nvarchar 직접 읽기)
    try:
        conn.setdecoding(pyodbc.SQL_CHAR, encoding='cp949')
        conn.setdecoding(pyodbc.SQL_WCHAR, encoding='cp949')
        conn.setencoding(encoding='cp949')
    except Exception:
        pass
    return conn


def _connect_utf(conn_str: str):
    """유니코드 데이터 읽기용 연결 (센터 DB — 상품명/매장명 조회)"""
    conn = pyodbc.connect(conn_str, timeout=30)
    conn.setdecoding(pyodbc.SQL_CHAR, encoding='utf-16-le')
    conn.setdecoding(pyodbc.SQL_WCHAR, encoding='utf-16-le')
    conn.setencoding(encoding='utf-8')
    return conn


def _get_center_ids():
    return [
        s.strip().upper()
        for s in os.getenv('WEBCC_CENTER_IDS', '').split(',')
        if s.strip()
    ]


def _get_center_conn_str(cc_id: str) -> str:
    safe_id = ''.join(c if c.isalnum() else '_' for c in cc_id.upper())
    return os.getenv(f'WEBCC_CENTER_DB_CONN_STR_{safe_id}', '')


# ── 1. 구독자 조회 (CUBE_ACCDT) ──

def fetch_subscribers(auth_conn, current_hour: str):
    """alert_stock_yn='Y'이고 현재 시간이 alert_hours에 포함된 구독자 목록
    current_hour: 현재 시간 2자리 (예: '09', '15')"""
    cur = auth_conn.cursor()
    cur.execute("""
        SELECT usrid, h_id, s_id, shop_ids, endpoint, p256dh, auth
        FROM push_subscription WITH(NOLOCK)
        WHERE alert_stock_yn = 'Y'
          AND ',' + ISNULL(alert_hours, '') + ',' LIKE '%,' + ? + ',%'
    """, (current_hour,))
    columns = [desc[0] for desc in cur.description]
    return [dict(zip(columns, row)) for row in cur.fetchall()]


# ── 2. 재고 부족 상품 조회 (센터 DB) ──

def fetch_low_stock(center_conn, h_id: str, s_id: str, shop_ids_str: str):
    """stk_qty <= gd_safety_stk_qty 인 상품 조회"""
    cur = center_conn.cursor()

    # shop_ids 파싱
    if shop_ids_str == 'ALL' or not shop_ids_str:
        shop_filter = ''
        params = [h_id, s_id]
    else:
        shop_list = [s.strip() for s in shop_ids_str.split(',') if s.strip()]
        if not shop_list:
            return []
        placeholders = ','.join(['?'] * len(shop_list))
        shop_filter = f'AND g.shop_id IN ({placeholders})'
        params = [h_id, s_id] + shop_list

    sql = f"""
        SELECT g.shop_id, s.shop_nm, g.gd_id, g.gd_nm,
               g.stk_qty, g.gd_safety_stk_qty
        FROM goods g WITH(NOLOCK)
        JOIN shop s WITH(NOLOCK)
            ON g.h_id = s.h_id AND g.s_id = s.s_id AND g.shop_id = s.shop_id
        WHERE g.h_id = ? AND g.s_id = ?
          AND g.stk_st = 'Y'
          AND g.live_yn = 'Y'
          AND ISNULL(g.gd_safety_stk_qty, 0) > 0
          AND g.stk_qty <= g.gd_safety_stk_qty
          {shop_filter}
        ORDER BY g.shop_id, g.gd_nm
    """
    cur.execute(sql, params)
    columns = [desc[0] for desc in cur.description]
    return [dict(zip(columns, row)) for row in cur.fetchall()]


# ── 3. 중복 알림 방지 (당일 발송 기록) ──

def _alert_log_path():
    return os.path.join(log_dir, f'stock_alert_sent_{date.today().strftime("%Y%m%d")}.json')


def load_sent_today():
    """오늘 이미 발송한 (usrid, shop_id, gd_id) 세트"""
    path = _alert_log_path()
    if not os.path.exists(path):
        return set()
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return set(tuple(x) for x in json.load(f))
    except Exception:
        return set()


def save_sent_today(sent_set):
    path = _alert_log_path()
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(list(sent_set), f, ensure_ascii=False)


# ── 4. 푸시 발송 ──

def send_push(endpoint: str, p256dh: str, auth_key: str, payload: dict):
    """Web Push 알림 1건 발송, 응답 코드 반환"""
    vapid_private = os.getenv('VAPID_PRIVATE_KEY', '')
    vapid_claims = {
        'sub': os.getenv('VAPID_SUBJECT', 'mailto:admin@cube-tech.co.kr'),
    }

    subscription_info = {
        'endpoint': endpoint,
        'keys': {
            'p256dh': p256dh,
            'auth': auth_key,
        }
    }

    resp = webpush(
        subscription_info=subscription_info,
        data=json.dumps(payload, ensure_ascii=False),
        vapid_private_key=vapid_private,
        vapid_claims=vapid_claims,
        ttl=86400,  # 24시간 유지 (FCM이 전달될 때까지 보관)
        headers={'Urgency': 'high'},
    )
    return resp


# ── 메인 실행 ──

def main():
    logger.info('=== 재고 부족 알림 스케줄러 시작 ===')

    auth_conn_str = os.getenv('WEBCC_AUTH_DB_CONN_STR', '')
    if not auth_conn_str:
        logger.error('WEBCC_AUTH_DB_CONN_STR 설정 없음')
        return

    # 구독자 조회 (현재 시간 기준 필터)
    current_hour = datetime.now().strftime('%H')
    logger.info(f'현재 시간: {current_hour}시')
    auth_conn = _connect(auth_conn_str)
    try:
        subscribers = fetch_subscribers(auth_conn, current_hour)
    finally:
        auth_conn.close()

    if not subscribers:
        logger.info('구독자 없음 (알림 시간 외 또는 미구독) — 종료')
        return

    logger.info(f'구독자 {len(subscribers)}건')

    # 중복 방지 로드
    sent_today = load_sent_today()
    new_sent = set()

    # 구독자를 (h_id, s_id) 기준으로 그룹핑 → 센터 DB 연결 최소화
    from collections import defaultdict
    groups = defaultdict(list)
    for sub in subscribers:
        groups[(sub['h_id'], sub['s_id'])].append(sub)

    center_ids = _get_center_ids()
    total_sent = 0
    total_skip = 0

    for (h_id, s_id), subs in groups.items():
        # h_id/s_id에 해당하는 센터 찾기: 모든 센터를 순회
        connected = False
        for cc_id in center_ids:
            conn_str = _get_center_conn_str(cc_id)
            if not conn_str:
                continue

            try:
                center_conn = _connect_utf(conn_str)
            except Exception as e:
                logger.warning(f'센터 {cc_id} 연결 실패: {e}')
                continue

            try:
                # 해당 센터에 h_id/s_id가 있는지 확인
                cur = center_conn.cursor()
                cur.execute("""
                    SELECT TOP 1 1 FROM subsidiary WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ?
                """, (h_id, s_id))
                if not cur.fetchone():
                    continue

                connected = True
                logger.info(f'센터 {cc_id} — h_id={h_id}, s_id={s_id}')

                for sub in subs:
                    shop_ids_str = sub['shop_ids'] or 'ALL'

                    # 재고 부족 상품 조회
                    low_items = fetch_low_stock(center_conn, h_id, s_id, shop_ids_str)
                    if not low_items:
                        continue

                    # 중복 제거 (오늘 이미 발송한 상품 제외)
                    new_items = []
                    for item in low_items:
                        key = (sub['usrid'], item['shop_id'], item['gd_id'])
                        if key in sent_today:
                            total_skip += 1
                        else:
                            new_items.append(item)
                            new_sent.add(key)

                    if not new_items:
                        continue

                    # 매장별로 그룹핑 → 매장당 알림 1건
                    from collections import OrderedDict
                    by_shop = OrderedDict()
                    for item in new_items:
                        sid = item['shop_id']
                        if sid not in by_shop:
                            by_shop[sid] = {'shop_nm': item['shop_nm'], 'items': []}
                        by_shop[sid]['items'].append(item)

                    for shop_id, group in by_shop.items():
                        items = group['items']
                        shop_nm = group['shop_nm']

                        # 본문: 상품 3개까지 표시 + 나머지 "외 N건"
                        lines = []
                        for it in items[:3]:
                            stk = int(it['stk_qty']) if it['stk_qty'] else 0
                            safe = int(it['gd_safety_stk_qty']) if it['gd_safety_stk_qty'] else 0
                            lines.append(f"· {it['gd_nm']}: {stk}개 (안전재고 {safe}개)")
                        if len(items) > 3:
                            lines.append(f"  외 {len(items) - 3}건")

                        payload = {
                            'title': f"⚠️ 재고 부족 — {shop_nm} ({len(items)}건)",
                            'body': '\n'.join(lines),
                            'tag': f"stock_{shop_id}",
                            'url': '/webcc-mobile/',
                        }

                        try:
                            resp = send_push(sub['endpoint'], sub['p256dh'], sub['auth'], payload)
                            status_code = getattr(resp, 'status_code', 'N/A')
                            total_sent += 1
                            logger.info(f'  발송: {sub["usrid"]} ← [{shop_nm}] {len(items)}건 (HTTP {status_code})')
                            for it in items:
                                stk = int(it['stk_qty']) if it['stk_qty'] else 0
                                safe = int(it['gd_safety_stk_qty']) if it['gd_safety_stk_qty'] else 0
                                logger.info(f'    - {it["gd_nm"]} ({stk}/{safe})')
                        except WebPushException as e:
                            status = getattr(e, 'response', None)
                            status_code = status.status_code if status else 'N/A'
                            if status_code in (404, 410):
                                logger.warning(f'  구독 만료(삭제): {sub["usrid"]} endpoint={sub["endpoint"][:50]}...')
                                try:
                                    cleanup_conn = _connect(auth_conn_str)
                                    cur2 = cleanup_conn.cursor()
                                    cur2.execute("""
                                        DELETE FROM push_subscription
                                        WHERE usrid = ?
                                          AND endpoint_hash = CONVERT(VARBINARY(32), HASHBYTES('SHA2_256', CAST(? AS NVARCHAR(4000))))
                                    """, (sub['usrid'], sub['endpoint']))
                                    cleanup_conn.commit()
                                    cleanup_conn.close()
                                except Exception:
                                    pass
                            else:
                                logger.error(f'  발송 실패({status_code}): {sub["usrid"]} — {e}')
                        except Exception as e:
                            logger.error(f'  발송 오류: {sub["usrid"]} — {e}')

                break  # 센터 찾았으면 다음 그룹으로

            finally:
                center_conn.close()

        if not connected:
            logger.warning(f'h_id={h_id}, s_id={s_id} — 해당 센터를 찾을 수 없음')

    # 발송 기록 저장
    sent_today.update(new_sent)
    save_sent_today(sent_today)

    logger.info(f'=== 완료: 발송 {total_sent}건, 중복 스킵 {total_skip}건 ===')


if __name__ == '__main__':
    main()
