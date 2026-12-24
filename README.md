# 아이나미소 쇼핑몰 앞면

meesomall.co.kr 한 지붕 아래 우리 앞면. 계산대·장부는 카페24.
상품 진열은 lib/products.ts 설정 파일 하나로 돌리고, 카페24 등록 뒤
cafe24ProductNo를 채우면 바로구매 링크(shop.meesomall.co.kr/surl/O/{상품번호}, 카페24 계산대)가 살아난다.

## 카페24 연결 진단

`/api/cafe24/connect`는 최소 권한(1단계: 상품 읽기만)부터 승인한다.
성공하면 `?step=2`부터 6까지 한 단계씩 넓혀 어느 권한에서
`invalid_scope`가 나는지 가른다. 요청 내용과 단계 목록은
`/api/cafe24/connect?diag=1`, 상태는 `/api/cafe24/status`에서 본다
(시크릿은 표시하지 않는다).
