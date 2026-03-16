#### 7-5. 라우터 import 규칙 (상단 vs 함수 내부)

라우터 파일에서 import 위치는 **순환 참조 여부**로 결정한다.

- **상단 import (기본 원칙)** – 순환 참조가 없는 모듈은 파일 상단에서 import
  ```python
  # ✅ 상단 import — db 모듈은 router를 참조하지 않으므로 순환 없음
  from common_db import get_db
  from bsn_dst_term_db import (
      fetch_dst_term_shop,
      fetch_dst_term_total,
      fetch_dst_term_day,
  )
  ```

- **함수 내부 import (예외)** – `main.py`처럼 순환 참조가 발생하는 경우만 함수 안에서 import
  ```python
  # ✅ 함수 내부 import — main.py ↔ router 순환 참조 방지
  def _get_session(request: Request) -> dict:
      from main import _get_current_session   # ← 여기서만 import
      session = _get_current_session(request)
      if not session:
          raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
      return session
  ```

- **금지 패턴** – 순환 참조가 없는데 함수 안에서 import
  ```python
  # ❌ 금지 – 순환 없는 db 모듈을 함수 안에서 import
  @router.get("/tab1-shop")
  def get_dst_term_shop(...):
      from bsn_dst_term_db import fetch_dst_term_shop   # ← 불필요한 lazy import
      return fetch_dst_term_shop(conn, ...)
  ```

판단 기준:

| import 대상 | 순환 참조 | import 위치 |
|---|---|---|
| `{화면명}_db` 모듈 (fetch_xxx 함수들) | 없음 | **파일 상단** |
| `common_db` (get_db, get_conn) | 없음 | **파일 상단** |
| `main.py` (_get_current_session) | **있음** (main→router→main) | **함수 내부** |

상단 import의 장점:
  - 파일 열면 의존성이 한눈에 보임
  - IDE 자동완성/타입 추론 정상 동작
  - 서버 시작 시 import 오류를 즉시 발견 (오타, 파일 누락 등)
