"""AI 공통 기반 - 공통 관문 (AiJob)

모든 AI 기능 라우터는 이 순서를 그대로 따른다.

    job = AiJob(session, 'GOODS_TRANS', cc_id, h_id, s_id, shop_id, req_id=...)
    with get_pool_conn(cc_id) as conn:      # 센터 DB 는 짧게
        job.open(conn, allow_trial=True)    # 범위 → 기능 on/off → 사용 허용(또는 무료 체험) → 한도 결정 (불가면 AiDenied)
        ... 원문 조회 ...
    got = job.reserve(n)                    # 한도 원자적 예약 (남은 만큼만)
    ... ai_engine.call_json(...) ...        # AI 호출 동안 센터 DB 연결을 잡고 있지 않는다
    job.refund(got - used)                  # 안 쓴 만큼 환불
    job.log(prompt_kd=..., ...)             # 사용량 기록 (실패해도 예외 없음)

한도
  · 단위 ai_feature.quota_unit
      AMT  = 금액(원). AI 호출 요금(토큰 × 모델 단가 × 환율)을 뺀다. **모든 AMT 기능이 매장당 한 통장**을 같이 쓴다
             (버킷 feature_cd = 'AI_AMT', 한도는 ai_feature 'AI_AMT' 행). 번역·메뉴판 사진·음성 등이 함께 쓰는 월 한도.
             호출 전에는 남은 금액이 있는지만 보고, 요금은 job.log() 가 기록할 때 더한다 (마지막 1건만큼 넘을 수 있음).
      ITEM = AI 가 실제로 번역한 원문 1개(캐시 재사용 제외) / ROW = DB 에 반영된 행
    reserve/refund 는 unit 인자가 이번 한도 단위와 같을 때만 실제로 차감한다 (다른 단위 호출은 그대로 통과).
    AMT 에서 reserve 는 "남은 금액이 있으면 n, 없으면 0" 인 관문, refund 는 아무것도 안 한다.
  · 기간 ai_feature.quota_period — MONTH = 매월 / ONCE = 매장당 1회 (ai_usage_month.yyyymm = '000000' 버킷)
  · 한도 = ai_grant 재정의 > (shop_id='ALL' 이면 all_limit) > monthly_limit. -1 = 무제한
    (AMT 기능은 'AI_AMT' 행의 monthly_limit·all_limit, ai_grant 재정의 값도 원 단위)
  · CC 마스터는 한도를 차감하지 않고 기록만 남긴다

무료 체험 (2026-09-30)
  본 기능이 "AI 기능 사용 꺼짐"(인증 DB SHOP_AI_YN) 때문에만 막혔고 ai_feature 에 '<기능코드>_TRIAL' 행이
  있으면 체험으로 받아 준다 (예외 차단 DENY·긴급 차단은 체험도 불가). 모델·프롬프트·배치는 본 기능 것을 쓰고,
  한도·기록은 체험 기능 코드로 따로 쌓인다. 체험을 다 쓰면 "설치 대리점에 연락" 안내 (구독은 오프라인 관리).

서버 배치 (2026-10-01, AI 매출 브리핑)
  로그인 세션 없이 서버가 정한 대상으로 돌 때는 AiJob.for_batch(...) 로 만든다.
  범위 검사(check_scope)는 건너뛰고(대상은 서버가 고른다), CC 마스터 면제 없이 매장 한도에서 그대로 뺀다.
  기록은 client_kd='BATCH', user_id='BATCH'.
"""
from datetime import datetime

from ai.core import ai_allow, ai_common_db, ai_config, ai_scope
from ai.core.ai_common_db import AiDbError
from ai.core.ai_errors import AiDenied

ONCE_BUCKET = "000000"
AMT_POOL_CD = "AI_AMT"     # 금액 한도 공용 버킷·설정 행 (실제 기능이 아니라 매장 공통 월 금액 한도)


