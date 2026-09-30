"""
매장 POS 설정 - POS별 설정 (pos 테이블, 단말 하나씩)

매장 옵션과 달리 단말마다 값이 다를 수 있다. 그래서 POS 를 골라 그 행만 고친다.
매장 옵션이 다루는 pos 컬럼(영수증·계산서·주문화면 등 매장 공통 34개)은 여기 없다.
여기 있는 것은 그 단말에만 해당하는 값이다 — 화면 유형, 연결 장비, 좌표, 인수번호.

이식 원본
  키/타입/길이/기본값 : H:\\a.dev\\CubeStation\\참조\\posdb\\전체table.sql (pos 126컬럼)
  라벨                : 같은 파일의 컬럼 주석 + CubeStation PosConfig.jsx

제외한 컬럼
  키        SHOP_ID, POS_ID
  운행 상태 POS_BSN_DT, POS_BSN_NO, POS_USRID, POS_FCT_NO,
            POS_CID_LAST_DT, POS_CID_GET_DT, POS_PRT_RUN_DT
  감사      IF_ID, INFO, CRET_USRID, CRET_DT, MOD_USRID, MOD_DT
  매장 공통 매장 옵션 그룹이 다루는 34개 (거기서 고친다)
  가상      POS_SCN_VALUE (매장 옵션의 핸드폰 자동검색으로 다룬다)
"""


def _o(*pairs):
    return [{"v": str(v), "l": l} for v, l in pairs]


YN = _o(("Y", "사용"), ("N", "사용안함"))

# 직렬포트 번호는 pos 테이블에서 숫자다 (kiosk_cfg 의 'COM3' 문자열과 다르다)
_PORT = [{"v": "", "l": "(선택)"}] + [{"v": str(i), "l": f"COM{i}"} for i in range(1, 21)]
_BAUD = [{"v": "", "l": "(선택)"}] + _o((4800, "4800"), (9600, "9600"), (19200, "19200"),
                                       (38400, "38400"), (57600, "57600"), (115200, "115200"))


def _dev(key, label, tab, sec, sort, **kw):
    """장비 항목 공통 — 포트·속도는 장비마다 다르므로 복사하지 않는다"""
    f = {"key": key, "tbl": "pos", "label": label, "tab": tab, "sec": sec, "sort": sort}
    f.update(kw)
    return f


POS_TABS = [
    {"key": "basic",  "label": "기본"},
    {"key": "van",    "label": "카드·현금영수증"},
    {"key": "device", "label": "연결 장비"},
    {"key": "screen", "label": "화면·좌표"},
    {"key": "etc",    "label": "기타"},
]

