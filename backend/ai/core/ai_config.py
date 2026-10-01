"""AI 공통 기반 - 환경변수 설정

main.py 는 라우터를 import 한 뒤에 load_dotenv() 를 호출한다 (main.py:43).
그래서 모듈 맨 위에서 os.getenv 로 읽으면 .env 값을 못 보고 기본값이 된다.
모든 설정은 함수로 감싸 **요청 시점에** 읽는다.

backend/.env 에 넣는 키
  WEBCC_AI_ENABLED          N 이면 AI 기능 전체 차단 (기본 Y)
  WEBCC_AI_DB_HOST/PORT     MariaDB (기본 127.0.0.1 / 3306)
  WEBCC_AI_DB_USER/NAME     기본 webcc_ai / webcc_ai
  WEBCC_AI_DB_PASSWORD      db_scripts/ai_common_mariadb_create.sql 에서 정한 비밀번호
  OPENAI_API_KEY            GPT 계열 (OpenAI 음성 합성 OPENAI_TTS 도 같은 키)
  ANTHROPIC_API_KEY         Claude 계열
  GOOGLE_TTS_API_KEY        Google Cloud 음성 합성 (GOOGLE_TTS — 쓸 때만)
  WEBCC_AI_TIMEOUT_SEC      AI 호출 1회 타임아웃 (기본 45)
  WEBCC_AI_MAX_CONCURRENT   동시에 나가는 AI 호출 수 (기본 4)
  WEBCC_AI_KRW_PER_USD      금액 한도(AMT) 계산용 환율 (기본 1400 — 관리 화면 원 환산과 같은 값)

API 키는 DB 에 저장하지 않는다 (.env 에만).
"""
import os


def _int(name: str, default: int) -> int:
    try:
        return int((os.getenv(name, "") or "").strip() or default)
    except ValueError:
        return default


def ai_enabled() -> bool:
    return (os.getenv("WEBCC_AI_ENABLED", "Y") or "Y").strip().upper() != "N"


def mariadb_configured() -> bool:
    return bool((os.getenv("WEBCC_AI_DB_PASSWORD", "") or "").strip())


def mariadb_params() -> dict:
    return {
        "host": (os.getenv("WEBCC_AI_DB_HOST", "") or "127.0.0.1").strip(),
        "port": _int("WEBCC_AI_DB_PORT", 3306),
        "user": (os.getenv("WEBCC_AI_DB_USER", "") or "webcc_ai").strip(),
        "password": os.getenv("WEBCC_AI_DB_PASSWORD", "") or "",
        "database": (os.getenv("WEBCC_AI_DB_NAME", "") or "webcc_ai").strip(),
    }


def api_key(engine_cd: str) -> str:
    """엔진별 API 키. 없으면 '' (그 엔진은 건너뛰고 폴백으로 넘어간다)."""
    name = {"OPENAI": "OPENAI_API_KEY", "ANTHROPIC": "ANTHROPIC_API_KEY",
            "OPENAI_TTS": "OPENAI_API_KEY", "GOOGLE_TTS": "GOOGLE_TTS_API_KEY"}.get(engine_cd or "")
    return (os.getenv(name, "") or "").strip() if name else ""


def timeout_sec() -> int:
    return max(5, _int("WEBCC_AI_TIMEOUT_SEC", 45))


def max_concurrent() -> int:
    return max(1, _int("WEBCC_AI_MAX_CONCURRENT", 4))


def krw_per_usd() -> float:
    """금액 한도(AMT)용 환율. 모델 단가는 달러라 원으로 바꿔 한도에서 뺀다."""
    try:
        v = float((os.getenv("WEBCC_AI_KRW_PER_USD", "") or "").strip() or 1400)
        return v if v > 0 else 1400.0
    except ValueError:
        return 1400.0


def fallback_log_path() -> str:
    """MariaDB 에 사용량 기록을 못 남겼을 때 대신 적는 파일 (backend/logs/ai_usage_fallback.jsonl)."""
    backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return os.path.join(backend_dir, "logs", "ai_usage_fallback.jsonl")
