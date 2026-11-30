# ASO Data Sync Tools

Tools for syncing App Store Optimization (ASO) data between local cache and stores.

## aso-pull

Fetch ASO data from App Store/Google Play and save to local cache.

### Parameters

| Parameter     | Type                                   | Required    | Default  | Description                                 |
| ------------- | -------------------------------------- | ----------- | -------- | ------------------------------------------- |
| `app`         | `string`                               | Conditional | -        | Registered app slug                         |
| `bundleId`    | `string`                               | Conditional | -        | App Store bundle ID                         |
| `packageName` | `string`                               | Conditional | -        | Google Play package name                    |
| `store`       | `"appStore" \| "googlePlay" \| "both"` | No          | `"both"` | Target store                                |
| `dryRun`      | `boolean`                              | No          | `false`  | If true, only outputs result without saving |

> **Note:** Provide either `app` (recommended) or `bundleId`/`packageName` directly.

### Usage Examples

```json
// Pull from both stores using registered app
{ "app": "myapp" }

// Pull from App Store only
{ "app": "myapp", "store": "appStore" }

// Pull using direct identifiers
{ "bundleId": "com.example.app", "packageName": "com.example.app" }

// Dry run to preview data
{ "app": "myapp", "dryRun": true }
```

### What Gets Pulled

**App Store:**

- App name, subtitle, description
- Keywords, promotional text
- Screenshots (iPhone 6.5", iPhone 6.1", iPad 13")
- All supported locales

**Google Play:**

- Title, short description, full description
- Screenshots (phone, tablet)
- Feature graphic
- All supported languages

### Data Storage

Data is saved to the `dataDir` specified in your config:

```
{dataDir}/.aso/pull/{slug}/
├── app-store/
│   ├── data.json
│   └── screenshots/{locale}/
│       ├── iphone65-1.png
│       ├── iphone65-2.png
│       ├── iphoneDuo-1.png
│       └── ...
└── google-play/
    ├── data.json
    └── screenshots/{language}/
        ├── phone-1.png
        ├── phone-2.png
        └── feature-graphic.png
```

### Response

```
✅ ASO data pulled
   Google Play: ✓
   App Store: ✓
```

---

## aso-push

Push ASO data from local cache to App Store/Google Play.

### Parameters

| Parameter      | Type                                   | Required    | Default  | Description                                  |
| -------------- | -------------------------------------- | ----------- | -------- | -------------------------------------------- |
| `app`          | `string`                               | Conditional | -        | Registered app slug                          |
| `bundleId`     | `string`                               | Conditional | -        | App Store bundle ID                          |
| `packageName`  | `string`                               | Conditional | -        | Google Play package name                     |
| `store`        | `"appStore" \| "googlePlay" \| "both"` | No          | `"both"` | Target store                                 |
| `uploadImages` | `boolean`                              | No          | `false`  | Whether to upload images                     |
| `dryRun`       | `boolean`                              | No          | `false`  | If true, only outputs result without pushing |

### Usage Examples

```json
// Push to both stores
{ "app": "myapp" }

// Push to Google Play only
{ "app": "myapp", "store": "googlePlay" }

// Push with images
{ "app": "myapp", "uploadImages": true }

// Dry run to preview
{ "app": "myapp", "dryRun": true }
```

### Data Source

Data is read from the push directory:

```
{dataDir}/.aso/push/{slug}/
├── app-store/
│   └── data.json
└── google-play/
    └── data.json
```

### Response

```
📤 ASO Push Results:
✅ Google Play: Updated 3 locales (en-US, ko, ja)
✅ App Store: Updated 3 locales (en-US, ko, ja)
```

**Errors:**

```
📤 ASO Push Results:
❌ Google Play: Push failed: Permission denied
⏭️  Skipping App Store (not registered for App Store)
```

---

## Mac App Store, Wear OS and Push Receipts

**macOS (universal apps).** Name and subtitle are shared app info; the macOS
version keeps its own description, keywords, promotional text and screenshots.
Each App Store locale may carry a `macOS` block:

```json
"macOS": {
  "description": "...",
  "keywords": "...",
  "promotionalText": "...",
  "screenshots": { "mac": ["app-store/screenshots/en-US/mac-1.png"] }
}
```

- `aso-push` writes the block to the latest macOS version and uploads
  `screenshots.mac` as `APP_DESKTOP`. Only the fields present are written; a
  locale without a block (or a block without screenshots) is left untouched.
  The iPhone copy is never copied to the Mac.
- A failure on the macOS version is reported per locale and does not fail or
  auto-version the iOS push.
- `aso-pull` fills the block from the latest macOS version and saves
  `mac-N.png` (2880x1800) for the default locale.

**Wear OS.** A Google Play locale's `screenshots.wear` (`wear-N.png`) uploads as
`wearScreenshots`. Locales without a Wear OS set keep the images Play already
has; nothing is filled in from another locale.

**Push receipts.** After a successful push, `aso-push` writes
`.aso/pushHistory/products/<slug>/<timestamp>.json`: per store, platform
(`IOS`, `MAC_OS`, `ANDROID`) and locale, the text that was sent and SHA-256
hashes of the screenshots in upload order. Fields that failed (e.g. name and
subtitle outside a new version) are left out.

## Data Format

### App Store Data (`data.json`)

```json
{
  "defaultLocale": "en-US",
  "locales": {
    "en-US": {
      "name": "My App",
      "subtitle": "Your productivity companion",
      "description": "Full app description...",
      "keywords": "productivity,task,todo",
      "promotionalText": "Now with new features!",
      "screenshots": {
        "iphone65": ["url1", "url2"],
        "iphone61": ["url1", "url2"],
        "ipad13": ["url1"]
      }
    },
    "ko": {
      "name": "마이 앱",
      "subtitle": "생산성 도우미",
      "description": "전체 앱 설명...",
      "keywords": "생산성,작업,할일",
      "promotionalText": "새로운 기능 추가!",
      "screenshots": {
        "iphone65": ["url1", "url2"]
      }
    }
  }
}
```

### Google Play Data (`data.json`)

```json
{
  "defaultLocale": "en-US",
  "locales": {
    "en-US": {
      "title": "My App",
      "shortDescription": "Your productivity companion",
      "fullDescription": "Full app description...",
      "screenshots": {
        "phone": ["url1", "url2"],
        "tablet": ["url1"]
      },
      "featureGraphic": "feature-url"
    },
    "ko": {
      "title": "마이 앱",
      "shortDescription": "생산성 도우미",
      "fullDescription": "전체 앱 설명...",
      "screenshots": {
        "phone": ["url1", "url2"]
      }
    }
  }
}
```

---

## Workflow Example

1. **Pull current data:**

   ```json
   { "app": "myapp" }
   ```

2. **Edit data locally** in `{dataDir}/.aso/push/{slug}/`

3. **Preview changes:**

   ```json
   { "app": "myapp", "dryRun": true }
   ```

4. **Push updates:**
   ```json
   { "app": "myapp" }
   ```

## See Also

- [apps-add](./apps.md#apps-add) - Register apps before using ASO tools
- [release-update-notes](./release.md#release-update-notes) - Update release notes separately
