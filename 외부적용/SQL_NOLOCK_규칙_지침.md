#### 7-6. SELECT 문 WITH(NOLOCK) 필수

모든 SELECT 문에는 반드시 `WITH(NOLOCK)`을 붙인다. Lock 방지를 위한 프로젝트 공통 규칙이다.

```sql
-- ❌ 금지 – NOLOCK 없는 SELECT
SELECT * FROM SYS_WEATHER_DAILY
SELECT COUNT(*) FROM SYS_WEATHER_STATION

-- ✅ 필수 패턴
SELECT * FROM SYS_WEATHER_DAILY WITH(NOLOCK)
SELECT COUNT(*) FROM SYS_WEATHER_STATION WITH(NOLOCK)
```

JOIN이 있는 경우 모든 테이블에 각각 붙인다:
```sql
-- ✅ JOIN 시 모든 테이블에 WITH(NOLOCK)
SELECT a.sal_dt, a.sal_amt, w.avg_ta
FROM TB_DAILY_SALES a WITH(NOLOCK)
JOIN SYS_WEATHER_DAILY w WITH(NOLOCK)
    ON w.obs_dt = a.sal_dt AND w.stn_id = a.stn_id

-- 서브쿼리 안의 테이블도 동일 적용
SELECT *
FROM (
    SELECT sal_dt, SUM(sal_amt) AS sal_amt
    FROM TB_DAILY_SALES WITH(NOLOCK)
    GROUP BY sal_dt
) a
JOIN SYS_WEATHER_DAILY WITH(NOLOCK) w
    ON w.obs_dt = a.sal_dt
```

예외: INSERT, UPDATE, DELETE 문의 대상 테이블에는 붙이지 않는다 (쓰기 작업은 Lock이 필요).
