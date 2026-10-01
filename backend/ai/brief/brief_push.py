"""AI 매출 브리핑 - 알림 시각 확인 (webCC 서버 안, 1분마다)

브리핑은 화면에서 누를 때 만든다 (2026-10-01 사용자 — 배치·작업 스케줄러 관리 부담 대신).
여기서는 "○○ 브리핑을 들어 보세요" 알림만 보낸다 — AI·음성 호출이 없어 비용·부하가 없다.
  · 대상: 설정에서 시점을 하나라도 체크해 저장한 매장·본사 (ai_brief_target.brief_use_yn='Y')
  · 시점: ai_brief_target_slot 의 체크(use_yn)·수신 시각(send_time). 이 서버 .env WEBCC_CENTER_IDS 의 센터만
  · 수신 시각이 되면 보내고, LATE_LIMIT_MIN 분이 지나면 보내지 않는다 (서버가 멈췄다 다시 뜰 때 뒤늦은 알림 방지)
  · 한 번만: brief_store.claim_push 가 DB 에서 원자적으로 잡는다 (서버 재시작·여러 프로세스여도 중복 없음)
켜고 끄기: .env WEBCC_BRIEF_PUSH=N 이면 돌지 않는다 (기본 Y).
main.py lifespan 이 start() / stop() 을 부른다. 패키지·공통 DB 가 없으면 조용히 쉰다.
"""
import logging
import os
import threading
from datetime import datetime, timedelta

log = logging.getLogger(__name__)

_INTERVAL_SEC = 60
_stop = threading.Event()
_thread = None


def _enabled() -> bool:
    return (os.getenv("WEBCC_BRIEF_PUSH", "Y") or "Y").strip().upper() != "N"


def _center_ids() -> list:
    return [s.strip().upper() for s in os.getenv("WEBCC_CENTER_IDS", "").split(",") if s.strip()]


def run_once(now: datetime = None) -> int:
    """지금 보낼 알림을 보낸다 → 보낸 알림 수."""
    from ai.brief import brief_core, brief_store
    now = now or datetime.now()
    c = brief_store.cfg()
    late = timedelta(minutes=brief_store.cfg_int(c, "LATE_LIMIT_MIN", 120))
    n = 0
    for t in brief_store.list_active_targets(_center_ids()):
        key = (t["cc_id"], t["h_id"], t["s_id"], t["shop_id"])
        try:
            for pl in brief_core.slot_plans(t, now, c):
                if pl["use_yn"] != "Y" or not (pl["send_dt"] <= now <= pl["send_dt"] + late):
                    continue
                if not brief_core.candidate_sections(t, pl["slot"]["slot_cd"]):
                    continue
                bid = brief_store.claim_push(pl["brief_date"], key, pl["slot"]["slot_cd"],
                                             "H" if key[3] == "ALL" else "S", t.get("target_nm"))
                if not bid:
                    continue
                row = brief_store.get_log_by_id(bid)
                cnt = brief_core.push_brief(t, row)
                n += 1
                log.info("브리핑 알림 %s %s → 기기 %d대", key, pl["slot"]["slot_cd"], cnt)
        except Exception as e:
            log.warning("브리핑 알림 처리 오류 %s: %s", key, e)
    return n


def _loop():
    while not _stop.wait(_INTERVAL_SEC):
        try:
            run_once()
        except Exception as e:          # 공통 DB 장애·설정 없음 등 — 다음 분에 다시
            log.debug("브리핑 알림 확인 건너뜀: %s", e)


def start():
    global _thread
    if not _enabled() or (_thread and _thread.is_alive()):
        return
    _stop.clear()
    _thread = threading.Thread(target=_loop, name="ai-brief-push", daemon=True)
    _thread.start()


def stop():
    _stop.set()
