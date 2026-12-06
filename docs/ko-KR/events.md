# 인앱 이벤트와 피처링 신청

App Store 인앱 이벤트와 피처링 신청(nominations)용 도구입니다. 번들된 OpenAPI
명세로 만든 타입을 써서 App Store Connect API를 직접 호출합니다.

두 push 도구 모두 `submit: true`가 없으면 **초안**으로만 저장합니다. `dryRun`으로
먼저 확인하고, App Store Connect에서 초안을 본 뒤 `submit: true`로 다시 실행합니다.

이벤트와 신청을 상품 데이터로 관리한다면 pabal-resource-mcp의 `public-to-events`,
`public-to-nominations`가 검사한 뒤 이 입력을 그대로 만들어 줍니다.

## events-pull

| 파라미터        | 타입      | 필수   | 기본값  | 설명                           |
| --------------- | --------- | ------ | ------- | ------------------------------ |
| `app`           | `string`  | 조건   | -       | 등록된 앱 slug                 |
| `bundleId`      | `string`  | 조건   | -       | App Store 번들 ID              |
| `includeClosed` | `boolean` | 아니오 | `false` | 종료·보관된 이벤트도 함께 조회 |

## events-push

이벤트 하나를 만들거나 수정합니다. `eventId`가 없으면 같은 `referenceName`의
진행 중 이벤트를 수정하고, 없으면 새로 만듭니다.

| 파라미터                               | 타입       | 필수   | 기본값  | 설명                                               |
| -------------------------------------- | ---------- | ------ | ------- | -------------------------------------------------- |
| `app` / `bundleId`                     | `string`   | 조건   | -       | 대상 앱                                            |
| `eventId`                              | `string`   | 아니오 | -       | 수정할 이벤트                                      |
| `referenceName`                        | `string`   | 예     | -       | 내부 이름                                          |
| `badge` / `purpose` / `priority`       | `enum`     | 아니오 | -       | 배지, 목적, 우선순위                               |
| `deepLink`                             | `string`   | 아니오 | -       | 이벤트가 여는 링크                                 |
| `purchaseRequirement`                  | `string`   | 아니오 | -       | 예: `NO_COST_ASSOCIATED`                           |
| `primaryLocale`                        | `string`   | 아니오 | -       | 예: `en-US`                                        |
| `schedules[]`                          | `array`    | 아니오 | -       | `publishStart`, `eventStart`, `eventEnd`(ISO 8601) |
| `schedules[].territories`              | `string[]` | 아니오 | 전체    | `USA`, `KOR` 같은 지역 ID                          |
| `localizations[].locale`               | `string`   | 예     | -       | 언어                                               |
| `localizations[].name`                 | `string`   | 아니오 | -       | 최대 30자                                          |
| `localizations[].shortDescription`     | `string`   | 아니오 | -       | 최대 50자                                          |
| `localizations[].longDescription`      | `string`   | 아니오 | -       | 최대 120자                                         |
| `localizations[].cardMedia`            | `string`   | 아니오 | -       | 이벤트 카드 이미지·영상 절대 경로                  |
| `localizations[].detailsMedia`         | `string`   | 아니오 | -       | 상세 페이지 이미지·영상 절대 경로                  |
| `localizations[].previewFrameTimeCode` | `string`   | 아니오 | -       | 영상 포스터 프레임, `HH:MM:SS:FF`                  |
| `submit`                               | `boolean`  | 아니오 | `false` | 저장 후 심사 제출                                  |
| `dryRun`                               | `boolean`  | 아니오 | `false` | 무엇이 바뀔지만 표시                               |

미디어 슬롯에 새 파일을 주면 그 슬롯의 기존 이미지·영상을 지우고 올립니다. 심사
제출은 이 이벤트만 담은 새 제출로 만들고, 업로드가 하나라도 실패하면 제출하지 않습니다.

## 피처링 신청

### nominations-pull

| 파라미터           | 타입      | 필수   | 기본값  | 설명               |
| ------------------ | --------- | ------ | ------- | ------------------ |
| `app` / `bundleId` | `string`  | 조건   | -       | 대상 앱            |
| `includeArchived`  | `boolean` | 아니오 | `false` | 보관된 신청도 조회 |

### nominations-push

`nominationId`가 없으면 같은 `name`의 초안을 수정하고, 없으면 이 앱으로 새로 만듭니다.

| 파라미터                    | 타입       | 필수   | 기본값  | 설명                                            |
| --------------------------- | ---------- | ------ | ------- | ----------------------------------------------- |
| `app` / `bundleId`          | `string`   | 조건   | -       | 대상 앱                                         |
| `nominationId`              | `string`   | 아니오 | -       | 수정할 신청                                     |
| `name`                      | `string`   | 예     | -       | 신청 이름                                       |
| `type`                      | `enum`     | 예     | -       | `APP_LAUNCH`, `APP_ENHANCEMENTS`, `NEW_CONTENT` |
| `description`               | `string`   | 예     | -       | 무엇이 새로운지                                 |
| `publishStartDate`          | `string`   | 예     | -       | ISO 8601                                        |
| `publishEndDate`            | `string`   | 아니오 | -       | ISO 8601                                        |
| `deviceFamilies`            | `enum[]`   | 아니오 | -       | `IPHONE`, `IPAD`, `MAC`…                        |
| `locales`                   | `string[]` | 아니오 | -       | 지원 언어                                       |
| `supplementalMaterialsUris` | `string[]` | 아니오 | -       | 보도자료·영상·스크린샷 링크                     |
| `inAppEventIds`             | `string[]` | 아니오 | -       | 연결할 이벤트(`hasInAppEvents`도 켜짐)          |
| `territories`               | `string[]` | 아니오 | -       | 지원 지역 ID                                    |
| `notes`                     | `string`   | 아니오 | -       | 에디토리얼 팀에 남길 메모                       |
| `submit`                    | `boolean`  | 아니오 | `false` | Apple 에디토리얼 팀에 제출                      |
| `dryRun`                    | `boolean`  | 아니오 | `false` | 생성인지 수정인지만 표시                        |
