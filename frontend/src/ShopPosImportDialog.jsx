/**
 * 매장 POS 설정 가져오기 (ShopPosImportDialog.jsx)
 *
 * POS 등록(PosCret) 화면에서 띄운다.
 * POS 는 매장에서 만드는 데이터라 본사로 자동 등록되지 않는다. 대신 CubeStation 이
 * 개점·마감에 자기 POS 목록을 인증 DB 로 올리고 있어, 그 값을 본사 POS 등록으로 옮겨 적는다.
 *
 * 본사 POS 등록은 매장으로 내려가지 않는다(마스터 업데이트 수신 대상이 아님).
 * 즉 여기서 가져오는 것은 읽기 방향뿐이고 매장 POS 설정을 바꾸지 않는다.
 *
 * 팝업의 틀(매장 찾기·선택·확인)은 프린터 가져오기와 공용: ShopSnapshotImportDialog
 */
import ShopSnapshotImportDialog, { STATE_COL } from './ShopSnapshotImportDialog';
import { posDeviceLabel } from './PosGoodsMinorDialog';

const YN_LABEL = { Y: '사용', N: '사용안함' };   // 프린터 가져오기(ShopPrinterImportDialog)와 같은 표기

const POS_SPEC = {
  title: '매장 POS 설정 가져오기',
  notice: (
    <>
      매장 기기가 올려 둔 POS 목록을 본사 POS 등록으로 옮겨 적습니다.
      POS ID 와 이름, 기기 설정을 매장 그대로 가져오므로 포스별 분류 설정이 매장에서 맞게 동작합니다.<br />
      본사 POS 등록은 매장으로 내려가지 않습니다. <b>매장 POS 설정은 이 작업으로 바뀌지 않습니다.</b><br />
      상태의 <b>변경 N</b> 은 이름과 기기 설정 가운데 본사 값과 다른 칸이 N개라는 뜻입니다.
    </>
  ),
  unit: '대',
  idKey: 'pos_id',
  nameKey: 'pos_nm',
  idsField: 'pos_ids',
  previewUrl: '/api/pos-cret/shop-pos-preview',
  importUrl: '/api/pos-cret/shop-pos-import',
  menuId: 'm_pos_cret',
  gridId: 'dw_shop_pos_import',
  excelName: '매장POS목록',
  columns: [
    { key: 'pos_id', label: 'POS ID', width: 75 },
    { key: 'pos_nm', label: '매장 POS명', width: 150 },
    { key: 'device_nm', label: '기기', width: 70, align: 'center' },
    STATE_COL,
    { key: 'hq_pos_nm', label: '본사 현재 이름', width: 150 },
    { key: 'live_nm', label: '사용', width: 60, align: 'center' },
  ],
  // 상태는 가져오기가 덮어쓰는 칸 전부를 비교한 결과(pos_cret_db.fetch_shop_pos_preview).
  // '변경' 이면 본사 값과 다른 칸 수를 붙여, 이름이 같아도 설정이 다른 것을 알 수 있게 한다.
  mapRow: r => ({
    ...r,
    device_nm: posDeviceLabel(r.pos_run_st),
    live_nm: YN_LABEL[r.live_yn] || r.live_yn || '',
    state_nm: r.state === 'diff' && r.diff_cnt ? `변경 ${r.diff_cnt}` : r.state_nm,
  }),
  extraBody: ({ b_id }) => ({ b_id: b_id && b_id !== 'ALL' ? b_id : '' }),
  text: {
    pick: '가져올 POS 를 고르세요.',
    empty: '가져올 POS 가 없습니다.',
    sameHint: 'POS 는',
    confirmHead: n => `POS ${n}대를 본사에 등록합니다.`,
    loadErr: '매장 POS 조회 오류',
    tail: '매장 POS 설정은 바뀌지 않습니다.',
    footer: '가져온 뒤에는 POS 등록 화면에서 이름과 설정을 고칠 수 있습니다.',
  },
};

const ShopPosImportDialog = props => <ShopSnapshotImportDialog spec={POS_SPEC} {...props} />;

export default ShopPosImportDialog;
