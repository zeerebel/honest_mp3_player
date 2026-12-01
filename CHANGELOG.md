# Changelog

## 1.0.0
- First release: Flux Player, converted from the honestpharmco.com snippet (`legacy/`).
- Kept as it was: the persistent `Audio` object on `window`, the muted-autoplay then first-interaction unmute flow, the sessionStorage restore of position and volume, the engine/UI split.
- New: playlist (ordered tracks with title and artist, previous/next, advance at the end, loop), Media Library picker and "Add a link", shortcode `[flux_player]`, dynamic block `flux-player/player`, optional bottom bar, settings page (autoplay, default volume, loop, accent colour, bar), keyboard operation and ARIA on both sliders, hostile-theme CSS resets, print hidden, error state for a track that cannot be loaded.
- Family: kit 1.0.1 wired (group `ui`), optimizer opt-out attributes on the script and style tags, settings carried as `data-flux-player-settings` with `window.FluxPlayerSettings` as the fallback, builder and preview guards, duplicate-copy notice that says Deactivate, multisite-aware `uninstall.php` that keeps the option while another copy is installed.
