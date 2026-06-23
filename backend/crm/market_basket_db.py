"""
market_basket_db.py  –  장바구니/교차구매 분석 DB 함수 (신규 CRM, 크로스셀)

함께 구매되는 상품쌍(연관규칙)을 support/confidence/lift 로 산출.
PB에는 없던 신규 분석 → 추천/번들 마케팅 근거.

성능 설계:
  · 매장 필수 + 기간 한정
  · 빈출 상품 TOP-N 선별 후 그 안에서만 self-join (조합 폭 제한)
  · 트랜잭션 단위 중복 제거(DISTINCT bsn_dt,bsn_no,gd_id) 후 쌍 카운트
  · 집계는 Python (임시 테이블 미사용)
"""

import pyodbc
from crm._crm_common import rows_to_dicts

TOP_N_DEFAULT = 40       # 분석 대상 빈출 상품 수
MAX_PAIRS = 200          # 반환 연관규칙 수


def fetch_basket(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                 fm_dt: str, to_dt: str, top_n: int = TOP_N_DEFAULT,
                 min_support_cnt: int = 3) -> dict:
    cur = conn.cursor()
    top_n = max(5, min(int(top_n or TOP_N_DEFAULT), 80))

    # ── 총 트랜잭션 수 ──
    cur.execute("""
        SELECT COUNT(*) FROM (
            SELECT DISTINCT bsn_dt, bsn_no
            FROM bsn_gd WITH(NOLOCK)
            WHERE h_id=? AND s_id=? AND shop_id=? AND bsn_dt BETWEEN ? AND ?
        ) z
    """, [h_id, s_id, shop_id, fm_dt, to_dt])
    total_tx = int(cur.fetchone()[0] or 0)
    if total_tx == 0:
        return {'kpi': {'total_tx': 0, 'product_cnt': 0, 'rule_cnt': 0, 'max_lift': 0},
                'rules': [], 'popular': []}

    # ── 빈출 상품 TOP-N (트랜잭션 출현수) ──
    cur.execute(f"""
        ;WITH txall AS (
            SELECT DISTINCT bsn_dt, bsn_no, gd_id
            FROM bsn_gd WITH(NOLOCK)
            WHERE h_id=? AND s_id=? AND shop_id=? AND bsn_dt BETWEEN ? AND ?
              AND gd_id IS NOT NULL AND gd_id <> ''
        )
        SELECT TOP ({top_n})
               t.gd_id,
               ISNULL(g.gd_nm, t.gd_id) AS gd_nm,
               COUNT(*) AS tx_cnt
        FROM txall t
        LEFT JOIN goods g WITH(NOLOCK)
               ON g.h_id=? AND g.s_id=? AND g.shop_id=? AND g.gd_id=t.gd_id
        GROUP BY t.gd_id, g.gd_nm
        ORDER BY tx_cnt DESC
    """, [h_id, s_id, shop_id, fm_dt, to_dt, h_id, s_id, shop_id])
    popular = rows_to_dicts(cur)
    if len(popular) < 2:
        return {'kpi': {'total_tx': total_tx, 'product_cnt': len(popular), 'rule_cnt': 0, 'max_lift': 0},
                'rules': [], 'popular': popular}

    top_ids = [p['gd_id'] for p in popular]
    name_map = {p['gd_id']: p['gd_nm'] for p in popular}
    tx_map = {p['gd_id']: int(p['tx_cnt'] or 0) for p in popular}
    ph = ','.join(['?'] * len(top_ids))

    # ── 상품쌍 동시구매 카운트 (TOP-N 내 self-join) ──
    cur.execute(f"""
        ;WITH tx AS (
            SELECT DISTINCT bsn_dt, bsn_no, gd_id
            FROM bsn_gd WITH(NOLOCK)
            WHERE h_id=? AND s_id=? AND shop_id=? AND bsn_dt BETWEEN ? AND ?
              AND gd_id IN ({ph})
        )
        SELECT a.gd_id AS gd_a, b.gd_id AS gd_b, COUNT(*) AS pair_cnt
        FROM tx a
        JOIN tx b ON a.bsn_dt=b.bsn_dt AND a.bsn_no=b.bsn_no AND a.gd_id < b.gd_id
        GROUP BY a.gd_id, b.gd_id
        HAVING COUNT(*) >= ?
    """, [h_id, s_id, shop_id, fm_dt, to_dt] + top_ids + [int(min_support_cnt)])
    pair_rows = rows_to_dicts(cur)

    # ── 연관규칙 산출 (Python) ──
    rules = []
    for r in pair_rows:
        a, b = r['gd_a'], r['gd_b']
        pc = int(r['pair_cnt'] or 0)
        ta, tb = tx_map.get(a, 0), tx_map.get(b, 0)
        if ta == 0 or tb == 0:
            continue
        support = pc / total_tx * 100
        conf_a2b = pc / ta * 100
        conf_b2a = pc / tb * 100
        # lift = P(A,B) / (P(A)*P(B))
        lift = (pc * total_tx) / (ta * tb) if (ta and tb) else 0
        # 신뢰도 높은 방향을 대표로
        if conf_a2b >= conf_b2a:
            lhs, rhs, conf = a, b, conf_a2b
        else:
            lhs, rhs, conf = b, a, conf_b2a
        rules.append({
            'lhs_id': lhs, 'lhs_nm': name_map.get(lhs, lhs),
            'rhs_id': rhs, 'rhs_nm': name_map.get(rhs, rhs),
            'pair_cnt': pc,
            'support': round(support, 2),
            'confidence': round(conf, 1),
            'lift': round(lift, 2),
        })
    rules.sort(key=lambda x: (x['lift'], x['pair_cnt']), reverse=True)
    rules = rules[:MAX_PAIRS]

    kpi = {
        'total_tx':    total_tx,
        'product_cnt': len(popular),
        'rule_cnt':    len(rules),
        'max_lift':    rules[0]['lift'] if rules else 0,
    }
    return {'kpi': kpi, 'rules': rules, 'popular': popular}
