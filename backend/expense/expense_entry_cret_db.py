"""
경상비 내역 등록 - DB 함수 (PC ExpenseEntryCret · 모바일 ExpenseEntryCretMobile 공용)
테이블: EXPENSE_ENTRY (PK h_id, s_id, shop_id, bsn_dt, eps_no)

코드값 근거: PB CubePos cpexpensedw.pbl / cpexpense.pbl (w_expense_mgmt ue_save)
  epse_dps_yn  Y=입금 / N=지출            → 전표마다 선택. 안 보내면 계정(EXPENSE.eps_dps_yn) 기본값
  epse_st      G=일반 P=구매 T=세무 R=외상 X=기타 S=급여   (기본 G, 화면에서는 입력받지 않음)
  epse_crg_st  C=현금 D=카드 H=체크카드 O=온라인(계좌이체) P=상품권 X=기타 (기본 C)
               R=외상은 은행·계좌·예금주 필수라 이번 범위에서 제외
  epse_biz_st  B=영수증 T=세금계산서 F=계산서 A=지출증빙  (기본 B)
               T/F/A → 거래처명·사업자번호 필수, T → 부가세 필수 (PB 2015-10-26 검증)
  epse_real_amt = epse_amt(공급가) + epse_tax_amt(부가세), epse_dst_amt = 0
  epse_sys_st  N=일반 / Y=자동계정 / R=연계계정 → Y·R 은 수정·삭제 불가

webCC 입력분 규약
  pos_id = 'WEBCC'(PC) / 'MOBILE'(모바일) — POS 가 올린 내역과 구분, webCC 는 자기 행만 수정·삭제
  eps_no = 9001 부터 — POS 는 매장·일자별 1부터 채번해 전체 PK 로 덮어쓰며 올리므로
           같은 번호를 쓰면 POS 전표와 충돌한다
  epse_trs_yn = 'Y' — 이미 본사에 있는 행 (POS 전송 대상 아님)
"""
from datetime import datetime, timedelta
from decimal import Decimal

import pyodbc

from expense.expense_cret_db import byte_len, fetch_eps_options

WEB_POS_IDS = ('WEBCC', 'MOBILE')
EPS_NO_BASE = 9000
EPS_NO_MAX = 32767          # smallint
MAX_AMT = 9_999_999_999     # decimal(12,2)
MAX_SAVE_ROWS = 500
MAX_RANGE_DAYS = 366

CRG_OPTIONS = ('C', 'D', 'H', 'O', 'P', 'X')
ST_OPTIONS = ('G', 'P', 'T', 'R', 'X', 'S')
BIZ_OPTIONS = ('B', 'T', 'F', 'A')
BIZ_NEED_TRD = ('T', 'F', 'A')


def _convert_value(val):
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    if isinstance(val, str):
        return val.strip()
    return val


def _to_date(s: str, label: str = '일자') -> datetime:
    try:
        return datetime.strptime((s or '')[:10], '%Y-%m-%d')
    except ValueError as e:
        raise ValueError(f"{label} 형식이 올바르지 않습니다. (YYYY-MM-DD)") from e


def _fmt_biz_no(raw: str) -> str:
    digits = ''.join(ch for ch in (raw or '') if ch.isdigit())
    if not digits:
        return ''
    if len(digits) != 10:
        raise ValueError("사업자번호는 숫자 10자리로 입력하세요.")
    return f"{digits[:3]}-{digits[3:5]}-{digits[5:]}"


def _to_int(v) -> int:
    try:
        return int(round(float(v or 0)))
    except (TypeError, ValueError):
        return 0


# ────────────────── 조회 ──────────────────

