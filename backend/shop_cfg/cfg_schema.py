"""
매장 POS 설정 - 항목 정의 (단일 진실원)

설정을 JSON 으로 저장하면 DB 가 타입과 길이를 검사해주지 않는다. 그 자리를
이 파일이 대신한다. **정의는 여기 한 곳에만 두고 화면은 API 로 받아 그린다.**
두 벌로 두면 반드시 갈라진다 — CubeStation 에 이미 그 전례가 있다
(PosOptionCret.jsx 가 ShopOptionCret.jsx 의 선택지 상수를 복사해 두 벌로 존재).

이식 원본
  키/소속테이블 : CubeStation backend/shop_option_db.py:29-151 (_SHOP_COLUMNS,
                  _POS_COLUMNS, _REG_KEYS, _REG_TOOL_ONLY_KEYS, _REG_KEY_OVERRIDES)
                  backend/customer_option_db.py:20-42 (_CUBE_ENV_COLUMNS)
  타입/길이/기본값: H:\\a.dev\\CubeStation\\참조\\posdb\\전체table.sql (실물 DDL)
  라벨/선택지/탭 : CubeStation frontend/src/pages/ShopOptionCret.jsx

필드 형태
  key   폼 키 (= 컬럼명 또는 레지스트리 값이름 또는 가상키)
  tbl   'shop' | 'pos' | 'cube_env'  — 이 컬럼이 들어갈 로컬 테이블
  reg   {path, name} — 레지스트리 항목 (tbl 대신)
  virt  가상 항목 (실제 컬럼이 아님. 저장 시 실컬럼으로 환원)
  ctl   radio | toggle | input | select | check_group
  type  code | str | int | dec | yn
  len   문자열 최대 길이 / max,min  숫자 범위
  opts  [{v, l}]  선택지 (순서가 곧 화면 배치 순서 — 현장 화면과 대조 가능해야 한다)
  dflt  기본값
  tab   탭 키 / sec 섹션명 / sort 정렬
  copy  False 면 '다른 매장에서 가져오기' 대상에서 제외 (매장 고유값)
  dep   다른 항목 값에 따라 활성 — {key, eq} / {key, ne} / {key, in: [값...]}
  label_by  다른 항목 값에 따라 라벨 교체 — {key, map: {값: 라벨}} (없으면 label)
  unit / ph / tip  입력 단위 / placeholder / 툴팁
"""

SCHEMA_VER = 1

# ── 탭 (ShopOptionCret.jsx:32-40 과 동일 구성) ──────────────
SHOP_OPT_TABS = [
    {"key": "receipt",  "label": "출력물 설정"},
    {"key": "payment",  "label": "주문·결제 설정"},
    {"key": "basic",    "label": "개점·마감 설정"},
    {"key": "extra",    "label": "기타 기능"},
    {"key": "customer", "label": "고객 관리"},
    {"key": "delivery", "label": "배달앱 연동"},
    {"key": "kds",      "label": "KDS 설정"},
]

# ── 레지스트리 경로 ────────────────────────────────────────
# 기본 경로 3곳 + PB(cubetool) 전용 경로. shop_option_db.py:153-168 의
# _REG_TOOL_ONLY_KEYS / _REG_KEY_OVERRIDES 분기를 데이터로 흡수한 것.
_R_BASE = r"Software\CUBE"
_R_TOOL = r"Software\CUBE\TOOL"
_R_USER = r"Software\CUBE\USER"
_R_SYS = r"Software\CUBE\SYSTEM"
_R_KDS = r"Software\CUBE\KDS"


def _reg(path, name=None):
    return {"path": path, "name": name}


# ── 공용 선택지 ────────────────────────────────────────────
YN = [{"v": "Y", "l": "사용"}, {"v": "N", "l": "사용안함"}]


def _o(*pairs):
    return [{"v": v, "l": l} for v, l in pairs]


PORT_OPTS = [{"v": "", "l": "(선택)"}] + [
    {"v": str(i), "l": f"COM{i}"} for i in range(1, 21)
]
BAUD_OPTS = [{"v": "", "l": "(선택)"}] + [
    {"v": b, "l": b} for b in ("4800", "9600", "19200", "38400", "57600", "115200")
]


