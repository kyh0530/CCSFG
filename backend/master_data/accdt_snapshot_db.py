"""
본사 매장 ↔ 인증 매장 대응 + 매장이 올린 설정(매장본 스냅샷) 읽기 - 공용

POS 등록 [매장 POS 가져오기] 와 프린터상품 등록 [매장 프린터 가져오기] 가 함께 쓴다.

  POS·프린터는 매장에서 만드는 데이터라 본사 테이블로 자동 등록되지 않는다.
  대신 CubeStation 이 개점·마감에 자기 설정을 인증 DB(SHOP_CFG_SNAPSHOT,
  SRC_ST='SHOP') 로 올리고 있어, 그 값을 본사 테이블로 옮겨 적는다.
  이 작업은 읽기 방향뿐이다 - 매장 설정을 바꾸지 않는다.

  매장 키가 서로 다르다: 본사는 (h_id, s_id, shop_id), 인증 DB 는 인증 아이디다.
  사업자번호로 후보를 찾되, 같은 사업자번호에 분할번호로 여러 매장이 있을 수 있어
  그것만으로는 매장이 갈리지 않는다. 본사 매장 테이블에는 분할번호가 없으므로
  매장이 올린 SHOP 스냅샷 안의 로컬 shop.shop_cc_id(= 본사 매장코드) 로 정확히 맞춘다.
  (CubeStation master_sync 가 본사 조회 때 SHOP_ID 로 쓰는 값이 이것이다)
"""
import re
from decimal import Decimal

import pyodbc

from shop_cfg import cfg_store
from shop_cfg.cfg_accdt_db import accdt_conn


def _convert_value(val):
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def digits(v) -> str:
    return re.sub(r'\D', '', str(v or ''))


def snapshot_shop_key(acc, accdt_id: str) -> dict:
    """매장본 SHOP 스냅샷에서 매장 식별값을 꺼낸다.

    shop_cc_id 가 본사 매장코드다. 매장이 아직 설정을 올리지 않았으면 빈 값이 나온다.
    """
    try:
        snap = cfg_store.load_kind(acc, accdt_id, 'SHOP', 'SHOP')
    except Exception:
        return {}
    if not snap:
        return {}
    rows = (snap.get('payload') or {}).get('shop') or []
    if not rows:
        return {}
    r = rows[0]
    return {
        'shop_cc_id': str(r.get('shop_cc_id') or '').strip(),
        'shop_biz_no': str(r.get('shop_biz_no') or '').strip(),
        'local_shop_id': str(r.get('shop_id') or '').strip(),
    }


def _find_accdt_candidates(acc_cur, h_id: str, s_id: str, biz_digits: str) -> list:
    """인증 DB 에서 사업자번호가 같은 매장 후보 (분할번호 순). 같은 본사/브랜드를 위로 올린다."""
    acc_cur.execute("""
        SELECT SHOP_ACCDT_ID, SHOP_NM, SHOP_ID, ISNULL(SHOP_ID_SPLIT_NO, 0),
               ISNULL(H_ID, ''), ISNULL(S_ID, ''), ISNULL(LIVE_YN, 'N')
          FROM SHOP WITH(NOLOCK)
         WHERE SHOP_ACCDT_ID IS NOT NULL AND SHOP_ACCDT_ID <> ''
           AND REPLACE(REPLACE(REPLACE(ISNULL(SHOP_ID, ''), '-', ''), ' ', ''), '.', '') = ?
         ORDER BY SHOP_ID_SPLIT_NO
    """, (biz_digits,))
    out = []
    for r in acc_cur.fetchall():
        same = (str(r[4]).strip() == h_id and str(r[5]).strip() == s_id)
        out.append({
            'accdt_id': str(r[0]).strip(),
            'shop_nm': r[1],
            'biz_no': r[2],
            'split_no': int(r[3] or 0),
            'same_brand': 'Y' if same else 'N',
            'live_yn': r[6],
        })
    out.sort(key=lambda x: (x['same_brand'] != 'Y', x['split_no']))
    return out


