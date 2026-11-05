/**
 * excelMask.js – 엑셀 내보내기 전 고객 개인정보 가리기  [CCSFG 2026-10-23 공통]
 *
 * 고객관리 화면의 [엑셀 전환]은 원본 보기 중이어도 이름·전화·메일·주소·메모 등을 '*' 로 가려서 내보낸다(사용자 지시 2026-10-23).
 * 가리기 규칙은 서버 mask_utils 한 곳 → 화면이 가진 행을 /api/mask/export-rows 로 보내 가린 행을 받는다(규칙 복사 금지, CLAUDE.md §4).
 * 실패하면 원본이 파일로 나가지 않도록 예외를 던진다(호출한 쪽은 내보내기를 멈추고 안내).
 *
 * excelMask 값: true (고객 기본 칸) | { extra: { 칸 이름: 'name'|'tel'|'email'|'addr'|'postcode'|'text' } }
 * 사용: DataGrid.jsx · pbdw/PbReport.jsx(PbGrid·PbReport) 의 excelMask prop — 고객관리 화면들이 켠다
 */
import { apiFetchRaw } from './fetchUtils';

export const maskRowsForExport = async (rows, excelMask) => {
  if (!excelMask || !rows?.length) return rows;
  const extra = typeof excelMask === 'object' ? (excelMask.extra || {}) : {};
  const d = await apiFetchRaw('/api/mask/export-rows', null, {
    method: 'POST',
    body: JSON.stringify({ rows, extra }),
  });
  if (!d || !Array.isArray(d.rows) || d.rows.length !== rows.length) throw new Error('개인정보 가리기에 실패해 엑셀로 내보내지 않았습니다.');
  return d.rows;
};