# ══════════════════════════════════════════════════════════
#  항목 정의
# ══════════════════════════════════════════════════════════
SHOP_OPT_FIELDS = [
    # ── 탭1 출력물 : 영수증 ────────────────────────────────
    {"key": "SHOP_RCT_PBS_ST", "tbl": "shop", "label": "영수증 출력 내역",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "같은 품목 합산"), ("S", "주문 순서대로")),
     "tab": "receipt", "sec": "영수증", "sort": 110},

    {"key": "POS_AUTO_RCT_ST", "tbl": "pos", "label": "영수증 자동출력 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("Y", "무조건 출력"), ("S", "실승인만")),
     "tab": "receipt", "sec": "영수증", "sort": 120},

    {"key": "POS_RCT_PRT_QST_YN", "tbl": "pos", "label": "영수증 출력 여부 확인",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "receipt", "sec": "영수증", "sort": 130},

    {"key": "POS_CRT_RCT_VST_PRT_YN", "tbl": "pos", "label": "카드 승인내역 출력 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "Y",
     "opts": _o(("Y", "내역 포함"), ("N", "별도 출력"), ("X", "출력 안 함")),
     "tab": "receipt", "sec": "영수증", "sort": 140},

    {"key": "CBE_FIND_CASH_R_PRT_YN", "reg": _reg(_R_BASE), "label": "현금영수증 발행 영수증",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tip": "결제조회에서 현금영수증 발행 시 영수증을 자동 출력합니다",
     "tab": "receipt", "sec": "영수증", "sort": 150},

    {"key": "SHOP_PRT_GD_YN", "tbl": "shop", "label": "영수증에 상품내역 출력",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "receipt", "sec": "영수증", "sort": 160},

    {"key": "TEMP_BILL_NM", "reg": _reg(_R_BASE), "label": "간이영수증 출력 시 내역명",
     "ctl": "input", "type": "str", "len": 50, "dflt": "",
     "tab": "receipt", "sec": "영수증", "sort": 170},

    # ── 탭1 : 계산서 ──────────────────────────────────────
    {"key": "POS_BILL_PRT_ST", "tbl": "pos", "label": "계산서 자동출력 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "수동 출력"), ("Y", "무조건 출력"), ("H", "매장판매만"),
                ("D", "배달판매만"), ("P", "포장판매만"), ("F", "첫주문만")),
     "tab": "receipt", "sec": "계산서", "sort": 210},

    {"key": "POS_BILL_ODR_QTY_ST", "tbl": "pos", "label": "계산서 수량표현 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "Y",
     "opts": _o(("Y", "메뉴 합산"), ("N", "메뉴 합산 안 함"), ("P", "신규 주문 별도")),
     "tab": "receipt", "sec": "계산서", "sort": 220},

    {"key": "POS_BILL_PRT_ZERO_YN", "tbl": "pos", "label": "계산서 0원 상품 출력",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "Y",
     "opts": _o(("Y", "출력"), ("N", "미출력")),
     "tab": "receipt", "sec": "계산서", "sort": 230},

    {"key": "POS_BILL_PRT_ADD_ODR_ST", "tbl": "pos", "label": "추가 주문 계산서양식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "전체 내역 출력"), ("Y", "추가된 내역만 출력")),
     "tab": "receipt", "sec": "계산서", "sort": 240},

    # ── 탭1 : 주문서 ──────────────────────────────────────
    {"key": "SHOP_ODR_END_NO_PRT_YN", "tbl": "shop", "label": "후불제 즉시 결제 시 주문서 출력",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("Y", "사용"), ("Q", "메시지 확인")),
     "tab": "receipt", "sec": "주문서", "sort": 310},

    {"key": "BSN_RETURN_ODR_PRT_YN", "reg": _reg(_R_BASE), "label": "반품 주문서 출력",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "receipt", "sec": "주문서", "sort": 320},

    {"key": "SHOP_ODR_PRT_NM", "tbl": "shop", "label": "매장 판매유형 출력문구",
     "ctl": "input", "type": "str", "len": 20, "dflt": "",
     "tab": "receipt", "sec": "주문서", "sort": 330},

    # ── 탭1 : 기타 ────────────────────────────────────────
    {"key": "PRT_PKG_NM", "tbl": "shop", "label": "판매유형 출력명 (포장)",
     "ctl": "input", "type": "str", "len": 20, "dflt": "",
     "ph": "예) 포장",
     "tip": "주문서·영수증에 판매유형을 인쇄할 때 쓰는 문구입니다. 비우면 인쇄하지 않습니다",
     "tab": "receipt", "sec": "기타", "sort": 410},
    {"key": "PRT_DLV_NM", "tbl": "shop", "label": "판매유형 출력명 (배달)",
     "ctl": "input", "type": "str", "len": 20, "dflt": "", "ph": "예) 배달",
     "tab": "receipt", "sec": "기타", "sort": 420},
    {"key": "PRT_SHOP_NM", "tbl": "shop", "label": "판매유형 출력명 (매장)",
     "ctl": "input", "type": "str", "len": 20, "dflt": "", "ph": "예) 매장",
     "tab": "receipt", "sec": "기타", "sort": 430},

    {"key": "STT_GD_PRT_NM_YN", "reg": _reg(_R_BASE), "label": "마감 상품 출력명",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "상품명"), ("Y", "인쇄명")),
     "tab": "receipt", "sec": "기타", "sort": 440},

    {"key": "SHOP_TB_MV_PRT_ST", "tbl": "shop", "label": "좌석이동 출력 프린터",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "출력안함"), ("O", "주문 프린터"), ("C", "계산 프린터"), ("A", "전체")),
     "tab": "receipt", "sec": "기타", "sort": 450},

    {"key": "POS_BSN_EVENT_YN", "tbl": "pos", "label": "결제 후 이벤트쿠폰 출력",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tip": "영업 이벤트(쿠폰 등) 내역을 라벨프린터로 출력합니다",
     "tab": "receipt", "sec": "기타", "sort": 460},

    {"key": "POS_LBT_PRT_ST", "tbl": "pos", "label": "이벤트쿠폰 출력방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "A",
     "opts": _o(("A", "즉시 출력"), ("N", "화면 미리보기")),
     "dep": {"key": "POS_BSN_EVENT_YN", "eq": "Y"},
     "tab": "receipt", "sec": "기타", "sort": 470},

    {"key": "CBS_PRT_ERR_REPEAT_YN", "reg": _reg(_R_BASE), "label": "출력 에러 보이기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tip": "프린터 오류 발생 시 반복으로 오류 메시지를 보입니다",
     "tab": "receipt", "sec": "기타", "sort": 480},

    # ── 탭2 주문·결제 : 결제 기본 ──────────────────────────
    {"key": "CBS_BSN_MOD_YN", "reg": _reg(_R_BASE), "label": "결제완료 후 수정",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "수정 가능"), ("Y", "수정 불가"), ("B", "반품")),
     "tab": "payment", "sec": "결제 기본", "sort": 110},

    {"key": "POS_AUTO_CLOSE_ST", "tbl": "pos", "label": "결제 종료 시점",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "A",
     "opts": _o(("A", "자동"), ("Y", "버튼"), ("N", "수동"), ("O", "화면유지")),
     "tab": "payment", "sec": "결제 기본", "sort": 120},

    {"key": "SHOP_TML_CARD_CHK_ST", "tbl": "shop", "label": "단말기 결제(임의등록) 관리 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("Y", "전체 입력"), ("C", "카드사 입력"), ("N", "사용안함")),
     "tab": "payment", "sec": "결제 기본", "sort": 130},

    {"key": "CBE_TML_MSG_YN", "reg": _reg(_R_BASE), "label": "단말기 결제(임의등록) 경고",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("Y", "팝업"), ("X", "화면제거"), ("M", "제거+팝업")),
     "tab": "payment", "sec": "결제 기본", "sort": 140},

    {"key": "POS_CASH_CRG_ST", "tbl": "pos", "label": "현금 결제",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "결제완료 버튼"), ("Y", "거스름돈"), ("X", "현금영수증")),
     "tab": "payment", "sec": "결제 기본", "sort": 150},

    {"key": "POS_CASH_RCT_AUTO_ST", "tbl": "pos", "label": "현금영수증 자동발행",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("S", "현금 발생 시"), ("C", "결제 완료 시")),
     "tab": "payment", "sec": "결제 기본", "sort": 160},

    {"key": "POS_CSX_OPEN_ST", "tbl": "pos", "label": "돈통 열기",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "S",
     "opts": _o(("X", "안 열림"), ("S", "현금 버튼"), ("C", "현금 결제 후"), ("B", "모든 결제 후")),
     "tab": "payment", "sec": "결제 기본", "sort": 170},

    # ── 탭2 : 주문 ────────────────────────────────────────
    {"key": "POS_GD_ODR_DP_ST", "tbl": "pos", "label": "주문상품 표시",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "주문별"), ("P", "합산")),
     "tab": "payment", "sec": "주문", "sort": 210},
    {"key": "POS_BG_ODR_ST_YN", "tbl": "pos", "label": "취소내역 표시",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "Y", "opts": YN,
     "tab": "payment", "sec": "주문", "sort": 220},
    {"key": "POS_GD_EA_YN", "tbl": "pos", "label": "수량별 표시",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "payment", "sec": "주문", "sort": 230},
    {"key": "POS_ODR_GD_YN", "tbl": "pos", "label": "주문상품 확대",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "payment", "sec": "주문", "sort": 240},

    # ── 탭2 : 진동벨/기타 ─────────────────────────────────
    {"key": "POS_PGR_POP_YN", "tbl": "pos", "label": "진동벨 수동 입력 기능",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "payment", "sec": "진동벨·기타", "sort": 310},

    {"key": "SHOP_CALL_NB_ST", "tbl": "shop", "label": "진동벨(인수번호)",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("S", "매장번호"), ("P", "포스별")),
     "tab": "payment", "sec": "진동벨·기타", "sort": 320},
    {"key": "SHOP_CALL_NB_FM", "tbl": "shop", "label": "인수번호 시작",
     "ctl": "input", "type": "int", "min": 0, "max": 32767, "dflt": "",
     "tab": "payment", "sec": "진동벨·기타", "sort": 330},
    {"key": "SHOP_CALL_NB_TO", "tbl": "shop", "label": "인수번호 끝",
     "ctl": "input", "type": "int", "min": 0, "max": 32767, "dflt": "",
     "tab": "payment", "sec": "진동벨·기타", "sort": 340},

    {"key": "SHOP_BSN_ST", "tbl": "shop", "label": "선불제 판매유형",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "H",
     "opts": _o(("H", "매장"), ("P", "포장"), ("D", "배달")),
     "tab": "payment", "sec": "진동벨·기타", "sort": 350},

    # ── 탭3 개점·마감 : 마감/영업일 ───────────────────────
    {"key": "CBE_PRE_STT_BSN_YN", "reg": _reg(_R_BASE), "label": "전일 미마감 관리",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("Y", "미마감 개점중지"), ("A", "자동마감"), ("F", "마감 강제개점"),
                ("T", "미전송 개점중지"), ("N", "관리안함")),
     "tab": "basic", "sec": "마감·영업일", "sort": 110},

    {"key": "CBS_BSN_SSD_JC_ST", "reg": _reg(_R_BASE), "label": "마감 후 판매 중지",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("S", "마감 후"), ("T", "전송 후"), ("N", "항시 가능")),
     "tab": "basic", "sec": "마감·영업일", "sort": 120},

    {"key": "SHOP_CASH_MNG_ST", "tbl": "shop", "label": "권종 관리",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("S", "개점"), ("F", "마감"), ("T", "개점+마감")),
     "tab": "basic", "sec": "마감·영업일", "sort": 130},

    {"key": "SHOP_STT_USRID_ST", "tbl": "shop", "label": "담당자 마감",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "C",
     "opts": _o(("C", "결제담당"), ("S", "판매담당"), ("O", "주문담당")),
     "tab": "basic", "sec": "마감·영업일", "sort": 140},

    {"key": "SHOP_CRV_YN", "tbl": "shop", "label": "24시간 매장 관리",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "basic", "sec": "마감·영업일", "sort": 150},

    {"key": "SHOP_STT_AUTO_CRG", "tbl": "shop", "label": "마감 자동 결제완료",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "basic", "sec": "마감·영업일", "sort": 160},

    {"key": "SHOP_STB_CNT", "tbl": "shop", "label": "회전율 빌수",
     "ctl": "input", "type": "int", "min": 0, "max": 999999, "dflt": "",
     "tab": "basic", "sec": "마감·영업일", "sort": 170},

    # ── 탭3 : 개점 설정 ───────────────────────────────────
    # 값 반전 주의 — 화면 라벨과 저장값이 뒤집힌 항목이다 (PB 호환).
    {"key": "BSN_DT_AUTO_YN", "reg": _reg(_R_SYS, "bsn_dt_auto_yn"), "label": "개점 날짜 선택",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용"), ("Y", "사용안함")),
     "tab": "basic", "sec": "개점 설정", "sort": 210},

    {"key": "CBS_FM_CASH_YN", "reg": _reg(_R_BASE), "label": "개점 시재 입력",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "basic", "sec": "개점 설정", "sort": 220},

    {"key": "SUSER_AUTO_YN", "reg": _reg(_R_SYS, "AUTOLOGIN"), "label": "개점 시 담당자",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "선택"), ("Y", "사용안함")),
     "tab": "basic", "sec": "개점 설정", "sort": 230},

    {"key": "POS_OPEN_YN", "tbl": "pos", "label": "포스별 개점 시재",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "basic", "sec": "개점 설정", "sort": 240},

    # ── 탭3 : 마감 출력/기타 ──────────────────────────────
    {"key": "CBE_STT_AUTO_PRT_YN", "reg": _reg(_R_BASE), "label": "마감 자동 출력",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "basic", "sec": "마감 출력·기타", "sort": 310},
    {"key": "CBE_STT_AUTO_PRT_CNT", "reg": _reg(_R_BASE), "label": "출력 매수",
     "ctl": "input", "type": "int", "min": 0, "max": 99, "dflt": "",
     "dep": {"key": "CBE_STT_AUTO_PRT_YN", "eq": "Y"},
     "tab": "basic", "sec": "마감 출력·기타", "sort": 320},
    {"key": "CBE_BSN_FIND_MIRROR_YN", "reg": _reg(_R_BASE), "label": "결제조회 동일날짜",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "basic", "sec": "마감 출력·기타", "sort": 330},

    # ── 탭4 기타 기능 : 재고 ──────────────────────────────
    {"key": "SHOP_STC_ST", "tbl": "shop", "label": "재고 관리",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "extra", "sec": "재고", "sort": 110},
    {"key": "SHOP_STC_MSG_ST", "tbl": "shop", "label": "재고부족 처리",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "판매 가능"), ("X", "판매 불가"), ("M", "팝업 알림"), ("B", "예약 처리")),
     "dep": {"key": "SHOP_STC_ST", "eq": "Y"},
     "tab": "extra", "sec": "재고", "sort": 120},
    {"key": "POS_STK_DP_YN", "tbl": "pos", "label": "재고 표시",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "dep": {"key": "SHOP_STC_ST", "eq": "Y"},
     "tab": "extra", "sec": "재고", "sort": 130},

    # ── 탭4 : 품절 ────────────────────────────────────────
    {"key": "SHOP_SOLD_OUT_YN", "tbl": "shop", "label": "품절 관리",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "extra", "sec": "품절", "sort": 210},
    {"key": "POS_SOLD_OUT_DP_YN", "tbl": "pos", "label": "품절 표시",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "dep": {"key": "SHOP_SOLD_OUT_YN", "eq": "Y"},
     "tab": "extra", "sec": "품절", "sort": 220},

    # ── 탭4 : 담당자 보안 ─────────────────────────────────
    {"key": "SHOP_SCT_ODR_CCL_YN", "tbl": "shop", "label": "중복 확인 - 주문 취소",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "extra", "sec": "담당자 보안", "sort": 305},
    {"key": "SHOP_SCT_DST_APL_YN", "tbl": "shop", "label": "중복 확인 - 할인 적용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "extra", "sec": "담당자 보안", "sort": 306},
    {"key": "SHOP_SCT_GDS_CCL_YN", "tbl": "shop", "label": "중복 확인 - 상품 취소",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "extra", "sec": "담당자 보안", "sort": 307},
    {"key": "SHOP_SCT_STT_APL_YN", "tbl": "shop", "label": "중복 확인 - 마감",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "extra", "sec": "담당자 보안", "sort": 308},

    {"key": "SHOP_SCT_ODR_ST", "tbl": "shop", "label": "담당자 선택",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("Y", "주문 전"), ("P", "결제 후")),
     "tab": "extra", "sec": "담당자 보안", "sort": 310},
    {"key": "SHOP_SCT_ODR_ST_BS", "tbl": "shop", "label": "선택 범위",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "Y",
     "opts": _o(("Y", "첫 주문만"), ("A", "전체")),
     "dep": {"key": "SHOP_SCT_ODR_ST", "ne": "N"},
     "tab": "extra", "sec": "담당자 보안", "sort": 320},
    {"key": "SHOP_SCT_ROTATE_ST", "tbl": "shop", "label": "중복 확인",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "dep": {"key": "SHOP_SCT_ODR_ST", "ne": "N"},
     "tab": "extra", "sec": "담당자 보안", "sort": 330},
    {"key": "SHOP_SCT_WIN_ST", "tbl": "shop", "label": "선택 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "선택"), ("U", "키인")),
     "dep": {"key": "SHOP_SCT_ODR_ST", "ne": "N"},
     "tab": "extra", "sec": "담당자 보안", "sort": 340},

    # ── 탭4 : 객수 관리 ───────────────────────────────────
    {"key": "SHOP_VST_JC_ST", "tbl": "shop", "label": "객수 관리",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("O", "주문 시"), ("C", "결제 시")),
     "tab": "extra", "sec": "객수 관리", "sort": 410},
    {"key": "SHOP_VST_JC_BSN_ST", "tbl": "shop", "label": "화면 유형",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "S",
     "opts": _o(("S", "통합형"), ("Y", "분리형")),
     "dep": {"key": "SHOP_VST_JC_ST", "ne": "N"},
     "tab": "extra", "sec": "객수 관리", "sort": 420},
    {"key": "SHOP_VST_1ST_NM", "tbl": "shop", "label": "1차 명칭",
     "ctl": "input", "type": "str", "len": 20, "dflt": "", "ph": "1차",
     "dep": {"key": "SHOP_VST_JC_ST", "ne": "N"},
     "tab": "extra", "sec": "객수 관리", "sort": 430},
    {"key": "SHOP_VST_2ND_NM", "tbl": "shop", "label": "2차 명칭",
     "ctl": "input", "type": "str", "len": 20, "dflt": "", "ph": "2차",
     "dep": {"key": "SHOP_VST_JC_ST", "ne": "N"},
     "tab": "extra", "sec": "객수 관리", "sort": 440},

    # ── 탭4 : 부가세/금액 ─────────────────────────────────
    {"key": "SHOP_TAX_ST", "tbl": "shop", "label": "부가세",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "V",
     "opts": _o(("V", "포함"), ("F", "면세"), ("M", "상품별")),
     "tab": "extra", "sec": "부가세·금액", "sort": 510},
    {"key": "SHOP_TAX_APL_ST", "tbl": "shop", "label": "부가세 적용",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "C",
     "opts": _o(("C", "할인 후"), ("B", "할인 전")),
     "tab": "extra", "sec": "부가세·금액", "sort": 520},
    {"key": "SHOP_TAX_PER", "tbl": "shop", "label": "부가세율 (%)",
     "ctl": "input", "type": "dec", "min": 0, "max": 999.99, "dflt": "10",
     "tab": "extra", "sec": "부가세·금액", "sort": 530},
    {"key": "SHOP_SM_AMT_ST", "tbl": "shop", "label": "절사 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("Y", "버림"), ("U", "올림"), ("R", "반올림"), ("G", "상품별")),
     "tab": "extra", "sec": "부가세·금액", "sort": 540},
    {"key": "SHOP_SM_AMT_ST_IST", "tbl": "shop", "label": "절사 단위",
     "ctl": "radio", "type": "int", "min": 0, "max": 32767, "dflt": "10",
     "opts": _o(("10", "1원"), ("100", "10원"), ("50", "50원"), ("1000", "100원")),
     "dep": {"key": "SHOP_SM_AMT_ST", "ne": "N"},
     "tab": "extra", "sec": "부가세·금액", "sort": 550},

    # ── 탭4 : 기타 ────────────────────────────────────────
    {"key": "POS_INPUT_TM_YN", "tbl": "pos", "label": "시간 입력",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "extra", "sec": "기타", "sort": 610},
    {"key": "POS_STB_F_YN", "tbl": "pos", "label": "결제 후 테이블 유지",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "extra", "sec": "기타", "sort": 620},
    {"key": "POS_ODR_QTY_ADD_ST", "tbl": "pos", "label": "수량 입력",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "합계 입력"), ("A", "추가·합계 선택")),
     "tab": "extra", "sec": "기타", "sort": 630},
    {"key": "START_BAR_H", "reg": _reg(_R_BASE), "label": "작업표시줄",
     "ctl": "radio", "type": "code", "len": 10, "dflt": "0",
     "opts": _o(("100", "보임"), ("0", "숨김")),
     "tab": "extra", "sec": "기타", "sort": 640},
    {"key": "SHOP_TM_MNG_YN", "tbl": "shop", "label": "시간대 관리",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "extra", "sec": "기타", "sort": 650},
    {"key": "SHOP_OTD_FCT_ST", "tbl": "shop", "label": "외부 기능 연동",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("T", "사용"), ("N", "사용안함")),
     "tab": "extra", "sec": "기타", "sort": 660},

    # ── 탭5 고객 관리 : 기본 ──────────────────────────────
    {"key": "CBE_CS_LIVE_YN", "tbl": "cube_env", "label": "고객관리 사용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "기본 설정", "sort": 110},
    {"key": "CBE_CS_MNG_ST", "tbl": "cube_env", "label": "고객관리 위치",
     "ctl": "radio", "type": "code", "len": 10, "dflt": "LOCAL",
     "opts": _o(("LOCAL", "로컬 고객관리"), ("CC1", "서버 고객관리")),
     "dep": {"key": "CBE_CS_LIVE_YN", "eq": "Y"},
     "tab": "customer", "sec": "기본 설정", "sort": 120},

    # ── 탭5 : 적립 ────────────────────────────────────────
    # 'K' 는 webCC 신설 코드(2026-09-27) — PB·옛 CubeStation 은 모르는 코드를 결제금액('A')처럼
    # 기본 적립률로 적립한다(PB f_make_customer_entry.srf case else). CubeStation 이 K 를 지원한 뒤에만 배포.
    {"key": "CBS_CS_BSN_PNT_ST", "tbl": "cube_env", "label": "적립 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "A",
     "opts": _o(("A", "결제금액"), ("T", "결제방식"), ("M", "상품별"),
                ("S", "스탬프(수량)"), ("K", "스탬프(금액)")),
     "dep": {"key": "CBE_CS_LIVE_YN", "eq": "Y"},
     "tip": "[스탬프(수량)] 적립 대상 상품 1개마다 스탬프를 줍니다\n"
            "[스탬프(금액)] 한 주문의 결제금액(할인 후)이 정한 금액을 넘을 때마다 스탬프 1장을 줍니다\n"
            "예) 3만원마다 1장 → 65,000원 결제 시 2장. 남은 금액은 다음 주문으로 넘어가지 않습니다\n"
            "스탬프를 사용한 주문에는 스탬프를 주지 않습니다",
     "tab": "customer", "sec": "적립 설정", "sort": 210},
    {"key": "CBS_CS_BS_ADD_PER", "tbl": "cube_env", "label": "기본 적립률 (%)",
     "ctl": "input", "type": "dec", "min": 0, "max": 999.99, "dflt": "0",
     "tab": "customer", "sec": "적립 설정", "sort": 220},
    {"key": "CBE_CS_BSN_PNT_GD_YN", "tbl": "cube_env", "label": "상품별 적립",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "적립 설정", "sort": 230},
    {"key": "CBS_CS_CSMR_ADD_YN", "tbl": "cube_env", "label": "고객분류별 적립",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "적립 설정", "sort": 240},
    {"key": "CBS_CS_CASH_ADD_PER", "tbl": "cube_env", "label": "현금 적립률 (%)",
     "ctl": "input", "type": "dec", "min": 0, "max": 999.99, "dflt": "0",
     "dep": {"key": "CBS_CS_BSN_PNT_ST", "eq": "T"},
     "tab": "customer", "sec": "적립 설정", "sort": 250},
    {"key": "CBS_CS_CRT_ADD_PER", "tbl": "cube_env", "label": "카드 적립률 (%)",
     "ctl": "input", "type": "dec", "min": 0, "max": 999.99, "dflt": "0",
     "dep": {"key": "CBS_CS_BSN_PNT_ST", "eq": "T"},
     "tab": "customer", "sec": "적립 설정", "sort": 260},
    {"key": "CBS_CS_CASH_RCT_ADD_PER", "tbl": "cube_env", "label": "현금영수증 적립률 (%)",
     "ctl": "input", "type": "dec", "min": 0, "max": 999.99, "dflt": "0",
     "dep": {"key": "CBS_CS_BSN_PNT_ST", "eq": "T"},
     "tab": "customer", "sec": "적립 설정", "sort": 270},
    {"key": "CBS_CS_ETC_ADD_PER", "tbl": "cube_env", "label": "기타 적립률 (%)",
     "ctl": "input", "type": "dec", "min": 0, "max": 999.99, "dflt": "0",
     "dep": {"key": "CBS_CS_BSN_PNT_ST", "eq": "T"},
     "tab": "customer", "sec": "적립 설정", "sort": 280},
    # PB 라벨은 '스탬프 사용 횟수'지만 '몇 번 쓰는지'로 읽혀 '사용 기준'으로 바꿈(2026-09-28 사용자 요청)
    {"key": "CBE_CS_STR_MEM_STAMP_USE_CNT", "tbl": "cube_env", "label": "스탬프 사용 기준",
     "ctl": "input", "type": "int", "min": 0, "max": 32767, "dflt": "0", "unit": "장 모이면 1회 사용",
     "dep": {"key": "CBS_CS_BSN_PNT_ST", "in": ["S", "K"]},
     "tip": "스탬프가 이 장수만큼 모여야 한 번 쓸 수 있습니다\n"
            "한 번 쓸 때마다 이 장수만큼 차감됩니다. 예) 10",
     "tab": "customer", "sec": "적립 설정", "sort": 290},
    # 같은 컬럼이 적립 방식에 따라 뜻이 다르다 — S: 사용 시 할인금액 / K: 스탬프 1장당 결제금액(적립 기준)
    {"key": "CBE_CS_STR_MEM_STAMP_USE_AMT", "tbl": "cube_env", "label": "스탬프 할인금액",
     "ctl": "input", "type": "dec", "min": 0, "max": 99999999, "dflt": "0", "unit": "원",
     "dep": {"key": "CBS_CS_BSN_PNT_ST", "in": ["S", "K"]},
     "label_by": {"key": "CBS_CS_BSN_PNT_ST", "map": {"K": "스탬프 발급 금액"}},
     "tip": "[스탬프(수량)] 스탬프를 사용할 때 할인해 주는 금액입니다\n"
            "[스탬프(금액)] 이 금액마다 스탬프 1장을 줍니다. 예) 30000",
     "tab": "customer", "sec": "적립 설정", "sort": 300},

    # ── 탭5 : 카드·사용 ───────────────────────────────────
    {"key": "CBS_CS_CARD_ST", "tbl": "cube_env", "label": "카드 유형",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "X",
     "opts": _o(("M", "고객카드"), ("D", "할인바코드"), ("X", "미사용")),
     "tab": "customer", "sec": "카드·사용", "sort": 310},
    {"key": "CBS_CS_USE_PNT_ST", "tbl": "cube_env", "label": "사용 포인트 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "D",
     "opts": _o(("D", "할인"), ("P", "결제"), ("N", "선물")),
     "tip": "[스탬프(금액) 매장]\n"
            "**할인** 스탬프로 장바구니 상품 1개를 가격 상관없이 무료로 줍니다\n"
            "**선물** 주문과 상관없이 스탬프만 차감합니다\n"
            "**결제**는 스탬프 매장에서 쓰지 않습니다",
     "tab": "customer", "sec": "카드·사용", "sort": 320},
    {"key": "CBS_CS_USE_MIN_PNT", "tbl": "cube_env", "label": "최소 사용 포인트",
     "ctl": "input", "type": "dec", "min": 0, "max": 9999999999, "dflt": "0",
     "tab": "customer", "sec": "카드·사용", "sort": 330},
    {"key": "CBE_CS_USE_BASE_PNT", "tbl": "cube_env", "label": "사용 기준 금액",
     "ctl": "input", "type": "dec", "min": 0, "max": 9999999999, "dflt": "0",
     "tab": "customer", "sec": "카드·사용", "sort": 340},

    # 가상 항목 — 실제 컬럼이 아니라 pos.POS_SCN_VALUE 문자열의 4/8/11번째 자리다.
    # 저장할 때 백엔드가 문자열로 합성해 pos 행에 담는다 (cfg_store._apply_virtual).
    {"key": "PHONE_SCN4_YN", "virt": "phone_scn", "pos": 4,
     "label": "핸드폰 자동검색 - 4자리", "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "카드·사용", "sort": 350},
    {"key": "PHONE_SCN8_YN", "virt": "phone_scn", "pos": 8,
     "label": "핸드폰 자동검색 - 8자리", "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "카드·사용", "sort": 360},
    {"key": "PHONE_SCN11_YN", "virt": "phone_scn", "pos": 11,
     "label": "핸드폰 자동검색 - 11자리", "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "카드·사용", "sort": 370},

    # ── 탭5 : 기타 ────────────────────────────────────────
    {"key": "CBS_CS_JOIN_AMT_YN", "tbl": "cube_env", "label": "회원가입금액 사용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "기타", "sort": 410},
    {"key": "CBS_CS_JOIN_AMT", "tbl": "cube_env", "label": "회원가입금액",
     "ctl": "input", "type": "dec", "min": 0, "max": 9999999999, "dflt": "0",
     "dep": {"key": "CBS_CS_JOIN_AMT_YN", "eq": "Y"},
     "tab": "customer", "sec": "기타", "sort": 420},
    {"key": "CBS_CS_TICK_BSN_YN", "tbl": "cube_env", "label": "미수고객관리 사용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "기타", "sort": 430},
    {"key": "CBE_CS_PNT_USE_SMS_ACCDT_YN", "tbl": "cube_env", "label": "포인트 사용 SMS 검증",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "기타", "sort": 440},
    {"key": "CBE_CS_SHARE_CRET_CHK_YN", "tbl": "cube_env", "label": "듀얼화면 신규고객 확인",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "customer", "sec": "기타", "sort": 450},

    # ── 탭6 배달앱 연동 ───────────────────────────────────
    {"key": "BM_IF_YN", "reg": _reg(_R_TOOL), "label": "배달앱 연동 사용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tip": "배달의민족·요기요·쿠팡·땡겨요 주문 연동을 켭니다",
     "tab": "delivery", "sec": "배달앱 연동", "sort": 110},
    {"key": "BM_IF_ST", "reg": _reg(_R_TOOL), "label": "배달 연동 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "S",
     "opts": _o(("S", "영수증 후킹"), ("M", "매장비서")),
     "dep": {"key": "BM_IF_YN", "eq": "Y"},
     "tab": "delivery", "sec": "배달앱 연동", "sort": 120},
    {"key": "BM_PORT", "reg": _reg(_R_BASE), "label": "배달 수신 포트",
     "ctl": "select", "type": "code", "len": 10, "dflt": "", "opts": PORT_OPTS,
     "copy": False,
     "tip": "장비마다 다르므로 다른 매장에서 가져올 때 복사하지 않습니다",
     "dep": {"key": "BM_IF_YN", "eq": "Y"},
     "tab": "delivery", "sec": "배달앱 연동", "sort": 130},
    {"key": "BM_BAUD", "reg": _reg(_R_BASE), "label": "배달 수신 속도",
     "ctl": "select", "type": "code", "len": 10, "dflt": "", "opts": BAUD_OPTS,
     "copy": False,
     "dep": {"key": "BM_IF_YN", "eq": "Y"},
     "tab": "delivery", "sec": "배달앱 연동", "sort": 140},

    {"key": "BM_LINE", "reg": _reg(_R_BASE), "label": "라인수 - 배달의민족",
     "ctl": "input", "type": "int", "min": 0, "max": 200, "dflt": "", "ph": "42",
     "tip": "배달앱 주문서 한 줄에 인쇄할 글자 수. 비우면 42가 적용됩니다",
     "tab": "delivery", "sec": "프린터 라인수", "sort": 210},
    {"key": "yogiyo_bm_line", "reg": _reg(_R_BASE), "label": "라인수 - 요기요",
     "ctl": "input", "type": "int", "min": 0, "max": 200, "dflt": "", "ph": "42",
     "tab": "delivery", "sec": "프린터 라인수", "sort": 220},
    {"key": "coupang_bm_line", "reg": _reg(_R_BASE), "label": "라인수 - 쿠팡",
     "ctl": "input", "type": "int", "min": 0, "max": 200, "dflt": "", "ph": "42",
     "tab": "delivery", "sec": "프린터 라인수", "sort": 230},
    {"key": "ddangyo_bm_line", "reg": _reg(_R_BASE), "label": "라인수 - 땡겨요",
     "ctl": "input", "type": "int", "min": 0, "max": 200, "dflt": "", "ph": "42",
     "tab": "delivery", "sec": "프린터 라인수", "sort": 240},
    {"key": "BM_GOODS_SPACE", "reg": _reg(_R_BASE), "label": "배민 상품 공백",
     "ctl": "radio", "type": "code", "len": 10, "dflt": "2",
     "opts": _o(("2", "1칸"), ("3", "2칸")),
     "tab": "delivery", "sec": "프린터 라인수", "sort": 250},
    {"key": "IF_BAEMIN_HANZIP", "reg": _reg(_R_BASE), "label": "배민 영수증 버전",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "구버전"), ("Y", "2025-08-25 이후")),
     "tab": "delivery", "sec": "프린터 라인수", "sort": 260},

    {"key": "IF_BSN_MST_AUTO", "reg": _reg(_R_BASE), "label": "배달연동 자동주문",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "delivery", "sec": "연동 추가 설정", "sort": 310},
    {"key": "IF_OF_BILL_YN", "reg": _reg(_R_BASE), "label": "연동 시 계산서 출력",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "delivery", "sec": "연동 추가 설정", "sort": 320},
    {"key": "otd_if_of_bill_yn", "reg": _reg(_R_USER), "label": "태블릿 연동 시 계산서 자동출력",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "delivery", "sec": "연동 추가 설정", "sort": 330},
    {"key": "otd_if_yn", "reg": _reg(_R_TOOL), "label": "태블릿 연동 사용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "delivery", "sec": "연동 추가 설정", "sort": 340},
    {"key": "IF_AUTO_CRG_YN", "tbl": "shop", "label": "연동 시 자동결제",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "delivery", "sec": "연동 추가 설정", "sort": 350},
    {"key": "IF_GOODS_INSERT_YN", "tbl": "shop", "label": "연동 시 자동 상품등록",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "delivery", "sec": "연동 추가 설정", "sort": 360},

    {"key": "CBE_CS_BSN_ST", "reg": _reg(_R_BASE), "label": "영업 유형",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("D", "배달형"), ("N", "일반형")),
     "tab": "delivery", "sec": "배달 고객 관리", "sort": 410},
    {"key": "CBE_DLR_CS_ST", "reg": _reg(_R_BASE), "label": "주소 입력 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "직접 입력"), ("Y", "다음(Daum) 연동")),
     "tab": "delivery", "sec": "배달 고객 관리", "sort": 420},
    {"key": "POS_CID_POP_YN", "tbl": "pos", "label": "전화수신 팝업",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "delivery", "sec": "배달 고객 관리", "sort": 430},
    {"key": "POS_CID_CS_1_YN", "tbl": "pos", "label": "전화수신 첫 고객",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용"), ("Y", "사용안함")),
     "tab": "delivery", "sec": "배달 고객 관리", "sort": 440},
    {"key": "POS_CID_ST", "tbl": "pos", "label": "전화수신 주문 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "2",
     "opts": _o(("2", "모든 화면 신규"), ("3", "메인 화면만 신규")),
     "tab": "delivery", "sec": "배달 고객 관리", "sort": 450},
    {"key": "POS_DLV_CRG_POP_YN", "tbl": "pos", "label": "배달비 팝업",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "delivery", "sec": "배달 고객 관리", "sort": 460},

    # 매장비서 연동 자격 — 다른 매장 값이 흘러가면 안 되므로 복사 제외.
    # 좌표·매핑결과(SS_ADDR_*/SS_USER_ID/SS_MAPPED_YN)는 storesec API 가 서버에서
    # 기록하므로 아예 다루지 않는다 (shop_option_db.py:142-149 주석).
    {"key": "SS_CEO_PHONE", "reg": _reg(_R_TOOL), "label": "매장비서 - 대표 연락처",
     "ctl": "input", "type": "str", "len": 20, "dflt": "", "copy": False,
     "dep": {"key": "BM_IF_ST", "eq": "M"},
     "tab": "delivery", "sec": "매장비서 연동", "sort": 510},
    {"key": "SS_BIZ_TYPE_CD", "reg": _reg(_R_TOOL), "label": "매장비서 - 업종 코드",
     "ctl": "input", "type": "str", "len": 20, "dflt": "", "copy": False,
     "dep": {"key": "BM_IF_ST", "eq": "M"},
     "tab": "delivery", "sec": "매장비서 연동", "sort": 520},
    {"key": "SS_VAN_NAME", "reg": _reg(_R_TOOL), "label": "매장비서 - VAN 이름",
     "ctl": "input", "type": "str", "len": 40, "dflt": "", "copy": False,
     "dep": {"key": "BM_IF_ST", "eq": "M"},
     "tab": "delivery", "sec": "매장비서 연동", "sort": 530},
    {"key": "SS_VAN_CODE", "reg": _reg(_R_TOOL), "label": "매장비서 - VAN 코드",
     "ctl": "input", "type": "str", "len": 40, "dflt": "", "copy": False,
     "dep": {"key": "BM_IF_ST", "eq": "M"},
     "tab": "delivery", "sec": "매장비서 연동", "sort": 540},

    # ── 탭7 KDS ───────────────────────────────────────────
    {"key": "POS_KDS_ALL_YN", "tbl": "pos", "label": "KDS 출력 상품 범위",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "상품별"), ("Y", "전체상품")),
     "tab": "kds", "sec": "KDS 설정", "sort": 110},
    {"key": "SOUND_YN", "reg": _reg(_R_KDS), "label": "주문 안내음",
     "ctl": "radio", "type": "yn", "len": 1, "dflt": "N", "opts": YN,
     "tab": "kds", "sec": "KDS 설정", "sort": 120},
    {"key": "STBMR_TEXT_SIZE", "reg": _reg(_R_BASE), "label": "KDS 글자크기",
     "ctl": "input", "type": "int", "min": 0, "max": 200, "dflt": "", "ph": "14",
     "tab": "kds", "sec": "KDS 설정", "sort": 130},
    {"key": "KDS_V_CNT", "reg": _reg(_R_KDS), "label": "표현 수량",
     "ctl": "radio", "type": "code", "len": 10, "dflt": "ALL",
     "opts": _o(("5", "5건"), ("10", "10건"), ("15", "15건"), ("ALL", "전체")),
     "tab": "kds", "sec": "KDS 설정", "sort": 140},
    {"key": "POS_BS_TBMR_ID", "tbl": "pos", "label": "기본 테이블분류",
     "ctl": "input", "type": "str", "len": 10, "dflt": "",
     "tip": "KDS에서 기본으로 표시할 테이블 분류 코드입니다",
     "tab": "kds", "sec": "KDS 설정", "sort": 150},

    {"key": "CS_MEMO_PRT_YN", "reg": _reg(_R_USER), "label": "고객 메모 출력",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "kds", "sec": "고객 메모", "sort": 210},
    {"key": "CS_MEMO_SOUND_YN", "reg": _reg(_R_USER), "label": "고객 메모 알림음",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "kds", "sec": "고객 메모", "sort": 220},
    {"key": "CS_MEMO_PPRT_ID", "reg": _reg(_R_USER), "label": "고객 메모 출력 프린터",
     "ctl": "input", "type": "str", "len": 10, "dflt": "", "copy": False,
     "tab": "kds", "sec": "고객 메모", "sort": 230},
]


# ══════════════════════════════════════════════════════════
#  설정 그룹
# ══════════════════════════════════════════════════════════
# 화면 하나에서 드롭다운으로 골라 쓴다. 메뉴를 그룹 수만큼 만들지 않는다.
from shop_cfg import cfg_schema_device as _D   # noqa: E402
from shop_cfg import cfg_schema_grid as _G     # noqa: E402
from shop_cfg import cfg_schema_pos as _P      # noqa: E402

# mode: "form" = 항목 하나씩 (옵션표) / "grid" = 행이 여럿 (표)
GROUPS = [
    {"id": "SHOP_OPT", "label": "매장 옵션", "mode": "form",
     "kinds": ("SHOP", "POS", "REGISTRY"),
     "tabs": SHOP_OPT_TABS, "fields": SHOP_OPT_FIELDS},
    {"id": "TABLET", "label": "태블릿 설정", "mode": "form",
     "kinds": ("TABLET_CFG",),
     "tabs": _D.TABLET_TABS, "fields": _D.TABLET_FIELDS},
    {"id": "KIOSK", "label": "키오스크 설정", "mode": "form",
     "kinds": ("KIOSK_CFG",),
     "tabs": _D.KIOSK_TABS, "fields": _D.KIOSK_FIELDS},
    {"id": "POS_DEV", "label": "POS별 설정", "mode": "form",
     "kinds": ("POS",),
     # 단말마다 값이 다를 수 있어 POS 를 골라 그 행만 고친다.
     # 매장 옵션은 같은 pos 표의 매장 공통 항목을 모든 행에 똑같이 쓴다.
     "row_select": {"key": "pos_id", "name_key": "pos_nm", "label": "POS"},
     "tabs": _P.POS_TABS, "fields": _P.POS_FIELDS},
    {"id": "PRINTER", "label": "프린터 설정", "mode": "grid",
     "kinds": ("POS_PRINTER",), "grid": _G.POS_PRINTER_GRID,
     "tabs": [], "fields": []},
    {"id": "PRINT_FORM", "label": "출력물 양식", "mode": "grid",
     "kinds": ("PRINT_FORM",), "grid": _G.PRINT_FORM_GRID,
     "tabs": [], "fields": []},
    {"id": "COMPONENT", "label": "화면 버튼", "mode": "grid",
     "kinds": ("COMPONENT",), "grid": _G.COMPONENT_GRID,
     "tabs": [], "fields": []},
]

_BY_ID = {g["id"]: g for g in GROUPS}
DEFAULT_GROUP = GROUPS[0]["id"]

# 설정 종류 → JSON 페이로드의 최상위 키(로컬 테이블명)
KIND_TABLES = {
    "SHOP":       ["shop", "cube_env"],
    "POS":        ["pos"],
    "REGISTRY":   [],            # 의사키 _registry 하나
    "TABLET_CFG": ["tablet_cfg"],
    "KIOSK_CFG":  ["kiosk_cfg"],
    "POS_PRINTER": ["pos_printer"],
    "PRINT_FORM":  ["print_form"],
    "COMPONENT":   ["component"],
}

# 여러 행이 있을 때 화면에 보여줄 '지금 적용되는' 행을 고르는 기준.
# 매장 전체값('ALL')보다 개별 지정 행이 우선한다 (CubeStation 과 같은 판정).
KIND_ROW_KEY = {
    "KIOSK_CFG":  "pos_id",
    "TABLET_CFG": "shop_id",
}

_TBL_KIND = {
    "shop": "SHOP", "cube_env": "SHOP", "pos": "POS",
    "tablet_cfg": "TABLET_CFG", "kiosk_cfg": "KIOSK_CFG",
}


class ValidationError(ValueError):
    pass


def group(gid: str = "") -> dict:
    g = _BY_ID.get((gid or DEFAULT_GROUP).upper())
    if not g:
        raise ValidationError(f"알 수 없는 설정 그룹입니다: {gid}")
    return g


def group_list() -> list:
    """화면 드롭다운용 목록"""
    return [{"id": g["id"], "label": g["label"]} for g in GROUPS]


def fields_of(gid: str = "") -> list:
    return group(gid)["fields"]


def kinds_of(gid: str = "") -> tuple:
    return group(gid)["kinds"]


def by_key(gid: str = "") -> dict:
    return {f["key"]: f for f in fields_of(gid)}


def kind_of(field: dict) -> str:
    """항목이 어느 설정 종류에 실리는지"""
    if field.get("reg"):
        return "REGISTRY"
    tbl = field.get("tbl")
    if tbl in _TBL_KIND:
        return _TBL_KIND[tbl]
    if field.get("virt") == "phone_scn":
        return "POS"          # pos.POS_SCN_VALUE 로 환원된다
    raise ValidationError(f"소속을 알 수 없는 항목: {field.get('key')}")


def mode_of(gid: str = "") -> str:
    return group(gid).get("mode", "form")


def row_select_of(gid: str = "") -> dict:
    """행을 골라 편집하는 그룹이면 그 기준. 아니면 None."""
    return group(gid).get("row_select")


def grid_of(gid: str = "") -> dict:
    """표로 다루는 그룹의 표 정의. 폼 그룹이면 None."""
    return group(gid).get("grid")


def schema_payload(gid: str = "") -> dict:
    """프론트에 그대로 내려줄 정의. 화면은 이걸로 폼이나 표를 그린다."""
    g = group(gid)
    out = {
        "schema_ver": SCHEMA_VER,
        "group": g["id"],
        "group_label": g["label"],
        "groups": group_list(),
        "mode": g.get("mode", "form"),
        "kinds": list(g["kinds"]),
        "tabs": g["tabs"],
        "row_select": g.get("row_select"),
        "fields": sorted(g["fields"], key=lambda f: (f.get("tab", ""), f.get("sort", 0))),
    }
    if g.get("grid"):
        gr = g["grid"]
        out["grid"] = {
            "kind": gr["kind"], "table": gr["table"], "label": gr["label"],
            "tip": gr.get("tip", ""), "columns": gr["columns"],
            "group_col": gr.get("group_col"),
            "new_row": gr.get("new_row") or {},
        }
    return out


def defaults(gid: str = "") -> dict:
    """설정이 아직 없는 매장에 보여줄 기본값"""
    return {f["key"]: f.get("dflt", "") for f in fields_of(gid)}


def copy_excluded_keys(gid: str = "") -> set:
    """다른 매장에서 가져올 때 제외할 항목 (매장 고유값)"""
    return {f["key"] for f in fields_of(gid) if f.get("copy") is False}


def danger_keys(gid: str = "") -> set:
    """잘못 만지면 매장 POS 가 안 도는 항목. 저장 전에 한 번 더 확인한다."""
    return {f["key"] for f in fields_of(gid) if f.get("danger")}


# ── 하위 호환 (매장 옵션 그룹 기준) ─────────────────────
FIELDS = SHOP_OPT_FIELDS
TABS = SHOP_OPT_TABS
BY_KEY = {f["key"]: f for f in SHOP_OPT_FIELDS}
KINDS = GROUPS[0]["kinds"]


# ══════════════════════════════════════════════════════════
#  검증
# ══════════════════════════════════════════════════════════
def _norm_scalar(f: dict, raw):
    """항목 정의에 맞춰 값 하나를 검증하고 정규화한다."""
    key = f["key"]
    label = f.get("label", key)
    typ = f.get("type", "str")

    if raw is None:
        raw = ""
    if isinstance(raw, bool):
        raw = "Y" if raw else "N"
    val = str(raw).strip()

    # 선택지가 있으면 그 안의 값이어야 한다
    opts = f.get("opts")
    if opts:
        allowed = {o["v"] for o in opts}
        if val == "" and "" not in allowed:
            return None                      # 미선택 → NULL
        if val not in allowed:
            raise ValidationError(f"{label}: 선택할 수 없는 값입니다 ({val})")
        if val == "":
            return None                      # 선택지에 '(선택)' 이 있는 경우 → NULL
        if typ == "int":
            return int(val)                  # 선택지가 숫자 컬럼인 경우
        return val

    if typ == "int":
        if val == "":
            return None
        try:
            n = int(float(val))
        except ValueError:
            raise ValidationError(f"{label}: 숫자만 입력할 수 있습니다")
        if "min" in f and n < f["min"]:
            raise ValidationError(f"{label}: {f['min']} 이상이어야 합니다")
        if "max" in f and n > f["max"]:
            raise ValidationError(f"{label}: {f['max']} 이하여야 합니다")
        return n

    if typ == "dec":
        if val == "":
            return None
        try:
            n = float(val)
        except ValueError:
            raise ValidationError(f"{label}: 숫자만 입력할 수 있습니다")
        if "min" in f and n < f["min"]:
            raise ValidationError(f"{label}: {f['min']} 이상이어야 합니다")
        if "max" in f and n > f["max"]:
            raise ValidationError(f"{label}: {f['max']} 이하여야 합니다")
        return int(n) if n == int(n) else n

    if typ == "yn":
        if val == "":
            return None
        if val not in ("Y", "N"):
            raise ValidationError(f"{label}: Y 또는 N 이어야 합니다")
        return val

    # 문자열
    max_len = f.get("len")
    if max_len and len(val) > max_len:
        raise ValidationError(f"{label}: {max_len}자를 넘을 수 없습니다 (현재 {len(val)}자)")
    return val if val != "" else None


def validate(form: dict, gid: str = "") -> dict:
    """폼 전체를 검증해 정규화된 dict 를 돌려준다.

    정의에 없는 키는 조용히 버린다 (화면이 보낸 잔여 필드 방어).
    """
    spec = by_key(gid)
    out = {}
    errors = []
    for key, raw in (form or {}).items():
        f = spec.get(key)
        if not f:
            continue
        try:
            out[key] = _norm_scalar(f, raw)
        except ValidationError as e:
            errors.append(str(e))
    if errors:
        raise ValidationError(" / ".join(errors[:5]))
    return out


# ══════════════════════════════════════════════════════════
#  표 검증 (그리드 그룹)
# ══════════════════════════════════════════════════════════
def validate_rows(rows: list, gid: str) -> list:
    """표 행들을 검증하고 정규화한다.

    JSON 저장이라 DB 가 검사해주지 않으므로 여기서 막는다. 매장에 내려간 뒤
    로컬 INSERT 에서 터지면 원인을 찾기 어렵다.
    표에 없는 컬럼은 원본 값을 그대로 살린다 — 빠뜨리면 복원 때 날아간다.
    """
    gr = grid_of(gid)
    if not gr:
        raise ValidationError("표로 다루는 설정이 아닙니다.")

    spec = {c["key"]: c for c in gr["columns"]}
    # 중복 검사 키는 표마다 명시한다. 기본키에는 매장코드처럼 표에 없는 컬럼이 섞여 있어
    # 그대로 쓰면 검사가 조용히 건너뛰어진다.
    dup_key = gr.get("dup_key", [])
    keep = set(gr.get("keep") or [])

    out, seen, errors = [], set(), []
    for i, raw in enumerate(rows or [], start=1):
        row = {}
        for key, col in spec.items():
            if col.get("readonly") and key not in raw:
                continue
            val = raw.get(key)
            if val is None or val == "":
                row[key] = None
                if col.get("required"):
                    errors.append(f"{i}행 {col['label']}: 반드시 입력해야 합니다")
                continue
            text = str(val).strip()
            if col.get("opts") and text in {o["v"] for o in col["opts"]}:
                row[key] = text
                continue
            # 선택지 밖 값은 매장에 남아 있는 옛 코드일 수 있다. 막으면 그 매장은 표를
            # 아예 저장하지 못하므로 아래 길이 검사만 거쳐 그대로 둔다.
            if col.get("type") == "num":
                try:
                    row[key] = int(float(text))
                except ValueError:
                    errors.append(f"{i}행 {col['label']}: 숫자만 입력할 수 있습니다")
                continue
            if col.get("len") and len(text) > col["len"]:
                errors.append(
                    f"{i}행 {col['label']}: {col['len']}자를 넘을 수 없습니다 (현재 {len(text)}자)")
                continue
            row[key] = text

        for key in keep:
            if key in raw:
                row[key] = raw[key]

        if dup_key:
            kv = tuple(str(row.get(k) or "") for k in dup_key)
            if all(kv):
                if kv in seen:
                    labels = "/".join(kv)
                    errors.append(f"{i}행: 같은 값이 이미 있습니다 ({labels})")
                seen.add(kv)
        out.append(row)

    if errors:
        raise ValidationError(" / ".join(errors[:5]))
    return out


def grid_copy_excluded(gid: str) -> set:
    """표에서 다른 매장 가져오기 때 비울 컬럼 (장비 고유값)"""
    gr = grid_of(gid)
    if not gr:
        return set()
    return {c["key"] for c in gr["columns"] if c.get("copy") is False}
