/*!
 * Flux Player engine 1.1.1 - ONE persistent Audio object on window, driven by the saved playlist.
 * GPL-2.0-or-later. Library-free ES5, no build step.
 *
 * The Audio object lives on `window` (not in the DOM). On themes that load pages with AJAX the window
 * survives navigation, so the music keeps playing. On themes that reload the whole page the engine restores
 * the track, position and volume from sessionStorage: a short gap, then the same spot.
 *
 * The engine owns every playback command (play, pause, seek, setVolume, next, prev, goTo). The controller
 * (flux-player-controller.js) only draws state and calls these.
 *
 * Visitor intent is kept apart from what the browser allows. `fxp-playing` is "1" once music is on and "0"
 * only when the visitor pauses (or the playlist ends without loop); a browser refusing to autoplay never
 * changes it. Without a saved intent the Autoplay setting decides.
 *
 * Autoplay: try with sound; if the browser refuses, play muted (or wait if even that is refused) and turn the
 * sound on at the first interaction. A click, key press or touch can unlock sound; a mouse move or scroll is
 * tried too but the browser may refuse it, so the muted state is kept until the sound really comes on.
 *
 * Settings: data-flux-player-settings on this script tag (JSON), else window.FluxPlayerSettings, else nothing
 * (no tracks: the engine stays idle).
 *
 * API: window.FluxPlayer = { version, settings, tracks, audio, index, autoMuted, started, error, hasPlaylist(),
 *      ensure(), play(), pause(), seek(seconds), setVolume(percent), goTo(i, play), next(), prev() }
 * Events (on window): fluxplayer:track (detail: { index, track })   fluxplayer:error
 */
