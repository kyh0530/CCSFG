/**
 * 매장 프린터 가져오기 (ShopPrinterImportDialog.jsx)
 *
 * 프린터상품 등록(PrinterGdCret) 화면에서 띄운다.
 * 프린터상품은 마스터 수신으로 매장에 내려가 **프린터 코드로** 매장 프린터에 붙는다.
 * 그래서 본사 프린터 코드가 매장 실제 프린터 코드와 같아야 주방 주문서가 맞게 나간다.
 * 매장이 인증 DB 로 올려 둔 프린터 목록을 본사 프린터로 그대로 옮겨 적어 그 기준을 맞춘다.
 *
 * 본사 프린터는 매장으로 내려가지 않는다(마스터 수신 대상이 아님).
 * 즉 여기서 가져오는 것은 읽기 방향뿐이고 매장 프린터 설정을 바꾸지 않는다.
 *
 * 팝업의 틀(매장 찾기·선택·확인)은 POS 가져오기와 공용: ShopSnapshotImportDialog
 */
import ShopSnapshotImportDialog, { STATE_COL } from './ShopSnapshotImportDialog';

const YN_LABEL = { Y: '사용', N: '사용안함' };

const PRINTER_SPEC = {
  title: '매장 프린터 가져오기',
  notice: (
    <>
      매장 기기가 올려 둔 프린터 목록을 본사 프린터로 옮겨 적습니다.
      프린터상품은 <b>프린터 코드</b>로 매장 프린터에 연결되므로, 매장과 코드가 같아야 주문서가 제대로 나갑니다.<br />
      본사 프린터는 매장으로 내려가지 않습니다. <b>매장 프린터 설정은 이 작업으로 바뀌지 않습니다.</b><br />
      프린터상품 등록의 프린터 목록에는 <b>주문서 출력이 '사용'</b>이고 사용 중인 프린터만 나타납니다.
    </>
  ),
  unit: '대',
  idKey: 'pprt_id',
  nameKey: 'pprt_nm',
  idsField: 'pprt_ids',
  previewUrl: '/api/printer-gd-cret/shop-printer-preview',
  importUrl: '/api/printer-gd-cret/shop-printer-import',
  menuId: 'm_pos_printer_gd_cret',
  gridId: 'dw_shop_printer_import',
  excelName: '매장프린터목록',
  columns: [
    { key: 'pprt_id', label: '프린터 코드', width: 85 },
    { key: 'pprt_nm', label: '매장 프린터 이름', width: 140 },
    { key: 'pos_id', label: '연결 POS', width: 75, align: 'center' },
    { key: 'odr_nm', label: '주문서 출력', width: 80, align: 'center',
      cellStyle: row => (row.pprt_odr_yn === 'Y' ? { color: '#047857', fontWeight: 600 } : { color: '#9ca3af' }) },
    STATE_COL,
    { key: 'hq_pprt_nm', label: '본사 현재 이름', width: 140 },
    { key: 'live_nm', label: '사용', width: 65, align: 'center' },
  ],
  // 코드값(Y/N) 대신 화면에 보이는 말로
  mapRow: r => ({
    ...r,
    odr_nm: YN_LABEL[r.pprt_odr_yn] || '사용안함',
    live_nm: YN_LABEL[r.live_yn] || r.live_yn || '',
  }),
  text: {
    pick: '가져올 프린터를 고르세요.',
    empty: '가져올 프린터가 없습니다.',
    sameHint: '프린터는',
    confirmHead: n => `프린터 ${n}대를 본사에 등록합니다.`,
    loadErr: '매장 프린터 조회 오류',
    tail: '매장 프린터 설정은 바뀌지 않습니다.',
    footer: '가져온 뒤 위에서 프린터를 골라 상품을 연결하세요.',
  },
};

const ShopPrinterImportDialog = props => <ShopSnapshotImportDialog spec={PRINTER_SPEC} {...props} />;

export default ShopPrinterImportDialog;
