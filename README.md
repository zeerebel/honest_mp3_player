# Flux Player

A playlist music player for WordPress. Pick MP3 files from the Media Library or paste links, then show the player with a shortcode, a block or a site-wide bottom bar. Part of the Flux family.

- **Shortcode:** `[flux_player]` (optional `class="my-class"`). **Block:** Flux Player (Media category). **Bar:** Settings > Flux Player > Site-wide bar.
- **Settings:** playlist (order, title, artist), autoplay, default volume, loop, accent colour, bar.
- **Between pages:** one `Audio` object lives on `window`. On themes that load pages with AJAX (Salient with page transitions) the music keeps playing, because navigation keeps the page's window and engine alive. On themes that reload the whole page there is a short gap and the music resumes at the same track, position and volume.
- **Autoplay:** browsers block sound until the visitor interacts. The player starts muted (or waits) and turns the sound on at the visitor's first click, tap or key press (a mouse move or scroll is tried too; the browser decides). A visitor who pauses keeps it paused on the next pages.
- No library, no analytics or tracking. Audio files are requested from their configured URLs (which may be on another domain). The visitor's own browser session keeps the current track address, position, volume and whether the music is on; Flux Player itself sends nothing to any server. Your browser requests the audio files from their configured URLs, so the host of those files sees ordinary requests (address, time, browser details).

Install: `downloads/flux-player.zip` (Plugins > Add New > Upload). Build: `bash build.sh`. Tests: `bash tests/run.sh`.

`legacy/` holds the original client snippet, controller and conversion brief.

<!-- flux-family:start -->
## The Flux family

This plugin has siblings: the **Flux family** are small WordPress plugins that work on their own and work together, with a shared "Flux" admin dashboard, one support card and one set of rules (see [FAMILY.md](./FAMILY.md)). Only run one custom-cursor plugin at a time.

| Plugin | Repo | Group | Version |
| --- | --- | --- | --- |
| Flux Reel | [`zeerebel/kurato`](https://github.com/zeerebel/kurato) | ui | 1.3.2 |
| Flux Backgrounds | [`zeerebel/flux-backgrounds`](https://github.com/zeerebel/flux-backgrounds) | visual | 0.10.1 |
| Flux Preloader | [`zeerebel/flux-preloader`](https://github.com/zeerebel/flux-preloader) | visual | 1.5.2 |
| Flux Reveal | [`zeerebel/flux-reveal`](https://github.com/zeerebel/flux-reveal) | visual | 1.8.2 |
| Flux Smooth Scroll | [`zeerebel/fluxsmoothscroll`](https://github.com/zeerebel/fluxsmoothscroll) | scroll | 1.3.2 |
| Flux Scroll Progress | [`zeerebel/fluxscrollprogress`](https://github.com/zeerebel/fluxscrollprogress) | scroll | 1.4.2 |
| Flux Jelly Cursor | [`zeerebel/fluxjellycursor`](https://github.com/zeerebel/fluxjellycursor) | cursor | 1.4.2 |
| Flux Bubble Cursor | [`zeerebel/bubble_cursor`](https://github.com/zeerebel/bubble_cursor) | cursor | 1.3.2 |
| Super Duper Cursor | [`zeerebel/super-duper-cursor`](https://github.com/zeerebel/super-duper-cursor) | cursor | 3.2.1 |
| Super Duper Cursor Pro | [`zeerebel/super-duper-cursor-pro`](https://github.com/zeerebel/super-duper-cursor-pro) | cursor | 4.3.2 |
| Flux Core | [`zeerebel/flux-core`](https://github.com/zeerebel/flux-core) | ui | 1.0.1 |
| Flux Split | [`zeerebel/flux-split`](https://github.com/zeerebel/flux-split) | visual | 1.1.1 |
| Flux Marquee | [`zeerebel/flux-marquee`](https://github.com/zeerebel/flux-marquee) | visual | 1.0.1 |
| Flux Pin | [`zeerebel/flux-pin`](https://github.com/zeerebel/flux-pin) | scroll | 1.0.1 |
| Flux Magnetic | [`zeerebel/flux-magnetic`](https://github.com/zeerebel/flux-magnetic) | ui | 1.0.1 |
| Flux Distort | [`zeerebel/flux-distort`](https://github.com/zeerebel/flux-distort) | visual | 1.0.1 |
| **Flux Player (this plugin)** | [`zeerebel/honest_mp3_player`](https://github.com/zeerebel/honest_mp3_player) | ui | 1.1.1 |
<!-- flux-family:end -->

## Licence

GPL-2.0-or-later.
