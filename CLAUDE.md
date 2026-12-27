# Flux Player: working notes for Claude

This file is read automatically by Claude Code at the start of a session. Read it fully, then `HANDOFF.md` (START HERE block) and `DEBUGGING.md`.

- **Repo:** `zeerebel/honest_mp3_player` (target name `flux-player`)  **Version:** 1.1.1  **Open draft PR:** none yet (see HANDOFF.md for push/PR status)

## What this is

A playlist music player. The owner picks MP3 files from the Media Library or pastes links (Settings > Flux Player), then shows the player with `[flux_player]`, the Flux Player block, or a site-wide bottom bar. It was converted from a client snippet for honestpharmco.com (Salient theme); the original files are in `legacy/` for reference. **Core properties, do not "fix" these away:** (1) ONE `Audio` object on `window` (`window.FluxPlayer.audio`), not in the DOM, so AJAX navigation (Salient page transitions) never interrupts the music; on full reloads the engine restores track, position and volume from sessionStorage (`fxp-src`, `fxp-pos`, `fxp-volume`, `fxp-playing`); (2) autoplay flow: try with sound, else muted (`FluxPlayer.autoMuted`), and the visitor's first click, tap or key press turns the sound on (a mouse move or scroll is tried too, and put back to muted if the browser refuses; `FluxPlayer.started` only after it is confirmed); (3) engine/UI separation: `flux-player-engine.js` owns playback, `flux-player-controller.js` only draws state and binds `[data-fxp-root]` markup; (4) the UI is hidden by CSS until the controller confirms a running engine (`data-fxp-ready`), so nothing dead shows without JavaScript. Library-free ES5, GSAP never used. Standalone: needs no Flux Core.

## Where things are

- `flux-player.php` (bootstrap, options, sanitising, shortcode `[flux_player]`, dynamic block `flux-player/player`, bar, settings page, optimizer opt-outs, kit wiring), `assets/js/flux-player-engine.js`, `flux-player-controller.js`, `flux-player-admin.js` (playlist rows + Media Library picker), `flux-player-block.js` (editor placeholder), `assets/css/flux-player.css`, `uninstall.php`, `build.sh`, `legacy/` (the original snippet, controller and brief; not in the zip).
- Filters `flux_player_should_load`, `flux_player_js_settings`; constants `FLUXPLAYER_VERSION`, `FLUXPLAYER_FILE`, `FLUXPLAYER_URL`, `FLUXPLAYER_OPTION` (`flux_player_options`), `FLUXPLAYER_MAX_TRACKS`; class `Flux_Player`; handles `flux-player-engine`, `flux-player-controller`, `flux-player`. **Do not use `FLUXPL_` (flux-preloader), `FLUXSP_`, `FLUXSPLIT_`, `FLUXMAG_`, `FLUXMQ_`, `FLUXDIS_`.**
- Settings reach the engine as `data-flux-player-settings` (JSON) on the engine script tag, else `window.FluxPlayerSettings`, else nothing (no tracks: the engine stays idle). The engine is enqueued on every page when the player is enabled and has tracks; the controller script and stylesheet only when something prints a player.
- The engine does not create the `Audio` object until a player or autoplay needs it (no download for a visitor who never asked for music).

## How to test

- `tests/run.sh` (php -l, node --check, PHP harness, kit test 9 scenarios, Chromium via `tests/browser.test.js` on port 9236, env `FLUXPLAYER_TEST_PORT`, `ONLY` regex). Audio is generated silent WAV; Chromium only. Chromium blocks even muted autoplay for an `Audio` object, which is the "fully blocked" path; the "muted allowed" path is tested with a stubbed `play()`.

## Flux Family Kit

`includes/flux-family/loader.php` and `core.php` (kit 1.0.1), `tests/test-family-kit.php`, `FAMILY.md` (read it). Wired in `flux-player.php` (offer + register, slug `flux-player`, **group `ui`, not `cursor`**: it draws no cursor). Card at the end of Settings > Flux Player. Admin-only. **Do not edit the copied kit: edit it in the hub (`flux-family`) and sync it.** The kit's dashboard catalogue does not list Flux Player yet (a kit change for the hub).

## Current state (1.1.1)

