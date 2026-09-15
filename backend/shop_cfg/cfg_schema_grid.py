"""
매장 POS 설정 - 표로 다루는 설정 (프린터 / 출력물 양식 / 화면 버튼)

항목이 하나씩인 옵션과 달리 이 셋은 행이 여러 개다. 그래서 폼이 아니라 표로 편집한다.
화면은 같은 드롭다운에서 고르고, 저장·배포·가져오기 경로는 옵션과 똑같다.

이식 원본
  컬럼/타입/길이 : H:\\CubeStation\\참조\\posdb\\전체table.sql
                   (pos_printer 50 / print_form 36 / component 42 컬럼)
  화면 구성      : CubeStation PosPrinterCret.jsx, PrintFormSetting.jsx,
                   ComponentDesignCret.jsx, cd_pos_buttons_db.py

표에 보이지 않는 컬럼은 저장할 때 원본 값을 그대로 살린다(_KEEP). 매장 복원이
지우고 다시 넣는 방식이라 빠뜨리면 그 컬럼이 날아간다.
"""


def _o(*pairs):
    return [{"v": str(v), "l": l} for v, l in pairs]


YN = _o(("Y", "사용"), ("N", "사용안함"))

# 표에 없어도 반드시 보존할 공통 컬럼
_KEEP_COMMON = ["if_id", "info", "cret_usrid", "cret_dt", "mod_usrid", "mod_dt"]


# ══════════════════════════════════════════════════════════
#  프린터 (pos_printer)
# ══════════════════════════════════════════════════════════
POS_PRINTER_GRID = {
    "kind": "POS_PRINTER",
    "table": "pos_printer",
    "pk": ["shop_id", "pprt_id"],
    "dup_key": ["pprt_id"],                 # 같은 매장에서 프린터 코드가 겹치면 안 된다
    "label": "프린터",
    "tip": "매장에 달린 프린터 목록입니다. 기종은 POS 공용 마스터의 프린터 기종에서 고른 값을 씁니다. "
           "연결 포트는 장비마다 다르므로 다른 매장에서 가져올 때 복사하지 않습니다.",
    "new_row": {"shop_id": "SHOP1", "live_yn": "Y", "pprt_st": "Y", "pprt_port_st": "C"},
    "columns": [
        {"key": "pprt_id",       "label": "프린터 코드", "len": 10, "width": 90, "required": True},
        {"key": "pprt_nm",       "label": "프린터 이름", "len": 50, "width": 140},
        {"key": "pos_id",        "label": "연결 POS",    "len": 10, "width": 80},
        {"key": "prt_id",        "label": "기종",        "len": 10, "width": 90},
        {"key": "pprt_st",       "label": "유형",        "len": 1,  "width": 80,
         "opts": _o(("Y", "공용"), ("N", "단일"))},
        {"key": "pprt_port_st",  "label": "연결 방식",   "len": 1,  "width": 100,
         "opts": _o(("C", "직렬포트"), ("P", "패러럴"), ("D", "드라이버"), ("N", "네트워크")),
         "copy": False},
        {"key": "pprt_port",     "label": "포트 번호",   "type": "num", "width": 80, "copy": False},
        {"key": "pprt_port_bdt", "label": "통신 속도",   "len": 10, "width": 90,  "copy": False},
        {"key": "pprt_driver_nm", "label": "드라이버 이름", "len": 50, "width": 130, "copy": False},
        {"key": "pprt_csx_yn",   "label": "돈통",        "len": 1, "width": 70, "opts": YN},
        {"key": "pprt_svr_yn",   "label": "프린터 서버", "len": 1, "width": 90, "opts": YN},

        {"key": "pprt_odr_yn",   "label": "주문서 출력", "len": 1, "width": 90, "opts": YN},
        {"key": "pprt_odr_qty",  "label": "주문서 매수", "type": "num", "width": 90},
        {"key": "pprt_odr_shop_yn", "label": "매장 주문", "len": 1, "width": 80, "opts": YN},
        {"key": "pprt_odr_pkg_yn",  "label": "포장 주문", "len": 1, "width": 80, "opts": YN},
        {"key": "pprt_odr_dlr_yn",  "label": "배달 주문", "len": 1, "width": 80, "opts": YN},
        {"key": "pprt_odr_spl_gds_yn", "label": "세트 전체 출력", "len": 1, "width": 110, "opts": YN},
        {"key": "pprt_odr_beep_yn",  "label": "주문 알림음", "len": 1, "width": 100, "opts": YN},
        {"key": "pprt_odr_beep_sec", "label": "알림음 초",   "type": "num", "width": 90},

        {"key": "pprt_bill_yn",  "label": "계산서 출력", "len": 1, "width": 90, "opts": YN},
        {"key": "pprt_bill_qty", "label": "계산서 매수", "type": "num", "width": 90},
        {"key": "pprt_bill_auto_st", "label": "계산서 자동", "len": 1, "width": 100},
        {"key": "pprt_bill_beep_yn",  "label": "계산 알림음", "len": 1, "width": 100, "opts": YN},
        {"key": "pprt_bill_beep_sec", "label": "알림음 초",   "type": "num", "width": 90},

        {"key": "pprt_rct_yn",   "label": "영수증 출력", "len": 1, "width": 90, "opts": YN},
        {"key": "pprt_rct_qty",  "label": "영수증 매수", "type": "num", "width": 90},
        {"key": "pprt_logo_yn",  "label": "로고",        "len": 1, "width": 70, "opts": YN},
        {"key": "pprt_gd_cut_yn", "label": "상품별 자르기", "len": 1, "width": 110, "opts": YN},
        {"key": "pprt_gd_spl_cut_yn", "label": "세트는 함께", "len": 1, "width": 100, "opts": YN},
        {"key": "pprt_call_nb",  "label": "호출 번호",   "type": "num", "width": 90},
        {"key": "pprt_remain_qty", "label": "잔량",      "type": "num", "width": 80},
        {"key": "sort_no",       "label": "순번",        "type": "num", "width": 70},
        {"key": "live_yn",       "label": "사용",        "len": 1, "width": 70, "opts": YN},
        {"key": "memo",          "label": "메모",        "len": 200, "width": 150},
    ],
    "keep": _KEEP_COMMON + [
        "pprt_driver_psr_nm", "pprt_odbc_yn", "pprt_odbc_nm", "pprt_odbc_shop_id",
        "pprt_odbc_pos_id", "pprt_odbc_pprt_id", "prt_image_tp", "prt_image",
        "pprt_call_court_id",
    ],
}


