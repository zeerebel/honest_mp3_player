/*!
 * Flux Player engine 1.0.0 - ONE persistent Audio object on window, driven by the saved playlist.
 * GPL-2.0-or-later. Library-free ES5, no build step.
 *
 * The Audio object lives on `window` (not in the DOM). On themes that load pages with AJAX the window
 * survives navigation, so the music never breaks. On themes that reload the whole page the engine restores
 * the track, position and volume from sessionStorage, which gives a short gap and then the same spot.
 *
 * Autoplay: try with sound; if the browser refuses, play muted and turn the sound on at the first
 * interaction (mouse move, scroll, tap, key). The controller (flux-player-controller.js) only draws state.
 *
 * Settings: data-flux-player-settings on this script tag (JSON), else window.FluxPlayerSettings, else nothing
 * (no tracks: the engine stays idle).
 *
 * API: window.FluxPlayer = { version, settings, tracks, audio, index, autoMuted, started, error,
 *      ensure(), goTo(i, play), next(), prev(), hasPlaylist() }
 * Events (dispatched on window): fluxplayer:track  (detail: { index, track })   fluxplayer:error
 */
(function (root) {
	"use strict";

	var VERSION = "1.0.0";
	var doc = root.document;
	if (!doc) { return; }

	// The window persists across AJAX navigation, and optimizers may include this file twice: run once.
	if (root.FluxPlayer && root.FluxPlayer.__engine) { return; }

	var SCRIPT = doc.currentScript || null;   // captured now: it is null later
	var KEY_POS = "fxp-pos", KEY_VOL = "fxp-volume", KEY_PLAYING = "fxp-playing", KEY_SRC = "fxp-src";
	var GESTURES = ["pointerdown", "touchstart", "keydown", "wheel", "scroll", "click", "mousemove"];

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
	var api = {
		version: VERSION,
		__engine: true,
		settings: settings,
		tracks: settings.tracks,
		audio: null,
		index: 0,
		autoMuted: false,   // true only while muted to satisfy the autoplay policy
		started: false,     // true once audible playback was reached
		error: false,
		hasPlaylist: function () { return settings.tracks.length > 1; },
		ensure: function () { return ensure(); },
		goTo: function (i, play) { goTo(i, play); },
		next: function () { step(1); },
		prev: function () { step(-1); }
	};
	root.FluxPlayer = api;

	var a = null;
	var gesturesOn = false;

	function save() {
		if (!a) { return; }
		write(KEY_POS, String(a.currentTime || 0));
		write(KEY_PLAYING, a.paused ? "0" : "1");
		write(KEY_SRC, api.tracks[api.index] ? api.tracks[api.index].url : "");
	}

	function setTrack(i) {
		api.index = i;
		api.error = false;
		a.src = api.tracks[i].url;
		write(KEY_SRC, api.tracks[i].url);
		fire("fluxplayer:track", { index: i, track: api.tracks[i] });
	}

	function goTo(i, play) {
		if (!ensure()) { return; }
		var n = api.tracks.length;
		i = ((i % n) + n) % n;
		setTrack(i);
		write(KEY_POS, "0");
		if (play) {
			var p = a.play();
			if (p && typeof p.catch === "function") { p.catch(function () { /* blocked: the next gesture starts it */ }); }
		}
	}

	function step(dir) {
		if (!ensure()) { return; }
		if (api.tracks.length < 2) {
			// One track: previous restarts it, next jumps to its end (which loops or stops, as set).
			if (dir < 0) {
				a.currentTime = 0;
				if (a.paused) { var p = a.play(); if (p && p.catch) { p.catch(function () {}); } }
			} else if (a.duration && isFinite(a.duration)) {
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
		}
		// A single track with loop on never ends (a.loop = true); with loop off it simply stops.
	}

	/* ---- Autoplay ------------------------------------------------------------------------------ */
	function start() {
		var p = a.play();
		if (p && typeof p.then === "function") {
			p.then(function () { api.started = !a.muted; })
			 .catch(function () {
				if (a.volume > 0) { a.muted = true; api.autoMuted = true; }
				var q = a.play();
				if (q && q.catch) { q.catch(function () { /* fully blocked: wait for a gesture */ }); }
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
	// First real interaction: unmute the muted stream, and if autoplay was blocked entirely (still paused),
	// start it now. Once it is audibly playing we stop listening, so a later pause is respected.
	function onGesture() {
		if (!a) { return; }
		if (api.autoMuted && a.muted) { a.muted = false; api.autoMuted = false; }
		if (a.paused && !api.started && !api.error) { var p = a.play(); if (p && p.catch) { p.catch(function () {}); } }
		if (!a.paused && !a.muted) { api.started = true; offGestures(); }
	}
	function onGestures() {
		if (gesturesOn) { return; }
		gesturesOn = true;
		for (var i = 0; i < GESTURES.length; i++) { root.addEventListener(GESTURES[i], onGesture, { capture: true, passive: true }); }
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
		var savedSrc = read(KEY_SRC), startIndex = 0;
		for (var i = 0; i < api.tracks.length; i++) { if (api.tracks[i].url === savedSrc) { startIndex = i; break; } }
		var resume = savedSrc !== null && api.tracks[startIndex].url === savedSrc;

		a.preload = settings.autoplay || read(KEY_PLAYING) === "1" ? "auto" : "metadata";
		a.loop = api.tracks.length < 2 && settings.loop;
		api.index = startIndex;
		a.src = api.tracks[startIndex].url;

		var sv = parseFloat(read(KEY_VOL));
		a.volume = (!isNaN(sv) && sv >= 0 && sv <= 1) ? sv : settings.volume;

		var pos = resume ? parseFloat(read(KEY_POS)) : NaN;
		function seekSaved() {
			if (!isNaN(pos) && pos > 0 && a.duration && pos < a.duration - 1) { a.currentTime = pos; }
		}
		if (a.readyState >= 1) { seekSaved(); } else { a.addEventListener("loadedmetadata", seekSaved, { once: true }); }

		a.addEventListener("timeupdate", save);
		a.addEventListener("play", save);
		a.addEventListener("pause", save);
		a.addEventListener("ended", onEnded);
		a.addEventListener("error", function () {
			api.error = true;
			fire("fluxplayer:error", { index: api.index });
		});
		root.addEventListener("pagehide", save);

		// Autoplay, or the visitor had started the music earlier in this session.
		if (settings.autoplay || read(KEY_PLAYING) === "1") {
			onGestures();
			if (a.readyState >= 2) { start(); } else { a.addEventListener("canplay", start, { once: true }); }
		}
		fire("fluxplayer:track", { index: api.index, track: api.tracks[api.index] });
		return a;
	}

	// With autoplay on, the engine starts without waiting for a player on the page.
	function boot() {
		if (settings.autoplay && settings.tracks.length) { ensure(); }
	}
	if (doc.readyState === "loading") { doc.addEventListener("DOMContentLoaded", boot); } else { boot(); }
})(typeof window !== "undefined" ? window : this);
