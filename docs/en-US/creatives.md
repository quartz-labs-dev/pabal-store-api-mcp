# Creative Assets

Tools for App Store creative assets: the product page header and the search
results asset. They use the App Store Connect **App Asset Library** API
(API 4.5). appstore-connect-sdk does not generate these endpoints yet, so the
client calls them directly with types generated from the bundled OpenAPI spec.

## creatives-push

Uploads each file to the app's asset library once, then either:

- **version**: places it on the listed locales of the editable App Store
  version (`PREPARE_FOR_SUBMISSION`). It is reviewed and published with that
  version.
- **standalone**: submits the assets for review on their own, with no app
  version. Apple reviews them against the app's latest version. After
  approval, put them on the live version with `creatives-place`.

`target: "auto"` (default) picks `version` when an editable version exists,
otherwise `standalone`. Submitting really sends the assets to App Review, so
run with `dryRun` first.

### Parameters

| Parameter                       | Type                   | Required    | Default                  | Description                                      |
| ------------------------------- | ---------------------- | ----------- | ------------------------ | ------------------------------------------------ |
| `app`                           | `string`               | Conditional | -                        | Registered app slug                              |
| `bundleId`                      | `string`               | Conditional | -                        | App Store bundle ID                              |
| `assets`                        | `array`                | Yes         | -                        | Files to upload                                  |
| `assets[].path`                 | `string`               | Yes         | -                        | Absolute path to `.mp4/.mov/.m4v` or `.png/.jpg` |
| `assets[].placement`            | `"header" \| "search"` | Yes         | -                        | Product page header or search results asset      |
| `assets[].locales`              | `string[]`             | Yes         | -                        | Version locales to place the file on             |
| `assets[].previewFrameTimeCode` | `string`               | No          | -                        | Video poster frame, `HH:MM:SS:FF`                |
| `assets[].referenceName`        | `string`               | No          | -                        | Name shown in the asset library                  |
| `versionId`                     | `string`               | No          | `PREPARE_FOR_SUBMISSION` | App Store version to place on                    |
| `processingTimeoutMs`           | `number`               | No          | `900000`                 | Wait for Apple to process each upload            |
| `dryRun`                        | `boolean`              | No          | `false`                  | Resolve version, specs, and placements only      |

### Usage

```json
{
  "app": "myapp",
  "dryRun": true,
  "assets": [
    {
      "path": "/abs/creatives/en-US/header.mp4",
      "placement": "header",
      "locales": ["en-US", "ko"],
      "previewFrameTimeCode": "00:00:01:00"
    },
    {
      "path": "/abs/creatives/en-US/search.mp4",
      "placement": "search",
      "locales": ["en-US"]
    }
  ]
}
```

### Behavior

- Specs, placement groups, and limits are read from
  `GET /v1/appAssetLibraryRefData` on every run. The dry run prints them.
- Each slot holds one asset per locale. A placement cannot be edited, so a
  replacement deletes the old placement and creates a new one. The old asset
  stays in the library.
- A standalone submission is always a new review submission. An existing
  draft submission may hold other items, and submitting it would send those
  too.
- Locales must already exist on the version. Missing ones are rejected, not
  created.
- Placements are reviewed with the App Store version. Nothing is published
  until that version is submitted and approved.

## creatives-place

Places assets already in the library on a version's locales, replacing the
current header or search results asset in each.

| Parameter            | Type                   | Required    | Default             | Description                          |
| -------------------- | ---------------------- | ----------- | ------------------- | ------------------------------------ |
| `app`                | `string`               | Conditional | -                   | Registered app slug                  |
| `bundleId`           | `string`               | Conditional | -                   | App Store bundle ID                  |
| `assets[].assetId`   | `string`               | Yes         | -                   | Asset ID printed by `creatives-push` |
| `assets[].placement` | `"header" \| "search"` | Yes         | -                   | Slot to fill                         |
| `assets[].locales`   | `string[]`             | Yes         | -                   | Version locales                      |
| `versionId`          | `string`               | No          | editable, else live | Version to place on                  |
| `dryRun`             | `boolean`              | No          | `false`             | Show what each slot would replace    |

- On the live version only `APPROVED` assets are accepted. Apple's App Store
  Connect help says approved creative assets can update a live version without
  a new release. The API equivalent of that "Publish" step is a placement on
  the live version's localization; confirm on the product page after the
  first run.
