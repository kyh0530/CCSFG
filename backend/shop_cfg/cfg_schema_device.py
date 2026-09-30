"""
매장 POS 설정 - 태블릿·키오스크 항목 정의

매장 옵션(cfg_schema.py)과 같은 형식이고, 한 화면에서 드롭다운으로 골라 쓴다.
파일을 나눈 이유는 하나가 지나치게 커지지 않게 하기 위함이다.

이식 원본
  키/타입/길이/기본값 : H:\\a.dev\\CubeStation\\참조\\posdb\\전체table.sql
                        (kiosk_cfg 55컬럼 / tablet_cfg 46컬럼)
  라벨/선택지         : CubeStation frontend/src/pages/KioskCfgForm.jsx,
                        TabletCfgCret.jsx

키 컬럼과 감사 컬럼은 뺀다.
  kiosk_cfg  : POS_ID, UPD_DT, UPD_ID
  tablet_cfg : H_ID, S_ID, SHOP_ID, UPD_DT, UPD_ID
"""


def _o(*pairs):
    return [{"v": str(v), "l": l} for v, l in pairs]


YN = _o(("Y", "사용"), ("N", "사용안함"))

# 테마 8종 — 고르면 색상 넷이 자동으로 채워진다 (derive)
_THEME = _o(("dark", "다크"), ("red", "빨강"), ("orange", "주황"), ("yellow", "노랑"),
            ("green", "초록"), ("blue", "파랑"), ("indigo", "남색"), ("violet", "보라"))
# 태블릿은 DDL 기본값이 'light' 다. 선택지에 없으면 기존 매장 값이 검증에서 막히므로
# 맨 앞에 넣는다. 색상 프리셋은 두지 않아 고르더라도 색 넷을 덮지 않는다.
_THEME_TABLET = _o(("light", "기본(밝게)")) + _THEME
THEME_PRESETS = {
    "dark":   {"HEADER_COLOR": "#1E293B", "BG_COLOR": "#111827", "BTN_COLOR": "#334155", "TEXT_COLOR": "#F1F5F9"},
    "red":    {"HEADER_COLOR": "#DC2626", "BG_COLOR": "#FFF5F5", "BTN_COLOR": "#DC2626", "TEXT_COLOR": "#1E293B"},
    "orange": {"HEADER_COLOR": "#EA580C", "BG_COLOR": "#FFF7ED", "BTN_COLOR": "#EA580C", "TEXT_COLOR": "#1E293B"},
    "yellow": {"HEADER_COLOR": "#CA8A04", "BG_COLOR": "#FEFCE8", "BTN_COLOR": "#CA8A04", "TEXT_COLOR": "#1E293B"},
    "green":  {"HEADER_COLOR": "#16A34A", "BG_COLOR": "#F0FDF4", "BTN_COLOR": "#16A34A", "TEXT_COLOR": "#1E293B"},
    "blue":   {"HEADER_COLOR": "#2563EB", "BG_COLOR": "#EFF6FF", "BTN_COLOR": "#2563EB", "TEXT_COLOR": "#1E293B"},
    "indigo": {"HEADER_COLOR": "#4F46E5", "BG_COLOR": "#EEF2FF", "BTN_COLOR": "#4F46E5", "TEXT_COLOR": "#1E293B"},
    "violet": {"HEADER_COLOR": "#9333EA", "BG_COLOR": "#FAF5FF", "BTN_COLOR": "#9333EA", "TEXT_COLOR": "#1E293B"},
}

# 현금계수기 포트 — kiosk_cfg.CASH_COUNTER_PORT 는 'COM3' 문자열이다.
# pos 테이블의 스캐너 포트는 숫자라 값 체계가 다르다. 섞어 쓰면 안 된다.
_COM = [{"v": "", "l": "(선택)"}] + [{"v": f"COM{i}", "l": f"COM{i}"} for i in range(1, 21)]
_BAUD = _o((9600, "9600"), (19200, "19200"), (38400, "38400"),
           (57600, "57600"), (115200, "115200"))


# ══════════════════════════════════════════════════════════
#  키오스크 설정 (kiosk_cfg)
# ══════════════════════════════════════════════════════════
KIOSK_TABS = [
    {"key": "op",     "label": "운영"},
    {"key": "pay",    "label": "결제"},
    {"key": "dinein", "label": "외식형"},
    {"key": "idle",   "label": "대기화면"},
    {"key": "theme",  "label": "테마 색상"},
    {"key": "cash",   "label": "현금계수기"},
    {"key": "webcam", "label": "웹캠"},
]