(function (root) {
	"use strict";

	var VERSION = "1.1.1";
	var doc = root.document;
	if (!doc) { return; }

	// The window persists across AJAX navigation, and optimizers may include this file twice: run once.
	if (root.FluxPlayer && root.FluxPlayer.__engine) { return; }

	var SCRIPT = doc.currentScript || null;   // captured now: it is null later
	var KEY_POS = "fxp-pos", KEY_VOL = "fxp-volume", KEY_PLAYING = "fxp-playing", KEY_SRC = "fxp-src", KEY_IDX = "fxp-idx";
	// Events that can unlock sound in a browser, and events that are only worth a try.
	var STRONG = { pointerdown: 1, mousedown: 1, touchend: 1, keydown: 1, click: 1 };
	var GESTURES = ["pointerdown", "mousedown", "touchstart", "touchend", "keydown", "click", "wheel", "scroll", "mousemove"];

	function read(k) { try { return root.sessionStorage.getItem(k); } catch (e) { return null; } }
	function write(k, v) { try { root.sessionStorage.setItem(k, v); } catch (e) { /* storage blocked: nothing is saved, playback still works */ } }
	function num(v, d, lo, hi) {
		var n = typeof v === "number" ? v : (typeof v === "string" && v.replace(/\s+/g, "") !== "" ? Number(v) : NaN);
		if (!isFinite(n)) { return d; }
		return n < lo ? lo : (n > hi ? hi : n);
	}
	function bool(v, d) { return v === undefined || v === null ? d : (v === true || v === 1 || v === "1" || v === "true"); }
	function fire(name, detail) {
		try { root.dispatchEvent(new root.CustomEvent(name, { detail: detail || {} })); } catch (e) { /* ignore */ }
	}

	function readSettings() {
		var raw = null, src = null;
		try {
			var tag = SCRIPT || doc.querySelector("script[data-flux-player-settings]");
			raw = tag && tag.getAttribute && tag.getAttribute("data-flux-player-settings");
			if (raw) { src = JSON.parse(raw); }
		} catch (e) { src = null; }
		if (!src && root.FluxPlayerSettings && typeof root.FluxPlayerSettings === "object") { src = root.FluxPlayerSettings; }
		src = src || {};
		var tracks = [];
		if (src.tracks && src.tracks.length) {
			for (var i = 0; i < src.tracks.length; i++) {
				var t = src.tracks[i];
				if (t && typeof t.url === "string" && /^https?:\/\//i.test(t.url)) {
					tracks.push({ url: t.url, title: String(t.title || ""), artist: String(t.artist || "") });
				}
			}
		}
		return { tracks: tracks, autoplay: bool(src.autoplay, false), volume: num(src.volume, 80, 0, 100) / 100, loop: bool(src.loop, true) };
	}

	var settings = readSettings();
	var a = null;
	var gesturesOn = false;
	var gen = 0;              // bumped for every playback decision; an older promise or timer checks it and stands down
	var userPaused = false;   // the visitor paused in this window: nothing restarts the music on its own
	var unmuting = false;     // a gesture just turned the sound on: if the browser pauses now, it refused
	var unmuteTimer = 0;
	var unmuteTries = 0;
	var unmuteFrom = 0;
	var lastTry = 0;
	var lastSave = 0;
	var pendingSeek = null;

	var api = {
		version: VERSION,
		__engine: true,
		settings: settings,
		tracks: settings.tracks,
		audio: null,
		index: 0,
		autoMuted: false,   // true only while muted to satisfy the autoplay policy
		started: false,     // true once audible playback was confirmed
		error: false,
		hasPlaylist: function () { return settings.tracks.length > 1; },
		ensure: function () { return ensure(); },
		play: function () { play(); },
		pause: function () { pause(); },
		seek: function (s) { seek(s); },
		setVolume: function (pct) { setVolume(pct); },
		goTo: function (i, p) { goTo(i, p); },
		next: function () { step(1); },
		prev: function () { step(-1); }
	};
	root.FluxPlayer = api;

	function finite(d) { return typeof d === "number" && isFinite(d) && d > 0; }
	function swallow(p) { if (p && typeof p.catch === "function") { p.catch(function () { /* refused or interrupted: handled by state */ }); } }

	/** Should music be playing when this page starts? A saved visitor choice wins over the Autoplay setting. */
	function wantsPlay() {
		var v = read(KEY_PLAYING);
		return v === null ? settings.autoplay : v === "1";
	}

	function savePosition(force) {
		if (!a) { return; }
		var now = Date.now();
		if (!force && now - lastSave < 1000) { return; }
		lastSave = now;
		write(KEY_POS, String(a.currentTime || 0));
	}
	function saveAll() {
		if (!a) { return; }
		savePosition(true);
		saveTrack();
	}
	// The address and the index: the same file can be in a playlist twice, the index says which entry.
	function saveTrack() {
		write(KEY_SRC, api.tracks[api.index] ? api.tracks[api.index].url : "");
		write(KEY_IDX, String(api.index));
	}

	function setTrack(i) {
		if (pendingSeek) { a.removeEventListener("loadedmetadata", pendingSeek); pendingSeek = null; }   // a saved position belongs to its own track
		api.index = i;
		api.error = false;
		a.src = api.tracks[i].url;
		saveTrack();
		fire("fluxplayer:track", { index: i, track: api.tracks[i] });
	}

	/* ---- Commands ------------------------------------------------------------------------------ */
	function play() {
		if (!ensure()) { return; }
		userPaused = false;
		var g = ++gen;
		endUnmute();
		// A direct request is a real gesture: it can turn the autoplay mute off.
		if (a.muted && a.volume > 0 && api.autoMuted) { a.muted = false; api.autoMuted = false; }
		// After a failed load the element has to be told to try again.
		// The error look stays until playback really starts ('playing' clears it and tells the player).
		if (api.error) { try { a.load(); } catch (e) { /* ignore */ } }
		var p = a.play();
		if (p && typeof p.then === "function") { p.then(function () { if (g === gen) { api.started = !a.muted; } }, function () { /* refused: the state shows it */ }); }
	}

	function pause() {
		if (!ensure()) { return; }
		userPaused = true;
		gen++;                      // any autoplay attempt still in flight is now obsolete
		endUnmute();
		write(KEY_PLAYING, "0");
		offGestures();
		a.pause();
	}

	function seek(sec) {
		if (!ensure() || !finite(a.duration)) { return; }
		sec = Number(sec);
		if (!isFinite(sec)) { return; }
		a.currentTime = sec < 0 ? 0 : (sec > a.duration ? a.duration : sec);
	}

	function setVolume(pct) {
		if (!ensure()) { return; }
		var v = Math.max(0, Math.min(100, Math.round(Number(pct))));
		if (!isFinite(v)) { return; }
		a.volume = v / 100;
		a.muted = (v === 0);
		api.autoMuted = false;      // an explicit volume choice cancels the autoplay mute
		write(KEY_VOL, String(v / 100));
	}

	function goTo(i, playNow) {
		if (!ensure()) { return; }
		var n = api.tracks.length;
		i = ((i % n) + n) % n;
		gen++;
		endUnmute();                // a pause caused by changing the source is not a refused unmute
		setTrack(i);
		write(KEY_POS, "0");
		if (playNow) {
			userPaused = false;
			swallow(a.play());
		}
	}

	function step(dir) {
		if (!ensure()) { return; }
		if (api.tracks.length < 2) {
			// One track: previous restarts it, next jumps to its end (which loops or stops, as set).
			if (dir < 0) {
				a.currentTime = 0;
				if (a.paused) { play(); }
			} else if (finite(a.duration)) {
				a.currentTime = a.duration;
			}
			return;
		}
		if (dir < 0 && a.currentTime > 3) { a.currentTime = 0; return; }   // like most players: restart first
		goTo(api.index + dir, true);
	}

	function onEnded() {
		var last = api.index >= api.tracks.length - 1;
		if (api.tracks.length > 1) {
			if (!last) { goTo(api.index + 1, true); }
			else if (settings.loop) { goTo(0, true); }
			else { write(KEY_PLAYING, "0"); }   // the playlist is over: do not start it again on the next page
		} else if (!settings.loop) {
			write(KEY_PLAYING, "0");
		}
		// A single track with loop on never ends (a.loop = true).
	}

	/* ---- Autoplay ------------------------------------------------------------------------------ */
	function start(expect) {
		if (userPaused) { return; }
		if (expect !== undefined && expect !== gen) { return; }   // a newer decision (Next, pause) came first
		var g = ++gen;
		var p = a.play();
		if (p && typeof p.then === "function") {
			p.then(function () {
				if (g !== gen) { return; }
				api.started = !a.muted;
				if (api.started) { offGestures(); }
			}).catch(function (err) {
				// A newer decision (next track, pause) or an interrupted request is not a policy refusal.
				if (g !== gen || userPaused) { return; }
				var name = err && err.name;
				if (name === "AbortError" || name === "NotSupportedError") { return; }
				if (a.volume > 0 && !a.muted) { a.muted = true; api.autoMuted = true; }
				swallow(a.play());   // muted, or fully blocked: wait for an interaction
			});
		} else {
			api.started = true;
		}
	}
	function offGestures() {
		if (!gesturesOn) { return; }
		gesturesOn = false;
		for (var i = 0; i < GESTURES.length; i++) { root.removeEventListener(GESTURES[i], onGesture, true); }
	}
	function onGestures() {
		if (gesturesOn) { return; }
		gesturesOn = true;
		for (var i = 0; i < GESTURES.length; i++) { root.addEventListener(GESTURES[i], onGesture, { capture: true, passive: true }); }
	}
	// Turn the sound on. Browsers only allow it after a click, key press or touch; for a mouse move or a scroll
	// it is tried, and if the browser pauses the audio in response the muted state is put back (see onPause).
	function endUnmute() { unmuting = false; clearTimeout(unmuteTimer); }
	function unmute() {
		unmuting = true;
		unmuteTries = 0;
		unmuteFrom = a.currentTime || 0;
		a.muted = false;
		api.autoMuted = false;
		clearTimeout(unmuteTimer);
		unmuteTimer = setTimeout(checkUnmute, 400);
	}
	// The sound counts as on only when the audio is really moving: unmuted and unpaused is not enough while it is buffering.
	function checkUnmute() {
		if (!unmuting || !a) { return; }
		if (a.muted || userPaused) { unmuting = false; return; }
		if (a.paused) { return; }   // the browser refused: onPause puts the muted state back
		if ((a.currentTime || 0) > unmuteFrom + 0.05) { unmuting = false; api.started = true; offGestures(); return; }
		if (++unmuteTries < 25) { unmuteTimer = setTimeout(checkUnmute, 400); } else { unmuting = false; }
	}
	function onGesture(e) {
		if (!a || userPaused) { return; }
		var strong = !!STRONG[e.type];
		if (api.autoMuted && a.muted) { unmute(); }
		if (a.paused && !api.started && !api.error) {
			// Fully blocked until now. Try again at once for a real gesture, at most four times a second otherwise.
			var now = Date.now();
			if (strong || now - lastTry > 250) {
				lastTry = now;
				var g = ++gen;
				var p = a.play();
				if (p && typeof p.then === "function") {
					p.then(function () { if (g === gen) { api.started = !a.muted; if (api.started) { offGestures(); } } }, function () { /* still blocked: wait for the next gesture */ });
				}
			}
		}
		if (!a.paused && !a.muted && !unmuting) { api.started = true; offGestures(); }
	}
	// The browser paused the audio right after the sound was turned on: that gesture did not count. Go back to
	// muted playback and keep waiting for a real click.
	function onPause() {
		if (unmuting && !userPaused) {
			unmuting = false;
			clearTimeout(unmuteTimer);
			a.muted = true;
			api.autoMuted = true;
			api.started = false;
			swallow(a.play());
		}
	}

	/* ---- Create the single persistent audio object --------------------------------------------- */
	function ensure() {
		if (a) { return a; }
		if (!api.tracks.length || typeof root.Audio !== "function") { return null; }
		try {
			a = new root.Audio();
		} catch (e) { return null; }
		api.audio = a;

		// Which track was playing: only trust the saved one if it is still in the playlist.
		var savedSrc = read(KEY_SRC), startIndex = 0, found = false;
		var savedIdx = num(read(KEY_IDX), -1, -1, api.tracks.length - 1);
		if (savedIdx >= 0 && api.tracks[Math.floor(savedIdx)] && api.tracks[Math.floor(savedIdx)].url === savedSrc) {
			startIndex = Math.floor(savedIdx); found = true;
		} else {
			for (var i = 0; i < api.tracks.length; i++) { if (api.tracks[i].url === savedSrc) { startIndex = i; found = true; break; } }
		}
		var resume = found;
		var play0 = wantsPlay();

		a.preload = play0 ? "auto" : "metadata";
		a.loop = api.tracks.length < 2 && settings.loop;
		api.index = startIndex;
		a.src = api.tracks[startIndex].url;

		var sv = num(read(KEY_VOL), NaN, 0, 1);
		a.volume = isNaN(sv) ? settings.volume : sv;

		var pos = resume ? num(read(KEY_POS), NaN, 0, Infinity) : NaN;
		var wantUrl = api.tracks[startIndex].url;
		function seekSaved() {
			pendingSeek = null;
			if (api.tracks[api.index].url !== wantUrl) { return; }
			if (!isNaN(pos) && pos > 0 && finite(a.duration) && pos < a.duration - 1) { a.currentTime = pos; }
		}
		if (a.readyState >= 1) { seekSaved(); } else { pendingSeek = seekSaved; a.addEventListener("loadedmetadata", seekSaved, { once: true }); }

		a.addEventListener("timeupdate", function () { savePosition(false); });
		// "Music is on" is written when playback really starts (not when it was only asked for).
		a.addEventListener("playing", function () {
			if (!userPaused) { write(KEY_PLAYING, "1"); }
			if (api.error) { api.error = false; fire("fluxplayer:recovered", { index: api.index }); }
		});
		a.addEventListener("seeked", function () { savePosition(true); });
		a.addEventListener("pause", onPause);
		a.addEventListener("ended", onEnded);
		a.addEventListener("error", function () {
			api.error = true;
			fire("fluxplayer:error", { index: api.index });
		});
		root.addEventListener("pagehide", saveAll);

		saveTrack();
		if (play0) {
			onGestures();
			var startGen = gen;   // the autoplay decision belongs to this moment: a later command cancels it
			if (a.readyState >= 2) { start(startGen); } else { a.addEventListener("canplay", function () { start(startGen); }, { once: true }); }
		}
		fire("fluxplayer:track", { index: api.index, track: api.tracks[api.index] });
		return a;
	}

	// The engine starts without waiting for a player on the page when music should be on: autoplay for a new
	// visitor, or music the visitor started earlier in this session.
	function boot() {
		if (settings.tracks.length && wantsPlay()) { ensure(); }
	}
	if (doc.readyState === "loading") { doc.addEventListener("DOMContentLoaded", boot); } else { boot(); }
})(typeof window !== "undefined" ? window : this);
