# 잠금(LOCK)·쿼리 규칙 정적 점검 결과 (자동 생성 — docs/tools/lockaudit.py)

> Python SQL 문자열 1477개 · PB 양식 SQL 279개 · 기본 키는 시스템 카탈로그

## N6 cp949 로 보낼 수 없는 글자가 든 SQL (그 조회 전체 실패) — 0건


## N1 NOLOCK 없는 읽기 (Python) — 0건


## W1 UPDATE/DELETE — 기본 키 앞·중간 칸이 빠짐 (훑기·잠금 확대 위험) — 28건

| 파일 | 줄 | 테이블 | 행 수 | 빠진 키 | SQL |
|---|---|---|---|---|---|
| backend/stock/prs_sorder_cret_db.py | 406 | STOCK_BOOK | 1730566 | GD_ID | UPDATE stock_book SET stk_vrf_yn = 'Y' WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AN |
| backend/stock/stock_adjust_entry_cret_db.py | 184 | STOCK_BOOK | 1730566 | GD_ID | UPDATE stock_book SET stk_vrf_yn = 'Y' WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AN |
| backend/stock/stock_book_day_vrf_cret_db.py | 401 | STOCK_BOOK | 1730566 | GD_ID | UPDATE stock_book SET {X} = NULL WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? |
| backend/stock/stock_helper_db.py | 62 | STOCK_BOOK | 1730566 | GD_ID | UPDATE stock_book SET stk_vrf_yn = 'Y' WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AN |
| backend/stock/stock_helper_db.py | 224 | STOCK_BOOK | 1730566 | GD_ID | UPDATE stock_book SET stk_vrf_yn = 'Y' WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AN |
| backend/stock/stock_helper_db.py | 371 | STOCK_BOOK | 1730566 | GD_ID | UPDATE stock_book SET stk_vrf_yn = 'Y' WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AN |
| backend/stock/stock_helper_db.py | 488 | STOCK_BOOK | 1730566 | GD_ID | UPDATE stock_book SET stk_vrf_yn = 'Y' WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AN |
| backend/stock/stock_adjust_entry_cret_db.py | 329 | STOCK_ADJUST_ENTRY | 2408 | STKAE_MR_NO | UPDATE stock_adjust_entry SET live_yn = 'N', mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? A |
| backend/stock/stock_adjust_entry_cret_db.py | 144 | STOCK_ADJUST_ENTRY | 2408 | STKAE_MR_NO | UPDATE stock_adjust_entry SET stkae_qty = ?, stkae_uc = ?, stkae_amt = ?, stka_id = ?, memo = ?, liv |
| backend/stock/stock_adjust_entry_list_db.py | 197 | STOCK_ADJUST_ENTRY | 2408 | STKAE_MR_NO | UPDATE stock_adjust_entry SET stkae_qty = ?, stkae_uc = ?, stkae_amt = ?, stka_id = ?, memo = ?, liv |
| backend/stock/stock_adjust_entry_list_db.py | 186 | STOCK_ADJUST_ENTRY | 2408 | STKAE_MR_NO | UPDATE stock_adjust_entry SET live_yn = 'N', mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? A |
| backend/crm/customer_coupon_db.py | 461 | DISCOUNT_COUPON | 2000 | SHOP_ID,CS_ID | UPDATE discount_coupon SET bsn_use_yn='Y', bsn_use_dt=GETDATE(), bsn_shop_id=?, bsn_no=?, mod_dt=GET |
| backend/crm/customer_coupon_db.py | 478 | DISCOUNT_COUPON | 2000 | SHOP_ID,CS_ID | UPDATE discount_coupon SET bsn_use_yn='N', bsn_use_dt=NULL, bsn_shop_id=NULL, bsn_no=NULL, mod_dt=GE |
| backend/master_data/gift_coupon_cret_db.py | 689 | DISCOUNT_COUPON | 2000 | DST_ID,DSTC_NO | UPDATE discount_coupon SET live_yn = 'N', memo = ?, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_i |
| backend/shop_cfg/cfg_accdt_db.py | 470 | SHOP | 823 | H_ID,S_ID,SHOP_ID | UPDATE SHOP SET SHOP_CFG_TOKEN = LOWER(REPLACE(CONVERT(varchar(36), NEWID()), '-', '')), SHOP_CFG_TO |
| backend/shop_cfg/cfg_accdt_db.py | 485 | SHOP | 823 | H_ID,S_ID,SHOP_ID | UPDATE SHOP SET SHOP_CFG_TOKEN = NULL, SHOP_CFG_TOKEN_DT = NULL WHERE SHOP_ACCDT_ID = ? |
| backend/shop_cfg/cfg_accdt_db.py | 520 | SHOP | 823 | H_ID,S_ID,SHOP_ID | UPDATE SHOP SET SHOP_AI_YN = ? WHERE SHOP_ACCDT_ID = ? |
| backend/shop_cfg/cfg_store.py | 574 | SHOP_CFG_SNAPSHOT | 72 | SHOP_ID | UPDATE SHOP_CFG_SNAPSHOT SET H_ID = CASE WHEN ISNULL(H_ID, '') = '' THEN ? ELSE H_ID END, S_ID = CAS |
| backend/shop_cfg/cfg_store.py | 614 | SHOP_CFG_SNAPSHOT | 72 | H_ID,S_ID,SHOP_ID | UPDATE SHOP_CFG_SNAPSHOT SET DATA_FMT = ?, DATA_TEXT = ?, ROW_CNT = ?, RAW_BYTES = ?, CFG_VER = ?, C |
| backend/shop_cfg/cfg_store.py | 656 | SHOP_CFG_SNAPSHOT | 72 | H_ID,S_ID,SHOP_ID | UPDATE SHOP_CFG_SNAPSHOT SET APPLY_ST = 'READY', MOD_USRID = ?, MOD_DT = GETDATE() WHERE SHOP_ACCDT_ |
| backend/shop_cfg/shop_cfg_dn_router.py | 174 | SHOP_CFG_SNAPSHOT | 72 | H_ID,S_ID,SHOP_ID | UPDATE SHOP_CFG_SNAPSHOT SET DN_VER = ?, DN_DT = GETDATE() WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = |
| backend/shop_cfg/shop_cfg_dn_router.py | 347 | SHOP_CFG_SNAPSHOT | 72 | H_ID,S_ID,SHOP_ID | UPDATE SHOP_CFG_SNAPSHOT SET BSN_DT = ?, POS_ID = ?, TRIGGER_KIND = ? WHERE SHOP_ACCDT_ID = ? AND BA |
| backend/shop_cfg/shop_cfg_dn_router.py | 266 | SHOP_CFG_SNAPSHOT | 72 | H_ID,S_ID,SHOP_ID | UPDATE SHOP_CFG_SNAPSHOT SET APL_VER = ?, APL_DT = GETDATE(), APL_MSG = ? WHERE SHOP_ACCDT_ID = ? AN |
| backend/kiosk_ctrl_db.py | 101 | CSTATION_CMD | 11 | CMD_ID | UPDATE CSTATION_CMD SET status = 'CANCEL', exec_dt = GETDATE(), result_msg = '신규 명령으로 취소됨' WHERE h_i |
| backend/crm/customer_coupon_db.py | 121 | DISCOUNT_SHOP | 1 | SHOP_ID | DELETE FROM discount_shop WHERE h_id=? AND s_id=? AND dst_id=? |
| backend/master_data/promotion_cret_db.py | 259 | PROMOTION_GOODS | 0 | SHOP_ID,PMTG_DIRECTION,PMTG_GD_ID | DELETE FROM promotion_goods WHERE h_id = ? AND s_id = ? AND pmt_id = ? |
| backend/master_data/promotion_cret_db.py | 262 | PROMOTION_SHOP | 0 | SHOP_ID | DELETE FROM promotion_shop WHERE h_id = ? AND s_id = ? AND pmt_id = ? |
| backend/master_data/promotion_cret_db.py | 232 | PROMOTION_SHOP | 0 | SHOP_ID | DELETE FROM promotion_shop WHERE h_id = ? AND s_id = ? AND pmt_id = ? |

