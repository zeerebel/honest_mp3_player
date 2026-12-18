# Flux Player: Handoff

<!-- handoff:start -->
## START HERE: current status and how to resume (updated Dec 1, 2026)

**Flux Player**, version **1.1.1**, repo `zeerebel/honest_mp3_player` (target name `flux-player`). Read this block, then `CLAUDE.md` (family rules and the 10-point checklist), then `DEBUGGING.md`.

<!-- family:start -->
### Family context (siblings)

This plugin is one of the **Flux family**: see `FAMILY.md` (identical in every sibling repo) and the sibling table in `CLAUDE.md`. Short version: `flux-reel` (ui), `flux-backgrounds` (visual), `flux-preloader` (visual), `flux-reveal` (visual), `flux-smooth-scroll` (scroll), `flux-scroll-progress` (scroll), `flux-jelly-cursor` (cursor), `flux-bubble-cursor` (cursor), `super-duper-cursor` (cursor), `super-duper-cursor-pro` (cursor), `flux-core` (ui), `flux-split` (visual), `flux-marquee` (visual), `flux-pin` (scroll), `flux-magnetic` (ui), `flux-distort` (visual).

- Standalone: needs no Flux Core. One persistent `Audio` object on `window` (`window.FluxPlayer`), so on AJAX-navigation themes (Salient page transitions) the music keeps playing; on full-reload themes it resumes from sessionStorage after a short gap.
- Draws no cursor (group `ui`). The bottom bar sits at z-index 99200: above `flux-reel` (about 99000), below `flux-scroll-progress` (99998) and the WordPress admin bar (99999). Its autoplay gesture listeners (mousemove, scroll, wheel, key) are passive and removed once the sound is on, so `flux-smooth-scroll` is unaffected. Not tested together with any sibling on a real site.

If you change anything a sibling also depends on (scrolling, z-index, cursor hiding, admin menus, the shared kit in `includes/flux-family/`), follow "Working across the family" in `CLAUDE.md` and report which siblings you checked.
<!-- family:end -->

### What this is
A playlist music player converted from a client snippet (honestpharmco.com, Salient): pick MP3s from the Media Library or paste links; show it with `[flux_player]`, the block, or a site-wide bottom bar. One persistent `Audio` object on `window` keeps the music playing across AJAX page transitions; on full reloads it resumes from sessionStorage.

### Status
- 1.1.1 built and tested (PHP harness 84, kit test 9, Chromium 59 tests / 358 assertions, run four times in a row without a failure). Two outside audits so far (FP-01..FP-23 on 1.0.0, FQ-01..FQ-28 on 1.1.0), see CHANGELOG. Not confirmed on the live site yet. Branch `claude/flux-family-onboarding-0qnjku`. See `CHANGELOG.md`.
- Not done: real-WordPress run, Salient AJAX check, Firefox/Safari, a catalogue entry in the shared kit, the family-wide docs refresh in the other repos.
- Seamless playback needs a theme that keeps `window` alive (AJAX navigation). Option (b) in `legacy/PLUGIN-CONVERSION-BRIEF.md`, a bundled lightweight page swap, was NOT built (brief says pick (a) for v1).

### Install on honestpharmco.com
1. Upload `downloads/flux-player.zip`, activate.
2. Settings > Flux Player: add the track (Media Library or paste `https://honestpharmco.com/wp-content/uploads/2026/06/8D-Music-Bad-Habits-Chillout-8d-audio-for-Relaxing.mp3`), tick Autoplay and Loop, volume 80, accent `#e03030`.
3. Put `[flux_player]` where the old controller HTML was, then remove the old footer snippet (`legacy/hpc-global-audio.php`) and the old controller block so there is only one engine.
<!-- handoff:end -->

### What this is (details)
See `CLAUDE.md`.
