"""[CCSFG] A 분류(webCC 에서 가져온 화면) PB 대조 도구 — 데이터·DB 를 읽지 않는다 (소스 파일만)
사용: python -X utf8 docs/tools/pb_compare_a.py            → docs/ccsfg-compare-a.md
      python -X utf8 docs/tools/pb_compare_a.py w_shop_cret → 그 화면만 화면에 출력

PB 원본(C:\\CUBE\\CUBE-C-SFG\\export, UTF-16)에서 창(.srw)의
  - 탭 이름(tabpage text) · 버튼 글자(picturebutton/commandbutton/checkbox/radiobutton text)
  - 쓰는 DataWindow(dataobject) 의 보이는 detail 칸과 그 머리글(이름_t)
을 모으고, 웹 화면 .jsx(같이 import 하는 화면 파일 포함)의 글자와 비교해 웹에 없는 것을 적는다.
웹이 PbGrid/pbdw 로 그 DataWindow 를 그대로 그리면 그 양식 칸은 '그대로' 로 본다.
글자 비교라 거짓 경보가 있다 — 목록은 '살펴볼 곳' 이지 확정 차이가 아니다.
"""
import os
import re
import sys

EXPORT = r"C:/CUBE/CUBE-C-SFG/export"
SRC = r"E:/PROJECTS/CCSFG/frontend/src"
OUT = r"E:/PROJECTS/CCSFG/docs/ccsfg-compare-a.md"

# (No, 대메뉴, 메뉴, PB 창, 웹 화면) — docs/ccsfg-spec.md §3-1 의 A 중 매출분석 제외 (매출분석 13개는 ccsfg-compare-bsn.md)
SCREENS = [
    (21, "영업분석", "통합 영업 분석", "w_bsn_all_graph_rtv", "BsnAllGraphRtv"),
    (25, "영업분석", "상품권 사용 현황", "w_bsn_voucher_rtv", "BsnVoucherRtv"),
    (26, "영업분석", "식권 사용 현황", "w_bsn_mlt_rtv", "BsnMltRtv"),
    (27, "영업분석", "선불카드 현황", "w_prepaid_card_rtv", "PrepaidCardRtv"),
    (28, "영업분석", "영수증 이벤트 현황", "w_bsn_rct_event_rtv", "BsnRctEventRtv"),
    (29, "영업분석", "카카오톡 상품권 현황", "w_kakao_bsn_crg_rtv", "KakaoGiftRtv"),
    (30, "영업분석", "카카오페이 현황", "w_kakao_pay_bsn_crg_rtv", "KakaoBsnCrgRtv"),
    (38, "경영관리", "인건비 분석", "w_suser_salary_rtv", "SuserSalaryRtv"),
    (97, "고객관리", "고객 관리", "w_customer_cret", "CustomerCret"),
    (98, "고객관리", "고객 분류 등록", "w_customer_minor_cret", "CustomerMinorCret"),
    (100, "고객관리", "SMS", "w_sms_cret", "SmsSend"),
    (107, "입출금관리", "입출금 계정 등록", "w_expense_cret", "ExpenseCret"),
    (108, "입출금관리", "입출금 분류 등록", "w_expense_minor_cret", "ExpenseCret"),
    (117, "근태관리", "근태 기초정보 등록", "w_suws_cret", "SuserWorkSkdCret"),
    (142, "상품관리", "상품 등록", "w_goods_cret", "GoodsCret"),
    (144, "상품관리", "프린터 상품 등록", "w_pos_printer_gd_cret", "PrinterGdCret"),
    (145, "상품관리", "상품 분류 등록", "w_goods_kind_cret", "GoodsKindCret"),
    (146, "상품관리", "매장별 상품 현황", "w_goods_vrf", "GoodsVrf"),
    (149, "상품관리", "상품 추가기능 등록", "w_goods_add_fct_cret", "GoodsAddFctCret"),
    (152, "매장관리", "매장 등록", "w_shop_cret", "ShopCret"),
    (154, "매장관리", "본사 등록", "w_hsb_cret", "HsbCret"),
    (157, "매장관리", "포스 관리", "w_pos_cret", "PosCret"),
    (159, "매장관리", "직원 등록", "w_suser_cret", "SuserCret"),
    (160, "매장관리", "직원 분류 등록", "w_suser_minor_cret", "SuserMinorCret"),
    (164, "기본환경관리", "시간대 등록", "w_shop_tm_minor_cret", "ShopTmMinorCret"),
    (170, "기본환경관리", "선불카드 충전유형 등록", "w_prepaid_card_rate_cret", "PrepaidCardRateCret"),
    (173, "기본환경관리", "테이블 분류 등록", "w_stable_minor_cret", "StableMinorCret"),
    (175, "기본환경관리", "할인 등록", "w_discount_cret", "DiscountCret"),
    (176, "기본환경관리", "할인 분류 등록", "w_discount_minor_cret", "DiscountMinorCret"),
    (177, "기본환경관리", "상품권 등록", "w_voucher_cret", "VoucherCret"),
    (178, "기본환경관리", "취소원인 등록", "w_del_pps_cret_new", "DelPpsCret"),
    (181, "기본환경관리", "CC 사용자 등록", "w_cc_user_cret", "CcUserCretRtv"),
    (182, "기본환경관리", "CC 사용자 권한 등록", "w_sct_dp_cret", "SctDpCret"),
]
# PB 공통 버튼·흔한 글자 — 비교에서 뺌
SKIP_TXT = {"", "none", "조회", "저장", "삭제", "신규", "닫기", "확인", "취소", "인쇄", "엑셀", "excel", "전체", "선택", "no", "No"}

