"""AI 공통 기반 - 공통 예외"""


class AiDenied(Exception):
    """AI 기능을 쓸 수 없음. 라우터가 status_code 로 HTTPException 을 만든다.

    result_st (ai_usage_log): A=허용 안 됨 / Q=한도 소진 / F=설정·장애
    """

    def __init__(self, message: str, status_code: int = 403, result_st: str = "A"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.result_st = result_st