1.1.1 follows the second outside audit (FQ-01..FQ-28, each checked first; tests `FQ-nn`): autoplay decisions are tied to a generation, the unmute is confirmed by real progress, `fxp-idx` stores the entry, Play retries a failed track, the controller rebinds replaced markup and uses a spacer element (not body padding) for the bar, the settings rows have unique labelled ids, the media selection reports omitted files once, 3-digit colours are expanded, http tracks on https are flagged. FQ-24 (Reel footer in the page flow) is documented only.

1.1.0 is the family look: the player follows Flux Reel (flat dark surface, hairlines, mono timecode, ruler with playhead, one accent; no glass, glow or radius) and the settings page uses the family section order with native WordPress components. The admin JS is browser-tested against a stand-in `wp.media`; the real media modal, block editor and settings screen were not run in WordPress.

1.0.1 (outside audit):
1.0.1 follows an outside audit (FP-01..FP-23, tests `FP-nn`): visitor intent (`fxp-playing`) is kept apart from what the browser allows, the engine owns every playback command (`play`, `pause`, `seek`, `setVolume`, `next`, `prev`, `goTo`) and the controller only sends commands and draws state, older play() promises stand down (generation counter), real gestures unlock sound and weak ones are verified, controller binding is registry-based and rolled back on failure, observer only reacts to player nodes, pointer drags are per pointer id. First release (1.0.0): built from the client snippet without changing its behaviour (persistent audio object, muted-autoplay flow, sessionStorage restore, engine/UI split). New: playlist (prev/next/ended/loop), Media Library picker, shortcode, block, bar, settings page, keyboard access, hostile-theme CSS resets.

## Open items and unverified claims

- Not run: real WordPress (the block editor, the media modal and the settings page were only checked against stubs and by code reading), real Salient AJAX page transitions, Firefox, Safari/iOS, Samsung, optimizer plugins, real MP3 files (tests use WAV). The seamless-between-pages behaviour depends on the theme keeping `window` alive; that is documented, not enforced.
- A visitor's pause is remembered for the browser session (`fxp-playing` = 0), so it also holds on the next page when Autoplay is on. The original snippet autoplayed again; this is a deliberate change.
- The default autoplay is OFF (the client snippet always autoplayed): set it on for the honestpharmco.com install.

## The owner and the setup

- The owner builds portfolio/agency sites on WordPress with the **Salient theme (WPBakery)**, sometimes other themes, behind cache/optimizer plugins (WP Rocket, LiteSpeed, Cloudflare Rocket Loader, Autoptimize). The plugin must work on any theme and must never break the page.
- The owner works from a phone through Claude Code on the web. Keep replies short and plain: what changed, what was tested, what was not.
- **Reply convention:** the owner's own `CLAUDE.md` asks that every reply include the word "sensei". Do that if you see that file's rule in your instructions.

## The Flux family (you have siblings)

This repo is one member of the **Flux family** of WordPress plugins by the same owner. Read `FAMILY.md` (the identical file sits in every sibling repo): it explains how the plugins fit together, the shared kit, the one-cursor rule and what to check before selling. Versions below were read from each plugin header on 2026-11-26.