## W3 UPDATE/DELETE — WHERE 를 코드에서 만듦 (손으로 확인) — 7건

| 파일 | 줄 | 테이블 | 행 수 | 빠진 키 | SQL |
|---|---|---|---|---|---|
| backend/suser_work/suser_salary_analysis_db.py | 206 | SUSER_SALARY | 74563 | H_ID,S_ID,SHOP_ID,SUS_DT,SUSER_ID,SUS_NO | UPDATE suser_salary SET sus_stt_amt = ?, sus_amt = ?, sus_sum_amt = 0, sus_bs_amt = 0, sus_add_amt = |
| backend/suser_work/suser_salary_analysis_db.py | 211 | SUSER_SALARY | 74563 | H_ID,S_ID,SHOP_ID,SUS_DT,SUSER_ID,SUS_NO | UPDATE suser_salary SET sus_stt_amt = ?, info = ?, mod_usrid = ?, mod_dt = GETDATE() WHERE {X} |
| backend/crm/customer_coupon_db.py | 445 | DISCOUNT_COUPON | 2000 | SHOP_ID,CS_ID | UPDATE discount_coupon SET dstc_kakao_yn='Y', mod_dt=GETDATE() WHERE h_id=? AND s_id=? AND dst_id=?  |
| backend/master_data/gift_coupon_cret_db.py | 702 | DISCOUNT_COUPON | 2000 | DST_ID | UPDATE discount_coupon SET live_yn = 'N', memo = ?, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_i |
| backend/master_data/print_form_amt_db.py | 137 | PRINT_FORM | 621 | PRTF_NO | DELETE print_form WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prtf_id = 'BF' AND prtf_no NOT IN  |
| backend/suser_work/suser_salary_analysis_db.py | 117 | COMMON | 475 | H_ID,S_ID,SHOP_ID,CMNM_ID,CMN_ID,CMNP_ID | DELETE common WHERE {X} |
| backend/suser_work/suser_salary_analysis_db.py | 141 | COMMON | 475 | H_ID,S_ID,SHOP_ID,CMNM_ID,CMN_ID,CMNP_ID | UPDATE common SET cmn_id = ?, cmn_nm = ?, memo = ?, live_yn = ?, mod_usrid = ?, mod_dt = GETDATE() W |

