"""[CCSFG] PB DataWindow 원본(.srd) → backend/pbdw/srd/ 복사 + 운영용 묶음(srd_bundle.py) 생성 도구
사용: python docs/tools/sync_pb_srd.py d_form_sh_new d_form_bjg ...   (하위 양식·dddw 는 자동 포함)
      python docs/tools/sync_pb_srd.py --all       (docs/tools/pb_srd_list.txt 에 적힌 이름 전체 다시 복사)
      python docs/tools/sync_pb_srd.py --bundle    (복사 없이 묶음만 다시 만들기)
원본: C:\\CUBE\\CUBE-C-SFG\\export\\<pbl>\\<이름>.srd (UTF-16 LE) → UTF-8 로 저장. 원본 수정 후 다시 실행한다.
복사가 끝나면 backend/pbdw/srd_bundle.py 를 자동으로 다시 만든다 — 운영 서버에는 .srd(PB 원본)를 두지 않고 이 .py 만 배포된다
(2026-10-16 사용자 지시 '운영 서버에 PB 원본 파일만 없으면 된다'). 목록 파일도 srd 폴더 밖(docs/tools)에 둬 운영에 srd 폴더가 생기지 않게 한다."""
import glob
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = r"C:\CUBE\CUBE-C-SFG\export"
DST = os.path.join(HERE, "..", "..", "backend", "pbdw", "srd")
LIST = os.path.join(HERE, "pb_srd_list.txt")

_index = {}


def _load_index():
    for p in glob.glob(os.path.join(SRC, "*", "*.srd")):
        _index[os.path.basename(p).lower()[:-4]] = p


def copy(name, done):
    key = name.lower()
    if key in done:
        return
    done.add(key)
    p = _index.get(key)
    if not p:
        print("  없음:", name)
        return
    t = open(p, "rb").read().decode("utf-16-le").lstrip("\ufeff")
    with open(os.path.join(DST, os.path.basename(p)[:-4] + ".srd"), "w", encoding="utf-8", newline="\n") as f:
        f.write(t)
    print("  복사:", os.path.basename(os.path.dirname(p)), os.path.basename(p))
    for sub in set(re.findall(r'dataobject="(\w+)"', t)) | set(re.findall(r'dddw\.name=(\w+)', t)):
        copy(sub, done)


def bundle():
    sys.path.insert(0, os.path.join(HERE, "..", "..", "backend"))
    from pbdw.srd_parser import build_bundle, BUNDLE_PATH
    n = build_bundle()
    print(f"  묶음: {n}개 양식 → {BUNDLE_PATH}")   # relpath 는 다른 드라이브(C:)에서 실행하면 오류 → 전체 경로로


if __name__ == "__main__":
    os.makedirs(DST, exist_ok=True)
    names = sys.argv[1:]
    if names == ["--bundle"]:
        bundle()
        sys.exit(0)
    _load_index()
    if names == ["--all"]:
        names = [l.strip() for l in open(LIST, encoding="utf-8") if l.strip() and not l.startswith("#")]
    done = set()
    for n in names:
        copy(n, done)
    keep = sorted(set(l.strip() for l in (open(LIST, encoding="utf-8") if os.path.exists(LIST) else []) if l.strip() and not l.startswith("#")) | set(sys.argv[1:]) - {"--all"})
    with open(LIST, "w", encoding="utf-8", newline="\n") as f:
        f.write("# sync_pb_srd.py 가 복사할 최상위 DataWindow 이름 (하위 양식·dddw 는 자동)\n")
        f.write("\n".join(keep) + "\n")
    bundle()