| Plugin | Repo | Group | Version | What it does |
| --- | --- | --- | --- | --- |
| Flux Reel | [`zeerebel/kurato`](https://github.com/zeerebel/kurato) (in the `flux-reel/` folder of the Kurato repo; move to its own `flux-reel` repo) | ui | 1.3.2 | Scroll timecode, film-style menu overlay and footer reel |
| Flux Backgrounds | [`zeerebel/flux-backgrounds`](https://github.com/zeerebel/flux-backgrounds) | visual | 0.10.1 | Animated WebGL backgrounds (12 modes) |
| Flux Preloader | [`zeerebel/flux-preloader`](https://github.com/zeerebel/flux-preloader) | visual | 1.5.2 | Intro splash that counts up while the page loads |
| Flux Reveal | [`zeerebel/flux-reveal`](https://github.com/zeerebel/flux-reveal) | visual | 1.8.2 | Blur-in scroll reveals for headings and sections |
| Flux Smooth Scroll | [`zeerebel/fluxsmoothscroll`](https://github.com/zeerebel/fluxsmoothscroll) (rename the repo to `flux-smooth-scroll`) | scroll | 1.3.2 | Weighted smooth scrolling (Lenis) |
| Flux Scroll Progress | [`zeerebel/fluxscrollprogress`](https://github.com/zeerebel/fluxscrollprogress) (rename the repo to `flux-scroll-progress`) | scroll | 1.4.2 | Slim reading-progress bar |
| Flux Jelly Cursor | [`zeerebel/fluxjellycursor`](https://github.com/zeerebel/fluxjellycursor) (rename the repo to `flux-jelly-cursor`) | cursor | 1.4.2 | Elastic jelly blob cursor |
| Flux Bubble Cursor | [`zeerebel/bubble_cursor`](https://github.com/zeerebel/bubble_cursor) (rename the repo to `flux-bubble-cursor`) | cursor | 1.3.2 | Dot, ring and smoke-trail cursor |
| Super Duper Cursor | [`zeerebel/super-duper-cursor`](https://github.com/zeerebel/super-duper-cursor) | cursor | 3.2.1 | Dual-layer cursor that reacts to what you hover (WordPress.org edition, no shared kit) |
| Super Duper Cursor Pro | [`zeerebel/super-duper-cursor-pro`](https://github.com/zeerebel/super-duper-cursor-pro) | cursor | 4.3.2 | Dual and jelly cursor engines in one plugin |
| Flux Core | [`zeerebel/flux-core`](https://github.com/zeerebel/flux-core) | ui | 1.0.1 | Shared engine: scheduler, scroll bus, registry, animation adapter |
| Flux Split | [`zeerebel/flux-split`](https://github.com/zeerebel/flux-split) | visual | 1.1.1 | Split-text (lines/words/chars) staggered reveals; builds on Flux Core |
| Flux Marquee | [`zeerebel/flux-marquee`](https://github.com/zeerebel/flux-marquee) | visual | 1.0.1 | Infinite marquee that reacts to scroll; builds on Flux Core |
| Flux Pin | [`zeerebel/flux-pin`](https://github.com/zeerebel/flux-pin) | scroll | 1.0.1 | Pinned scroll scenes and horizontal-scroll galleries; builds on Flux Core |
| Flux Magnetic | [`zeerebel/flux-magnetic`](https://github.com/zeerebel/flux-magnetic) | ui | 1.0.1 | Magnetic hover: elements ease toward the pointer and spring back; builds on Flux Core |
| Flux Distort | [`zeerebel/flux-distort`](https://github.com/zeerebel/flux-distort) | visual | 1.0.1 | WebGL hover distortion for images; builds on Flux Core |
| **Flux Player (you)** | [`zeerebel/honest_mp3_player`](https://github.com/zeerebel/honest_mp3_player) (built from the honest_mp3_player client snippet; rename the repo to `flux-player`) | ui | 1.1.1 | Playlist music player that keeps playing between pages |

Not in the family:
- `super-duper-cursor-v2.0.4a`: GSAP edition of the dual cursor (3.0.x). **Not in the family:** superseded, archive recommended. Never run it next to `super-duper-cursor` (same function names, fatal).
- `super-cursor-hybrid`: Earlier GSAP cursor. **Not in the family:** archived/superseded.
- `TM-Pointer`: A third-party CodeCanyon plugin (author egemenerd). **Not in the family**, not yours to publish.

### How you relate to your siblings

- Standalone: needs no Flux Core. One persistent `Audio` object on `window` (`window.FluxPlayer`), so on AJAX-navigation themes (Salient page transitions) the music keeps playing; on full-reload themes it resumes from sessionStorage after a short gap.
- Draws no cursor (group `ui`). The bottom bar sits at z-index 99200: above `flux-reel` (about 99000), below `flux-scroll-progress` (99998) and the WordPress admin bar (99999). Its autoplay gesture listeners (mousemove, scroll, wheel, key) are passive and removed once the sound is on, so `flux-smooth-scroll` is unaffected. Not tested together with any sibling on a real site.

### Working across the family

- A change here can matter to a sibling: if you touch scrolling, z-index, cursor hiding, admin menus or the shared kit, read the sibling rows above and say in your report which ones you checked.
- **The shared kit** (`includes/flux-family/` in each plugin, except `super-duper-cursor`) is the same two files everywhere. Do not edit your copy alone: change one copy, run `php tests/test-family-kit.php`, copy the two files and the test to every sibling, bump the kit version in `core.php`, and re-run each sibling's suite. The family docs are regenerated from one script (`tools/refresh-family-docs.py` in the `flux-family-hub` folder if present, otherwise ask the owner).
- Names: the final names in the table are the target; until a repo is renamed on GitHub, the repo name above is the live one.
- **Starting a new thread?** The master index of every Flux repo (links, versions, branches, how to attach them all, open decisions and the install-ready zip for each plugin) is `FLUX-FAMILY-HANDOFF.md` in `zeerebel/flux-family` (the family hub repo). Each repo also carries its own installable zip in `downloads/`.

### Rules that apply across the family

All were audited for cross-browser and host-theme robustness in Nov 2026, then fixed from those audits. The recurring weaknesses found across the suite, and now the **checklist for any change here**:

1. **State kept only in an `<html>` class gets wiped** by theme scripts. Set markers from the plugin's own script, keep them with a `MutationObserver`, or key behaviour off the plugin's own elements/attributes.
2. **Settings must not depend on a separate inline script** that optimizers strip or delay. Ship settings as a `data-*` attribute / JSON node, read the old global only as a fallback, and have built-in defaults.
3. **Optimizer opt-outs** on the plugin's own `<script>`/`<style>` tags via `script_loader_tag`: `data-no-optimize="1" data-no-defer="1" data-noptimize="1" data-cfasync="false" data-nowprocket data-pagespeed-no-defer data-no-minify`.
4. **Never hide something native (cursor, page content, scroll) until the replacement is confirmed running**, and always fail safe (visible, scrollable, clickable) if JS or CSS is stripped, delayed or throws.
5. **Skip page-builder editors and previews**: `is_customize_preview()`, `vc_editable`, `vc_action`, `elementor-preview`, `et_fb`, `fl_builder`, `bricks`, `ct_builder`, `is_embed()`, `is_feed()`. Keep the plugin's own `*_should_load` filter as the last word.
6. **Guard against two copies** (constants, class, functions) so a second copy cannot fatal; guard the JS against double init.
7. **Beat host CSS safely**: prefixed classes, `:where()` resets, `:is(.x, #boost)` boosts only where proven necessary. Salient styles `body[data-form-style] button/input`, global `img`/`a`, and has `#header-outer` at z-index 9998.
8. Respect `prefers-reduced-motion` (live, not just at load), touch devices, RTL, print.
9. Multisite-aware `uninstall.php`. Do not leave work running while idle or off-screen.
10. Do not overwrite a host's globals (e.g. `window.gsap`, `window.THREE`, AMD `define`).

## Environment notes (Claude Code on the web)

- Only **Chromium** is installed. `require('playwright')` works globally. **Never run `playwright install`.** Firefox, Safari/WebKit, Samsung Internet and real iOS can **not** be run here: label anything about them "by code reading, not run". Do not claim cross-browser coverage you did not run.
- Use the ports named in this repo's tests; keep throwaway files in the session scratchpad, not the repo.
- No real WordPress/Salient/optimizer plugin is available unless this repo says otherwise.
- When a server must outlive a shell command, start it with `setsid ... </dev/null &` in its own call; do not `pkill -f` a pattern that matches your own command line.
- npm registry is reachable (`npm pack <pkg>` into a fresh empty directory is fine for checking a vendored library).

## Working agreements

- Work on a `claude/...` branch (`claude/vigilant-cannon-o5rz3s`). The owner explicitly allowed one push to `main` in this new repo so a default branch exists; after that, treat `main` as protected: do not push to it without being asked. Open PRs as **drafts**.
- Commit messages end with the trailer lines the session gives you. Do not put model names in commit messages, PR text, code comments or docs.
- GitHub posts (comments, reviews) end with the attribution footer the session specifies; only comment when the owner asks.
- Run this repo's tests before every push and report the real results. If something was not run or not verified, say so. Never skip, disable or loosen a test to get green.
- Keep `README.md`, `readme.txt`, `CHANGELOG.md` and `HANDOFF.md` (where present) in step with the code, and bump the version in the plugin header **and** its constant together.