# ══════════════════════════════════════════════════════════
#  출력물 양식 (print_form)
# ══════════════════════════════════════════════════════════
# 양식 종류 — PrintFormSetting.jsx:18-29
PRTF_ID_OPTS = _o(
    ("B2", "영수증·계산서"), ("S", "계산서"), ("O", "주문서"), ("D", "카드전표"),
    ("R", "현금영수증"), ("BR", "현금영수증 안쪽"), ("BD", "카드승인 안쪽"),
    ("BM", "상품정보"), ("SUB_CS", "고객정보"), ("BE", "이벤트-상품"),
    ("BF", "이벤트-금액"), ("STT", "마감지"),
)

PRINT_FORM_GRID = {
    "kind": "PRINT_FORM",
    "table": "print_form",
    "pk": ["shop_id", "prtf_id", "prtf_no"],
    "dup_key": ["prtf_id", "prtf_no"],      # 양식 안에서 순번이 겹치면 안 된다
    "label": "출력물 양식",
    "tip": "영수증·주문서 같은 출력물의 줄 단위 구성입니다. 순번이 출력 순서입니다. "
           "음수 순번은 시스템이 쓰는 예약 줄이므로 건드리지 마세요.",
    "new_row": {"shop_id": "SHOP1", "live_yn": "Y", "prtf_shop_yn": "Y",
                "prtf_pkg_yn": "Y", "prtf_dlr_yn": "Y"},
    "columns": [
        {"key": "prtf_id",   "label": "양식",   "len": 10, "width": 130, "required": True,
         "opts": PRTF_ID_OPTS},
        {"key": "prtf_no",   "label": "순번",   "type": "num", "width": 70, "required": True},
        {"key": "prtf_nm",   "label": "출력 내용", "len": 100, "width": 220},
        {"key": "prtf_prt_form", "label": "출력 형식", "len": 30, "width": 130},
        {"key": "prtf_aln_st",   "label": "정렬", "len": 1, "width": 80,
         "opts": _o(("L", "왼쪽"), ("C", "가운데"), ("R", "오른쪽"))},
        {"key": "prtf_dbl_yn", "label": "확대",     "len": 1, "width": 70, "opts": YN},
        {"key": "prtf_wdt_yn", "label": "가로확대", "len": 1, "width": 80, "opts": YN},
        {"key": "prtf_hgt_yn", "label": "세로확대", "len": 1, "width": 80, "opts": YN},
        {"key": "prtf_line_u_yn", "label": "밑줄",  "len": 1, "width": 70, "opts": YN},
        {"key": "prtf_nl_yn",  "label": "줄바꿈",   "len": 1, "width": 80, "opts": YN},
        {"key": "prtf_nl_cnt", "label": "줄 수",    "type": "num", "width": 70},
        {"key": "prtf_spc_cp", "label": "앞 공백",  "type": "num", "width": 80},
        {"key": "prtf_avb_cp", "label": "출력 폭",  "type": "num", "width": 80},
        {"key": "prtf_shop_yn", "label": "매장", "len": 1, "width": 70, "opts": YN},
        {"key": "prtf_pkg_yn",  "label": "포장", "len": 1, "width": 70, "opts": YN},
        {"key": "prtf_dlr_yn",  "label": "배달", "len": 1, "width": 70, "opts": YN},
        {"key": "prtf_eng_nm",  "label": "영문 내용", "len": 50, "width": 150},
        {"key": "prtf_opt_st",  "label": "출력 옵션", "len": 20, "width": 110},
        {"key": "prtf_goods_num_yn",   "label": "상품 번호",   "len": 1, "width": 90, "opts": YN},
        {"key": "prtf_gd_sec_prt_yn",  "label": "시간제 시각", "len": 1, "width": 100, "opts": YN},
        {"key": "prtf_bg_bill_msg_yn", "label": "주방 메시지", "len": 1, "width": 100, "opts": YN},
        {"key": "sort_no",  "label": "정렬순번", "type": "num", "width": 80},
        {"key": "live_yn",  "label": "사용", "len": 1, "width": 70, "opts": YN},
        {"key": "memo",     "label": "메모", "len": 200, "width": 150},
    ],
    "keep": _KEEP_COMMON + [
        "prtf_fm_dt", "prtf_to_dt", "prtf_barcode_fm_val", "prtf_barcode_to_val",
        "prtf_sct_st",
    ],
}


