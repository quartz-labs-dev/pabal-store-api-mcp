# In-App Events and Featuring Nominations

Tools for App Store in-app events and featuring nominations. They call the App
Store Connect API directly with types from the bundled OpenAPI spec.

Both push tools save a **draft** unless `submit: true` is passed. Run them with
`dryRun` first, check the draft in App Store Connect, then run again with
`submit: true`.

When the event or nomination is kept as product data, pabal-resource-mcp
`public-to-events` and `public-to-nominations` check it and print these
arguments ready to pass in.

## events-pull

| Parameter       | Type      | Required    | Default | Description                    |
| --------------- | --------- | ----------- | ------- | ------------------------------ |
| `app`           | `string`  | Conditional | -       | Registered app slug            |
| `bundleId`      | `string`  | Conditional | -       | App Store bundle ID            |
| `includeClosed` | `boolean` | No          | `false` | Also list PAST/ARCHIVED events |

## events-push

Creates or updates one event. Without `eventId` it updates the live event with
the same `referenceName`, else creates a new one.

| Parameter                              | Type       | Required    | Default | Description                                             |
| -------------------------------------- | ---------- | ----------- | ------- | ------------------------------------------------------- |
| `app` / `bundleId`                     | `string`   | Conditional | -       | App to use                                              |
| `eventId`                              | `string`   | No          | -       | Event to update                                         |
| `referenceName`                        | `string`   | Yes         | -       | Internal name                                           |
| `badge`                                | `enum`     | No          | -       | `LIVE_EVENT`, `PREMIERE`, `CHALLENGE`, `SPECIAL_EVENT`… |
| `purpose`                              | `enum`     | No          | -       | `ATTRACT_NEW_USERS`, `KEEP_ACTIVE_USERS_INFORMED`…      |
| `priority`                             | `enum`     | No          | -       | `HIGH` or `NORMAL`                                      |
| `deepLink`                             | `string`   | No          | -       | Link the event opens                                    |
| `purchaseRequirement`                  | `string`   | No          | -       | e.g. `NO_COST_ASSOCIATED`                               |
| `primaryLocale`                        | `string`   | No          | -       | e.g. `en-US`                                            |
| `schedules[]`                          | `array`    | No          | -       | `publishStart`, `eventStart`, `eventEnd` (ISO 8601)     |
| `schedules[].territories`              | `string[]` | No          | all     | Territory IDs such as `USA`, `KOR`                      |
| `localizations[].locale`               | `string`   | Yes         | -       | Locale                                                  |
| `localizations[].name`                 | `string`   | No          | -       | Up to 30 characters                                     |
| `localizations[].shortDescription`     | `string`   | No          | -       | Up to 50 characters                                     |
| `localizations[].longDescription`      | `string`   | No          | -       | Up to 120 characters                                    |
| `localizations[].cardMedia`            | `string`   | No          | -       | Absolute path, event card image or video                |
| `localizations[].detailsMedia`         | `string`   | No          | -       | Absolute path, details page image or video              |
| `localizations[].previewFrameTimeCode` | `string`   | No          | -       | Video poster frame, `HH:MM:SS:FF`                       |
| `submit`                               | `boolean`  | No          | `false` | Submit the event for review after saving                |
| `dryRun`                               | `boolean`  | No          | `false` | Show what would change                                  |

A new file for a media slot replaces that slot's existing image or video. The
review submission holds only this event, and it is skipped if any upload failed.

## Featuring Nominations

### nominations-pull

| Parameter          | Type      | Required    | Default | Description             |
| ------------------ | --------- | ----------- | ------- | ----------------------- |
| `app` / `bundleId` | `string`  | Conditional | -       | App to use              |
| `includeArchived`  | `boolean` | No          | `false` | Also list archived ones |

### nominations-push

Without `nominationId` it updates the draft with the same `name`, else creates
a new nomination for this app.

| Parameter                   | Type       | Required    | Default | Description                                     |
| --------------------------- | ---------- | ----------- | ------- | ----------------------------------------------- |
| `app` / `bundleId`          | `string`   | Conditional | -       | App to use                                      |
| `nominationId`              | `string`   | No          | -       | Nomination to update                            |
| `name`                      | `string`   | Yes         | -       | Nomination name                                 |
| `type`                      | `enum`     | Yes         | -       | `APP_LAUNCH`, `APP_ENHANCEMENTS`, `NEW_CONTENT` |
| `description`               | `string`   | Yes         | -       | What is new                                     |
| `publishStartDate`          | `string`   | Yes         | -       | ISO 8601                                        |
| `publishEndDate`            | `string`   | No          | -       | ISO 8601                                        |
| `deviceFamilies`            | `enum[]`   | No          | -       | `IPHONE`, `IPAD`, `MAC`…                        |
| `locales`                   | `string[]` | No          | -       | Supported localizations                         |
| `supplementalMaterialsUris` | `string[]` | No          | -       | Press kit, video, or screenshot links           |
| `inAppEventIds`             | `string[]` | No          | -       | Related events (sets `hasInAppEvents`)          |
| `territories`               | `string[]` | No          | -       | Supported territory IDs                         |
| `notes`                     | `string`   | No          | -       | Notes for the editorial team                    |
| `submit`                    | `boolean`  | No          | `false` | Send it to Apple's editorial team               |
| `dryRun`                    | `boolean`  | No          | `false` | Show whether it would create or update          |
