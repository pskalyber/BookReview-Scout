# BookReview Scouter

교보문고, YES24, 알라딘의 도서 페이지에 다른 서점의 평점과 리뷰 수를 배지로 보여주는 크롬 확장 (Manifest V3). 빌드 과정과 외부 라이브러리 없음.

- `content.js`: 서점별 설정(`SITE_CONFIG`), ISBN 추출, 검색 결과 파싱, 배지 삽입
- `background.js`: 다른 서점 페이지를 대신 요청
- `style.css`, `manifest.json`

## 배지 위치

| 페이지 | 위치 | 표시 서점 |
|---|---|---|
| 교보문고 상세 | `#klover-review-info` 아래 | 다른 2곳 |
| YES24 상세 | 평점 영역 아래 | 다른 2곳 |
| 알라딘 새 상품 | 평점 영역 안 | 다른 2곳 |
| 알라딘 중고 상품 (제목이 `[중고]`) | 장바구니 담기 버튼 위 | 3곳 |
| 알라딘 중고 목록 (`wuseditemall.aspx`) | `[전체 중고]` 탭 위, 너비는 탭(`.Ere_usedsell_list2`)과 동일 | 3곳 |

## 서점별 주의점

- YES24: 쿠키 없는 검색 요청은 메인 페이지로 리다이렉트된다. YES24에만 `credentials: "include"`를 쓰고, 리다이렉트되면 한 번 더 요청한다.
- 알라딘: 품절 도서 등은 검색에 안 나올 수 있어 상품 페이지(`?ItemId=` 또는 `?ISBN=`)를 추가 조회한다. 중고 페이지 메타 태그에는 ISBN이 없어 제목 옆 검색 링크에서 가져온다.
- 교보문고: 상세 페이지는 curl에 빈 응답을 주므로 실제 브라우저로 확인해야 한다.
- 요청이나 파싱에 실패하면 "확인 실패" 배지를 보여준다. `parseSearchPage`는 실패 시 `null`을 돌려준다. 검색 결과 없음과 리뷰 0건은 모두 "0개"다.
- 교보문고: 검색 결과가 없어도 추천 상품이 `.prod_item`으로 남으므로 안내 문구를 먼저 확인한다.
- YES24와 알라딘은 전체 검색(`domain=ALL`, `SearchTarget=All`)을 쓴다. 도서 검색에는 외국도서, eBook, 오디오북이 나오지 않는다.
- YES24의 `.info_rating.notRating`은 리뷰 0건이다. 알라딘 외국도서 결과에는 `.cover_area`가 없어 링크를 `a.bo3`에서 가져온다.

## 테스트

자동 테스트 없음. 확장을 로드해 위 표의 페이지를 직접 확인한다. Playwright로 확인할 때는 Chrome 안정 버전이 아닌 번들 Chromium에 `--load-extension`을 쓰고, 이전 서비스 워커가 남지 않도록 새 프로필을 사용한다.

## 배포

1. `manifest.json`의 `version`을 올린다.
2. 권한이나 데이터 처리가 바뀌면 `PRIVACY.md`(영문, 국문)와 스토어의 권한 요청 이유를 함께 고친다.
3. `manifest.json`, `background.js`, `content.js`, `style.css`, `icons/`만 zip으로 묶어 `dist/`(git 제외)에 둔다.
4. Chrome 웹 스토어 개발자 대시보드에 업로드한다 (수동).

스토어 입력용 문구는 `store/STORE_LISTING.md`에 있다. `dist/`는 git에 없으므로 다른 PC에서는 zip을 다시 만든다.

```
git archive -o dist/BookReview-Scouter-<버전>.zip HEAD manifest.json background.js content.js style.css icons/icon128.png
```

(`dist/` 폴더가 없으면 먼저 만든다.)

## 현재 상태 (2026-12-31)

- v2.0.1 코드는 `main`에 푸시됨.
- 스토어 업로드는 아직 확인되지 않음 (사용자가 대시보드에서 직접 진행). 올릴 파일은 2.0.1 zip.
- 스토어 이미지는 기존 것을 그대로 사용하기로 함.
- 남은 과제: 스크린샷 갱신(교보문고 개편, 중고 페이지), "검색 결과 없음"과 "리뷰 0건" 구분(#5는 닫혀 있지만 미구현), 로그인한 실제 Chrome에서 확인.
