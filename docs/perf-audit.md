# 조회 성능 전수 조사 결과 (자동 생성 — docs/tools/perfaudit.py)

> 생성 2026-12-03 12:11 · SQL 574개 · 인자를 변수로 바꾼 실행 계획(실제 바인딩과 같은 구조)
> 판정: SCAN 전체 훑기 / HALF-SEEK 본사·브랜드까지만 찾고 매장·날짜는 거르기 / 표에는 5만 행 이상 테이블만

| 순위 | 판정 | 테이블(행 수) · 찾은 키 | 예상 비용 | API | SQL 앞부분 |
|---|---|---|---|---|---|
| 1 | HALF-SEEK | HALF-SEEK SUSER_WORK(5,003,092) [H_ID,S_ID] | 1.63 | /api/suser-salary-analysis/tab | `SELECT SUBSIDIARY.SORT_NO AS SSORT_NO, SHOP.SORT_NO, SHOP.SHOP_NM, CURR_AMT, AVG_AMT, CASE` |
| 2 | HALF-SEEK | HALF-SEEK CUSTOMER(1,337,178) [H_ID] | 11.85 | /api/customer-mng/list | `SELECT CUSTOMER.CS_ID, CUSTOMER.CS_BSN_FM_DT, CUSTOMER.CS_NM, dbo.SF_TEL_DASH(CUSTOMER.CS_` |
| 3 | HALF-SEEK | HALF-SEEK CUSTOMER(1,337,178) [H_ID] | 9.71 | /api/customer-coupon/filter-preview | `SELECT TOP (5001) c.cs_id, ISNULL(c.cs_nm,'') AS cs_nm, ISNULL(c.csmr_id,'') AS csmr_id, I` |
| 4 | HALF-SEEK | HALF-SEEK CUSTOMER(1,337,178) [H_ID,S_ID] | 2.65 | /api/customer-cret/list<br>/api/customer-pick/customers | `SELECT TOP (10001) c.h_id, c.s_id, c.cs_id, c.shop_id, (SELECT shop_nm FROM shop WITH(NOLO` |
| 5 | HALF-SEEK | HALF-SEEK CUSTOMER(1,337,178) [H_ID,S_ID] | 1.81 | /api/customer-bsn-goods/entries<br>/api/customer-cret-rtv/list<br>/api/customer-tick/entries | `select h_id, s_id, (select TOP 1 shop_nm from shop with(nolock) where customer.h_id = shop` |
| 6 | HALF-SEEK | HALF-SEEK GOODS(1,218,421) [H_ID,S_ID] | 3.15 | /api/prs-sorder-rtv/summary | `SELECT ISNULL(sh.shop_nm, so.shop_id) as shop_nm, sg.gd_id, g.gd_nm, ISNULL(g.gd_barcode, ` |
| 7 | HALF-SEEK | HALF-SEEK GOODS(1,218,421) [H_ID,S_ID] | 3.06 | /api/prs-sorder-rtv/list | `SELECT ISNULL(sh.shop_nm, so.shop_id) as shop_nm, so.so_dt, so.so_no, so.so_st, sg.gd_id, ` |
| 8 | HALF-SEEK | HALF-SEEK GOODS(1,218,421) [H_ID,S_ID] | 0.26 | /api/dead-stock/all<br>/api/dead-stock/category-grade<br>/api/dead-stock/top20 | `SELECT g.GD_ID, g.GD_NM, ISNULL(h.GDH_NM, '') AS gdh_nm, ISNULL(h.GDH_ID, '') AS gdh_id, I` |
| 9 | HALF-SEEK | HALF-SEEK GOODS(1,218,421) [H_ID,S_ID] | 0.22 | /api/product-cret/list | `;WITH src AS ( SELECT 'P' AS src, p.shop_id, p.prd_id, p.prd_nm, ISNULL(p.prd_line_kd, '')` |
| 10 | HALF-SEEK | HALF-SEEK GOODS(1,218,421) [H_ID] | 0.21 | /api/goods-vrf/goods-xtab | `SELECT CASE WHEN goods.shop_id = 'ALL' THEN '-본사' ELSE ISNULL(shop.shop_nm, goods.shop_id)` |
| 11 | HALF-SEEK | HALF-SEEK GOODS(1,218,421) [H_ID,S_ID] | 0.19 | /api/promotion-cret/goods-pop | `SELECT g.gd_id, g.gd_nm, g.gd_uc, g.gd_barcode, g.gdmr_id, ISNULL(gm.gdmr_nm, '') AS gdmr_` |
| 12 | HALF-SEEK | HALF-SEEK GOODS(1,218,421) [H_ID,S_ID] | 0.08 | /api/promotion-cret/goods | `SELECT pg.h_id, pg.s_id, pg.shop_id, pg.pmt_id, pg.pmtg_direction, pg.pmtg_gd_id, pg.pmtg_` |
| 13 | HALF-SEEK | HALF-SEEK GOODS(1,218,421) [H_ID,S_ID] | 0.06 | /api/goods-excel-cret/existing-ids | `SELECT SHOP_ID, GD_ID FROM goods WITH(NOLOCK) WHERE H_ID = ? AND S_ID = ?` |
| 14 | HALF-SEEK | HALF-SEEK SORDER_DEPOSIT_SETTLE(108,103) [H_ID] | 1.73 | /api/bsn-close/sode/compute | `SELECT trd_id, SUM(sode_amt) FROM sorder_deposit_settle WITH(NOLOCK) WHERE h_id = ? AND so` |
| 15 | HALF-SEEK | HALF-SEEK SUSER_SALARY(74,563) [H_ID,SUS_DT,SUS_NO,CONSTEXPR1488] | 4.52 | /api/suser-salary-pb/detail | `SELECT TITLE AS TITLE, BSN_SORT AS BSN_SORT, BSN_NAME AS BSN_NAME, ISNULL(L22, 0) L22, ISN` |
| 16 | HALF-SEEK | HALF-SEEK SUSER(61,689) [H_ID,S_ID] | 1.21 | /api/suser-salary-rtv/list | `SELECT s.SUSER_ID, u.SUSER_NM, s.SUS_DT, s.SUS_NO, s.SUD_WK_ST, s.SUS_BS_AMT, s.SUS_AMT, s` |
| 17 | HALF-SEEK | HALF-SEEK SUSER(61,689) [H_ID,S_ID] | 0.37 | /api/suser-salary-analysis/tab | `SELECT 'N' AS Flag, subsidiary.sort_no, shop.sort_no, shop.shop_nm, Isnull(SU.if_id, '') a` |
| 18 | HALF-SEEK | HALF-SEEK SUSER(61,689) [H_ID,S_ID] | 0.26 | /api/suser-dtl/open | `select h_id ,s_id ,shop_id ,suser_id ,SUSER_NM ,isnull(SUSERMR_BSN_ID , '') as SUSERMR_BSN` |
| 19 | HALF-SEEK | HALF-SEEK SUSER(61,689) [H_ID,S_ID] | 0.11 | /api/suser/staff-list | `SELECT a.SUSER_ID, a.SUSER_NM, a.SHOP_ID, ISNULL(sh.SHOP_NM, a.SHOP_ID) AS SHOP_NM, ISNULL` |
| 20 | HALF-SEEK | HALF-SEEK SUSER(61,689) [H_ID,S_ID] | 0.11 | /api/suser-work-mon/staff | `SELECT SUSER_ID, SUSER_NM, SUSER_EMP_ST FROM SUSER WITH(NOLOCK) WHERE H_ID = ? AND S_ID = ` |
| 21 | HALF-SEEK | HALF-SEEK SUSER(61,689) [H_ID,S_ID] | 0.11 | /api/suser-cret/list | `SELECT suser_id, suser_nm, ISNULL(susermr_bsn_id, '') AS susermr_bsn_id, ISNULL(susermr_em` |

