# Sunshade development principles

- **Keep the site static.** Run app logic in the browser and keep the site deployable on a static host without a backend or a build step.
- **Store settings locally.** Save user settings in the browser’s `localStorage` for the current site. Do not add server-side storage or automatic syncing.
- **No external API calls without explicit operator approval.** Before adding or expanding a call from the app, tell the operator which service it would contact, why, and what data would leave the browser. The existing Photon address search is documented in [README.md](README.md); its presence does not establish approval. Keep manual coordinate entry and sunlight calculations usable without it.