## W2 UPDATE/DELETE — 기본 키 뒤쪽만 빠짐 (한 묶음 여러 줄, 정상) — 23건

| 파일 | 줄 | 테이블 | 행 수 | 빠진 키 | SQL |
|---|---|---|---|---|---|
| backend/stock/prs_sorder_cret_db.py | 606 | SO_GOODS | 7898812 | SOG_NO | UPDATE so_goods SET live_yn = 'N', mod_dt = ?, mod_usrid = ? WHERE h_id = ? AND s_id = ? AND shop_id |
| backend/suser_work/suser_work_mon_db.py | 169 | SUSER_WORK | 5001359 | SUW_NO | DELETE FROM SUSER_WORK WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ? AND SUW_DT = ? A |
| backend/suser_work/suser_work_mon_db.py | 264 | SUSER_WORK | 5001359 | SUW_NO | DELETE FROM SUSER_WORK WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ? AND SUW_DT = ? A |
| backend/suser_work/suw_cret_db.py | 217 | SUSER_WORK | 5001359 | SUW_NO | UPDATE suser_work SET suws_id = ?, suw_lte_yn = ?, suw_shop_id = ?, suw_fm_tm = ?, suw_to_tm = ?, su |
| backend/stock/prs_sorder_cret_db.py | 711 | SO_GOODS_BOOKMARK | 10265 | SOGB_MAIN_NO,SOGB_NO | DELETE FROM so_goods_bookmark WHERE h_id = ? AND s_id = ? AND shop_id = ? AND trd_id = ? AND gd_id = |
| backend/master_data/goods_add_fct_cret_db.py | 276 | GOODS_SPECIAL | 8445 | GD_ID,GDS_ID | UPDATE gs SET gs.gds_nm = g.gd_nm, gs.mod_usrid = ?, gs.mod_dt = GETDATE() FROM goods_special gs JOI |
| backend/sct_dp_cret_db.py | 91 | SECURITY_DISPLAY | 4259 | SCTD_MENU_NM | DELETE FROM security_display WHERE h_id = ? AND sct_id = ? |
| backend/sct_dp_cret_db.py | 204 | SECURITY_DISPLAY | 4259 | SCTD_MENU_NM | DELETE FROM security_display WHERE h_id = ? AND sct_id = ? |
| backend/master_data/goods_easy_cret_db.py | 590 | GOODS_TRANSFORM | 1008 | GDT_NO | DELETE FROM goods_transform WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ? |
| backend/master_data/online_crg_code_cret_db.py | 153 | COMMON | 475 | CMNP_ID | DELETE FROM common WHERE h_id = ? AND s_id = ? AND shop_id = ? AND cmnm_id = ? AND cmn_id = ? |
| backend/master_data/online_crg_code_cret_db.py | 125 | COMMON | 475 | CMNP_ID | UPDATE common SET cmn_id = ?, cmn_nm = ?, live_yn = ?, memo = ?, sort_no = ?, mod_usrid = ?, mod_dt  |
| backend/product/product_entry_cret_db.py | 197 | PRODUCT_ENTRY | 180 | PRD_NO | UPDATE product_entry SET live_yn = 'N', mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? AND sh |
| backend/product/product_entry_cret_db.py | 247 | PRODUCT_ENTRY | 180 | PRD_NO | UPDATE product_entry SET live_yn = 'N', mod_usrid = ?, mod_dt = GETDATE() WHERE h_id = ? AND s_id =  |
| backend/master_data/goods_add_fct_cret_db.py | 476 | GOODS_SPECIAL_BOOKMARK | 95 | GDS_ID | DELETE FROM goods_special_bookmark WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdsb_no = ? |
| backend/stock/stock_book_user_cret_db.py | 298 | STOCK_BOOK_USER | 34 | GD_ID | UPDATE stock_book_user SET {X} = ?, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? AND shop_i |
| backend/stock/stock_book_user_cret_db.py | 311 | STOCK_BOOK_USER | 34 | GD_ID | UPDATE stock_book_user SET sbu_dt = ?, sbu_stt_yn = 'Y', mod_usrid = ?, mod_dt = ? WHERE h_id = ? AN |
| backend/stock/stock_book_user_cret_db.py | 328 | STOCK_BOOK_USER | 34 | GD_ID | UPDATE stock_book_user SET {X} = 0, sbu_qty = ISNULL(sbu_input_qty1, 0) + ISNULL(sbu_input_qty2, 0)  |
| backend/stock/stock_book_user_cret_db.py | 342 | STOCK_BOOK_USER | 34 | GD_ID | UPDATE stock_book_user SET {X} = '', mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? AND shop_ |
| backend/stock/stock_book_user_cret_db.py | 220 | STOCK_BOOK_USER | 34 | GD_ID | UPDATE stock_book_user SET sbu_bf_dt = ?, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? AND  |
| backend/stock/stock_move_cret_db.py | 108 | STOCK_MOVE | 27 | STKM_NO | UPDATE stock_move SET live_yn = 'N', mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? AND shop_ |
| backend/master_data/goods_kiosk_opt_map_db.py | 174 | GOODS_KIOSK_OPT_MAP_DTL | 0 | OPT_GDS_ID | DELETE FROM goods_kiosk_opt_map_dtl WHERE h_id = ? AND s_id = ? AND shop_id = ? AND base_gd_id = ? A |
| backend/master_data/goods_kiosk_opt_map_db.py | 148 | GOODS_KIOSK_OPT_MAP_DTL | 0 | OPT_GDS_ID | DELETE FROM goods_kiosk_opt_map_dtl WHERE h_id = ? AND s_id = ? AND shop_id = ? AND base_gd_id = ? A |
| backend/master_data/pos_cret_db.py | 225 | POS_GOODS_MINOR | 0 | GDMR_ID | IF OBJECT_ID('POS_GOODS_MINOR', 'U') IS NOT NULL UPDATE POS_GOODS_MINOR SET pos_id = ?, mod_usrid =  |

