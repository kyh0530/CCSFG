# 조회 성능 전수 조사 결과 (자동 생성 — docs/tools/perfaudit.py)

> 생성 2026-11-12 10:40 · SQL 514개 · 인자를 변수로 바꾼 실행 계획(실제 바인딩과 같은 구조)
> 판정: SCAN 전체 훑기 / HALF-SEEK 본사·브랜드까지만 찾고 매장·날짜는 거르기 / 표에는 5만 행 이상 테이블만

| 순위 | 판정 | 테이블(행 수) · 찾은 키 | 예상 비용 | API | SQL 앞부분 |
|---|---|---|---|---|---|
| 1 | HALF-SEEK | HALF-SEEK SUSER_WORK(5,000,943) [H_ID,S_ID] | 1.63 | /api/suser-salary-analysis/tab | `SELECT SUBSIDIARY.SORT_NO AS SSORT_NO, SHOP.SORT_NO, SHOP.SHOP_NM, CURR_AMT, AVG_AMT, CASE` |
| 2 | HALF-SEEK | HALF-SEEK CUSTOMER(1,329,284) [H_ID] | 11.87 | /api/customer-mng/list | `SELECT CUSTOMER.CS_ID, CUSTOMER.CS_BSN_FM_DT, CUSTOMER.CS_NM, dbo.SF_TEL_DASH(CUSTOMER.CS_` |
| 3 | HALF-SEEK | HALF-SEEK CUSTOMER(1,329,284) [H_ID] | 9.72 | /api/customer-coupon/filter-preview | `SELECT TOP (5001) c.cs_id, ISNULL(c.cs_nm,'') AS cs_nm, ISNULL(c.csmr_id,'') AS csmr_id, I` |
| 4 | HALF-SEEK | HALF-SEEK CUSTOMER(1,329,284) [H_ID,S_ID] | 2.65 | /api/customer-cret/list<br>/api/customer-pick/customers | `SELECT TOP (10001) c.h_id, c.s_id, c.cs_id, c.shop_id, (SELECT shop_nm FROM shop WITH(NOLO` |
| 5 | HALF-SEEK | HALF-SEEK CUSTOMER(1,329,284) [H_ID,S_ID] | 1.81 | /api/customer-bsn-goods/entries<br>/api/customer-cret-rtv/list<br>/api/customer-tick/entries | `select h_id, s_id, (select TOP 1 shop_nm from shop with(nolock) where customer.h_id = shop` |
| 6 | HALF-SEEK | HALF-SEEK GOODS(1,216,659) [H_ID,S_ID] | 3.15 | /api/prs-sorder-rtv/summary | `SELECT ISNULL(sh.shop_nm, so.shop_id) as shop_nm, sg.gd_id, g.gd_nm, ISNULL(g.gd_barcode, ` |
| 7 | HALF-SEEK | HALF-SEEK GOODS(1,216,659) [H_ID,S_ID] | 3.06 | /api/prs-sorder-rtv/list | `SELECT ISNULL(sh.shop_nm, so.shop_id) as shop_nm, so.so_dt, so.so_no, so.so_st, sg.gd_id, ` |
| 8 | HALF-SEEK | HALF-SEEK GOODS(1,216,659) [H_ID,S_ID] | 1.07 | /api/business/receipt | `SELECT CASE WHEN LEN(ISNULL(bsn_gd.bg_new_gd_nm,'')) < 1 THEN goods.gd_nm ELSE ISNULL(bsn_` |
| 9 | HALF-SEEK | HALF-SEEK GOODS(1,216,659) [H_ID,S_ID] | 0.26 | /api/dead-stock/all<br>/api/dead-stock/category-grade<br>/api/dead-stock/top20 | `SELECT g.GD_ID, g.GD_NM, ISNULL(h.GDH_NM, '') AS gdh_nm, ISNULL(h.GDH_ID, '') AS gdh_id, I` |
| 10 | HALF-SEEK | HALF-SEEK GOODS(1,216,659) [H_ID,S_ID] | 0.22 | /api/product-cret/list | `;WITH src AS ( SELECT 'P' AS src, p.shop_id, p.prd_id, p.prd_nm, ISNULL(p.prd_line_kd, '')` |
| 11 | HALF-SEEK | HALF-SEEK GOODS(1,216,659) [H_ID,S_ID] | 0.19 | /api/promotion-cret/goods-pop | `SELECT g.gd_id, g.gd_nm, g.gd_uc, g.gd_barcode, g.gdmr_id, ISNULL(gm.gdmr_nm, '') AS gdmr_` |
| 12 | HALF-SEEK | HALF-SEEK GOODS(1,216,659) [H_ID,S_ID] | 0.08 | /api/promotion-cret/goods | `SELECT pg.h_id, pg.s_id, pg.shop_id, pg.pmt_id, pg.pmtg_direction, pg.pmtg_gd_id, pg.pmtg_` |
| 13 | HALF-SEEK | HALF-SEEK GOODS(1,216,659) [H_ID,S_ID] | 0.06 | /api/goods-excel-cret/existing-ids | `SELECT SHOP_ID, GD_ID FROM goods WITH(NOLOCK) WHERE H_ID = ? AND S_ID = ?` |
| 14 | HALF-SEEK | HALF-SEEK SORDER_DEPOSIT_SETTLE(108,103) [H_ID] | 1.73 | /api/bsn-close/sode/compute | `SELECT trd_id, SUM(sode_amt) FROM sorder_deposit_settle WITH(NOLOCK) WHERE h_id = ? AND so` |
| 15 | HALF-SEEK | HALF-SEEK SUSER(61,557) [H_ID,S_ID] | 1.21 | /api/suser-salary-rtv/list | `SELECT s.SUSER_ID, u.SUSER_NM, s.SUS_DT, s.SUS_NO, s.SUD_WK_ST, s.SUS_BS_AMT, s.SUS_AMT, s` |
| 16 | HALF-SEEK | HALF-SEEK SUSER(61,557) [H_ID,S_ID] | 0.35 | /api/suser-salary-analysis/tab | `SELECT 'N' AS Flag, subsidiary.sort_no, shop.sort_no, shop.shop_nm, Isnull(SU.if_id, '') a` |
| 17 | HALF-SEEK | HALF-SEEK SUSER(61,557) [H_ID,S_ID] | 0.11 | /api/suser/staff-list | `SELECT a.SUSER_ID, a.SUSER_NM, a.SHOP_ID, ISNULL(sh.SHOP_NM, a.SHOP_ID) AS SHOP_NM, ISNULL` |
| 18 | HALF-SEEK | HALF-SEEK SUSER(61,557) [H_ID,S_ID] | 0.11 | /api/suser-work-mon/staff | `SELECT SUSER_ID, SUSER_NM, SUSER_EMP_ST FROM SUSER WITH(NOLOCK) WHERE H_ID = ? AND S_ID = ` |
| 19 | HALF-SEEK | HALF-SEEK SUSER(61,557) [H_ID,S_ID] | 0.11 | /api/suser-cret/list | `SELECT suser_id, suser_nm, ISNULL(susermr_bsn_id, '') AS susermr_bsn_id, ISNULL(susermr_em` |

문제 없는 SQL: 495개
