"""라벨 인쇄 기능 패키지.

구성:
    - label_print_router: 상품 조회 라우터 (/api/label-print/products/*)
    - templates_router  : 템플릿 조회 라우터 (/api/label-print/templates/*)
    - barcode_rule_router: 바코드 자동생성 규칙 (/api/barcode-rule/*, ID_ENV IDE_NO=1)
    - scale_env_router  : 저울 바코드 설정 (/api/scale-env/*, ID_ENV IDE_ST='G')
"""

from label_print.label_print_router import router as label_print_router  # 상품 조회
from label_print.templates_router import router as label_print_templates_router  # 템플릿 조회
from label_print.barcode_rule_router import router as barcode_rule_router  # 바코드 자동생성 규칙
from label_print.scale_env_router import router as scale_env_router  # 저울 바코드 설정 (ID_ENV IDE_ST='G')

routers = [label_print_router, label_print_templates_router, barcode_rule_router, scale_env_router]