문제 없는 SQL: 553개

## SQL 컴파일 실패 — 7건

- `/api/card-loan/day` — ('42000', '[42000] [Microsoft][ODBC SQL Server Driver][SQL Server]연결된 서버 "SH_KRP"에 대한 OLE DB 공급자 "MSDASQL"의 데이터 원본 개체를 초기화할 수 없습니다. (7303) (SQLExecDirectW); [42000] [Microsoft][ODBC SQL Server Driver] — `SELECT BSN_DT, MAX(AB.SHOP_NM) SHOP_NM, ERP_IF_ID, MAX(AB.SORT_NO) SORT_NO, CARD_NM, SUM(SBC_SUM_AMT) SBC_SUM_AMT, SUM(B`
- `/api/dead-stock/all` — [칸 정보] ('HYC00', '[HYC00] [Microsoft][ODBC SQL Server Driver]선택 기능을 구현하지 않았습니다. (0) (SQLBindParameter)') — `SELECT s.GD_ID, SUM(s.SBG_REAL_AMT - s.SBG_DST_AMT) AS real_amt FROM STT_BSN_GD s WITH(NOLOCK) WHERE s.H_ID = ? AND s.S_`
- `/api/dead-stock/all` — [칸 정보] ('HYC00', '[HYC00] [Microsoft][ODBC SQL Server Driver]선택 기능을 구현하지 않았습니다. (0) (SQLBindParameter)') — `SELECT GD_ID, MAX(BSN_DT) AS last_sal_dt FROM STT_BSN_GD WITH(NOLOCK) WHERE H_ID = ? AND S_ID = ? AND SHOP_ID IN (?,?,?,`
- `/api/dead-stock/all` — [칸 정보] ('HYC00', '[HYC00] [Microsoft][ODBC SQL Server Driver]선택 기능을 구현하지 않았습니다. (0) (SQLBindParameter)') — `SELECT s.GD_ID, SUM(s.SBG_REAL_AMT - s.SBG_DST_AMT) AS real_amt FROM STT_BSN_GD s WITH(NOLOCK) WHERE s.H_ID = ? AND s.S_`
- `/api/dead-stock/all` — [칸 정보] ('HYC00', '[HYC00] [Microsoft][ODBC SQL Server Driver]선택 기능을 구현하지 않았습니다. (0) (SQLBindParameter)') — `SELECT GD_ID, MAX(BSN_DT) AS last_sal_dt FROM STT_BSN_GD WITH(NOLOCK) WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND LI`
- `/api/shop-mgmt/pnl-sim/data` — [칸 정보] ('HYC00', '[HYC00] [Microsoft][ODBC SQL Server Driver]선택 기능을 구현하지 않았습니다. (0) (SQLBindParameter)') — `SELECT ISNULL(SUM(sb_real_amt - sb_dst_amt + ISNULL(sb_trd_amt,0)), 0) AS real_amt, ISNULL(SUM(sb_dst_amt), 0) AS dst_am`
- `/api/shop-mgmt/positioning/data` — [칸 정보] ('HYC00', '[HYC00] [Microsoft][ODBC SQL Server Driver]선택 기능을 구현하지 않았습니다. (0) (SQLBindParameter)') — `SELECT ISNULL(SUM(sb_real_amt - sb_dst_amt), 0) AS real_amt, ISNULL(SUM(sb_ord_cnt), 0) AS bill_cnt, COUNT(DISTINCT bsn_`

## 서버 오류로 끝난 GET — 12건

- 500 `/api/shop-mgmt/pnl-sim/data?h_id=SFGTEST&s_id=S01&shop_id=ALL&ym=2026-10` — {"detail":"시뮬레이션 데이터 조회 오류: 'NoneType' object is not iterable"}
- 500 `/api/shop-mgmt/pnl-sim/data?h_id=SFGTEST&s_id=S01&shop_id=0001&ym=2026-10` — {"detail":"시뮬레이션 데이터 조회 오류: 'NoneType' object is not iterable"}
- 500 `/api/shop-mgmt/positioning/data?h_id=SFGTEST&s_id=S01&shop_id=ALL&ym=2026-10` — {"detail":"매출 포지셔닝 조회 오류: 'NoneType' object is not iterable"}
- 500 `/api/shop-mgmt/positioning/data?h_id=SFGTEST&s_id=S01&shop_id=0001&ym=2026-10` — {"detail":"매출 포지셔닝 조회 오류: 'NoneType' object is not iterable"}
- 500 `/api/bakery-report/loss?h_id=SFGTEST&s_id=S01&shop_id=0001&fm_dt=2026-10-01&to_dt=2026-10-14` — {"detail":"로스 감사 조회 오류: 'NoneType' object is not subscriptable"}
- 500 `/api/audit/report/summary?h_id=SFGTEST&s_id=S01&shop_id=ALL&fm_dt=2026-10-01&to_dt=2026-10-14` — {"detail":"KPI 요약 조회 오류: 'NoneType' object is not subscriptable"}
- 500 `/api/audit/report/summary?h_id=SFGTEST&s_id=S01&shop_id=0001&fm_dt=2026-10-01&to_dt=2026-10-14` — {"detail":"KPI 요약 조회 오류: 'NoneType' object is not subscriptable"}
- 500 `/api/audit/report/no-resp-shops?h_id=SFGTEST&s_id=S01&shop_id=ALL&fm_dt=2026-10-01&to_dt=2026-10-14` — {"detail":"미응답 매장 조회 오류: 'NoneType' object is not subscriptable"}
- 500 `/api/audit/report/no-resp-shops?h_id=SFGTEST&s_id=S01&shop_id=0001&fm_dt=2026-10-01&to_dt=2026-10-14` — {"detail":"미응답 매장 조회 오류: 'NoneType' object is not subscriptable"}
- 500 `/api/goods-image-cret/image-download?server_file_nm=A&h_id=SFGTEST&shop_id=ALL` — {"detail":"이미지 다운로드 오류: 550 Couldn't open the file or directory"}
- 500 `/api/goods-image-cret/image-download?server_file_nm=A&h_id=SFGTEST&shop_id=0001` — {"detail":"이미지 다운로드 오류: 550 Couldn't open the file or directory"}
- 500 `/api/market-basket/data?h_id=SFGTEST&s_id=S01&shop_id=0001&fm_dt=2026-10-01&to_dt=2026-10-14` — {"detail":"장바구니 분석 오류: 'NoneType' object is not subscriptable"}
