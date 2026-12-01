=== Flux Player ===
Contributors: zeerebel
Tags: music player, audio, mp3, playlist, background music
Requires at least: 5.6
Requires PHP: 7.2
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

A playlist music player. Pick MP3 files from the Media Library or paste links, then show the player with a shortcode, a block or a site-wide bottom bar.

== Description ==

Flux Player plays a playlist of audio files on your site.

* Add tracks from the Media Library or paste a link to any MP3 (or other browser-playable audio) file.
* Show the player with the shortcode `[flux_player]`, the Flux Player block, or a bar fixed to the bottom of every page.
* Autoplay can be turned on. Browsers do not allow sound before a visitor interacts with the page, so the music starts muted and the sound comes on at the first mouse move, scroll, tap or key press.
* The audio lives in one object on the page's window. On themes that load pages with AJAX (Salient with page transitions, for example) the music does not break while visitors browse. On themes that reload the whole page there is a short gap between pages and the music resumes at the same track, position and volume.
* Settings: playlist order, autoplay, default volume, loop, accent colour, site-wide bar.

It does not bundle any library, does not talk to any outside service and stores nothing about visitors except the playback position in their browser session.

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
Browsers block sound until a visitor interacts with the page. Flux Player starts muted and turns the sound on at the first interaction.

= Can I use a file that is not in the Media Library? =
Yes. Choose "Add a link" and paste its address. It must start with http:// or https:// and the file must be allowed to play on your site.

== Changelog ==

= 1.0.0 =
* First release.
