# Honest Pharm MP3 Player → WordPress Plugin: Conversion Brief
Paste-ready brief for Claude, written from the actual code in zeerebel/honest_mp3_player (read 2026-12-01).

## What exists today (3 files)
1. **hpc-global-audio.php** — a wp_footer snippet that creates ONE persistent audio engine: a JavaScript `Audio()` object stored on `window.hpcAudio` (not in the DOM), so it survives the Salient theme's AJAX page transitions and music never breaks between pages. It saves position/volume/playing-state to sessionStorage (`hpc-pos`, `hpc-volume`, `hpc-playing`) on timeupdate + pagehide, and restores position on full reloads. Autoplay handling: try unmuted; if blocked, play muted; first mouse-move/scroll/tap/click unmutes (`window.hpcAutoMuted`, `window.hpcStarted` flags).
2. **hpc-player-controller.html** — "CF MUSIC PLAYER mp3_v4" UI: play/pause, prev/next, scrubber, volume popover. UI only — it binds to `window.hpcAudio` and owns no audio logic.
3. **CF MUSIC PLAYER mp3_v4.txt** — the earlier combined version (source/reference).

## The conversion task
Turn the snippet + HTML controller into a proper installable WordPress plugin.

### Must keep (do not "fix" these away)
- The window-persisted Audio object pattern — that IS the product.
- The muted-autoplay → first-interaction unmute flow. Browsers block audible autoplay; this code already solves it correctly.
- sessionStorage restore of position/volume across full reloads.
- Engine/UI separation: engine owns playback, controller only renders state.

### Must change
- **Hardcoded track URL** (`honestpharmco.com/wp-content/uploads/2026/06/8D-Music-...mp3`) → plugin setting, chosen via the WP media library. Support a playlist (the controller already has prev/next buttons) — an ordered list of tracks with title/artist fields.
- **Inline footer script** → proper `wp_enqueue_script` with the settings passed via `wp_localize_script`. Controller CSS/JS enqueued only when the player is used.
- **Controller delivery** → a shortcode (e.g. `[honest_player]`) AND a Gutenberg block if reasonable; plus an option for a fixed bottom-bar player site-wide.
- **Namespacing** → storage keys, globals, and CSS classes get one plugin prefix; keep `cfmp-` CSS or rename consistently.
- **Settings page** → track list, autoplay on/off, default volume, loop on/off, accent color (the CSS already uses a `--cfmp-accent` variable).
- **Salient dependency — decide explicitly:** true no-break playback currently relies on the theme's AJAX navigation keeping `window` alive. On a theme with full page reloads, only position-restore works (a short gap, not seamless). Options: (a) document that seamless mode needs an AJAX-navigation theme, restore-mode works everywhere; or (b) bundle a lightweight AJAX page-swap for content links. Pick (a) for v1.
- Standard plugin hygiene: plugin header, activation/deactivation hooks, escaping, no output outside hooks, translation-ready strings.

### Deliverable shape
- `honest-player/honest-player.php` (bootstrap + settings)
- `honest-player/assets/engine.js` (from hpc-global-audio.php, settings-driven)
- `honest-player/assets/controller.js` + `controller.css` (from hpc-player-controller.html)
- Shortcode + settings page; README with the AJAX-theme note.

## Sensei's context for Claude
Built for honestpharmco.com (Salient theme). Client wanted music that never breaks while browsing and remembers where it left off. This is a real client deliverable, not a demo — keep the working behavior identical, change only the packaging.
