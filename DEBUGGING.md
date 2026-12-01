# Flux Player: debugging guide

How sure is each statement? Chromium behaviour is tested (`tests/`). Firefox, Safari, real WordPress and real Salient were not run: anything about them is by code reading.

## 1. Where things are
- `flux-player.php` PHP; `assets/js/flux-player-engine.js` (audio, autoplay, storage, playlist), `flux-player-controller.js` (UI), `flux-player-admin.js` (settings rows), `flux-player-block.js` (editor), `assets/css/flux-player.css`.
- In the browser console: `FluxPlayer` (settings, tracks, index, audio, autoMuted, started, error), `FluxPlayer.audio`, `sessionStorage` keys `fxp-src`, `fxp-pos`, `fxp-volume`, `fxp-playing`.

## 2. Nothing shows
1. The player is hidden by CSS until it is bound (`data-fxp-ready` on `[data-fxp-root]`). View source: is the markup there? Are both scripts there (`flux-player-engine-js`, `flux-player-controller-js`)? An optimizer that delays JavaScript can delay both: the plugin sets the opt-out attributes, check they survived.
2. Is the playlist empty or the plugin switched off? Then PHP prints nothing at all.
3. Page-builder editors and previews are skipped on purpose (`?vc_editable`, `?elementor-preview`, the Customizer ...).
4. `FluxPlayer.audio` is `null` until a player or autoplay asks for it. Call `FluxPlayer.ensure()` to create it.

## 3. No sound
- Autoplay is blocked until the visitor interacts: `FluxPlayer.autoMuted === true` means it is playing muted and waits for a mouse move, scroll, tap or key press. `FluxPlayer.started` becomes true when sound is on.
- `FluxPlayer.error === true` (and the player looks dimmed): the file could not be loaded. Open the file URL in a tab. It must be reachable and a type the browser plays (MP3 is safest).
- Safari/iOS: audio only starts from a tap. By code reading, not run.

## 4. The music stops between pages
That is the theme, not a bug: only themes that load pages with AJAX keep `window` alive. On a full page load the browser stops the audio; the engine then resumes at the saved track and position after the new page starts (muted at first if the browser requires it). To check: in the console, `window.__x = 1`, click a link, `window.__x`. If it is `undefined`, the whole page reloaded.

## 5. Two players or two songs at once
Only one engine can exist per window. If you left the old footer snippet (`legacy/hpc-global-audio.php`) on the site, remove it. The old controller markup (`cfmp-*`) can be removed too.

## 6. Tests
`bash tests/run.sh`: php -l, node --check, PHP harness (settings, sanitising, enqueue rules, tags, shortcode, uninstall), kit test, Chromium (autoplay flows, playlist, persistence across a simulated AJAX swap, reload restore, controls, hostile CSS, bar, print, errors).

## 7. Known limits
- A visitor who paused and then reloads gets autoplay again when Autoplay is on (the original snippet did too).
- No seamless playback on full-reload themes (documented option (b) in `legacy/PLUGIN-CONVERSION-BRIEF.md`, not built).
- Block editor and media modal: not run in a real WordPress.