POS_FIELDS = [
    # ── 기본 ────────────────────────────────────────────
    {"key": "POS_NM", "tbl": "pos", "label": "POS 이름",
     "ctl": "input", "type": "str", "len": 50, "dflt": "", "copy": False,
     "tab": "basic", "sec": "기본", "sort": 110},
    # 코드는 CubeStation PosConfig.jsx POS_ST_OPTIONS 와 같게. B/F 만 두면 R·K·I 인 POS 는
    # "선택할 수 없는 값" 으로 [POS별 설정] 저장이 막혔다.
    {"key": "POS_ST", "tbl": "pos", "label": "판매 방식",
     "ctl": "radio", "type": "code", "len": 1, "dflt": "B",
     "opts": _o(("F", "선불제"), ("B", "후불제(하단)"), ("R", "후불제(우측)"),
                ("K", "KDS"), ("I", "DID")),
     "tip": "후불제는 주문을 먼저 받고 나중에 계산합니다. 선불제는 주문과 동시에 계산합니다.\n"
            "후불제는 메인화면 버튼이 아래쪽(하단)인지 오른쪽(우측)인지로 나뉩니다.",
     "tab": "basic", "sec": "기본", "sort": 120},
    {"key": "POS_RUN_ST", "tbl": "pos", "label": "화면 유형",
     "ctl": "input", "type": "str", "len": 10, "dflt": "", "copy": False,
     "tip": "이 단말이 어떤 화면으로 뜨는지 정합니다. 화면 버튼 설정이 이 값에 따라 달라지므로 "
            "현장과 다르면 버튼이 어긋납니다.",
     "tab": "basic", "sec": "기본", "sort": 130},
    {"key": "POS_MST_YN", "tbl": "pos", "label": "마스터 POS",
     "ctl": "toggle", "type": "yn", "dflt": "N", "copy": False, "danger": True,
     "tip": "매장에서 한 대만 마스터여야 합니다. 본사 자료 받기와 마감 전송을 이 단말이 맡습니다.",
     "tab": "basic", "sec": "기본", "sort": 140},
    {"key": "POS_LOGIN_ST", "tbl": "pos", "label": "로그인 대소문자 확인",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "basic", "sec": "기본", "sort": 150},
    {"key": "POS_CLUB_YN", "tbl": "pos", "label": "클럽 버전",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "basic", "sec": "기본", "sort": 160},
    {"key": "LIVE_YN", "tbl": "pos", "label": "사용",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "basic", "sec": "기본", "sort": 170},
    {"key": "SORT_NO", "tbl": "pos", "label": "순번",
     "ctl": "input", "type": "int", "min": 0, "max": 32767, "dflt": "",
     "tab": "basic", "sec": "기본", "sort": 180},
    {"key": "MEMO", "tbl": "pos", "label": "메모",
     "ctl": "input", "type": "str", "len": 200, "dflt": "",
     "tab": "basic", "sec": "기본", "sort": 190},

    {"key": "POS_BS_PRT_ID", "tbl": "pos", "label": "기본 프린터",
     "ctl": "input", "type": "str", "len": 10, "dflt": "", "copy": False,
     "tip": "프린터 설정에서 만든 프린터 코드입니다.",
     "tab": "basic", "sec": "기본값", "sort": 210},
    {"key": "POS_BS_GDMR_ID", "tbl": "pos", "label": "기본 상품분류",
     "ctl": "input", "type": "str", "len": 10, "dflt": "",
     "tab": "basic", "sec": "기본값", "sort": 220},
    {"key": "POS_BS_TB_ID", "tbl": "pos", "label": "기본 테이블",
     "ctl": "input", "type": "str", "len": 10, "dflt": "",
     "tab": "basic", "sec": "기본값", "sort": 230},
    {"key": "POS_PRT_SVR_YN", "tbl": "pos", "label": "프린터 서버로 쓰기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "basic", "sec": "기본값", "sort": 240},
    {"key": "POS_PRT_RUN_ID", "tbl": "pos", "label": "프린터 서버 아이디",
     "ctl": "input", "type": "str", "len": 10, "dflt": "", "copy": False,
     "tab": "basic", "sec": "기본값", "sort": 250},

    {"key": "POS_KDS_ID", "tbl": "pos", "label": "주방화면 아이디",
     "ctl": "input", "type": "str", "len": 10, "dflt": "", "copy": False,
     "tab": "basic", "sec": "주방화면", "sort": 310},
    {"key": "POS_KDS_USE_ST", "tbl": "pos", "label": "주방화면 사용 방식",
     "ctl": "input", "type": "str", "len": 1, "dflt": "",
     "tab": "basic", "sec": "주방화면", "sort": 320},

    # ── 카드·현금영수증 ─────────────────────────────────
    {"key": "VAN_ID", "tbl": "pos", "label": "결제 대행사",
     "ctl": "input", "type": "str", "len": 10, "dflt": "", "copy": False, "danger": True,
     "tip": "매장마다 계약이 다릅니다. 다른 매장에서 가져올 때 복사하지 않습니다.",
     "tab": "van", "sec": "카드 결제", "sort": 110},
    {"key": "POS_CRT_VER", "tbl": "pos", "label": "대행사 버전",
     "ctl": "input", "type": "str", "len": 10, "dflt": "", "copy": False,
     "tab": "van", "sec": "카드 결제", "sort": 120},
    {"key": "POS_CRT_MSR_JC", "tbl": "pos", "label": "카드 읽는 위치",
     "ctl": "input", "type": "str", "len": 1, "dflt": "",
     "tab": "van", "sec": "카드 결제", "sort": 130},
    {"key": "POS_CRT_RCT_SHOP_PRT_ST", "tbl": "pos", "label": "매장용 전표 출력",
     "ctl": "input", "type": "str", "len": 1, "dflt": "",
     "tab": "van", "sec": "카드 결제", "sort": 140},
    {"key": "POS_CRT_RCT_VAN_PRT_YN", "tbl": "pos", "label": "대행사 전표 출력",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "van", "sec": "카드 결제", "sort": 150},
    {"key": "POS_VAN_FORCE_DEL_YN", "tbl": "pos", "label": "강제 취소 허용",
     "ctl": "toggle", "type": "yn", "dflt": "N", "danger": True,
     "tip": "대행사 승인 없이 취소를 밀어 넣습니다. 정산이 어긋날 수 있습니다.",
     "tab": "van", "sec": "카드 결제", "sort": 160},
    {"key": "POS_CASH_RCT_SHOP_PRT_ST", "tbl": "pos", "label": "매장용 현금영수증 출력",
     "ctl": "input", "type": "str", "len": 1, "dflt": "",
     "tab": "van", "sec": "현금영수증", "sort": 210},

    # ── 연결 장비 ───────────────────────────────────────
    _dev("POS_CDD_YN", "카드리더 사용", "device", "카드리더", 110,
         ctl="toggle", type="yn", dflt="N"),
    _dev("CDD_ID", "카드리더 종류", "device", "카드리더", 120,
         ctl="input", type="str", len=10, dflt="", copy=False,
         dep={"key": "POS_CDD_YN", "eq": "Y"}),
    _dev("POS_CDD_PORT", "카드리더 포트", "device", "카드리더", 130,
         ctl="select", type="int", min=0, max=32767, dflt="", opts=_PORT, copy=False,
         dep={"key": "POS_CDD_YN", "eq": "Y"}),
    _dev("POS_CDD_BDT", "카드리더 속도", "device", "카드리더", 140,
         ctl="select", type="int", min=0, max=999999, dflt="", opts=_BAUD, copy=False,
         dep={"key": "POS_CDD_YN", "eq": "Y"}),
    _dev("POS_CDD_CLOSE_ST", "카드리더 종료 방식", "device", "카드리더", 150,
         ctl="input", type="str", len=1, dflt="",
         dep={"key": "POS_CDD_YN", "eq": "Y"}),

    _dev("POS_SCN_YN", "바코드 스캐너 사용", "device", "스캐너", 210,
         ctl="toggle", type="yn", dflt="N"),
    _dev("POS_SCN_PORT", "스캐너 포트", "device", "스캐너", 220,
         ctl="select", type="int", min=0, max=32767, dflt="", opts=_PORT, copy=False,
         dep={"key": "POS_SCN_YN", "eq": "Y"}),
    _dev("POS_SCN_BDT", "스캐너 속도", "device", "스캐너", 230,
         ctl="select", type="int", min=0, max=999999, dflt="", opts=_BAUD, copy=False,
         dep={"key": "POS_SCN_YN", "eq": "Y"}),

    _dev("POS_CID_YN", "전화 수신기 사용", "device", "전화 수신기", 310,
         ctl="toggle", type="yn", dflt="N"),
    _dev("POS_CID_MKR", "수신기 제조사", "device", "전화 수신기", 320,
         ctl="input", type="str", len=2, dflt="", copy=False,
         dep={"key": "POS_CID_YN", "eq": "Y"}),
    _dev("POS_CID_PORT", "수신기 포트", "device", "전화 수신기", 330,
         ctl="select", type="int", min=0, max=32767, dflt="", opts=_PORT, copy=False,
         dep={"key": "POS_CID_YN", "eq": "Y"}),
    _dev("POS_CID_BDT", "수신기 속도", "device", "전화 수신기", 340,
         ctl="select", type="int", min=0, max=999999, dflt="", opts=_BAUD, copy=False,
         dep={"key": "POS_CID_YN", "eq": "Y"}),

    _dev("SPOS_BCL_RCV_NM1", "수신 전화번호 1", "device", "전화 수신기", 350,
         ctl="input", type="str", len=50, dflt="", copy=False,
         dep={"key": "POS_CID_YN", "eq": "Y"}),
    _dev("SPOS_BCL_RCV_NM2", "수신 전화번호 2", "device", "전화 수신기", 360,
         ctl="input", type="str", len=50, dflt="", copy=False,
         dep={"key": "POS_CID_YN", "eq": "Y"}),
    _dev("SPOS_BCL_RCV_NM3", "수신 전화번호 3", "device", "전화 수신기", 370,
         ctl="input", type="str", len=50, dflt="", copy=False,
         dep={"key": "POS_CID_YN", "eq": "Y"}),
    _dev("SPOS_BCL_RCV_NM4", "수신 전화번호 4", "device", "전화 수신기", 380,
         ctl="input", type="str", len=50, dflt="", copy=False,
         dep={"key": "POS_CID_YN", "eq": "Y"}),

    _dev("POS_PGR_YN", "진동벨 사용", "device", "진동벨", 410,
         ctl="toggle", type="yn", dflt="N"),
    _dev("POS_PGR_MKR", "진동벨 제조사", "device", "진동벨", 420,
         ctl="input", type="str", len=2, dflt="", copy=False,
         dep={"key": "POS_PGR_YN", "eq": "Y"}),
    _dev("POS_PGR_PORT", "진동벨 포트", "device", "진동벨", 430,
         ctl="select", type="int", min=0, max=32767, dflt="", opts=_PORT, copy=False,
         dep={"key": "POS_PGR_YN", "eq": "Y"}),
    _dev("POS_PGR_BDT", "진동벨 속도", "device", "진동벨", 440,
         ctl="select", type="int", min=0, max=999999, dflt="", opts=_BAUD, copy=False,
         dep={"key": "POS_PGR_YN", "eq": "Y"}),
    _dev("POS_PGR_BS_ID", "진동벨 단말 번호", "device", "진동벨", 450,
         ctl="input", type="int", min=0, max=999999, dflt="", copy=False,
         dep={"key": "POS_PGR_YN", "eq": "Y"}),
    _dev("POS_PGR_CLT_YN", "진동벨 회수 기능", "device", "진동벨", 460,
         ctl="toggle", type="yn", dflt="N",
         dep={"key": "POS_PGR_YN", "eq": "Y"}),

    _dev("POS_SCALE_YN", "저울 사용", "device", "저울·인출기", 510,
         ctl="toggle", type="yn", dflt="N"),
    _dev("POS_SCALE_PORT", "저울 포트", "device", "저울·인출기", 520,
         ctl="select", type="int", min=0, max=32767, dflt="", opts=_PORT, copy=False,
         dep={"key": "POS_SCALE_YN", "eq": "Y"}),
    _dev("POS_SCALE_BAUD", "저울 속도", "device", "저울·인출기", 530,
         ctl="input", type="str", len=10, dflt="", copy=False,
         dep={"key": "POS_SCALE_YN", "eq": "Y"}),
    _dev("POS_DISPENSER_YN", "인출기 사용", "device", "저울·인출기", 540,
         ctl="toggle", type="yn", dflt="N"),
    _dev("POS_DISPENSER_PORT", "인출기 포트", "device", "저울·인출기", 550,
         ctl="select", type="int", min=0, max=32767, dflt="", opts=_PORT, copy=False,
         dep={"key": "POS_DISPENSER_YN", "eq": "Y"}),
    _dev("POS_DISPENSER_BAUD", "인출기 속도", "device", "저울·인출기", 560,
         ctl="select", type="int", min=0, max=999999, dflt="", opts=_BAUD, copy=False,
         dep={"key": "POS_DISPENSER_YN", "eq": "Y"}),

    _dev("POS_BILL_COUNTER_YN", "지폐계수기 사용", "device", "지폐계수기", 610,
         ctl="toggle", type="yn", dflt="N"),
    _dev("POS_BILL_COUNTER_ID", "지폐계수기 종류", "device", "지폐계수기", 620,
         ctl="input", type="str", len=50, dflt="", copy=False,
         dep={"key": "POS_BILL_COUNTER_YN", "eq": "Y"}),
    _dev("POS_BILL_COUNTER_PORT", "지폐계수기 포트", "device", "지폐계수기", 630,
         ctl="select", type="int", min=0, max=32767, dflt="", opts=_PORT, copy=False,
         dep={"key": "POS_BILL_COUNTER_YN", "eq": "Y"}),
    _dev("POS_BILL_COUNTER_BDT", "지폐계수기 속도", "device", "지폐계수기", 640,
         ctl="select", type="int", min=0, max=999999, dflt="", opts=_BAUD, copy=False,
         dep={"key": "POS_BILL_COUNTER_YN", "eq": "Y"}),

    _dev("POS_SECOM_YN", "보안장비 사용", "device", "기타 장비", 710,
         ctl="toggle", type="yn", dflt="N"),
    _dev("POS_SECOM_MKR", "보안장비 종류", "device", "기타 장비", 720,
         ctl="input", type="str", len=10, dflt="", copy=False,
         dep={"key": "POS_SECOM_YN", "eq": "Y"}),
    _dev("POS_SECOM_PORT", "보안장비 포트", "device", "기타 장비", 730,
         ctl="select", type="int", min=0, max=32767, dflt="", opts=_PORT, copy=False,
         dep={"key": "POS_SECOM_YN", "eq": "Y"}),
    _dev("POS_SECOM_BDT", "보안장비 속도", "device", "기타 장비", 740,
         ctl="select", type="int", min=0, max=999999, dflt="", opts=_BAUD, copy=False,
         dep={"key": "POS_SECOM_YN", "eq": "Y"}),
    _dev("POS_FGT_YN", "지문인식기 사용", "device", "기타 장비", 750,
         ctl="toggle", type="yn", dflt="N"),
    _dev("POS_LBT_ST", "라벨 프린터 사용 방식", "device", "기타 장비", 760,
         ctl="input", type="str", len=1, dflt=""),

    # ── 화면·좌표 ───────────────────────────────────────
    {"key": "POS_DSN_ST", "tbl": "pos", "label": "듀얼 화면 방식",
     "ctl": "input", "type": "str", "len": 1, "dflt": "",
     "tab": "screen", "sec": "화면", "sort": 110},
    {"key": "POS_GD_POPUP_YN", "tbl": "pos", "label": "상품 누르면 창 띄우기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "screen", "sec": "화면", "sort": 120},
    {"key": "POS_BSN_AMT_DP_YN", "tbl": "pos", "label": "테이블 화면에 금액 보이기",
     "ctl": "toggle", "type": "yn", "dflt": "Y",
     "tab": "screen", "sec": "화면", "sort": 130},
    {"key": "POS_GDS_HGT_ROW", "tbl": "pos", "label": "세트 화면 세로 칸수",
     "ctl": "input", "type": "int", "min": 0, "max": 100, "dflt": "0",
     "tab": "screen", "sec": "화면", "sort": 140},

    {"key": "POS_DP_MIN_X", "tbl": "pos", "label": "최소화 가로 위치",
     "ctl": "input", "type": "int", "min": -99999, "max": 99999, "dflt": "", "copy": False,
     "tab": "screen", "sec": "창 위치", "sort": 210},
    {"key": "POS_DP_MIN_Y", "tbl": "pos", "label": "최소화 세로 위치",
     "ctl": "input", "type": "int", "min": -99999, "max": 99999, "dflt": "", "copy": False,
     "tab": "screen", "sec": "창 위치", "sort": 220},
    {"key": "POS_KAKAO_DP_X", "tbl": "pos", "label": "알림톡 창 가로 위치",
     "ctl": "input", "type": "int", "min": -99999, "max": 99999, "dflt": "0", "copy": False,
     "tab": "screen", "sec": "창 위치", "sort": 230},
    {"key": "POS_KAKAO_DP_Y", "tbl": "pos", "label": "알림톡 창 세로 위치",
     "ctl": "input", "type": "int", "min": -99999, "max": 99999, "dflt": "0", "copy": False,
     "tab": "screen", "sec": "창 위치", "sort": 240},
    {"key": "POS_CS_SHARE_DP_X", "tbl": "pos", "label": "고객 화면 창 가로 위치",
     "ctl": "input", "type": "int", "min": -99999, "max": 99999, "dflt": "0", "copy": False,
     "tab": "screen", "sec": "창 위치", "sort": 250},
    {"key": "POS_CS_SHARE_DP_Y", "tbl": "pos", "label": "고객 화면 창 세로 위치",
     "ctl": "input", "type": "int", "min": -99999, "max": 99999, "dflt": "0", "copy": False,
     "tab": "screen", "sec": "창 위치", "sort": 260},

    # ── 기타 ────────────────────────────────────────────
    {"key": "POS_FCT_NO_ST", "tbl": "pos", "label": "이 POS 인수번호 쓰기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "etc", "sec": "인수번호", "sort": 110},
    {"key": "POS_FCT_NO_FM", "tbl": "pos", "label": "시작 번호",
     "ctl": "input", "type": "int", "min": 0, "max": 32767, "dflt": "",
     "dep": {"key": "POS_FCT_NO_ST", "eq": "Y"},
     "tab": "etc", "sec": "인수번호", "sort": 120},
    {"key": "POS_FCT_NO_TO", "tbl": "pos", "label": "끝 번호",
     "ctl": "input", "type": "int", "min": 0, "max": 32767, "dflt": "",
     "dep": {"key": "POS_FCT_NO_ST", "eq": "Y"},
     "tab": "etc", "sec": "인수번호", "sort": 130},
    {"key": "POS_FCT_NO_STEP", "tbl": "pos", "label": "증가 값",
     "ctl": "input", "type": "int", "min": 0, "max": 32767, "dflt": "",
     "dep": {"key": "POS_FCT_NO_ST", "eq": "Y"},
     "tab": "etc", "sec": "인수번호", "sort": 140},

    {"key": "STABLE_SELECT_YN", "tbl": "pos", "label": "매장 판매 시 테이블 고르기",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "etc", "sec": "테이블", "sort": 210},
    {"key": "POS_STB_CNT_CHK_YN", "tbl": "pos", "label": "테이블 인원 제한",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "etc", "sec": "테이블", "sort": 220},

    {"key": "POS_BILL_PRT_ADD_YN", "tbl": "pos", "label": "계산서 추가 문구",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "etc", "sec": "기타", "sort": 310},
    {"key": "POS_ODR_PKG_F_YN", "tbl": "pos", "label": "포장 계산 후 화면 유지",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "etc", "sec": "기타", "sort": 320},
    {"key": "POS_KAKAO_ODR_YN", "tbl": "pos", "label": "알림톡 전화번호 창",
     "ctl": "toggle", "type": "yn", "dflt": "N",
     "tab": "etc", "sec": "기타", "sort": 330},
]
