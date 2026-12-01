/*!
 * Flux Player controller 1.0.0 - draws the player UI and maps it to the persistent engine (window.FluxPlayer).
 * GPL-2.0-or-later. Library-free ES5. UI only: it owns no audio, autoplay or position logic.
 *
 * Every element with [data-fxp-root] is bound once (shortcode, block, bar). A MutationObserver binds players
 * that appear later (AJAX navigation swaps the content) and lets go of players that were removed, so listeners
 * on the shared audio object never pile up. The UI stays hidden (CSS) until it is bound to a running engine.
 */
(function (root) {
	"use strict";

	var doc = root.document;
	if (!doc) { return; }
	if (root.__fluxPlayerController) { return; }
	root.__fluxPlayerController = true;

	var PLAY = '<path d="M8 5v14l11-7z"/>';
	var PAUSE = '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>';
	var VOL_HIGH = '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z"/>';
	var VOL_LOW = '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z"/>';
	var VOL_MUTE = '<path d="M16.5 12A4.5 4.5 0 0 0 14 8v2.18l2.45 2.45c.03-.2.05-.41.05-.63zM19 12c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.93 8.93 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.17v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73 12 10.73 4.27 3zM12 4 9.91 6.09 12 8.18V4z"/>';
	var KEY_VOL = "fxp-volume";

	var bindings = [];

	function fmt(s) {
		if (isNaN(s) || !isFinite(s)) { return "0:00"; }
		var m = Math.floor(s / 60), sec = Math.floor(s % 60);
		return m + ":" + (sec < 10 ? "0" : "") + sec;
	}
	function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }

	function bind(rootEl, engine, audio) {
		var q = function (n) { return rootEl.querySelector('[data-fxp="' + n + '"]'); };
		var el = {
			title: q("title"), artist: q("artist"), prev: q("prev"), play: q("play"), playSvg: q("play-svg"), next: q("next"),
			cur: q("cur"), dur: q("dur"), scrubber: q("scrubber"), track: q("track"), fill: q("fill"), handle: q("handle"),
			volBtn: q("vol-btn"), volSvg: q("vol-svg"), volPop: q("vol-pop"), volPct: q("vol-pct"),
			volScrubber: q("vol-scrubber"), volTrack: q("vol-track"), volFill: q("vol-fill"), volHandle: q("vol-handle")
		};
		if (!el.play || !el.scrubber || !el.track) { return null; }
		var labelPlay = rootEl.getAttribute("data-label-play") || "Play";
		var labelPause = rootEl.getAttribute("data-label-pause") || "Pause";
		var labelOf = rootEl.getAttribute("data-label-of") || "of";
		var dragging = false, draggingVol = false;
		var reg = [];

		function on(target, evt, fn, opts) {
			target.addEventListener(evt, fn, opts);
			reg.push([target, evt, fn, opts]);
		}

		function setProgress(pct) {
			el.fill.style.width = pct + "%";
			el.handle.style.left = pct + "%";
		}
		function setVolumeUI(pct) {
			el.volFill.style.height = pct + "%";
			el.volHandle.style.bottom = pct + "%";
			el.volPct.textContent = String(Math.round(pct));
			el.volSvg.innerHTML = pct === 0 ? VOL_MUTE : (pct < 50 ? VOL_LOW : VOL_HIGH);
			el.volScrubber.setAttribute("aria-valuenow", String(Math.round(pct)));
		}
		function setPlaying(playing) {
			el.playSvg.innerHTML = playing ? PAUSE : PLAY;
			el.play.setAttribute("aria-label", playing ? labelPause : labelPlay);
		}
		function showTrack() {
			var t = engine.tracks[engine.index];
			if (!t) { return; }
			if (el.title) { el.title.textContent = t.title; }
			if (el.artist) { el.artist.textContent = t.artist; }
		}
		function progressText() {
			el.scrubber.setAttribute("aria-valuenow", String(Math.round(audio.duration ? (audio.currentTime / audio.duration) * 100 : 0)));
			el.scrubber.setAttribute("aria-valuetext", fmt(audio.currentTime) + " " + labelOf + " " + fmt(audio.duration));
		}
		// Reflect the engine's live state at once: audio may already be playing from an earlier page.
		function sync() {
			var displayMuted = audio.muted && !engine.autoMuted;   // the autoplay mute is not "muted" to the visitor
			setVolumeUI(displayMuted ? 0 : audio.volume * 100);
			if (audio.duration) {
				el.dur.textContent = fmt(audio.duration);
				setProgress((audio.currentTime / audio.duration) * 100);
			} else {
				el.dur.textContent = "0:00";
				setProgress(0);
			}
			el.cur.textContent = fmt(audio.currentTime || 0);
			setPlaying(!audio.paused && !audio.ended);
			showTrack();
			progressText();
			rootEl.setAttribute("data-fxp-state", engine.error ? "error" : "ready");
		}

		function seekFromX(x) {
			var r = el.track.getBoundingClientRect();
			if (!r.width) { return; }
			var ratio = clamp((x - r.left) / r.width, 0, 1);
			if (audio.duration) { audio.currentTime = ratio * audio.duration; }
		}
		function applyVolume(pct) {
			var v = clamp(Math.round(pct), 0, 100);
			audio.volume = v / 100;
			audio.muted = (v === 0);
			engine.autoMuted = false;   // an explicit volume action cancels the autoplay mute
			setVolumeUI(v);
			try { root.sessionStorage.setItem(KEY_VOL, String(v / 100)); } catch (e) { /* ignore */ }
		}
		function volFromY(y) {
			var r = el.volTrack.getBoundingClientRect();
			if (!r.height) { return; }
			var pct = clamp((r.bottom - y) / r.height, 0, 1) * 100;
			applyVolume(pct);
		}
		function openVol() { el.volPop.classList.add("is-open"); el.volBtn.classList.add("is-open"); el.volBtn.setAttribute("aria-expanded", "true"); }
		function closeVol() { el.volPop.classList.remove("is-open"); el.volBtn.classList.remove("is-open"); el.volBtn.setAttribute("aria-expanded", "false"); }
		function endDrag() { dragging = false; draggingVol = false; }

		// Volume popover
		on(el.volBtn, "click", function (e) {
			e.stopPropagation();
			if (el.volPop.classList.contains("is-open")) { closeVol(); } else { openVol(); }
		});
		on(el.volPop, "click", function (e) { e.stopPropagation(); });
		on(doc, "click", closeVol);
		on(doc, "keydown", function (e) { if (e.key === "Escape") { closeVol(); } });

		// Dragging with pointer events (mouse, touch and pen). A drag also ends on cancel and on window blur,
		// so a lost button release can never leave the scrubber stuck.
		on(el.volScrubber, "pointerdown", function (e) { e.stopPropagation(); draggingVol = true; volFromY(e.clientY); });
		on(el.scrubber, "pointerdown", function (e) { dragging = true; seekFromX(e.clientX); });
		on(doc, "pointermove", function (e) {
			if (draggingVol) { volFromY(e.clientY); }
			if (dragging) { seekFromX(e.clientX); }
		});
		on(doc, "pointerup", endDrag);
		on(doc, "pointercancel", endDrag);
		on(root, "blur", endDrag);

		// Keyboard
		on(el.scrubber, "keydown", function (e) {
			if (!audio.duration) { return; }
			var step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 5 : (e.key === "ArrowLeft" || e.key === "ArrowDown" ? -5 : 0);
			if (e.key === "Home") { audio.currentTime = 0; e.preventDefault(); return; }
			if (e.key === "End") { audio.currentTime = Math.max(0, audio.duration - 1); e.preventDefault(); return; }
			if (!step) { return; }
			audio.currentTime = clamp(audio.currentTime + step, 0, audio.duration);
			e.preventDefault();
		});
		on(el.volScrubber, "keydown", function (e) {
			var cur = Math.round((audio.muted && !engine.autoMuted ? 0 : audio.volume) * 100);
			var step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 5 : (e.key === "ArrowLeft" || e.key === "ArrowDown" ? -5 : 0);
			if (!step) { return; }
			applyVolume(cur + step);
			e.preventDefault();
		});

		// Engine state -> UI
		on(audio, "loadedmetadata", function () { el.dur.textContent = fmt(audio.duration); progressText(); });
		on(audio, "durationchange", function () { el.dur.textContent = fmt(audio.duration); });
		on(audio, "timeupdate", function () {
			if (!audio.duration) { return; }
			if (!dragging) { setProgress((audio.currentTime / audio.duration) * 100); }
			el.cur.textContent = fmt(audio.currentTime);
			progressText();
		});
		on(audio, "ended", function () {
			if (engine.tracks.length < 2) { setPlaying(false); setProgress(0); el.cur.textContent = "0:00"; }
		});
		on(audio, "play", function () { setPlaying(true); });
		on(audio, "pause", function () { setPlaying(false); });
		on(audio, "volumechange", function () {
			var displayMuted = audio.muted && !engine.autoMuted;
			setVolumeUI(displayMuted ? 0 : audio.volume * 100);
		});
		on(root, "fluxplayer:track", function () { showTrack(); setProgress(0); el.cur.textContent = "0:00"; el.dur.textContent = fmt(audio.duration); });
		on(root, "fluxplayer:error", function () { rootEl.setAttribute("data-fxp-state", "error"); });
		on(root, "pageshow", function (e) { if (e.persisted) { sync(); } });

		// Buttons
		on(el.play, "click", function () {
			if (!audio.paused && !audio.ended) {
				audio.pause();
			} else {
				// A direct click on play is a gesture: clear any autoplay mute.
				if (audio.muted && audio.volume > 0 && engine.autoMuted) { audio.muted = false; engine.autoMuted = false; }
				var p = audio.play();
				if (p && p.catch) { p.catch(function () {}); }
			}
		});
		on(el.prev, "click", function () { engine.prev(); });
		on(el.next, "click", function () { engine.next(); });

		sync();
		rootEl.setAttribute("data-fxp-ready", "");
		return {
			root: rootEl,
			unbind: function () {
				for (var i = 0; i < reg.length; i++) {
					try { reg[i][0].removeEventListener(reg[i][1], reg[i][2], reg[i][3]); } catch (e) { /* ignore */ }
				}
				reg = [];
			}
		};
	}

	function connected(el) { return el.isConnected !== undefined ? el.isConnected : doc.documentElement.contains(el); }

	function scan() {
		// Let go of players that were removed from the page.
		for (var i = bindings.length - 1; i >= 0; i--) {
			if (!connected(bindings[i].root)) { bindings[i].unbind(); bindings.splice(i, 1); }
		}
		var fresh = doc.querySelectorAll("[data-fxp-root]:not([data-fxp-bound])");
		if (!fresh.length) { return; }
		var engine = root.FluxPlayer;
		var audio = engine && engine.__engine ? engine.ensure() : null;
		if (!audio) { return; }   // no engine or no tracks: the UI stays hidden, nothing else happens
		for (var j = 0; j < fresh.length; j++) {
			fresh[j].setAttribute("data-fxp-bound", "");
			var b = null;
			try { b = bind(fresh[j], engine, audio); } catch (e) { b = null; }
			if (b) { bindings.push(b); }
		}
	}

	var pending = false;
	function schedule() {
		if (pending) { return; }
		pending = true;
		var run = function () { pending = false; try { scan(); } catch (e) { /* never break the page */ } };
		if (typeof root.requestAnimationFrame === "function") { root.requestAnimationFrame(run); } else { root.setTimeout(run, 16); }
	}

	function start() {
		scan();
		if (typeof root.MutationObserver === "function") {
			new root.MutationObserver(schedule).observe(doc.documentElement, { childList: true, subtree: true });
		}
	}
	if (doc.readyState === "loading") { doc.addEventListener("DOMContentLoaded", start); } else { start(); }
})(typeof window !== "undefined" ? window : this);