## N5 일부러 잠그는 읽기 (채번·잔액 — UPDLOCK/HOLDLOCK, 저장 트랜잭션 안에서만) — 5건

| 파일 | 줄 | 힌트 | SQL |
|---|---|---|---|
| backend/etcRtv/PrepaidCardRtv_db.py | 814 | WITH(UPDLOCK, ROWLOCK) | SELECT ISNULL(ppc_add_amt, 0), ISNULL(ppc_use_amt, 0), ISNULL(ppc_avb_amt, 0), ISNULL(live |
| backend/etcRtv/PrepaidCardRtv_db.py | 833 | WITH(UPDLOCK) | SELECT ISNULL(MAX(ppce_no), 0) + 1 FROM prepaid_card_entry WITH(UPDLOCK) WHERE h_id = ? AN |
| backend/expense/expense_entry_cret_db.py | 211 | WITH(UPDLOCK, HOLDLOCK) | SELECT ISNULL(MAX(eps_no), ?) FROM expense_entry WITH(UPDLOCK, HOLDLOCK) WHERE h_id = ? AN |
| backend/expense/expense_entry_cret_db.py | 278 | WITH(UPDLOCK) | SELECT eps_id, epse_dps_yn, pos_id, ISNULL(epse_sys_st, 'N') FROM expense_entry WITH(UPDLO |
| backend/master_data/goods_tablet_cret_db.py | 125 | WITH(HOLDLOCK) | MERGE INTO goods_tablet WITH(HOLDLOCK) AS T USING (SELECT ? AS h_id, ? AS s_id, ? AS shop_ |

## N2 ISNULL(칸,'') 비교 — WHERE·ON (Python) — 0건


## N3 임시 테이블 — 0건


## N4 SELECT * — 0건


## 참고: PB 양식 SQL NOLOCK 없는 테이블 (pbdw_db.retrieve 가 READ UNCOMMITTED 로 실행) — 8건

| 양식 | 테이블 | 최대 행 수 |
|---|---|---|
| d_unierp_if_no1 | GOODS | 1216808 |
| d_bsn_mst_term_avg_rpt_prt_shinhwa | SUSER_WORK_SKD | 422 |
| d_goods_rbk_cret_dtl | goods_rbk_cret_dtl | 131 |
| d_form_his_crg3 | SYS_NUMBER | 31 |
| d_card_loan_day | SH_KRP | 0 |
| d_cardreader_cret | cardreader | 0 |
| d_component_cret | component | 0 |
| d_printer_cret | printer | 0 |

## 참고: PB 양식 SQL ISNULL(칸,'') 비교 (PB 원본 그대로) — 27건

| 양식 | 식 |
|---|---|
| d_bsn_crg_cash_rct_rtv | isnull(bc_apv_nb, '') <> '' |
| d_bsn_cs_pnt_shop_sum_rtv | isnull(bm.cs_id, '') <> '' |
| d_bsn_mst_custom_bill_rtv | isnull(goods_minor.if_id, '') <> '' |
| d_bsn_mst_term_avg_rpt_prt_shinhwa | isnull(gds.h_id, '') <> '' |
| d_dst_bm_rtv | isnull(BG.DST_ID , '') <> '' |
| d_expense_entry_shop_dtl_amt_rtv | ISNULL(EPSE_TRD_BIZ_NO, '') <> '' |
| d_form_ak_sub1 | ISNULL(SHOP.IF_ID,'') <> '' |
| d_form_bjg_cancel | ISNULL(BSN_GD.DEL_ID, '') <> '' |
| d_form_bjg_dst | ISNULL(stt_bsn_dst.dst_id, '') <> '' |
| d_form_busan_art2_sub2 | isnull(goods.gdspt_id, '') = '' |
| d_form_busan_art_sub2 | isnull(goods.gdspt_id, '') = '' |
| d_form_cube_dst | ISNULL(stt_bsn_dst.dst_id, '') <> '' |
| d_form_his_gdmr | isnull(goods.gdspt_id, '') = '' |
| d_form_his_gdmr2 | isnull(goods.gdspt_id, '') = '' |
| d_form_his_gdmr4 | isnull(goods.gdspt_id, '') = '' |
| d_form_mpk_ramies_sub4 | ISNULL(BSN_GD.DEL_ID, '') <> '' |
| d_goods_cret_giftset | isnull(goods.GD_STK_GD_ID , '') <> '' |
| d_main_expense_dddw_list | Isnull(eps_main_st,'') <> '' |
| d_main_expense_entry_cret | isnull(expense.eps_main_st, '') <> '' |
| d_main_expense_grid | ISNULL(EPS_MAIN_ST, '') <> '' |
| d_main_expense_hq_rtv | isnull(eps_main_st, '') <> '' |
| d_shop_money_rtv_type1 | isnull(SHOP.shop_bctr , '') <> '' |
| d_shop_money_rtv_type2 | isnull(SHOP.shop_bctr , '') <> '' |
| d_suser_salary_main | ISNULL(SUSER_WORK.SUW_SHOP_ID , '') <> '' |
| d_suser_salary_rtv | ISNULL(SUSER_WORK.SUW_SHOP_ID , '') <> '' |
| d_suw_move_rtv | ISNULL(SUSER_WORK.SUW_SHOP_ID , '') <> '' |
| d_unierp_if_no2 | isnull(SUWS_ID, '') <> '' |