def fetch_entry_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                     b_id: str, fm_dt: str, to_dt: str):
    """기간 내 경상비 내역. 계정명·분류명은 매장 전용 우선, 없으면 브랜드 공통."""
    fm = _to_date(fm_dt, '시작일')
    to = _to_date(to_dt, '종료일')
    if to < fm:
        raise ValueError("종료일이 시작일보다 빠릅니다.")
    if (to - fm).days + 1 > MAX_RANGE_DAYS:
        raise ValueError("조회 기간은 최대 1년입니다.")

    sql = """
    SELECT e.shop_id, s.shop_nm, e.bsn_dt, e.eps_no, e.eps_id,
           ep.eps_nm, mr.epsmr_nm,
           e.epse_dps_yn, e.epse_st, e.epse_crg_st, e.epse_biz_st,
           e.epse_amt, e.epse_tax_amt, e.epse_real_amt,
           e.epse_trd_nm, e.epse_trd_biz_no, e.memo,
           e.pos_id, ISNULL(e.epse_sys_st, 'N') AS epse_sys_st,
           e.cret_usrid, e.cret_dt, e.mod_usrid, e.mod_dt,
           ISNULL(e.iff_no, 0) AS iff_no   -- [CCSFG] 첨부파일 (IF_FTP, 공용 첨부 창)
      FROM expense_entry e WITH(NOLOCK)
      LEFT JOIN shop s WITH(NOLOCK)
             ON s.h_id = e.h_id AND s.s_id = e.s_id AND s.shop_id = e.shop_id
     OUTER APPLY (SELECT TOP 1 x.eps_nm, x.epsmr_id
                    FROM expense x WITH(NOLOCK)
                   WHERE x.h_id = e.h_id AND x.s_id = e.s_id AND x.eps_id = e.eps_id
                     AND x.shop_id IN (e.shop_id, 'ALL')
                   ORDER BY CASE WHEN x.shop_id = 'ALL' THEN 1 ELSE 0 END) ep
     OUTER APPLY (SELECT TOP 1 m.epsmr_nm
                    FROM expense_minor m WITH(NOLOCK)
                   WHERE m.h_id = e.h_id AND m.s_id = e.s_id AND m.epsmr_id = ep.epsmr_id
                     AND m.shop_id IN (e.shop_id, 'ALL')
                   ORDER BY CASE WHEN m.shop_id = 'ALL' THEN 1 ELSE 0 END) mr
     WHERE e.h_id = ? AND e.s_id = ?
       AND e.bsn_dt >= ? AND e.bsn_dt < ?
       AND e.live_yn = 'Y'
    """
    params = [h_id, s_id, fm, to + timedelta(days=1)]
    if shop_id and shop_id != 'ALL':
        sql += " AND e.shop_id = ?"
        params.append(shop_id)
    else:
        # [CCSFG 2026-10-26 성능] 매장 전체도 매장 목록 IN 으로 — 원장 PK (H, S, SHOP, BSN_DT) 탐색 (전에는 브랜드 전 기간을 훑음)
        cur0 = conn.cursor()
        if b_id and b_id != 'ALL':
            cur0.execute("SELECT shop_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND b_id = ?", h_id, s_id, b_id)
        else:
            cur0.execute("SELECT shop_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", h_id, s_id)
        ids = [r[0] for r in cur0.fetchall()]
        if not ids:
            return []
        sql += f" AND e.shop_id IN ({','.join(['?'] * len(ids))})"
        params += ids
    sql += " ORDER BY e.bsn_dt DESC, e.shop_id, e.eps_no DESC"

    cur = conn.cursor()
    cur.execute(sql, params)
    columns = [d[0].lower() for d in cur.description]
    out = []
    for row in cur.fetchall():
        r = {c: _convert_value(v) for c, v in zip(columns, row)}
        r['bsn_dt'] = (r.get('bsn_dt') or '')[:10]
        pos_id = r.get('pos_id') or ''
        r['src'] = 'PC' if pos_id == 'WEBCC' else ('모바일' if pos_id == 'MOBILE' else 'POS')
        r['editable'] = 'Y' if (pos_id in WEB_POS_IDS and r.get('epse_sys_st') == 'N') else 'N'
        out.append(r)
    return out


