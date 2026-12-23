# Sunshade

Open `index.html` in a modern browser or serve this directory from any static web host. No build step is required. For a local preview, run `python3 -m http.server 8316 --bind 127.0.0.1` and visit [the preview](http://127.0.0.1:8316/).

## Set up a window

1. Click the location in the header. Search for an address, paste a decimal latitude and longitude pair, or choose **Use my location**. Device location requires browser permission and normally HTTPS or localhost.
2. Check the suggested time zone, especially near borders, and click **Apply location**. In live mode the clock follows the selected place. When exploring a date, the app keeps the selected local date and time as you switch places.
3. Drag the compass or enter the outward bearing of the glass in degrees clockwise from true north. East is 90°, south is 180° and west is 270°. The model assumes a vertical pane.
4. Enter measurements in inches using the [measurement guide](CALCULATION.md). The app starts blank and calculates after all measurements and a location are supplied. The skyline is illustrative.

## Move a setup between browsers

Valid settings are saved in local storage for the current browser and site. **Reset** clears the saved setup. If browser storage is unavailable, keep a setup link.

Choose **Share setup** and **Copy link**. A link to a shared web host can be opened directly. For local installations, open Sunshade on the other device, choose **Share setup**, paste the full link under **Load a setup from another device** and choose **Load**. The app reads the parameters locally without navigating to the pasted URL.

A valid link replaces the saved setup and starts at the current time. The link contains precise coordinates, time zone, window bearing and six dimensions in plain text. Only share it with trusted recipients. The street label stays in local storage. Links can appear in browser history and hosting logs. A link to a local file can include your local file path.

## Shade alerts

With a complete setup on HTTPS or localhost, select **Enable shade alerts** and allow browser notifications. Sunshade can notify you once per window setup per local day, at or shortly after the same rounded opening time shown in the shade timing result. Alerts follow the real clock in the setup’s time zone, even when you’re exploring another date. If you open the page after today’s opening time, Sunshade won’t send a late alert.

**Keep this tab open.** Sleep and browser throttling can delay or prevent an alert; there’s no background push. Notification support varies by browser and device. Shade timing still works without alerts, including when you open the app from a local file.

Use **Turn off shade alerts** to stop them. **Reset** clears the setup and turns alerts off. The alert preference stays in this browser and is never included in a shared setup link.

## Dependencies and tests

Address search sends submitted place names to [Photon](https://github.com/komoot/photon) using [OpenStreetMap data](https://www.openstreetmap.org/copyright). The public demo is for occasional searches. Use a dedicated geocoding service for high traffic. Decimal GPS entry, time zone estimation and sunlight calculations work offline.

The vendored [@photostructure/tz-lookup](https://github.com/photostructure/tz-lookup) 11.8.0 script is distributed with its [CC0 license](vendor/tz-lookup.LICENSE). Time zone boundaries are approximate and can be overridden. Browser time zone data determines daylight saving changes.

Run `node --test` for configuration, time zone, solar geometry, and shade alert timing tests.

For the optional [Chromium alert check](checks/shade-alerts.cjs), serve the repository’s parent directory on loopback (`python3 -m http.server 8316 --bind 127.0.0.1 --directory ..` from the repository). With Playwright and its Chromium installed in a separate tools directory, run `NODE_PATH=/path/to/tools/node_modules node checks/shade-alerts.cjs`. If the repository is served at a different path, set `SUNSHADE_URL` to the full app URL with a trailing slash. The check uses isolated browser contexts and a controlled clock; it verifies the browser’s notification record, not an OS banner.