def _find_accdt_one(acc_cur, accdt_id: str) -> list:
    """인증 아이디로 매장 1건 (화면에서 직접 고른 경우)"""
    acc_cur.execute("""
        SELECT SHOP_ACCDT_ID, SHOP_NM, SHOP_ID, ISNULL(SHOP_ID_SPLIT_NO, 0),
               ISNULL(H_ID, ''), ISNULL(S_ID, ''), ISNULL(LIVE_YN, 'N')
          FROM SHOP WITH(NOLOCK)
         WHERE SHOP_ACCDT_ID = ?
    """, (accdt_id,))
    r = acc_cur.fetchone()
    if not r:
        return []
    return [{
        'accdt_id': str(r[0]).strip(), 'shop_nm': r[1], 'biz_no': r[2],
        'split_no': int(r[3] or 0), 'same_brand': 'Y', 'live_yn': r[6],
    }]


def resolve_shop_snapshot(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                          accdt_id: str, kind: str, table: str, noun: str):
    """본사 매장에 대응하는 인증 매장을 찾고, 그 매장이 올린 설정 한 종류의 행을 읽는다.

    accdt_id 를 주면 그 인증 매장으로 고정, 없으면 사업자번호로 찾는다.
    kind / table 은 스냅샷 종류와 그 안의 로컬 테이블명 (예: 'POS_PRINTER' / 'pos_printer').
    noun 은 안내문에 들어갈 이름 (예: '프린터').

    반환 (result, shop_rows)
      result    : 화면에 그대로 내려줄 dict (후보·고른 매장·안내문). 'rows' 는 호출부가 채운다.
      shop_rows : 매장본 table 의 행 목록. 매장을 정하지 못했거나 본문이 없으면 None.
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT shop_nm, ISNULL(shop_biz_no, '')
          FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    row = cur.fetchone()
    if not row:
        raise ValueError("본사에 등록된 매장이 아닙니다.")
    shop_nm = row[0]
    biz_digits = digits(row[1])

    result = {
        'shop_nm': shop_nm, 'biz_no': row[1],
        'candidates': [], 'accdt_id': '', 'rows': [], 'message': '',
    }
    if not accdt_id and not biz_digits:
        result['message'] = (f"[{shop_nm}] 에 사업자번호가 없어 매장을 찾을 수 없습니다. "
                             "매장 등록에서 사업자번호를 먼저 입력하세요.")
        return result, None

    acc = accdt_conn()
    try:
        acc_cur = acc.cursor()
        # 후보 목록은 항상 사업자번호로 만든다. 화면에서 하나를 고른 뒤에도 목록이 남아야
        # 다른 매장으로 다시 바꿀 수 있다.
        cands = _find_accdt_candidates(acc_cur, h_id, s_id, biz_digits) if biz_digits else []
        if accdt_id and not any(c['accdt_id'] == accdt_id for c in cands):
            cands = _find_accdt_one(acc_cur, accdt_id) + cands
        if accdt_id and not cands:
            result['message'] = f"인증 아이디 {accdt_id} 를 찾지 못했습니다."
            return result, None
        if not cands:
            result['message'] = (f"사업자번호 {row[1]} 로 등록된 매장을 찾지 못했습니다. "
                                 "매장이 아직 설정을 올리지 않았거나 사업자번호가 다릅니다.")
            return result, None

        # 후보마다 매장이 올린 매장코드를 확인한다. 사업자번호가 겹쳐도 이걸로 갈린다.
        for c in cands:
            key = snapshot_shop_key(acc, c['accdt_id'])
            c['shop_cc_id'] = key.get('shop_cc_id', '')
            if not c['shop_cc_id']:
                c['match_st'] = 'unknown'      # 매장이 아직 설정을 안 올림
            elif c['shop_cc_id'] == shop_id:
                c['match_st'] = 'match'        # 매장코드까지 일치
            else:
                c['match_st'] = 'other'        # 같은 사업자번호의 다른 매장
        cands.sort(key=lambda x: ({'match': 0, 'unknown': 1, 'other': 2}[x['match_st']],
                                  x['same_brand'] != 'Y', x['split_no']))
        result['candidates'] = cands

        exact = [c for c in cands if c['match_st'] == 'match']
        if accdt_id:
            picked = accdt_id
        elif len(exact) == 1:
            picked = exact[0]['accdt_id']       # 매장코드까지 맞는 곳이 하나면 자동 선택
        elif len(cands) == 1:
            # 후보가 하나뿐 — 고를 목록(2곳 이상일 때만 보임)이 없으니 그대로 고른다.
            # 매장코드가 다르면(other) 아래 안내가 뜨고, 가져오기 확인창이 경고로 한 번 더 묻는다
            # (화면이 force 를 보내야 load_checked_snapshot_rows 를 통과한다).
            picked = cands[0]['accdt_id']
        else:
            picked = ''
        if not picked:
            result['message'] = ("사업자번호가 같은 매장이 여러 곳입니다. "
                                 "분할번호와 매장코드를 보고 가져올 매장을 고르세요.")
            return result, None
        result['accdt_id'] = picked
        cur_cand = next((c for c in cands if c['accdt_id'] == picked), {})
        result['match_st'] = cur_cand.get('match_st', 'unknown')
        result['pick_shop_cc_id'] = cur_cand.get('shop_cc_id', '')
        if result['match_st'] == 'other':
            result['message'] = (f"고른 매장의 매장코드가 [{result['pick_shop_cc_id']}] 라 "
                                 f"지금 보고 있는 매장 [{shop_id}] 과 다릅니다. "
                                 "그래도 가져오려면 한 번 더 확인합니다.")
        elif result['match_st'] == 'unknown':
            result['message'] = ("이 매장이 아직 매장 정보를 올리지 않아 매장코드를 확인할 수 없습니다. "
                                 f"{noun} 목록이 맞는지 직접 확인하고 가져오세요.")

        snap = cfg_store.load_kind(acc, picked, kind, 'SHOP')
        if not snap:
            result['message'] = (f"매장이 올린 {noun} 정보가 아직 없습니다. "
                                 "매장에서 개점 또는 마감을 한 번 거치면 올라옵니다.")
            return result, None
        shop_rows = (snap.get('payload') or {}).get(table) or []
        result['cfg_ver'] = snap.get('CFG_VER')
        result['mod_dt'] = _convert_value(snap.get('MOD_DT') or snap.get('CRET_DT'))
    finally:
        try:
            acc.close()
        except Exception:
            pass

    return result, shop_rows


def load_checked_snapshot_rows(accdt_id: str, shop_id: str, kind: str, table: str,
                               noun: str, force: bool = False) -> list:
    """가져오기 직전에 매장본 행을 다시 읽는다. 값은 화면이 아니라 인증 DB 에서 가져온다.

    사업자번호가 겹칠 수 있어 매장코드를 다시 확인한다 (화면 값 신뢰 안 함).
    force=False 이면 매장코드가 다른 매장을 가져오려 할 때 막는다.
    """
    if not accdt_id:
        raise ValueError("가져올 매장을 고르세요.")

    acc = accdt_conn()
    try:
        cc = snapshot_shop_key(acc, accdt_id).get('shop_cc_id', '')
        if cc and cc != shop_id and not force:
            raise ValueError(
                f"고른 매장의 매장코드가 [{cc}] 로 지금 매장 [{shop_id}] 과 다릅니다. "
                "같은 사업자번호의 다른 매장일 수 있습니다.")
        snap = cfg_store.load_kind(acc, accdt_id, kind, 'SHOP')
    finally:
        try:
            acc.close()
        except Exception:
            pass
    if not snap:
        raise ValueError(f"매장이 올린 {noun} 정보가 없습니다.")
    return (snap.get('payload') or {}).get(table) or []
