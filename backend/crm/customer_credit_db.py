"""
customer_credit_db.py  –  외상·선불 관리 DB 함수 (PB 이관)

PB 원본: d_customer_tick_shop_rtv, d_bsn_cs_tick_dtl_rtv

외상(미수): bsn_cs_tick (bct_st='O' 발생/판매, bct_ccl_yn='L' 정상,
            bct_remain_st N미납/P부분납/Y완납, bct_remain_amt 미수잔액)
            ※ bct_st='I'는 입금(수금). PB 원본(w_bsn_order.srw) 기준.
선불/잔액:  customer.cs_shop_tick_amt (미/선수금) + customer_pay_entry

조회 전용(1차). 수금 입력(UPDATE)은 별도 백엔드 API 정상 경로로만.
"""

import pyodbc
from collections import defaultdict
from crm._crm_common import rows_to_dicts


def fetch_credit(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                 fm_dt: str, to_dt: str, only_unpaid: bool = True) -> dict:
    cur = conn.cursor()

    # ── 외상 상세 (미수 발생 행) ──
    remain_filter = "AND ISNULL(t.bct_remain_st,'N') IN ('N','P')" if only_unpaid else ""
    sql_detail = f"""
    SELECT t.cs_id,
           ISNULL(c.cs_nm,'')      AS cs_nm,
           ISNULL(c.csmr_id,'')    AS csmr_id,
           ISNULL(c.cs_mst_tel,'') AS cs_mst_tel,
           t.bsn_dt, t.bsn_no, t.bct_no, t.bct_dt,
           ISNULL(t.bct_amt,0)        AS bct_amt,
           ISNULL(t.bct_remain_st,'N') AS bct_remain_st,
           ISNULL(t.bct_tot_amt,0)    AS bct_tot_amt,
           ISNULL(t.bct_rcv_amt,0)    AS bct_rcv_amt,
           ISNULL(t.bct_remain_amt,0) AS bct_remain_amt,
           t.info, t.memo
    FROM bsn_cs_tick t WITH(NOLOCK)
    OUTER APPLY (
        SELECT TOP 1 cc.cs_nm, cc.csmr_id, cc.cs_mst_tel
        FROM customer cc WITH(NOLOCK)
        WHERE cc.h_id = t.h_id AND cc.cs_id = t.cs_id
    ) c
    WHERE t.h_id = ? AND t.s_id = ? AND t.shop_id = ?
      AND t.bsn_dt BETWEEN ? AND ?
      AND t.bct_st = 'O'
      AND ISNULL(t.bct_ccl_yn,'L') = 'L'
      {remain_filter}
    ORDER BY t.bsn_dt DESC, t.bct_no DESC
    """
    cur.execute(sql_detail, [h_id, s_id, shop_id, fm_dt, to_dt])
    details = rows_to_dicts(cur)

    # ── 선불/미·선수금 잔액 보유 고객 (customer 마스터) ──
    cur.execute("""
        SELECT c.cs_id, ISNULL(c.cs_nm,'') AS cs_nm, ISNULL(c.csmr_id,'') AS csmr_id,
               ISNULL(c.cs_mst_tel,'') AS cs_mst_tel,
               ISNULL(c.cs_shop_tick_amt,0) AS cs_shop_tick_amt,
               ISNULL(c.cs_avb_pnt,0) AS cs_avb_pnt,
               c.cs_sms_rcv_yn
        FROM customer c WITH(NOLOCK)
        WHERE c.h_id=? AND c.s_id=? AND c.shop_id=?
          AND ISNULL(c.live_yn,'Y')='Y'
          AND ISNULL(c.cs_shop_tick_amt,0) <> 0
        ORDER BY c.cs_shop_tick_amt DESC
    """, [h_id, s_id, shop_id])
    prepaid = rows_to_dicts(cur)

    # ── 고객별 미수 요약 (Python) ──
    agg = defaultdict(lambda: {'remain': 0.0, 'tot': 0.0, 'rcv': 0.0, 'cnt': 0,
                               'cs_nm': '', 'csmr_id': '', 'cs_mst_tel': ''})
    for r in details:
        a = agg[r['cs_id']]
        a['remain'] += float(r['bct_remain_amt'] or 0)
        a['tot'] += float(r['bct_tot_amt'] or 0)
        a['rcv'] += float(r['bct_rcv_amt'] or 0)
        a['cnt'] += 1
        a['cs_nm'] = r['cs_nm']; a['csmr_id'] = r['csmr_id']; a['cs_mst_tel'] = r['cs_mst_tel']
    # 미수잔액 0 이하(완납·데이터 불일치) 고객은 제외 — 실제 미수만
    by_customer = [{
        'cs_id': k, 'cs_nm': v['cs_nm'], 'csmr_id': v['csmr_id'], 'cs_mst_tel': v['cs_mst_tel'],
        'remain_amt': round(v['remain']), 'tot_amt': round(v['tot']),
        'rcv_amt': round(v['rcv']), 'tick_cnt': v['cnt'],
    } for k, v in agg.items() if round(v['remain']) > 0]
    by_customer.sort(key=lambda x: x['remain_amt'], reverse=True)

    # ── KPI ──
    total_remain = sum(c['remain_amt'] for c in by_customer)
    total_tot = sum(c['tot_amt'] for c in by_customer)
    total_rcv = sum(c['rcv_amt'] for c in by_customer)
    prepaid_total = sum(float(p['cs_shop_tick_amt'] or 0) for p in prepaid if (p['cs_shop_tick_amt'] or 0) > 0)
    kpi = {
        'total_remain':  total_remain,
        'remain_custs':  len(by_customer),
        'total_tick':    total_tot,
        'collect_rate':  round(total_rcv / total_tot * 100, 1) if total_tot else 0,
        'prepaid_total': round(prepaid_total),
        'prepaid_custs': sum(1 for p in prepaid if (p['cs_shop_tick_amt'] or 0) > 0),
    }

    return {
        'kpi':         kpi,
        'by_customer': by_customer,
        'details':     details,
        'prepaid':     prepaid,
    }
