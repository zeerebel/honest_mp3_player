=== Flux Player ===
Contributors: zeerebel
Tags: music player, audio, mp3, playlist, background music
Requires at least: 5.6
Requires PHP: 7.2
Stable tag: 1.1.1
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

A playlist music player. Pick MP3 files from the Media Library or paste links, then show the player with a shortcode, a block or a site-wide bottom bar.

== Description ==

Flux Player plays a playlist of audio files on your site.

* Add tracks from the Media Library or paste a link to any MP3 (or other browser-playable audio) file.
* Show the player with the shortcode `[flux_player]`, the Flux Player block, or a bar fixed to the bottom of every page.
* Autoplay can be turned on. Browsers may restrict sound before a visitor interacts with the page, so the music may start muted (or waits) and the sound comes on at the visitor's first click, tap or key press; a mouse move or scroll is tried too, but the browser decides. A visitor who pauses the music keeps it paused on the next pages.
* The audio lives in one object on the page's window. On themes that load pages with AJAX (Salient with page transitions, for example) the music does not break while visitors browse. On themes that reload the whole page there is a short gap between pages and the music resumes at the same track, position and volume (the browser may need a click before the sound comes back).
* Settings: playlist order, autoplay, default volume, loop, accent colour, site-wide bar.

It bundles no library and has no analytics or tracking. Audio files are requested from their configured URLs, which may be on another domain. In the visitor's own browser session it keeps the current track address and entry, playback position, volume and whether the music is on. Flux Player itself sends nothing to any server. Your browser requests the audio files from their configured URLs, so the host of those files sees ordinary requests (address, time, browser details).

Part of the Flux family: see FAMILY.md. Works next to the other Flux plugins.

== Installation ==

1. Upload the plugin zip via Plugins, Add New, Upload Plugin, or copy the folder into wp-content/plugins/.
2. Activate it.
3. Open Settings, Flux Player. Add your tracks and save.
4. Put `[flux_player]` on a page, add the Flux Player block, or tick "Site-wide bar".

== Frequently Asked Questions ==

= Does the music keep playing when visitors go to another page? =
Seamlessly only on themes that load pages with AJAX. On other themes the page reloads and the music resumes at the same spot after a short gap. This is how browsers work: a full page load stops the audio.

= Why does the music start muted? =
Browsers may block sound until a visitor interacts with the page. Flux Player tries to turn the sound on at the first click, tap or key press; the browser decides whether it is allowed.

= Can I use a file that is not in the Media Library? =
Yes. Choose "Add a link" and paste its address. It must start with http:// or https:// and the file must be allowed to play on your site.

== Changelog ==

= 1.1.1 =
* Fixed: pressing Next right at page load no longer lets a second, older start of the first track run
* Fixed: after a failed load, pressing Play tries the track again and the error look clears when it plays
* Fixed: the sound counts as on only when the audio really moves after it was unmuted; a seek is remembered at once; the same file twice in a playlist resumes the right entry after a reload
* Fixed: dragging the playhead while paused moves it with the pointer; End jumps to just before the end; a player whose inner markup was replaced by a page builder or AJAX is bound again
* Fixed: the bottom bar's spacing is a spacer at the end of the page, so the theme's own bottom padding is left alone
* Fixed: narrow columns, right-to-left pages, high-contrast mode and the contrast of the timeline
* Settings page: every playlist field has a label, a media selection over the limit gives one notice that says how many were left out, the file address accepts a relative path, a 3-digit colour is expanded, an http:// track on an https:// site is flagged, the block editor script gets its translations
* Note: a browser may still refuse a file type it cannot play (MP3, AAC, OGG and WAV work in current browsers); a track the browser cannot play shows the error look

= 1.1.0 =
* New look that matches Flux Reel: a flat dark surface, hairline rules, a mono timecode and a ruler with a playhead. No glass, glow or rounded corners. When Flux Reel is active its colours are picked up automatically
* New settings page in the same layout as the other Flux plugins: Playlist, Playback, Look, Where it runs. The playlist is a clear table with numbered rows, "Upload or choose audio" (the media window opens on the upload tab for an empty playlist) and "Add a link"
* The default accent colour is now the Flux Reel orange (#FF4B33); sites that saved their own colour keep it

= 1.0.1 =
* Fixed: a visitor who pauses the music keeps it paused on the next page, even with Autoplay on
* Fixed: music the visitor started keeps playing on pages that have no player
* Fixed: the sound is turned on by a real click, tap or key press; a mouse move or scroll no longer leaves the music paused if the browser refuses it
* Fixed: a track change or pause can no longer be undone by an older, slower playback request; a saved position is only applied to its own track
* Fixed: players that are removed, put back, cloned or built from incomplete markup no longer leave dead controls or listeners; unrelated page changes no longer make the player rescan the page
* Fixed: sliders follow only the finger or mouse that started the drag; the closed volume slider is out of the keyboard order; Escape returns focus; Home and End set the volume
* Fixed: a live stream (no length) cannot be seeked into an error; the error look is cleared when the next track plays
* Fixed: relative file paths are saved as full addresses, a playlist over 50 tracks tells the owner, the position is saved once a second instead of several times
* New: option to leave room under the page for the bottom bar; the player stays hidden if its stylesheet and script are both missing
* Changed: the duplicate-copy notice no longer suggests that one folder owns the settings; the settings text and privacy notes now describe what the plugin really does

= 1.0.0 =
* First release.
