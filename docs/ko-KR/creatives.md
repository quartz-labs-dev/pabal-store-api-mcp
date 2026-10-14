# 크리에이티브 자산

App Store 상품 페이지 헤더와 검색 결과 크리에이티브용 도구입니다. App Store
Connect의 **App Asset Library** API(API 4.5)를 사용합니다. appstore-connect-sdk에
아직 이 API가 없어, 번들된 OpenAPI 명세로 만든 타입을 써서 직접 호출합니다.

## creatives-push

파일을 앱의 자산 라이브러리에 한 번 올린 뒤 둘 중 하나를 합니다.

- **version**: 편집 가능한 App Store 버전(`PREPARE_FOR_SUBMISSION`)의 지정 언어에 배치합니다.
  그 버전과 함께 심사·공개됩니다.
- **standalone**: 앱 버전 없이 소재만 단독으로 심사에 제출합니다. Apple은 앱의 최신
  버전 기준으로 심사합니다. 승인 후 `creatives-place`로 라이브 버전에 적용합니다.

`target: "auto"`(기본값)는 편집 가능한 버전이 있으면 `version`, 없으면 `standalone`입니다.
제출은 실제로 App 심사에 보내므로 항상 `dryRun`으로 먼저 확인합니다.

### 파라미터

| 파라미터                        | 타입                   | 필수   | 기본값                   | 설명                                        |
| ------------------------------- | ---------------------- | ------ | ------------------------ | ------------------------------------------- |
| `app`                           | `string`               | 조건   | -                        | 등록된 앱 slug                              |
| `bundleId`                      | `string`               | 조건   | -                        | App Store 번들 ID                           |
| `assets`                        | `array`                | 예     | -                        | 올릴 파일 목록                              |
| `assets[].path`                 | `string`               | 예     | -                        | `.mp4/.mov/.m4v` 또는 `.png/.jpg` 절대 경로 |
| `assets[].placement`            | `"header" \| "search"` | 예     | -                        | 상품 페이지 헤더 또는 검색 결과             |
| `assets[].locales`              | `string[]`             | 예     | -                        | 배치할 버전 언어                            |
| `assets[].previewFrameTimeCode` | `string`               | 아니오 | -                        | 영상 포스터 프레임, `HH:MM:SS:FF`           |
| `assets[].referenceName`        | `string`               | 아니오 | -                        | 자산 라이브러리에 보이는 이름               |
| `versionId`                     | `string`               | 아니오 | `PREPARE_FOR_SUBMISSION` | 배치할 App Store 버전                       |
| `processingTimeoutMs`           | `number`               | 아니오 | `900000`                 | Apple 처리 완료 대기 시간                   |
| `dryRun`                        | `boolean`              | 아니오 | `false`                  | 버전·규격·현재 배치만 확인                  |

### 동작

- 규격, 배치 그룹, 개수 제한은 매번 `GET /v1/appAssetLibraryRefData`에서 읽습니다.
  드라이런 결과에 함께 표시됩니다.
- 언어마다 칸 하나에 자산 하나입니다. 배치는 수정할 수 없어서, 교체할 때는 기존
  배치를 지우고 새로 만듭니다. 기존 자산은 라이브러리에 남습니다.
- 단독 제출은 항상 새 심사 제출을 만듭니다. 기존 초안 제출에는 다른 항목이 들어 있을 수
  있어, 그걸 제출하면 함께 심사에 올라가기 때문입니다.
- 버전에 없는 언어는 만들지 않고 거부합니다.
- 배치는 App Store 버전과 함께 심사됩니다. 버전을 제출해 승인되기 전에는 공개되지 않습니다.

## creatives-place

자산 라이브러리에 이미 있는 소재를 버전의 언어마다 배치합니다. 기존 헤더·검색 결과 소재는 교체됩니다.

| 파라미터             | 타입                   | 필수   | 기본값                        | 설명                              |
| -------------------- | ---------------------- | ------ | ----------------------------- | --------------------------------- |
| `app`                | `string`               | 조건   | -                             | 등록된 앱 slug                    |
| `bundleId`           | `string`               | 조건   | -                             | App Store 번들 ID                 |
| `assets[].assetId`   | `string`               | 예     | -                             | `creatives-push`가 출력한 자산 ID |
| `assets[].placement` | `"header" \| "search"` | 예     | -                             | 채울 자리                         |
| `assets[].locales`   | `string[]`             | 예     | -                             | 버전 언어                         |
| `versionId`          | `string`               | 아니오 | 편집 가능 버전, 없으면 라이브 | 배치할 버전                       |
| `dryRun`             | `boolean`              | 아니오 | `false`                       | 각 자리에서 무엇이 교체될지 표시  |

- 라이브 버전에는 `APPROVED` 소재만 받습니다. Apple 도움말에 따르면 승인된 크리에이티브는 새
  버전 없이 라이브 버전에 바로 적용됩니다. API에서 그 "Publish"에 해당하는 동작은 라이브
  버전 언어에 배치하는 것이므로, 첫 실행 후 상품 페이지에서 반영됐는지 확인합니다.