# ────────────────── 저장 ──────────────────

def _normalize(r: dict, eps_map: dict, db_row: dict | None) -> dict:
    """행 검증 + 저장값 정리. 오류는 ValueError (행 표시용 라벨 포함)."""
    bsn_dt = _to_date(r.get('bsn_dt'))
    eps_id = (r.get('eps_id') or '').strip()
    if not eps_id:
        raise ValueError("계정을 선택하세요.")

    # 계정: 지금 사용 가능한 계정이어야 함. 기존 행이 계정을 바꾸지 않았으면 미사용 계정이어도 허용
    if eps_id in eps_map:
        default_dps = eps_map[eps_id]['eps_dps_yn'] or 'N'
        eps_nm = eps_map[eps_id]['eps_nm']
    elif db_row and db_row['eps_id'] == eps_id:
        default_dps = db_row['epse_dps_yn'] or 'N'
        eps_nm = eps_id
    else:
        raise ValueError(f"사용할 수 없는 계정입니다. ({eps_id}) 계정 목록을 다시 조회하세요.")
    # 입출금: 한 계정 안에서도 입금·지출을 자유롭게 (계정 값은 기본값일 뿐)
    dps_yn = r.get('epse_dps_yn') if r.get('epse_dps_yn') in ('Y', 'N') else default_dps

    st = r.get('epse_st') if r.get('epse_st') in ST_OPTIONS else 'G'
    crg = r.get('epse_crg_st') if r.get('epse_crg_st') in CRG_OPTIONS else 'C'
    biz = r.get('epse_biz_st') if r.get('epse_biz_st') in BIZ_OPTIONS else 'B'

    amt = _to_int(r.get('epse_amt'))
    tax = _to_int(r.get('epse_tax_amt'))
    if amt < 0 or tax < 0:
        raise ValueError(f"[{eps_nm}] 금액은 0 이상으로 입력하세요.")
    real = amt + tax
    if real <= 0:
        raise ValueError(f"[{eps_nm}] 금액을 입력하세요.")
    if real > MAX_AMT:
        raise ValueError(f"[{eps_nm}] 금액이 너무 큽니다.")

    trd_nm = (r.get('epse_trd_nm') or '').strip()
    trd_biz_no = _fmt_biz_no(r.get('epse_trd_biz_no'))
    if biz in BIZ_NEED_TRD:
        if not trd_nm:
            raise ValueError(f"[{eps_nm}] 세금계산서·계산서·지출증빙은 거래처명을 입력하세요.")
        if not trd_biz_no:
            raise ValueError(f"[{eps_nm}] 세금계산서·계산서·지출증빙은 사업자번호를 입력하세요.")
    if biz == 'T' and tax <= 0:
        raise ValueError(f"[{eps_nm}] 세금계산서는 부가세를 입력하세요.")
    if byte_len(trd_nm) > 50:
        raise ValueError(f"[{eps_nm}] 거래처명이 너무 깁니다. (한글 25자 이내)")

    memo = (r.get('memo') or '').strip()
    if byte_len(memo) > 200:
        raise ValueError(f"[{eps_nm}] 메모가 너무 깁니다. (한글 100자 이내)")

    return {
        "bsn_dt": bsn_dt, "eps_id": eps_id, "dps_yn": dps_yn,
        "st": st, "crg": crg, "biz": biz,
        "amt": amt, "tax": tax, "real": real,
        "trd_nm": trd_nm, "trd_biz_no": trd_biz_no, "memo": memo,
    }