class AiJob:
    def __init__(self, session: dict, feature_cd: str, cc_id: str, h_id: str, s_id: str,
                 shop_id: str, client_kd: str = "WEBCC", req_id: str = None):
        self.session = session or {}
        self.feature_cd = feature_cd
        self.cc_id = (cc_id or "").strip()
        self.h_id = (h_id or "").strip()
        self.s_id = (s_id or "").strip()
        self.shop_id = (shop_id or "").strip()
        self.client_kd = client_kd
        self.req_id = (req_id or "")[:64] or None
        self.user_id = (self.session.get("username") or "")[:30]
        self.is_cc = ai_scope.is_cc_master(self.session)
        self.yyyymm = datetime.now().strftime("%Y%m")
        self.feature = None                 # 엔진·프롬프트·배치에 쓰는 본 기능 설정
        self.quota_feature = None           # 한도·기록에 쓰는 기능 설정 (체험이면 체험 기능)
        self.trial = False
        self.limit = None
        self.store_limit = None             # 매장 한도 (CC 마스터 화면 안내용 — CC 는 limit=-1)
        self.allow_source = ""
        self.shop_nm = ""
        self.p_id = ""
        self.dealer = None
        self.batch = False                  # 세션 없는 서버 배치 (for_batch)

    @classmethod
    def for_batch(cls, feature_cd: str, cc_id: str, h_id: str, s_id: str, shop_id: str,
                  req_id: str = None) -> "AiJob":
        """세션 없는 서버 배치용 (AI 매출 브리핑 등). 대상은 서버가 고르므로 범위 검사를 하지 않는다."""
        job = cls({}, feature_cd, cc_id, h_id, s_id, shop_id, client_kd="BATCH", req_id=req_id)
        job.batch = True
        job.user_id = "BATCH"
        return job

    # ── 열기 ─────────────────────────────────────────
    def open(self, center_conn, allow_trial: bool = False):
        """불가하면 AiDenied. center_conn: 세션 센터 DB (범위·사업자번호·매장명 조회)."""
        if not ai_config.ai_enabled():
            raise AiDenied("AI 기능이 서버 설정으로 꺼져 있습니다.", 503, "F")
        if not (self.cc_id and self.h_id and self.s_id and self.shop_id):
            raise AiDenied("본사·브랜드·매장을 선택하세요.", 400, "F")
        try:
            self.feature = ai_common_db.get_feature(self.feature_cd)
        except AiDbError as e:
            raise AiDenied(f"AI 공통 DB 를 사용할 수 없습니다. ({e})", 503, "F") from e

        if not self.batch:
            ai_scope.check_scope(self.session, self.h_id, self.s_id, self.shop_id, center_conn)
        self._load_names(center_conn)

        try:
            allow = ai_allow.check(self.session, self.feature, self.cc_id, self.h_id, self.s_id,
                                   self.shop_id, center_conn)
            if not allow["allowed"]:
                if not (allow_trial and allow.get("source") == "SHOP_AI" and self._open_trial()):
                    raise AiDenied(self._denied_message(center_conn, allow), 403, "A")
                return self
        except AiDbError as e:
            raise AiDenied(f"AI 공통 DB 를 사용할 수 없습니다. ({e})", 503, "F") from e

        self.allow_source = allow.get("source", "")
        self.quota_feature = self.feature
        src = self.feature
        if self.quota_unit == "AMT":
            try:
                pool = ai_common_db.get_feature(AMT_POOL_CD, required=False)
            except AiDbError as e:
                raise AiDenied(f"AI 공통 DB 를 사용할 수 없습니다. ({e})", 503, "F") from e
            src = pool or self.feature          # 공용 행이 없으면 기능 자신의 한도
        # 매장에 적용되는 한도 (CC 마스터도 화면에 "이 매장 한도"를 보여주려고 계산해 둔다)
        if allow.get("limit_override") is not None:
            self.store_limit = int(allow["limit_override"])
        elif self.shop_id == "ALL" and src.get("all_limit") is not None:
            self.store_limit = int(src["all_limit"])
        else:
            self.store_limit = int(src.get("monthly_limit") or 0)
        self.limit = -1 if self.is_cc else self.store_limit     # CC 마스터는 한도 없이 기록만
        return self

    def _open_trial(self) -> bool:
        """무료 체험으로 받아 줄 수 있으면 True (체험 행이 없거나 꺼져 있으면 False)."""
        tf = ai_common_db.get_feature(f"{self.feature_cd}_TRIAL", required=False)
        if not tf or (tf.get("use_yn") or "N") != "Y":
            return False
        self.trial = True
        self.allow_source = "TRIAL"
        self.quota_feature = tf
        self.limit = int(tf.get("monthly_limit") or 0)
        return True

    def _denied_message(self, center_conn, allow: dict) -> str:
        """AI 기능 사용이 꺼진 매장(체험도 못 쓰는 경우)은 설치 대리점 연락 안내."""
        if allow.get("source") != "SHOP_AI":
            return allow.get("reason") or "AI 기능을 쓸 수 없습니다."
        self.dealer = ai_allow.dealer_info(center_conn, self.h_id, self.s_id, self.shop_id)
        head = ("이 매장은 AI 기능을 사용하고 있지 않습니다." if self.shop_id != "ALL"
                else "이 브랜드에는 AI 기능을 사용하는 매장이 없습니다.")
        return f"{head} {ai_allow.contact_message(self.dealer)}"

    def contact_message(self, center_conn=None) -> str:
        """체험 중·체험 소진 안내용 (필요할 때만 대리점을 조회)."""
        if self.dealer is None and center_conn is not None:
            self.dealer = ai_allow.dealer_info(center_conn, self.h_id, self.s_id, self.shop_id)
        return ai_allow.contact_message(self.dealer or {})

    def _load_names(self, center_conn):
        """로그 스냅샷용 매장명·대리점 (MariaDB 는 SQL Server 와 JOIN 할 수 없다)."""
        try:
            cur = center_conn.cursor()
            if self.shop_id != "ALL":
                cur.execute("SELECT TOP 1 shop_nm FROM shop WITH(NOLOCK) "
                            " WHERE h_id = ? AND s_id = ? AND shop_id = ?",
                            (self.h_id, self.s_id, self.shop_id))
                row = cur.fetchone()
                self.shop_nm = (row[0] or "") if row else ""
            else:
                self.shop_nm = "브랜드 공통(ALL)"
            cur.execute("SELECT TOP 1 P_ID FROM HEADQUARTERS WITH(NOLOCK) WHERE H_ID = ?", (self.h_id,))
            row = cur.fetchone()
            self.p_id = ((row[0] or "") if row else "").strip() or (self.session.get("p_id") or "")
        except Exception:
            pass

    # ── 한도 ─────────────────────────────────────────
    @property
    def quota_unit(self) -> str:
        return ((self.quota_feature or {}).get("quota_unit") or "ITEM").upper()

    @property
    def quota_key(self) -> tuple:
        qf = self.quota_feature or self.feature or {}
        if self.quota_unit == "AMT":            # 모든 금액 한도 기능이 같은 통장 (매월)
            return (self.yyyymm, AMT_POOL_CD, self.cc_id, self.h_id, self.s_id, self.shop_id)
        period = (qf.get("quota_period") or "MONTH").upper()
        return (ONCE_BUCKET if period == "ONCE" else self.yyyymm,
                qf.get("feature_cd") or self.feature_cd, self.cc_id, self.h_id, self.s_id, self.shop_id)

    @property
    def log_feature_cd(self) -> str:
        return (self.quota_feature or {}).get("feature_cd") or self.feature_cd

    def quota(self) -> dict:
        """{used, limit, remain, unlimited, trial, unit, period} — AMT 면 원 단위(소수 2자리)"""
        qf = self.quota_feature or {}
        amt = self.quota_unit == "AMT"
        base = {"trial": self.trial, "unit": self.quota_unit,
                "period": "MONTH" if amt else (qf.get("quota_period") or "MONTH").upper()}
        try:
            used = round(ai_common_db.get_used_amt(self.quota_key), 2) if amt \
                else ai_common_db.get_used(self.quota_key)
        except AiDbError:
            used = 0
        if self.is_cc:
            # 본사(CC) 계정: 한도 없이 쓰고 매장 한도에서 빼지 않는다. used = 이 매장(매장 계정)이 쓴 양
            return {**base, "used": used, "limit": -1, "remain": None, "unlimited": True,
                    "cc": True, "store_limit": self.store_limit}
        if self.limit is None or self.limit < 0:
            return {**base, "used": used, "limit": -1, "remain": None, "unlimited": True}
        remain = max(self.limit - used, 0)
        return {**base, "used": used, "limit": self.limit, "remain": round(remain, 2) if amt else remain,
                "unlimited": False}

    def reserve(self, n: int, unit: str = "ITEM") -> int:
        """n 건 예약 → 실제 예약 건수. unit 이 이번 한도 단위가 아니면 차감 없이 n. CC 마스터는 차감 없음.
        AMT(금액) 한도는 남은 금액이 있으면 n, 없으면 0 (요금은 log() 에서 뺀다)."""
        if n <= 0:
            return 0
        if self.quota_unit == "AMT":
            if self.is_cc or self.limit is None or self.limit < 0:
                return n
            return n if ai_common_db.get_used_amt(self.quota_key) < self.limit else 0
        if self.is_cc or unit.upper() != self.quota_unit:
            return n
        return ai_common_db.reserve_quota(self.quota_key, n, self.limit if self.limit is not None else 0)

    def refund(self, n: int, unit: str = "ITEM"):
        if n <= 0 or self.is_cc or self.quota_unit == "AMT" or unit.upper() != self.quota_unit:
            return
        try:
            ai_common_db.refund_quota(self.quota_key, n)
        except Exception:
            pass   # 환불 실패는 사용량이 실제보다 많게 잡히는 쪽(안전한 쪽)

    def _charge(self, cost_usd: float, result_st: str):
        """금액 한도: AI 호출 요금을 원으로 바꿔 통장에서 뺀다 (CC 마스터·프롬프트 테스트는 제외)."""
        if self.quota_unit != "AMT" or self.is_cc or result_st == "T":
            return
        try:
            amt = float(cost_usd or 0) * ai_config.krw_per_usd()
            if amt > 0:
                ai_common_db.charge_amount(self.quota_key, amt)
        except Exception:
            pass   # 차감 실패는 기록(ai_usage_log·JSONL)에는 남는다 — 사용자 작업은 실패시키지 않는다

    # ── 기록 ─────────────────────────────────────────
    def log(self, **fields) -> bool:
        row = {
            "yyyymm": self.yyyymm, "feature_cd": self.log_feature_cd,
            "cc_id": self.cc_id, "h_id": self.h_id, "s_id": self.s_id, "shop_id": self.shop_id,
            "shop_nm": self.shop_nm, "p_id": self.p_id, "user_id": self.user_id,
            "client_kd": self.client_kd, "req_id": self.req_id,
            "fallback_yn": "N", "result_st": "S",
        }
        for k in ("req_cnt", "cache_hit_cnt", "ai_cnt", "skip_cnt", "fail_cnt", "retry_cnt", "upd_cnt",
                  "in_tokens", "out_tokens", "cached_tokens", "latency_ms"):
            row[k] = 0
        row["extra_units"] = 0
        row["cost_usd"] = 0
        row.update({k: v for k, v in fields.items() if v is not None})
        self._charge(row["cost_usd"], row.get("result_st"))      # 금액 한도 기능은 기록할 때 요금을 뺀다
        return ai_common_db.insert_usage_log(row)

    def log_denied(self, e: AiDenied, **fields) -> bool:
        """실행 요청이 막힌 경우도 남긴다 (허용 안 됨·한도 소진 통계)."""
        return self.log(result_st=e.result_st, err_msg=e.message, **fields)
