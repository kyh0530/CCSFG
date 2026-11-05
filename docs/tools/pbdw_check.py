"""[CCSFG DB 부하 점검 — PB DataWindow SQL 일괄 (CLAUDE.md §22)]
사용: backend\\venv\\Scripts\\python -X utf8 docs/tools/pbdw_check.py [dw이름 ...]   (없으면 backend/pbdw/srd 전체)
데이터를 읽지 않는다:
  ① SET FMTONLY ON  → 문법·컬럼 수(결과 컬럼 수 = SRD table 컬럼 수 인지) 확인
  ② SET SHOWPLAN_XML ON → 테이블별 Seek/Scan 출력 (매개변수는 검사용 고정값을 SQL 에 직접 넣음)"""
import os
import re
import sys

sys.path.insert(0, r"E:/PROJECTS/CCSFG/backend")
os.chdir(r"E:/PROJECTS/CCSFG/backend")
from dotenv import load_dotenv  # noqa: E402

load_dotenv(".env")
import common_db  # noqa: E402
from pbdw import pbdw_db, srd_parser  # noqa: E402

SAMPLE = {"h_id": "SFGTEST", "s_id": "S01", "b_id": "", "shop_id": "0001", "fm_dt": "2026-10-01",
          "to_dt": "2026-10-14", "epse_dps_yn": "", "live_yn": "Y", "sode_id": "202610", "trd_id": "",
          "memo": "", "trd_crg_dt": "", "bt_no": "2026", "bt_st": "RES", "bt_mm": "10", "arg_bt_no": "2026"}


def lit(v, typ):
    if v is None:
        return "NULL"
    if typ.startswith("date"):
        return f"CONVERT(datetime, '{v}', 120)"
    return "'" + str(v).replace("'", "''") + "'"


def main(names):
    conn = common_db.get_conn(os.getenv("WEBCC_CENTER_DB_CONN_STR_CC1"))
    cur = conn.cursor()
    for dw in names:
        spec = srd_parser.load_spec(dw)
        sql = pbdw_db.OVERRIDE_SQL.get(dw.lower()) or spec["retrieve"]
        if not sql:
            print(f"{dw:34} (external)")
            continue
        types = {a["name"]: a["type"] for a in spec["args"]}
        q, order = pbdw_db.prepare(sql, list(types))
        params = [pbdw_db._conv_arg(SAMPLE.get(n), types[n]) for n in order]
        msg = ""
        try:
            cur.execute("SET FMTONLY ON")
            cur.execute(q, params)
            n = len(cur.description or [])
            msg = "cols OK" if n == len(spec["columns"]) else f"⚠ cols {n} != srd {len(spec['columns'])}"
        except Exception as e:  # noqa: BLE001
            msg = "⚠ FMTONLY ERR " + str(e)[:160]
        finally:
            try:
                cur.execute("SET FMTONLY OFF")
            except Exception:  # noqa: BLE001
                pass
        it = iter(order)
        q_lit = re.sub(r"\?", lambda _: lit(SAMPLE.get(next(it)), types.get(order[0], "string")), q)
        it2 = iter(order)
        q_lit = re.sub(r"\?", lambda _: (lambda nm: lit(SAMPLE.get(nm), types[nm]))(next(it2)), q)
        scans = []
        try:
            cur.execute("SET SHOWPLAN_XML ON")
            cur.execute(q_lit)
            xml = cur.fetchone()[0]
            for op, tbl in re.findall(r'<RelOp[^>]*PhysicalOp="((?:Clustered |)Index (?:Seek|Scan)|Table Scan)"[^>]*>.*?<Object [^>]*Table="\[([^\]]+)\]"', xml, re.S):
                if "Scan" in op:
                    scans.append(f"{tbl}({op.replace('Clustered Index ', 'CI ').replace('Index ', 'IX ')})")
        except Exception as e:  # noqa: BLE001
            scans.append("PLAN ERR " + str(e)[:120])
        finally:
            try:
                cur.execute("SET SHOWPLAN_XML OFF")
            except Exception:  # noqa: BLE001
                pass
        print(f"{dw:34} {msg:28} {'⚠ SCAN ' + ', '.join(sorted(set(scans))) if scans else 'seek only'}")
    conn.close()


if __name__ == "__main__":
    names = sys.argv[1:] or sorted(fn[:-4] for fn in os.listdir(srd_parser.SRD_DIR) if fn.endswith(".srd"))
    main(names)