def _alloc_eps_no(cur, h_id, s_id, shop_id, bsn_dt, cache: dict) -> int:
    """webCC 대역(9001~) 다음 순번. 같은 저장 안에서는 일자별로 이어서 증가.
    쓰기 경로라 NOLOCK 대신 UPDLOCK+HOLDLOCK — 동시에 저장하는 두 요청이 같은 번호를 받지 않도록
    매장·일자·9001 이상 범위만 잠근다 (PK 앞부분이 모두 조건이라 좁은 범위)."""
    key = bsn_dt.date()
    if key not in cache:
        cur.execute("""
            SELECT ISNULL(MAX(eps_no), ?)
              FROM expense_entry WITH(UPDLOCK, HOLDLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?
               AND eps_no > ?
        """, (EPS_NO_BASE, h_id, s_id, shop_id, bsn_dt, EPS_NO_BASE))
        cache[key] = int(cur.fetchone()[0] or EPS_NO_BASE)
    cache[key] += 1
    if cache[key] > EPS_NO_MAX:
        raise ValueError(f"{key} 일자의 내역이 너무 많습니다.")
    return cache[key]


def _insert(cur, h_id, s_id, b_id, shop_id, eps_no, v, pos_id, username):
    cur.execute("""
        INSERT INTO expense_entry
            (h_id, s_id, b_id, shop_id, bsn_dt, eps_no, eps_id,
             epse_dps_yn, epse_tm, epse_st, epse_sys_st, epse_crg_st, pos_id,
             epse_amt, epse_tax_amt, epse_dst_amt, epse_real_amt,
             epse_trs_yn, live_yn, memo,
             cret_usrid, cret_dt, mod_usrid, mod_dt,
             epse_trd_biz_no, epse_trd_nm, epse_biz_st)
        VALUES (?, ?, ?, ?, ?, ?, ?,
                ?, GETDATE(), ?, 'N', ?, ?,
                ?, ?, 0, ?,
                'Y', 'Y', ?,
                ?, GETDATE(), ?, GETDATE(),
                ?, ?, ?)
    """, (h_id, s_id, b_id, shop_id, v['bsn_dt'], eps_no, v['eps_id'],
          v['dps_yn'], v['st'], v['crg'], pos_id,
          v['amt'], v['tax'], v['real'],
          v['memo'], username, username,
          v['trd_biz_no'] or None, v['trd_nm'] or None, v['biz']))