# ══════════════════════════════════════════════════════════
#  화면 버튼 (component)
# ══════════════════════════════════════════════════════════
# 영역 코드를 사람이 읽는 이름으로. 실제로 쓰이는 목록은
# CubeStation cd_pos_buttons_db.py:47-66 (CD_POS_BUTTON_GROUPS) 기준.
CPT_ID_LABELS = {
    "BSN_ODR#FCT#BT":      "주문화면 · 기능 버튼",
    "BSN_ODR#BG#BT":       "주문화면 · 배경 버튼",
    "BSN_ODR#FT#BT":       "주문화면 · 하단 버튼",
    "BSN_ODR#QUICK#BODY":  "주문화면 · 빠른 버튼",
    "BSN_ODR#BODY#GOODS":  "주문화면 · 상품 영역",
    "BSN_ODR#BODY#GDMJ":   "주문화면 · 분류 영역",
    "BSN_ODR#BM":          "주문화면 · 배달 영역",
    "BSN_ODR#CSE":         "주문화면 · 고객 영역",
    "BSN_CRG#BT1":         "결제화면 · 버튼 1행",
    "BSN_CRG#BT2":         "결제화면 · 버튼 2행",
    "BSN_CRG#BT3":         "결제화면 · 버튼 3행",
    "BSN_CRG#FCT#BT":      "결제화면 · 기능 버튼",
    "BSN_CRG#PRT":         "결제화면 · 출력 버튼",
    "BSN_MST#BT":          "마감화면 · 버튼",
    "BSN_MST#TITLE":       "마감화면 · 제목",
    "OPTION#BSN_FIND#FUNC": "결제조회 · 기능 버튼",
    "TABLET#STANDBY#BT":   "태블릿 · 대기화면 버튼",
    "TABLET#ORDER#FCT#BT": "태블릿 · 주문 기능 버튼",
}

