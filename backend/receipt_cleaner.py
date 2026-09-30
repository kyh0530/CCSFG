# ⚠ CubeStation backend/receipt_cleaner.py 복사본 — 수정은 CubeStation 원본에서 하고 이 파일로 다시 복사한다.
#    webCC 배달영수증 템플릿 [테스트] 탭 전용. 매장 파싱 결과와 같아야 하므로 이 파일만 따로 고치지 않는다.
"""
ESC/POS 영수증 제어코드 클리너
- 시리얼 포트로 수신한 영수증 원문에서 ESC/POS 제어코드를 제거
- 한글(UTF-8 멀티바이트)을 훼손하지 않도록 문자 단위로 처리
- 가독 가능한 텍스트만 추출
"""
import re


def clean_escpos(raw: str) -> str:
    """ESC/POS 제어코드 제거 → 순수 텍스트 추출

    규칙:
    - ESC(0x1B) + 명령바이트: 파라미터 바이트 수는 명령별로 다름
    - GS(0x1D) + 명령바이트: 동일
    - 파라미터 바이트는 항상 ASCII 범위 (ord < 0x80)
    - 한글 등 멀티바이트 문자(ord >= 0x80)는 파라미터가 아님
    - \n, \r은 유지, 그 외 제어문자(0x00~0x1F)는 제거
    """
    if not raw:
        return ""

    result = []
    i = 0
    length = len(raw)

    while i < length:
        ch = raw[i]
        code = ord(ch)

        # ── ESC (0x1B) 시퀀스 ──
        if code == 0x1B:
            i += 1  # ESC 스킵
            if i >= length:
                break
            cmd = raw[i]
            cmd_code = ord(cmd)
            i += 1  # 명령바이트 스킵

            # ESC @ (초기화) — 파라미터 없음
            if cmd_code == 0x40:  # '@'
                continue

            # ESC ! n (인쇄 모드 선택) — 파라미터 1바이트
            # ESC a n (정렬) — 파라미터 1바이트
            # ESC d n (줄 피드) — 파라미터 1바이트
            # ESC E n (강조) — 파라미터 1바이트
            # ESC J n (줄 피드 n도트) — 파라미터 1바이트
            # ESC M n (폰트 선택) — 파라미터 1바이트
            # ESC - n (밑줄) — 파라미터 1바이트
            # ESC { n (상하반전) — 파라미터 1바이트
            # ESC 2 (기본 줄간격) — 파라미터 없음
            # ESC 3 n (줄간격 설정) — 파라미터 1바이트
            if cmd_code == 0x32:  # '2' — 파라미터 없음
                continue

            # 대부분의 ESC 명령: 파라미터 1바이트 (ASCII 범위, 제어코드 제외)
            # 주의: 다음 바이트가 ESC/GS/FS면 파라미터가 아니라 새 시퀀스 시작
            if i < length and ord(raw[i]) < 0x80 and ord(raw[i]) not in (0x1B, 0x1D, 0x1C):
                i += 1  # 파라미터 1바이트 스킵
            continue

        # ── GS (0x1D) 시퀀스 ──
        if code == 0x1D:
            i += 1  # GS 스킵
            if i >= length:
                break
            cmd = raw[i]
            cmd_code = ord(cmd)
            i += 1  # 명령바이트 스킵

            # GS V n (절취) — 파라미터 1바이트
            # GS ! n (문자 크기) — 파라미터 1바이트
            # GS B n (흑백반전) — 파라미터 1바이트
            if i < length and ord(raw[i]) < 0x80 and ord(raw[i]) not in (0x1B, 0x1D, 0x1C):
                i += 1  # 파라미터 1바이트 스킵
            continue

        # ── FS (0x1C) 시퀀스 (한글 관련) ──
        if code == 0x1C:
            i += 1  # FS 스킵
            if i >= length:
                break
            i += 1  # 명령바이트 스킵
            # 파라미터가 있으면 1바이트 스킵
            if i < length and ord(raw[i]) < 0x80 and ord(raw[i]) not in (0x1B, 0x1D, 0x1C):
                i += 1
            continue

        # ── 제어문자 제거 (0x00~0x1F, 단 \n \r \t 유지) ──
        if code < 0x20 and ch not in '\n\r\t':
            i += 1
            continue

        # ── DEL (0x7F) 제거 ──
        if code == 0x7F:
            i += 1
            continue

        # ── 일반 문자 (한글, 영문, 숫자, 특수문자) → 유지 ──
        result.append(ch)
        i += 1

    return ''.join(result)


def clean_and_normalize(raw: str) -> str:
    """ESC/POS 제거 + 정규화 (연속 빈줄 제거, 후행 공백 제거)"""
    text = clean_escpos(raw)

    # 각 줄의 후행 공백 제거
    lines = [line.rstrip() for line in text.split('\n')]

    # 후행 빈줄 제거
    while lines and not lines[-1].strip():
        lines.pop()

    return '\n'.join(lines)