KIOSK_FIELDS = [
    # ── 운영 ────────────────────────────────────────────
    {"key": "KIOSK_MODE", "tbl": "kiosk_cfg", "label": "운영 모드",
     "ctl": "radio", "type": "code", "len": 10, "dflt": "RETAIL",
     "opts": _o(("RETAIL", "유통형 (바코드 스캔)"), ("DINEIN", "외식형 (메뉴 터치)")),
     "tip": "유통형은 상품을 스캔해 담고, 외식형은 메뉴를 눌러 담습니다. "
            "외식형은 메뉴와 세트 등록, 주방 프린터 지정이 함께 되어 있어야 합니다.",
     "tab": "op", "sec": "운영 설정", "sort": 110},

    {"key": "DISPLAY_GD_CNT", "tbl": "kiosk_cfg", "label": "한 화면 상품 수 (유통형)",
     "ctl": "select", "type": "int", "min": 0, "max": 99, "dflt": "8",
     "opts": _o((0, "표시 안 함"), (4, "4개"), (6, "6개"), (8, "8개"), (10, "10개"), (12, "12개")),
     "tab": "op", "sec": "운영 설정", "sort": 120},

    {"key": "AUTO_CLOSE_YN", "tbl": "kiosk_cfg", "label": "자동 마감",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "op", "sec": "운영 설정", "sort": 130},
    {"key": "SALE_ED_TIME", "tbl": "kiosk_cfg", "label": "자동 마감 시각",
     "ctl": "input", "type": "str", "len": 5, "dflt": "02:00", "ph": "02:00",
     "dep": {"key": "AUTO_CLOSE_YN", "eq": "Y"},
     "tab": "op", "sec": "운영 설정", "sort": 140},

    {"key": "IDLE_TIMER_SEC", "tbl": "kiosk_cfg", "label": "대기화면 전환 시간",
     "ctl": "input", "type": "int", "min": 0, "max": 3600, "dflt": "60", "ph": "60",
     "unit": "초", "tip": "손대지 않은 채 이 시간이 지나면 대기화면으로 넘어갑니다.",
     "tab": "op", "sec": "운영 설정", "sort": 150},
    {"key": "POPUP_TIMER_SEC", "tbl": "kiosk_cfg", "label": "팝업 자동 닫힘 시간",
     "ctl": "input", "type": "int", "min": 0, "max": 600, "dflt": "10", "ph": "10",
     "unit": "초",
     "tab": "op", "sec": "운영 설정", "sort": 160},

    {"key": "UNKNOWN_GD_MSG", "tbl": "kiosk_cfg", "label": "등록 안 된 상품 안내문구",
     "ctl": "input", "type": "str", "len": 200, "dflt": "",
     "tab": "op", "sec": "운영 설정", "sort": 170},
    {"key": "VOICE_YN", "tbl": "kiosk_cfg", "label": "안내 음성",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "op", "sec": "운영 설정", "sort": 180},
    {"key": "ADMIN_PW", "tbl": "kiosk_cfg", "label": "관리자 비밀번호",
     "ctl": "input", "type": "str", "len": 20, "dflt": "", "copy": False,
     "danger": True,
     "tip": "비워 두면 연·월·일로 만든 기본값이 쓰입니다. 매장마다 달라야 하므로 "
            "다른 매장에서 가져올 때 복사하지 않습니다.",
     "tab": "op", "sec": "운영 설정", "sort": 190},
    {"key": "USE_YN", "tbl": "kiosk_cfg", "label": "이 설정 사용",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "op", "sec": "운영 설정", "sort": 200},

    {"key": "MST_RT_YN", "tbl": "kiosk_cfg", "label": "본사 자료 자동 받기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tip": "본사에서 상품이나 단가를 고치면 정해진 주기마다 자동으로 받아옵니다. "
            "끄면 매장에서 직접 받아야 합니다.",
     "tab": "op", "sec": "본사 자료 받기", "sort": 210},
    {"key": "MST_RT_MIN", "tbl": "kiosk_cfg", "label": "받는 주기",
     "ctl": "input", "type": "int", "min": 5, "max": 1440, "dflt": "10", "unit": "분",
     "dep": {"key": "MST_RT_YN", "eq": "Y"},
     "tip": "최소 5분입니다.",
     "tab": "op", "sec": "본사 자료 받기", "sort": 220},

    # ── 결제 ────────────────────────────────────────────
    {"key": "EASY_PAY_YN", "tbl": "kiosk_cfg", "label": "간편결제 사용",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tip": "결제수단 화면에 간편결제 버튼을 보입니다. 계약상 간편결제를 못 쓰는 매장은 꺼야 합니다.",
     "tab": "pay", "sec": "결제 수단", "sort": 110},
    {"key": "CASH_RCT_YN", "tbl": "kiosk_cfg", "label": "현금영수증 발급 물어보기",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "pay", "sec": "결제 수단", "sort": 120},
    {"key": "BAG_SEL_YN", "tbl": "kiosk_cfg", "label": "봉투 선택 창 보이기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tip": "결제수단을 고르기 전에 봉투 상품을 먼저 고르게 합니다.",
     "tab": "pay", "sec": "결제 수단", "sort": 130},
    {"key": "KIOSK_CS_LIVE_YN", "tbl": "kiosk_cfg", "label": "고객 적립",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("Y", "적립만"), ("U", "적립과 사용")),
     "tab": "pay", "sec": "결제 수단", "sort": 140},

    {"key": "TEST_CASH_YN", "tbl": "kiosk_cfg", "label": "시험용 현금 결제",
     "ctl": "toggle", "type": "yn", "dflt": "N", "danger": True,
     "tip": "실제 현금을 넣지 않아도 결제가 끝납니다. 시험할 때만 켜고 영업 중에는 반드시 꺼야 합니다.",
     "tab": "pay", "sec": "시험용", "sort": 210},

    # ── 외식형 ──────────────────────────────────────────
    {"key": "CALC_CMT_POP_ST", "tbl": "kiosk_cfg", "label": "결제 후 영수증",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "Y",
     "opts": _o(("Y", "받을지 물어보기"), ("M", "자동 출력 후 닫기"), ("N", "묻지 않음")),
     "tab": "dinein", "sec": "주문 마무리", "sort": 110},
    {"key": "AUTO_CLOSE_SEC", "tbl": "kiosk_cfg", "label": "결제 완료 화면 닫힘 시간",
     "ctl": "input", "type": "int", "min": 0, "max": 600, "dflt": "5", "unit": "초",
     "tab": "dinein", "sec": "주문 마무리", "sort": 120},
    {"key": "KIOSK_BSN_TP", "tbl": "kiosk_cfg", "label": "매장·포장 고르기",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "dinein", "sec": "주문 마무리", "sort": 130},
    {"key": "KIOSK_BSN_TP_ST", "tbl": "kiosk_cfg", "label": "매장·포장 물어보는 시점",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "P",
     "opts": _o(("P", "결제 버튼 누를 때"), ("I", "주문 시작할 때")),
     "dep": {"key": "KIOSK_BSN_TP", "eq": "Y"},
     "tab": "dinein", "sec": "주문 마무리", "sort": 140},
    {"key": "KAKAO_PASS_YN", "tbl": "kiosk_cfg", "label": "알림톡",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "건너뛰기"), ("Y", "주문 취소만"), ("C", "반드시 사용")),
     "tab": "dinein", "sec": "주문 마무리", "sort": 150},

    {"key": "PREPAID_CARD_USE_YN", "tbl": "kiosk_cfg", "label": "선불카드 결제",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "dinein", "sec": "선불카드", "sort": 210},
    {"key": "PREPAID_INPUT_ST", "tbl": "kiosk_cfg", "label": "선불카드 번호 넣는 방법",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "A",
     "opts": _o(("A", "스캔과 키패드 모두"), ("S", "바코드 스캔만"), ("K", "키패드만")),
     "dep": {"key": "PREPAID_CARD_USE_YN", "eq": "Y"},
     "tab": "dinein", "sec": "선불카드", "sort": 220},

    {"key": "RCPT_VOUCHER_YN", "tbl": "kiosk_cfg", "label": "교환권 출력",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "dinein", "sec": "교환권·배너", "sort": 310},
    {"key": "RCPT_TITLE", "tbl": "kiosk_cfg", "label": "교환권 제목",
     "ctl": "input", "type": "str", "len": 100, "dflt": "",
     "dep": {"key": "RCPT_VOUCHER_YN", "eq": "Y"},
     "tab": "dinein", "sec": "교환권·배너", "sort": 320},
    {"key": "HEADER_AD_YN", "tbl": "kiosk_cfg", "label": "위쪽 광고 띠 사용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "dinein", "sec": "교환권·배너", "sort": 330},
    {"key": "HEADER_AD_HEIGHT", "tbl": "kiosk_cfg", "label": "광고 띠 높이",
     "ctl": "input", "type": "int", "min": 0, "max": 2000, "dflt": "200", "unit": "px",
     "dep": {"key": "HEADER_AD_YN", "eq": "Y"},
     "tab": "dinein", "sec": "교환권·배너", "sort": 340},
    {"key": "HEADER_AD_FILE_PATH", "tbl": "kiosk_cfg", "label": "광고 띠 그림 파일",
     "ctl": "input", "type": "str", "len": 500, "dflt": "", "copy": False,
     "dep": {"key": "HEADER_AD_YN", "eq": "Y"},
     "tip": "매장 컴퓨터 안의 경로라 다른 매장에서 가져올 때 복사하지 않습니다.",
     "tab": "dinein", "sec": "교환권·배너", "sort": 350},

    # ── 대기화면 ────────────────────────────────────────
    {"key": "IDLE_TYPE", "tbl": "kiosk_cfg", "label": "대기화면 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("V", "동영상"), ("I", "그림 폴더")),
     "tip": "그림과 동영상은 키오스크 화면과 같은 크기로 만들어야 여백이나 잘림이 없습니다.",
     "tab": "idle", "sec": "대기화면", "sort": 110},
    {"key": "IDLE_VIDEO_PATH", "tbl": "kiosk_cfg", "label": "동영상 파일",
     "ctl": "input", "type": "str", "len": 500, "dflt": "", "copy": False,
     "dep": {"key": "IDLE_TYPE", "eq": "V"},
     "tab": "idle", "sec": "대기화면", "sort": 120},
    {"key": "IDLE_IMAGE_DIR", "tbl": "kiosk_cfg", "label": "그림 폴더",
     "ctl": "input", "type": "str", "len": 500, "dflt": "", "copy": False,
     "dep": {"key": "IDLE_TYPE", "eq": "I"},
     "tab": "idle", "sec": "대기화면", "sort": 130},
    {"key": "IDLE_IMAGE_SEC", "tbl": "kiosk_cfg", "label": "그림 넘기는 시간",
     "ctl": "input", "type": "int", "min": 1, "max": 600, "dflt": "5", "unit": "초",
     "dep": {"key": "IDLE_TYPE", "eq": "I"},
     "tab": "idle", "sec": "대기화면", "sort": 140},
    {"key": "IDLE_SCAN_YN", "tbl": "kiosk_cfg", "label": "대기화면에서 상품 스캔 받기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tip": "대기화면에서 상품을 찍으면 주문화면으로 넘어가면서 장바구니에 담깁니다.",
     "tab": "idle", "sec": "대기화면", "sort": 150},

    # ── 테마 ────────────────────────────────────────────
    {"key": "THEME", "tbl": "kiosk_cfg", "label": "테마",
     "ctl": "radio", "type": "code", "len": 10, "dflt": "dark", "opts": _THEME,
     "derive": THEME_PRESETS,
     "tip": "테마를 고르면 아래 색상 넷이 함께 바뀝니다. 색을 직접 고치면 그 값이 남습니다.",
     "tab": "theme", "sec": "테마", "sort": 110},
    {"key": "HEADER_COLOR", "tbl": "kiosk_cfg", "label": "위쪽 띠 색",
     "ctl": "color", "type": "str", "len": 10, "dflt": "",
     "tab": "theme", "sec": "색상", "sort": 210},
    {"key": "BG_COLOR", "tbl": "kiosk_cfg", "label": "바탕 색",
     "ctl": "color", "type": "str", "len": 10, "dflt": "",
     "tab": "theme", "sec": "색상", "sort": 220},
    {"key": "BTN_COLOR", "tbl": "kiosk_cfg", "label": "버튼 색",
     "ctl": "color", "type": "str", "len": 10, "dflt": "",
     "tab": "theme", "sec": "색상", "sort": 230},
    {"key": "TEXT_COLOR", "tbl": "kiosk_cfg", "label": "글자 색",
     "ctl": "color", "type": "str", "len": 10, "dflt": "",
     "tab": "theme", "sec": "색상", "sort": 240},

    # ── 현금계수기 ──────────────────────────────────────
    {"key": "CASH_COUNTER_YN", "tbl": "kiosk_cfg", "label": "현금계수기 사용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "cash", "sec": "현금계수기", "sort": 110},
    {"key": "CASH_COUNTER_TYPE", "tbl": "kiosk_cfg", "label": "기종",
     "ctl": "select", "type": "code", "len": 20, "dflt": "",
     "opts": [{"v": "", "l": "(선택)"}] + _o(("ICT-K7", "ICT-K7"), ("NV200", "NV200"),
                                            ("BV100", "BV100"), ("ONEPLUS3400", "원플러스3400")),
     "dep": {"key": "CASH_COUNTER_YN", "eq": "Y"},
     "tab": "cash", "sec": "현금계수기", "sort": 120},
    {"key": "CASH_COUNTER_PORT", "tbl": "kiosk_cfg", "label": "연결 포트",
     "ctl": "select", "type": "code", "len": 10, "dflt": "", "opts": _COM, "copy": False,
     "dep": {"key": "CASH_COUNTER_YN", "eq": "Y"},
     "tip": "장비마다 다르므로 다른 매장에서 가져올 때 복사하지 않습니다.",
     "tab": "cash", "sec": "현금계수기", "sort": 130},
    {"key": "CASH_COUNTER_BAUD", "tbl": "kiosk_cfg", "label": "통신 속도",
     "ctl": "select", "type": "int", "min": 0, "max": 999999, "dflt": "9600",
     "opts": _BAUD, "copy": False,
     "dep": {"key": "CASH_COUNTER_YN", "eq": "Y"},
     "tab": "cash", "sec": "현금계수기", "sort": 140},

    {"key": "CASH_HP1_UNIT", "tbl": "kiosk_cfg", "label": "동전통 1",
     "ctl": "select", "type": "int", "min": 0, "max": 100000, "dflt": "0",
     "opts": _o((0, "사용안함"), (100, "100원"), (500, "500원")),
     "dep": {"key": "CASH_COUNTER_YN", "eq": "Y"},
     "tab": "cash", "sec": "거스름돈", "sort": 210},
    {"key": "CASH_HP2_UNIT", "tbl": "kiosk_cfg", "label": "동전통 2",
     "ctl": "select", "type": "int", "min": 0, "max": 100000, "dflt": "0",
     "opts": _o((0, "사용안함"), (100, "100원"), (500, "500원")),
     "dep": {"key": "CASH_COUNTER_YN", "eq": "Y"},
     "tab": "cash", "sec": "거스름돈", "sort": 220},
    {"key": "CASH_BD1_UNIT", "tbl": "kiosk_cfg", "label": "지폐통 1",
     "ctl": "select", "type": "int", "min": 0, "max": 100000, "dflt": "0",
     "opts": _o((0, "사용안함"), (1000, "1,000원"), (5000, "5,000원"), (10000, "10,000원")),
     "dep": {"key": "CASH_COUNTER_YN", "eq": "Y"},
     "tab": "cash", "sec": "거스름돈", "sort": 230},
    {"key": "CASH_BD2_UNIT", "tbl": "kiosk_cfg", "label": "지폐통 2",
     "ctl": "select", "type": "int", "min": 0, "max": 100000, "dflt": "0",
     "opts": _o((0, "사용안함"), (1000, "1,000원"), (5000, "5,000원"), (10000, "10,000원")),
     "dep": {"key": "CASH_COUNTER_YN", "eq": "Y"},
     "tab": "cash", "sec": "거스름돈", "sort": 240},
    {"key": "CASH_IGNORE_HP_ERR_YN", "tbl": "kiosk_cfg", "label": "동전통 오류 무시하고 결제",
     "ctl": "toggle", "type": "yn", "dflt": "N", "danger": True,
     "dep": {"key": "CASH_COUNTER_YN", "eq": "Y"},
     "tip": "오류가 있어도 현금 결제를 진행합니다. 동전이 모자라면 일부만 나가고 "
            "모자란 금액이 기록됩니다. 동전 부족이 잦은 매장에서는 켜지 마세요.",
     "tab": "cash", "sec": "거스름돈", "sort": 250},

    # ── 웹캠 ────────────────────────────────────────────
    {"key": "WEBCAM_YN", "tbl": "kiosk_cfg", "label": "웹캠 사용",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tip": "결제 화면에 작은 영상으로 보입니다. 무인 매장 보안용입니다.",
     "tab": "webcam", "sec": "웹캠", "sort": 110},
    {"key": "WEBCAM_DEVICE_ID", "tbl": "kiosk_cfg", "label": "장치 번호",
     "ctl": "input", "type": "str", "len": 200, "dflt": "", "copy": False,
     "dep": {"key": "WEBCAM_YN", "eq": "Y"},
     "tab": "webcam", "sec": "웹캠", "sort": 120},
    {"key": "WEBCAM_POSITION", "tbl": "kiosk_cfg", "label": "보이는 위치",
     "ctl": "select", "type": "code", "len": 10, "dflt": "TR",
     "opts": _o(("TL", "위 왼쪽"), ("TR", "위 오른쪽"), ("TC", "위 가운데"), ("FULL", "위쪽 전체")),
     "dep": {"key": "WEBCAM_YN", "eq": "Y"},
     "tab": "webcam", "sec": "웹캠", "sort": 130},
    {"key": "WEBCAM_RESOLUTION", "tbl": "kiosk_cfg", "label": "화질",
     "ctl": "select", "type": "code", "len": 10, "dflt": "640",
     "opts": _o(("320", "낮음 (느린 장비용)"), ("640", "보통"), ("1280", "높음 (빠른 장비만)")),
     "dep": {"key": "WEBCAM_YN", "eq": "Y"},
     "tab": "webcam", "sec": "웹캠", "sort": 140},
]


# ══════════════════════════════════════════════════════════
#  태블릿 설정 (tablet_cfg)
# ══════════════════════════════════════════════════════════
TABLET_TABS = [
    {"key": "ui",    "label": "화면"},
    {"key": "menu",  "label": "카테고리·메뉴"},
    {"key": "op",    "label": "운영"},
    {"key": "order", "label": "주문·장바구니"},
    {"key": "theme", "label": "테마 색상"},
    {"key": "ad",    "label": "광고"},
    {"key": "app",   "label": "앱 관리"},
]

TABLET_FIELDS = [
    # ── 화면 ────────────────────────────────────────────
    {"key": "DEF_LANG", "tbl": "tablet_cfg", "label": "기본 언어",
     "ctl": "select", "type": "code", "len": 5, "dflt": "ko",
     "opts": _o(("ko", "한국어"), ("en", "English"), ("zh", "中文"), ("ja", "日本語")),
     "tab": "ui", "sec": "화면", "sort": 110},
    {"key": "MULTI_LANG", "tbl": "tablet_cfg", "label": "다른 언어 함께 쓰기",
     "ctl": "input", "type": "str", "len": 10, "dflt": "NNN", "ph": "NNN",
     "tip": "영어·중국어·일본어 순서로 세 글자입니다. 쓰면 Y, 안 쓰면 N 입니다. 보기: YNN",
     "tab": "ui", "sec": "화면", "sort": 120},
    {"key": "FONT_SIZE", "tbl": "tablet_cfg", "label": "글자 크기",
     "ctl": "radio", "type": "code", "len": 10, "dflt": "normal",
     "opts": _o(("xsmall", "아주 작게"), ("small", "작게"), ("normal", "보통"),
                ("large", "크게"), ("xlarge", "아주 크게")),
     "tab": "ui", "sec": "화면", "sort": 130},
    {"key": "SHOW_IMAGE", "tbl": "tablet_cfg", "label": "메뉴 사진 보이기",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "ui", "sec": "화면", "sort": 140},
    {"key": "GRID_LAYOUT", "tbl": "tablet_cfg", "label": "상품 배열",
     "ctl": "select", "type": "code", "len": 10, "dflt": "4x3",
     "opts": _o(("4x3", "4x3 (12개)"), ("4x2", "4x2 (8개)"), ("3x3", "3x3 (9개)"),
                ("3x2", "3x2 (6개)"), ("3x1", "3x1 (3개)"), ("2x2", "2x2 (4개)"),
                ("2x1", "2x1 (2개)"), ("1x3", "1x3 (장바구니)"), ("1x1", "1x1 (장바구니)")),
     "tab": "ui", "sec": "화면", "sort": 150},
    {"key": "BLOCK_HOME_YN", "tbl": "tablet_cfg", "label": "홈 버튼 막기",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tip": "손님이 태블릿에서 다른 앱으로 빠져나가지 못하게 합니다.",
     "tab": "ui", "sec": "화면", "sort": 160},

    # ── 카테고리·메뉴 ───────────────────────────────────
    {"key": "SHOW_MAJOR_CAT", "tbl": "tablet_cfg", "label": "대분류 보이기",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "menu", "sec": "카테고리", "sort": 110},
    {"key": "MAJOR_CAT_POS", "tbl": "tablet_cfg", "label": "대분류 위치",
     "ctl": "radio", "type": "code", "len": 5, "dflt": "TOP",
     "opts": _o(("TOP", "위쪽"), ("LEFT", "왼쪽")),
     "dep": {"key": "SHOW_MAJOR_CAT", "eq": "Y"},
     "tab": "menu", "sec": "카테고리", "sort": 120},
    {"key": "MINOR_CAT_POS", "tbl": "tablet_cfg", "label": "소분류 위치",
     "ctl": "radio", "type": "code", "len": 5, "dflt": "TOP",
     "opts": _o(("TOP", "위쪽"), ("LEFT", "왼쪽")),
     "tab": "menu", "sec": "카테고리", "sort": 130},
    {"key": "SOLDOUT_YN", "tbl": "tablet_cfg", "label": "품절 바로 반영",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "menu", "sec": "메뉴", "sort": 210},
    {"key": "GD_DESC_FORCE_YN", "tbl": "tablet_cfg", "label": "상품 누르면 설명 먼저 보이기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "menu", "sec": "메뉴", "sort": 220},
    {"key": "ORIGIN_INFO_YN", "tbl": "tablet_cfg", "label": "원산지 정보 보이기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "menu", "sec": "메뉴", "sort": 230},

    # ── 운영 ────────────────────────────────────────────
    {"key": "BIZ_MODE", "tbl": "tablet_cfg", "label": "운영 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "B",
     "opts": _o(("B", "후불"), ("F", "선불"), ("T", "복합")),
     "tab": "op", "sec": "운영", "sort": 110},
    {"key": "ORDER_POS_YN", "tbl": "tablet_cfg", "label": "직원 주문용으로 쓰기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "op", "sec": "운영", "sort": 120},
    {"key": "ORDER_CLOSE_YN", "tbl": "tablet_cfg", "label": "주문 마감",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "op", "sec": "운영", "sort": 130},
    {"key": "USE_YN", "tbl": "tablet_cfg", "label": "이 설정 사용",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "op", "sec": "운영", "sort": 140},

    {"key": "HEAD_COUNT_YN", "tbl": "tablet_cfg", "label": "인원수 받기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "op", "sec": "인원수", "sort": 210},
    {"key": "HEAD_COUNT_TP", "tbl": "tablet_cfg", "label": "인원수 받는 방법",
     "ctl": "radio", "type": "code", "len": 2, "dflt": "1",
     "opts": _o(("1", "사람 수만"), ("2", "남녀 나누기"), ("3", "어른·아이 나누기")),
     "dep": {"key": "HEAD_COUNT_YN", "eq": "Y"},
     "tab": "op", "sec": "인원수", "sort": 220},

    # CALL_REASON_YN: Y=단순호출(CALL_TYPES) / G=상품등록호출 / N=사유 없이 바로 호출.
    #   G 의 호출 사유·출력 프린터는 매장 CubeStation 태블릿 설정에서 등록한다(매장 goods GD_ST='C').
    #   CubeStation 이 5분마다 이 값을 받아 덮어쓰므로 여기서도 G 를 고를 수 있어야 한다.
    {"key": "CALL_REASON_YN", "tbl": "tablet_cfg", "label": "직원 호출 사유 고르기",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "Y",
     "opts": _o(("Y", "단순호출"), ("G", "상품등록호출"), ("N", "사용안함")),
     "tip": "상품등록호출은 매장 CubeStation 태블릿 설정에서 호출 사유와 사유별 출력 프린터를 등록합니다.",
     "tab": "op", "sec": "직원 호출", "sort": 310},
    {"key": "CALL_TYPES", "tbl": "tablet_cfg", "label": "호출 버튼 종류",
     "ctl": "input", "type": "str", "len": 500, "dflt": "call,water,bill",
     "ph": "call,water,bill",
     "tip": "쉼표로 구분합니다. call 은 직원 호출, water 는 물, bill 은 계산서입니다.",
     "dep": {"key": "CALL_REASON_YN", "ne": "G"},
     "tab": "op", "sec": "직원 호출", "sort": 320},

    # ── 주문·장바구니 ───────────────────────────────────
    {"key": "ORDER_CONFIRM", "tbl": "tablet_cfg", "label": "주문 전 확인 창",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "order", "sec": "주문", "sort": 110},
    {"key": "ORD_CONFIRM_MSG", "tbl": "tablet_cfg", "label": "주문 확인 알림",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "order", "sec": "주문", "sort": 120},
    {"key": "ORD_COMPLETE_MSG", "tbl": "tablet_cfg", "label": "주문 완료 알림",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "order", "sec": "주문", "sort": 130},

    {"key": "CART_DUP_MSG", "tbl": "tablet_cfg", "label": "같은 상품 담을 때 알림",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "order", "sec": "장바구니", "sort": 210},
    {"key": "CART_AUTO_CANCEL", "tbl": "tablet_cfg", "label": "장바구니 자동 비우기",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "N",
     "opts": _o(("N", "사용안함"), ("Y", "알림만"), ("A", "자동으로 비움")),
     "tab": "order", "sec": "장바구니", "sort": 220},
    {"key": "CART_CANCEL_SEC", "tbl": "tablet_cfg", "label": "비우기까지 시간",
     "ctl": "input", "type": "int", "min": 0, "max": 3600, "dflt": "0", "unit": "초",
     "dep": {"key": "CART_AUTO_CANCEL", "ne": "N"},
     "tab": "order", "sec": "장바구니", "sort": 230},
    {"key": "DUTCH_PAY_YN", "tbl": "tablet_cfg", "label": "나눠내기 버튼 보이기",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "order", "sec": "장바구니", "sort": 240},

    # ── 테마 ────────────────────────────────────────────
    {"key": "THEME", "tbl": "tablet_cfg", "label": "테마",
     "ctl": "radio", "type": "code", "len": 10, "dflt": "light", "opts": _THEME_TABLET,
     "derive": THEME_PRESETS,
     "tip": "테마를 고르면 아래 색상 넷이 함께 바뀝니다.",
     "tab": "theme", "sec": "테마", "sort": 110},
    {"key": "HEADER_COLOR", "tbl": "tablet_cfg", "label": "위쪽 띠 색",
     "ctl": "color", "type": "str", "len": 10, "dflt": "",
     "tab": "theme", "sec": "색상", "sort": 210},
    {"key": "BG_COLOR", "tbl": "tablet_cfg", "label": "바탕 색",
     "ctl": "color", "type": "str", "len": 10, "dflt": "",
     "tab": "theme", "sec": "색상", "sort": 220},
    {"key": "BTN_COLOR", "tbl": "tablet_cfg", "label": "버튼 색",
     "ctl": "color", "type": "str", "len": 10, "dflt": "",
     "tab": "theme", "sec": "색상", "sort": 230},
    {"key": "TEXT_COLOR", "tbl": "tablet_cfg", "label": "글자 색",
     "ctl": "color", "type": "str", "len": 10, "dflt": "",
     "tab": "theme", "sec": "색상", "sort": 240},

    # ── 광고 ────────────────────────────────────────────
    {"key": "AD_TYPE", "tbl": "tablet_cfg", "label": "광고 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "I",
     "opts": _o(("I", "그림 넘기기"), ("P", "동영상"), ("D", "기본 화면")),
     "tab": "ad", "sec": "광고", "sort": 110},
    {"key": "AD_ROLL_SEC", "tbl": "tablet_cfg", "label": "그림 넘기는 시간",
     "ctl": "input", "type": "int", "min": 0, "max": 600, "dflt": "5", "unit": "초",
     "dep": {"key": "AD_TYPE", "eq": "I"},
     "tab": "ad", "sec": "광고", "sort": 120},
    {"key": "AD_IDLE_SEC", "tbl": "tablet_cfg", "label": "광고로 넘어가는 시간",
     "ctl": "input", "type": "int", "min": 0, "max": 3600, "dflt": "120", "unit": "초",
     "tab": "ad", "sec": "광고", "sort": 130},
    {"key": "AD_FILE_PATH", "tbl": "tablet_cfg", "label": "광고 파일 경로",
     "ctl": "input", "type": "str", "len": 500, "dflt": "", "copy": False,
     "tab": "ad", "sec": "광고", "sort": 140},

    # ── 앱 관리 ─────────────────────────────────────────
    {"key": "APP_VER", "tbl": "tablet_cfg", "label": "최신 앱 번호",
     "ctl": "input", "type": "int", "min": 0, "max": 999999999, "dflt": "0",
     "tab": "app", "sec": "앱", "sort": 110},
    {"key": "APP_VER_NM", "tbl": "tablet_cfg", "label": "앱 버전 이름",
     "ctl": "input", "type": "str", "len": 20, "dflt": "", "ph": "1.0.0",
     "tab": "app", "sec": "앱", "sort": 120},
    {"key": "APP_URL", "tbl": "tablet_cfg", "label": "앱 내려받는 주소",
     "ctl": "input", "type": "str", "len": 500, "dflt": "",
     "tab": "app", "sec": "앱", "sort": 130},
    {"key": "AUTO_UPDATE_YN", "tbl": "tablet_cfg", "label": "앱 자동 업데이트",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "app", "sec": "앱", "sort": 140},
    {"key": "FORCE_UPDATE", "tbl": "tablet_cfg", "label": "업데이트 강제",
     "ctl": "toggle", "type": "yn", "dflt": "N", "danger": True,
     "tip": "켜면 업데이트하기 전에는 태블릿을 쓸 수 없습니다.",
     "tab": "app", "sec": "앱", "sort": 150},
]