def save_entries(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                 rows: list, source: str, username: str):
    """신규(_isNew)는 INSERT, 기존은 UPDATE. 기존 행의 일자를 바꾸면 옛 행 삭제 + 새 번호로 INSERT.
    webCC 가 만든 행(pos_id WEBCC/MOBILE)만 수정 가능. 전체를 하나의 트랜잭션으로 처리."""
    if not shop_id or shop_id == 'ALL':
        raise ValueError("매장을 선택하세요.")
    if not rows:
        raise ValueError("저장할 내역이 없습니다.")
    if len(rows) > MAX_SAVE_ROWS:
        raise ValueError(f"한 번에 {MAX_SAVE_ROWS}건까지 저장할 수 있습니다.")
    pos_id = source if source in WEB_POS_IDS else 'WEBCC'

    eps_map = {e['eps_id']: e for e in fetch_eps_options(conn, h_id, s_id, shop_id)['list']}
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT TOP 1 b_id FROM shop WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ?
        """, (h_id, s_id, shop_id))
        brow = cur.fetchone()
        if not brow:
            raise ValueError("매장 정보가 없습니다.")
        b_id = (brow[0] or '').strip() or None

        no_cache = {}
        inserted = updated = 0
        for idx, r in enumerate(rows, start=1):
            is_new = bool(r.get('_isNew'))
            db_row = None
            if not is_new:
                orig_dt = _to_date(r.get('_orig_bsn_dt') or r.get('bsn_dt'))
                orig_no = int(r.get('eps_no') or 0)
                cur.execute("""
                    SELECT eps_id, epse_dps_yn, pos_id, ISNULL(epse_sys_st, 'N')
                      FROM expense_entry WITH(UPDLOCK)
                     WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?
                """, (h_id, s_id, shop_id, orig_dt, orig_no))
                found = cur.fetchone()
                if not found:
                    raise ValueError(f"{idx}번째 행: 내역이 없습니다. 다시 조회하세요.")
                if (found[2] or '').strip() not in WEB_POS_IDS or found[3] != 'N':
                    raise ValueError(f"{idx}번째 행: POS에서 등록했거나 자동 생성된 내역은 수정할 수 없습니다.")
                db_row = {"eps_id": (found[0] or '').strip(), "epse_dps_yn": found[1]}

            try:
                v = _normalize(r, eps_map, db_row)
            except ValueError as e:
                raise ValueError(f"{idx}번째 행: {e}") from e

            if is_new:
                eps_no = _alloc_eps_no(cur, h_id, s_id, shop_id, v['bsn_dt'], no_cache)
                _insert(cur, h_id, s_id, b_id, shop_id, eps_no, v, pos_id, username)
                inserted += 1
            elif v['bsn_dt'] != orig_dt:
                # [CCSFG 2026-11-09] 일자를 바꾸면 새 번호로 다시 넣는다 → 첨부파일 번호(IFF_NO)를 새 줄로 옮긴다
                cur.execute("""
                    SELECT iff_no FROM expense_entry WITH(NOLOCK)
                     WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?
                """, (h_id, s_id, shop_id, orig_dt, orig_no))
                old = cur.fetchone()
                old_iff = old[0] if old else None
                cur.execute("""
                    DELETE FROM expense_entry
                     WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?
                """, (h_id, s_id, shop_id, orig_dt, orig_no))
                eps_no = _alloc_eps_no(cur, h_id, s_id, shop_id, v['bsn_dt'], no_cache)
                _insert(cur, h_id, s_id, b_id, shop_id, eps_no, v, pos_id, username)
                if old_iff:
                    cur.execute("""
                        UPDATE expense_entry SET iff_no = ?
                         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?
                    """, (old_iff, h_id, s_id, shop_id, v['bsn_dt'], eps_no))
                updated += 1
            else:
                cur.execute("""
                    UPDATE expense_entry
                       SET eps_id = ?, epse_dps_yn = ?, epse_st = ?, epse_crg_st = ?,
                           epse_amt = ?, epse_tax_amt = ?, epse_real_amt = ?,
                           epse_trd_nm = ?, epse_trd_biz_no = ?, epse_biz_st = ?,
                           memo = ?, mod_usrid = ?, mod_dt = GETDATE()
                     WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?
                """, (v['eps_id'], v['dps_yn'], v['st'], v['crg'],
                      v['amt'], v['tax'], v['real'],
                      v['trd_nm'] or None, v['trd_biz_no'] or None, v['biz'],
                      v['memo'], username,
                      h_id, s_id, shop_id, orig_dt, orig_no))
                updated += 1

        conn.commit()
        return {"inserted": inserted, "updated": updated}
    except Exception:
        conn.rollback()
        raise


# ────────────────── 삭제 ──────────────────

def delete_entries(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, keys: list):
    """webCC 가 만든 내역만 삭제. POS·자동 생성 내역이 섞여 있으면 전체 거부."""
    if not shop_id or shop_id == 'ALL':
        raise ValueError("매장을 선택하세요.")
    if not keys:
        raise ValueError("삭제할 내역이 없습니다.")
    cur = conn.cursor()
    try:
        deleted = 0
        for k in keys:
            bsn_dt = _to_date(k.get('bsn_dt'))
            eps_no = int(k.get('eps_no') or 0)
            cur.execute("""
                DELETE FROM expense_entry
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?
                   AND pos_id IN ('WEBCC', 'MOBILE')
                   AND ISNULL(epse_sys_st, 'N') = 'N'
            """, (h_id, s_id, shop_id, bsn_dt, eps_no))
            if cur.rowcount != 1:
                raise ValueError("POS에서 등록했거나 이미 삭제된 내역이 있어 삭제하지 못했습니다. 다시 조회하세요.")
            deleted += 1
        conn.commit()
        return {"deleted": deleted}
    except Exception:
        conn.rollback()
        raise
