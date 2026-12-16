# Release notes

## 0.4.1.0

- The listing media is drawn by the repository's own build script: the background is an SVG gradient and every deck, key and label comes from the plugin's rendering code.
- The description in the manifest no longer carries the artwork note and now matches the Marketplace listing text.

## 0.4.0.0

- Property inspector moved to `@mikanseilaboratory/streamdeck-pi-client` (React + Vite). Same fields and settings keys as before; the inspector now opens again because the manifest declares `PropertyInspectorPath` (it had been dropped when the Marketplace metadata was rewritten).
- Not verified on hardware: build and `streamdeck validate` pass, but no deck or switcher was available.
## 0.3.0.0

- Internal: the plugin host moved to `streamdeck-plugin` 0.2.0 (StreamDeckPluginRust). Actions,
  settings keys, action UUIDs and the property inspector are unchanged.
- Not verified against a KAIROS: the build and the test suite pass on Windows and macOS, but no
  hardware was available for a key press, tally or inspector check.

## 0.2.0.0

- First Marketplace release: named **KAIROS Remote**, DRM protection enabled (`SDKVersion: 3`),
  requires Stream Deck 7.1 or later and macOS 13 on Mac.
- New icon set: 256/512 plugin icon, 28/56 monochrome category icon, 20/40 monochrome icon for
  every action, and 144 px SVG key faces.
- Behaviour, settings and action IDs are unchanged.