COMPONENT_GRID = {
    "kind": "COMPONENT",
    "table": "component",
    "pk": ["shop_id", "pos_id", "cpt_id", "cpt_no"],
    # 버튼 번호는 저장할 때 새로 매기므로 중복이 생길 수 없다. 같은 영역에 같은 기능을
    # 두 번 두는 것은 막지 않는다(현장에서 실제로 쓰는 배치다).
    "dup_key": [],
    "label": "화면 버튼",
    "tip": "화면 영역을 고르면 그 자리에 놓인 버튼이 나옵니다. "
           "버튼의 기능·표시명·순서·보임만 바꿉니다. 화면에서의 위치와 크기는 그대로 두고, "
           "세부 배치는 매장 프로그램의 화면디자인 설정에서 합니다.",
    # 영역을 골라 걸러 보는 열 (화면에서 드롭다운으로 쓴다)
    "group_col": {"key": "cpt_id", "label": "화면 영역", "labels": CPT_ID_LABELS},
    "new_row": {"shop_id": "SHOP1", "live_yn": "Y", "cpt_dp_yn": "Y"},
    "columns": [
        # 코드가 아니라 사람이 읽는 이름으로 고른다
        {"key": "cpt_id",  "label": "화면 영역", "len": 30, "width": 190, "required": True,
         "opts": [{"v": k, "l": v} for k, v in CPT_ID_LABELS.items()]},
        {"key": "pos_id",  "label": "POS",     "len": 10, "width": 80, "required": True},
        {"key": "cpt_no",  "label": "번호",    "type": "num", "width": 70, "readonly": True},
        {"key": "sort_no", "label": "순서",    "type": "num", "width": 70},
        {"key": "cpt_fct", "label": "기능",    "len": 50, "width": 160, "required": True},
        {"key": "cpt_nm",  "label": "표시명",  "len": 50, "width": 150},
        {"key": "cpt_dp_yn",  "label": "보임", "len": 1, "width": 70, "opts": YN},
        {"key": "live_yn",    "label": "사용", "len": 1, "width": 70, "opts": YN},
        {"key": "cpt_text_size", "label": "글자 크기", "type": "num", "width": 90},
        {"key": "cpt_text_bold_yn", "label": "굵게", "len": 1, "width": 70, "opts": YN},
        {"key": "cpt_nl_cnt", "label": "줄 수", "type": "num", "width": 70},
        {"key": "memo",    "label": "메모",   "len": 200, "width": 150},
    ],
    # 좌표·이미지·보안은 표에 두지 않고 원본을 보존한다
    "keep": _KEEP_COMMON + [
        "pos_run_st", "cpt_fct_dfn", "cpt_sys_yn", "cpt_main_yn",
        "cpt_1st_img_file", "cpt_2nd_img_file", "cpt_ssd_img_file",
        "cpt_dp_color", "cpt_dp_color_text", "cpt_fixed_yn",
        "cpt_otd_fct_st", "cpt_otd_fct_run", "cpt_otd_fct_run_arg",
        "cpt_psr", "cpt_dp_x", "cpt_dp_y", "cpt_dp_wdt", "cpt_dp_hgt",
        "cpt_dp_aln", "cpt_dp_pst", "cpt_tag", "sct_id", "cpt_sct_st",
    ],
}


GRIDS = {g["kind"]: g for g in (POS_PRINTER_GRID, PRINT_FORM_GRID, COMPONENT_GRID)}
