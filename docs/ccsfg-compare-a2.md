# A 대조 ② 칸 대조 (2026-11-13, docs/tools/pb_compare_keys.py)

> 같음 = 칸 key·이름 같음 · 이름다름 = 웹 key 있음, 머리글이 PB 와 다름(웹 이름→PB 이름) · 없음 = PB 에 보이는데 웹 칸 정의에 key 없음. 숨긴 탭 양식·dddw 제외. 글자 비교라 이름이 아주 다른 계산 칸은 '없음'으로 잡힐 수 있음.
> 2026-11-13 처리: 등록 화면 칸 이름 PB 로(update_list 2026-11-13.06). PB 머리글이 서로 바뀐 두 쌍(할인 dst_min_amt '최대금액'·dst_max_amt '최소금액', 브랜드 s_bctr '업종'·s_bcdt '업태')과 뜻이 바뀌는 칸(상품 gd_pnt_yn '포인트 적립안함', gd_origin_nm '원산지'/PB '분류2'), PB 자동 머리글(If Id·Cret Usrid 등)은 그대로.

```
E:\PROJECTS\CCSFG\docs\tools\pb_compare_keys.py:2: SyntaxWarning: invalid escape sequence '\S'
  사용: backend\venv\Scripts\python -X utf8 docs/tools/pb_compare_keys.py w_창=웹화면 ...  (2026-11-13)"""
## w_bsn_all_graph_rtv BsnAllGraphRtv
   d_bsn_all_graph_month [dw_1] 같음 0 | 이름다름 0 [] | 없음 24 ['cmdt_group_mom_nm_1()', 'cmdt_group_mom_nm_2()', 'cmdt_group_mom_nm_3()', 'cmdt_group_mom_nm_4()', 'cmdt_group_mom_nm_5()', 'cmdt_group_mom_nm_6()', 'cmdt_group_mom_nm_7()', 'cmdt_group_mom_nm_8()', 'cmdt_group_mom_nm_9()', 'cmdt_group_mom_nm_10()', 'cmdt_group_mom_nm_11()', 'cmdt_group_mom_nm_12()', 'sbm_real_amt_1()', 'sbm_real_amt_2()', 'sbm_real_amt_3()', 'sbm_real_amt_4()', 'sbm_real_amt_5()', 'sbm_real_amt_6()', 'sbm_real_amt_7()', 'sbm_real_amt_8()', 'sbm_real_amt_9()', 'sbm_real_amt_10()', 'sbm_real_amt_11()', 'sbm_real_amt_12()']
   d_bsn_all_graph_tm [dw_2] 같음 2 | 이름다름 0 [] | 없음 0 []
   d_bsn_all_graph_gdmr [dw_3] 같음 3 | 이름다름 0 [] | 없음 0 []
## w_bsn_mlt_rtv BsnMltRtv
   d_bsn_mlt_gd_term [dw_1] 같음 5 | 이름다름 0 [] | 없음 4 ['goods_gd_uc(단가)', 'bsn_gd_bg_amt(금액)', 'bsn_gd_bg_qty(수량)', 'goods_gd_nm(상품명)']
   d_bsn_mlt_term [dw_2] 같음 5 | 이름다름 0 [] | 없음 0 []
   d_bsn_mlt_term_month [dw_3] 같음 0 | 이름다름 2 ['s_nm:브랜드→Subsidiary S Nm', 'shop_nm:매장명→구분'] | 없음 1 ['sb_mlt_amt(@sys_number_num)']
## w_bsn_voucher_rtv BsnVoucherRtv
   d_bsn_mst_vcr_rtv [dw_1] 같음 12 | 이름다름 1 ['bsn_crg_bc_drt_nb:회수 번호→상품권 번호'] | 없음 4 ['b_tick_amt(후불)', 'b_cash_rct_yn(현/영)', 'b_svc_crg_amt(봉사료)', 'b_pnt_amt(포인트)']
   d_bsn_voucher_sum_rtv [dw_3] 같음 4 | 이름다름 0 [] | 없음 9 ['cnt_dt(판매일)', 'bsn_voucher_h_id(H_ID)', 'bsn_voucher_s_id(S_ID)', 'bsn_voucher_shop_id(SHOP_ID)', 'bsnv_qty(판매 수량)', 'bsnv_real_amt(판매 총액)', 'bsnv_crg_etc(기타 결제)', 'bsnv_crg_cash(현금 결제)', 'bsnv_crg_card(카드 결제)']
   d_bsn_voucher_rtv [dw_4] 같음 5 | 이름다름 5 ['bsn_dt:일자→발행일자', 'bsn_dt:일자→회수 일자', 'bsn_no:판매No→회수No', 'live_yn:상태→회수 취소', 'memo:메모→Memo'] | 없음 7 ['bsn_voucher_vcr_bsnvv_id(상품권번호)', 'bsn_voucher_vcr_bsnvv_bc_no(순번)', 'bsn_voucher_vcr_h_id(H_ID)', 'bsn_voucher_vcr_s_id(S_ID)', 'bsn_voucher_vcr_shop_id(SHOP_ID)', 'bsn_voucher_vcr_bsnv_no(발행No)', 'bsn_voucher_vcr_bsnvv_no(순번)']
## w_prepaid_card_rtv PrepaidCardRtv
   d_prepaid_card_rtv [dw_4] 같음 8 | 이름다름 4 ['shop_shop_nm:매장명→발급매장명', 'pc_ppc_avb_dt:유효일자→가용일자', 'pc_ppc_avb_amt:가용금액→가용누적액', 'live_yn:상태→사용'] | 없음 0 []
   d_bsn_mst_etc_rtv [dw_1] 같음 8 | 이름다름 1 ['bsn_no:판매번호→판매No'] | 없음 7 ['b_vcr_amt(상품권)', 'b_tick_amt(후불)', 'b_cash_rct_yn(현/영)', 'b_svc_crg_amt(봉사료)', 'b_vst_cnt(객수)', 'b_pnt_amt(포인트)', 'bsn_crg_bc_no(결제No)']
   d_prepaid_card_entry_save_rtv [dw_2] 같음 10 | 이름다름 6 ['pce_bsn_dt:일자→영업일자', 'pce_ppc_no:PP 카드번호→카드번호', 'pce_ppce_amt:충전금액→적립금액', 'pce_ppce_dt:충전일시→적립일시', 'pce_ppce_avb_amt:가용금액→유효금액', 'live_yn:상태→취소'] | 없음 1 ['apv(승인)']
   d_prepaid_card_entry_save_sum_rtv [dw_3] 같음 6 | 이름다름 2 ['pce_bsn_dt:일자→영업일자', 'pce_ppce_amt:충전금액→적립금액'] | 없음 0 []
   d_prepaid_shop_cret [dw_5] 같음 6 | 이름다름 0 [] | 없음 0 []
## w_kakao_bsn_crg_rtv KakaoGiftRtv
   d_kakao_bsn_crg_shop_sum [dw_1] 같음 9 | 이름다름 0 [] | 없음 0 []
   d_kakao_stt_bsn_crg [dw_3] 같음 15 | 이름다름 1 ['bc_amt:최종영수증합계→결제 금액'] | 없음 0 []
   d_kakao_bsn_crg_dtl [dw_4] 같음 12 | 이름다름 4 ['bc_amt:최종영수증합계→결제 금액', 'bc_apv_dt:승인 일시→실 승인일자', 'ifd_amt7:정산금액 합계→정산금액', 'ifd_amt5:사용금액 합계→사용금액'] | 없음 1 ['bsn_crg_live_yn(취소)']
   d_kakao_bsn_crg [dw_2] 같음 7 | 이름다름 6 ['card_nm:구분→대행사', 'bc_amt:최종영수증합계→결제 금액', 'bc_apv_dt:승인 일시→실 승인일자', 'bc_otd_use_amt:금액권잔액합계→잔액', 'bc_otd_acc_amt:적립→상품권 액면가액', 'b_real_amt:영수증금액→최종 영수증 금액'] | 없음 1 ['bsn_crg_live_yn(취소)']
## w_goods_vrf GoodsVrf
   d_vrf_goods_rtv [dw_1] 같음 1 | 이름다름 0 [] | 없음 3 ['val(사용)', 'val_1(명칭)', 'val_2(단가)']
   d_vrf_goods_minor_rtv [dw_2] 같음 0 | 이름다름 2 ['gdmr_id:소분류ID→ID', 'gdmr_nm:소분류명→명칭'] | 없음 1 ['val(사용)']
   d_vrf_goods_hist_rtv [dw_3] 같음 1 | 이름다름 3 ['gh_dt:변경일자→변경일', 'gh_nm:변경후명→변경전', 'gh_uc:변경후단가→변경후'] | 없음 0 []
## w_goods_cret GoodsCret
   d_goods_cret [dw_1] 같음 48 | 이름다름 2 ['gd_pnt_yn:포인트 적립안함→고객포인트 적립', 'gd_origin_nm:원산지→분류2'] | 없음 9 ['gd_dp_color(바탕색)', 'gd_dp_color_text(글자색)', 'gd_text_size(글자 크기)', 'gd_text_bold_yn(글자 굵게)', 'gd_kr_nm(대표상품명)', 'goods_gd_unit_nm(그룹상품명)', 'goods_gd_keep_desc(분류1)', 'goods_gd_region_nm(분류3)', 'goods_gd_region_dtl_nm(분류4)']
## w_pos_printer_gd_cret PrinterGdCret
   d_pos_printer_gd_cret [dw_1] 같음 11 | 이름다름 0 [] | 없음 1 ['stbmr_id(테이블분류)']
## w_discount_cret DiscountCret
   d_discount_cret [dw_1] 같음 39 | 이름다름 3 ['dst_min_amt:최소금액→최대금액', 'dst_max_amt:최대금액→최소금액', 'if_id:IF ID→연동ID'] | 없음 0 []
   d_discount_list_goods [dw_2_1] 같음 4 | 이름다름 1 ['dst_per:비율(%)→비율'] | 없음 0 []
   d_discount_goods_cret [dw_2] 같음 8 | 이름다름 1 ['dst_id:ID→할인 ID'] | 없음 0 []
## w_hsb_cret HsbCret
   d_headquarters_cret [dw_1] 같음 30 | 이름다름 1 ['if_id:IF ID→If Id'] | 없음 1 ['mobile_auth_yn(모바일 접속 인증)']
   d_branch_cret [dw_3] 같음 8 | 이름다름 3 ['if_id:IF ID→If Id', 'b_id:지사 ID→지사 Id', 'cret_usrid:등록ID→등록Id'] | 없음 0 []
   d_subsidiary_cret [dw_2] 같음 13 | 이름다름 8 ['h_id:ID→본사 ID', 's_bctr:업태→업종', 's_bcdt:업종→업태', 'if_id:IF ID→If Id', 'cret_usrid:등록ID→Cret Usrid', 'cret_dt:등록일→Cret Dt', 'mod_usrid:수정ID→Mod Usrid', 'mod_dt:수정일→Mod Dt'] | 없음 0 []
## w_goods_kind_cret GoodsKindCret
   d_goods_major_cret [dw_2] 같음 13 | 이름다름 1 ['gdmj_id:중분류명→ID'] | 없음 0 []
   d_goods_minor_cret [dw_1] 같음 21 | 이름다름 0 [] | 없음 0 []
   d_goods_higher_cret [dw_3] 같음 9 | 이름다름 1 ['gdh_id:대분류명→ID'] | 없음 0 []
## w_del_pps_cret_new DelPpsCret
   d_del_pps_cret [dw_1] 같음 10 | 이름다름 2 ['cret_dt:등록일시→등록일', 'mod_dt:수정일시→수정일'] | 없음 0 []
   d_del_pps_minor_cret [dw_2] 같음 8 | 이름다름 1 ['delmr_id:원인 분류→ID'] | 없음 0 []
## w_sct_dp_cret SctDpCret
   d_sct_dp_cret [dw_1] 같음 0 | 이름다름 0 [] | 없음 3 ['menu_id(화면ID)', 'menu_yn(사용)', 'menu_nm(화면 명칭)']
   d_sct_dp_sub_cret [dw_1_1] 같음 0 | 이름다름 0 [] | 없음 4 ['menu_id2()', 'menu_nm(화면 명칭)', 'menu_yn(사용)', 'file_save_yn(파일저장)']
   d_security_cret [dw_2] 같음 10 | 이름다름 0 [] | 없음 1 ['sct_mdi_file_save_yn(메인화면 파일저장)']
## w_prepaid_card_rate_cret PrepaidCardRateCret
   d_prepaid_card_rate_cret [dw_1] 같음 10 | 이름다름 0 [] | 없음 0 []
```
