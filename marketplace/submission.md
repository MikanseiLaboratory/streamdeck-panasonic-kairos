# Marketplace submission kit

Requirement map: <https://docs.elgato.com/guidelines/stream-deck/plugins/> and
<https://docs.elgato.com/guidelines/products/>. `node tools/marketplace/check-marketplace.mjs`
re-checks the machine-verifiable rows.

## Compatibility

| Field | Value |
| --- | --- |
| Stream Deck | 7.1 or later |
| Windows | 10 or 11, 64-bit |
| macOS | 13 Ventura or later |
| KAIROS | reachable over the network |

## Listing media

| Slot | File |
| --- | --- |
| App icon 288×288 | `marketplace/app-icon-288.png` |
| Thumbnail 1920×960 | `marketplace/thumbnail-1920x960.png` |
| Gallery 1 | `marketplace/gallery-1-tally-1920x960.png` |
| Gallery 2 | `marketplace/gallery-2-dials-1920x960.png` |
| Gallery 3 | `marketplace/gallery-3-functions-1920x960.png` |

## Package

`release.yml` builds both platforms, packs with `streamdeck pack` and attaches
`dev.mikanseilaboratory.kairos.streamDeckPlugin`. DRM is applied when Maker Console processes the
upload; download the protected build from **Versions** and install it once before publishing.

## Fields

- Name — `KAIROS Remote`, price — free
- Tags — Stream Deck, Windows, macOS, Stream Deck XL, Stream Deck +, video, live production