_files = {}


def index_export():
    for dp, _, fn in os.walk(EXPORT):
        for f in fn:
            _files.setdefault(f.lower(), os.path.join(dp, f))


def read16(path):
    b = open(path, "rb").read()
    for enc in ("utf-16-le", "utf-8", "cp949"):
        try:
            t = b.decode(enc)
            if enc == "utf-16-le" and "\x00" in t[:200]:
                continue
            return t.lstrip("\ufeff")
        except UnicodeDecodeError:
            continue
    return b.decode("utf-16-le", "ignore")


def norm(s):
    return re.sub(r"[\s\-_·./()\[\]~:※*#&,]+", "", str(s or "")).lower()


def pb_window(win):
    p = _files.get(win.lower() + ".srw")
    if not p:
        return None
    t = read16(p)
    tabs, btns, dws = [], [], []
    for m in re.finditer(r"^type (\w+) from (\w+)", t, re.M):
        name, cls = m.group(1), m.group(2)
        body = t[m.end(): t.find("end type", m.end())]
        tx = re.search(r'^\s*string text = "([^"]*)"', body, re.M)
        txt = (tx.group(1) if tx else "").replace("~r~n", " ").strip()
        if name.startswith("tabpage") and txt:
            tabs.append(txt)
        elif cls in ("picturebutton", "commandbutton", "checkbox", "radiobutton") and txt:
            btns.append(txt)
    for m in re.finditer(r'dataobject\s*=\s*["\'](d_\w+)["\']', t, re.I):
        if m.group(1).lower() not in [d.lower() for d in dws]:
            dws.append(m.group(1))
    return {"tabs": tabs, "btns": btns, "dws": dws}


def pb_dw_cols(dw):
    p = _files.get(dw.lower() + ".srd")
    if not p:
        return None
    t = read16(p)
    heads = {}
    for m in re.finditer(r'^text\(band=header[^\n]*?text="([^"]*)"[^\n]*?name=(\w+)', t, re.M):
        heads[m.group(2).lower()] = m.group(1).replace("~r~n", " ").replace("~n", " ").strip()
    cols = []
    for m in re.finditer(r'^(?:column|compute)\(band=detail[^\n]*?name=(\w+) visible="1"', t, re.M):
        nm = m.group(1).lower()
        h = heads.get(nm + "_t")
        if h and nm not in [c[0] for c in cols]:
            cols.append((nm, h))
    proc = re.search(r"processing=(\d)", t)
    return {"cols": cols, "proc": proc.group(1) if proc else "?"}


def web_text(comp):
    """화면 파일 + 같은 폴더에서 import 하는 화면 파일(공용 부품 제외)의 글자"""
    seen, out = set(), []
    common = {"PageToolbar", "DataGrid", "LoadingOverlay", "AlertDialog", "ConfirmDialog", "ClearableInput", "DateRangePicker",
              "InfoTip", "fetchUtils", "formatUtils", "IfFtpDialog", "PanelFold", "ccUser", "excelImport", "pbTerm", "sumRule"}

    def add(name, depth):
        f = os.path.join(SRC, name + ".jsx")
        if name in seen or not os.path.exists(f) or depth > 2:
            return
        seen.add(name)
        s = open(f, encoding="utf-8").read()
        out.append(s)
        for m in re.finditer(r"from '\./(\w+)'", s):
            if m.group(1) not in common:
                add(m.group(1), depth + 1)
    add(comp, 0)
    return "\n".join(out), sorted(seen)


def compare(row):
    no, grp, menu, win, comp = row
    pb = pb_window(win)
    web, files = web_text(comp)
    r = {"no": no, "grp": grp, "menu": menu, "win": win, "comp": comp, "files": files, "ok": bool(pb and web)}
    if not pb or not web:
        r["err"] = "PB 창 없음" if not pb else "웹 화면 파일 없음"
        return r
    wn = norm(web)
    pbgrid = set(re.findall(r"'(d_\w+)'", web))
    r["tabs_miss"] = [x for x in pb["tabs"] if norm(x) not in wn]
    r["btns_miss"] = sorted({x for x in pb["btns"] if x not in SKIP_TXT and norm(x) and norm(x) not in wn})
    r["dws"] = []
    for dw in pb["dws"]:
        info = pb_dw_cols(dw)
        if not info:
            r["dws"].append((dw, "SRD 없음", [], 0))
            continue
        if dw in pbgrid:
            r["dws"].append((dw, "웹이 PB 양식 그대로", [], len(info["cols"])))
            continue
        miss = [h for _, h in info["cols"] if norm(h) and norm(h) not in wn and h not in SKIP_TXT]
        r["dws"].append((dw, f"칸 {len(info['cols'])}", miss, len(info["cols"])))
    r["score"] = len(r["tabs_miss"]) * 5 + len(r["btns_miss"]) * 2 + sum(len(d[2]) for d in r["dws"])
    return r


def md(results):
    L = ["# A 분류 화면 PB 대조 (자동 점검)", "",
         "> `docs/tools/pb_compare_a.py` 로 만듦 — PB 창·DataWindow 의 탭·버튼·칸 머리글이 웹 화면 글자에 있는지 비교. 글자 비교라 이름만 다른 것(거짓 경보)이 섞여 있다 → **살펴볼 곳 목록**.",
         "> 매출분석 13개는 `docs/ccsfg-compare-bsn.md`. 점수 = 빠진 탭×5 + 버튼×2 + 칸×1 (높을수록 먼저 볼 화면).", "",
         "| 점수 | No | 메뉴 | PB 창 | 웹 화면 | 빠진 탭 | 빠진 버튼·체크 | 빠진 칸(양식별) |", "|---|---|---|---|---|---|---|---|"]
    for r in sorted(results, key=lambda x: -x.get("score", 999)):
        if r.get("err"):
            L.append(f"| - | {r['no']} | {r['grp']} › {r['menu']} | `{r['win']}` | `{r['comp']}` | {r['err']} | | |")
            continue
        dws = "<br>".join(f"`{d}` ({st}){': ' + ', '.join(m[:15]) + (' …' if len(m) > 15 else '') if m else ''}" for d, st, m, _ in r["dws"] if m or 'SRD' in st)
        L.append(f"| {r['score']} | {r['no']} | {r['grp']} › {r['menu']} | `{r['win']}` | `{r['comp']}` | {', '.join(r['tabs_miss']) or '-'} | "
                 f"{', '.join(r['btns_miss'][:12]) or '-'}{' …' if len(r['btns_miss']) > 12 else ''} | {dws or '-'} |")
    return "\n".join(L) + "\n"


def main():
    index_export()
    rows = SCREENS
    if len(sys.argv) > 1:
        rows = [s for s in SCREENS if s[3] == sys.argv[1]]
    res = [compare(r) for r in rows]
    if len(sys.argv) > 1:
        for r in res:
            print(r)
        return
    open(OUT, "w", encoding="utf-8").write(md(res))
    print(f"→ {OUT} ({len(res)}개)")
    for r in sorted(res, key=lambda x: -x.get("score", 999))[:12]:
        print(r.get("score"), r["no"], r["menu"], r.get("err", ""))


if __name__ == "__main__":
    main()
