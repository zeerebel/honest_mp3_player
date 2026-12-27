/*!
 * Flux Player controller 1.1.1 - draws the player UI and sends the visitor's commands to the persistent engine
 * (window.FluxPlayer). GPL-2.0-or-later. Library-free ES5.
 *
 * It only reads the audio object; every change (play, pause, seek, volume, track) goes through the engine.
 *
 * Every element with [data-fxp-root] gets its own binding (shortcode, block, bar). A MutationObserver looks
 * only at added and removed nodes that are, or contain, a player or one of its controls, so unrelated page
 * changes do not trigger a rescan (the observer still receives them and skips them). It binds players that appear
 * (AJAX navigation swaps the content), rebinds a player whose inner markup was replaced, and releases the
 * listeners of players that were removed. A player is shown only after it is bound to a running engine.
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
	// Everything a player needs. If one is missing the markup is left alone and nothing is registered.
	var REQUIRED = ["prev", "play", "play-svg", "next", "cur", "dur", "scrubber", "track", "fill", "handle", "vol-btn", "vol-svg", "vol-pop", "vol-pct", "vol-scrubber", "vol-track", "vol-fill", "vol-handle"];

	var bindings = [];

	function fmt(s) {
		if (isNaN(s) || !isFinite(s)) { return "0:00"; }
		var m = Math.floor(s / 60), sec = Math.floor(s % 60);
		return m + ":" + (sec < 10 ? "0" : "") + sec;
	}
	function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
	function finite(d) { return typeof d === "number" && isFinite(d) && d > 0; }

	function bind(rootEl, engine, audio) {
		var el = {};
		for (var i = 0; i < REQUIRED.length; i++) {
			el[REQUIRED[i]] = rootEl.querySelector('[data-fxp="' + REQUIRED[i] + '"]');
			if (!el[REQUIRED[i]]) { return null; }
		}
		el.title = rootEl.querySelector('[data-fxp="title"]');
		el.artist = rootEl.querySelector('[data-fxp="artist"]');
		var labelPlay = rootEl.getAttribute("data-label-play") || "Play";
		var labelPause = rootEl.getAttribute("data-label-pause") || "Pause";
		var labelOf = rootEl.getAttribute("data-label-of") || "of";
		var dragging = false, draggingVol = false, pointerId = null;
		var reg = [];

		function on(target, evt, fn, opts) {
			target.addEventListener(evt, fn, opts);
			reg.push([target, evt, fn, opts]);
		}
		function release() {
			for (var k = 0; k < reg.length; k++) {
				try { reg[k][0].removeEventListener(reg[k][1], reg[k][2], reg[k][3]); } catch (e) { /* ignore */ }
			}
			reg = [];
		}

		function setProgress(pct) {
			el.fill.style.width = pct + "%";
			el.handle.style.left = pct + "%";
		}
		function setVolumeUI(pct) {
			el["vol-fill"].style.height = pct + "%";
			el["vol-handle"].style.bottom = pct + "%";
			el["vol-pct"].textContent = String(Math.round(pct));
			el["vol-svg"].innerHTML = pct === 0 ? VOL_MUTE : (pct < 50 ? VOL_LOW : VOL_HIGH);
			el["vol-scrubber"].setAttribute("aria-valuenow", String(Math.round(pct)));
		}
		function setPlaying(playing) {
			el["play-svg"].innerHTML = playing ? PAUSE : PLAY;
			el.play.setAttribute("aria-label", playing ? labelPause : labelPlay);
		}
		function showTrack() {
			var t = engine.tracks[engine.index];
			if (!t) { return; }
			if (el.title) { el.title.textContent = t.title; }
			if (el.artist) { el.artist.textContent = t.artist; }
		}
		function setState() { rootEl.setAttribute("data-fxp-state", engine.error ? "error" : "ready"); }
		function progressText() {
			var d = audio.duration;
			el.scrubber.setAttribute("aria-valuenow", String(finite(d) ? Math.round((audio.currentTime / d) * 100) : 0));
			el.scrubber.setAttribute("aria-valuetext", fmt(audio.currentTime) + " " + labelOf + " " + (finite(d) ? fmt(d) : "--:--"));
			el.scrubber.setAttribute("aria-disabled", finite(d) ? "false" : "true");
		}
		function volumePct() { return Math.round((audio.muted && !engine.autoMuted ? 0 : audio.volume) * 100); }
		// Reflect the engine's live state at once: audio may already be playing from an earlier page.
		function sync() {
			setVolumeUI(volumePct());
			if (finite(audio.duration)) {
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
			setState();
		}

		function seekFromX(x) {
			var r = el.track.getBoundingClientRect();
			if (!r.width || !finite(audio.duration)) { return; }
			var ratio = clamp((x - r.left) / r.width, 0, 1);
			engine.seek(ratio * audio.duration);
			// Draw the playhead at the pointer now: a paused player sends no timeupdate while it is dragged.
			setProgress(ratio * 100);
			el.cur.textContent = fmt(ratio * audio.duration);
			progressText();
		}
		function volFromY(y) {
			var r = el["vol-track"].getBoundingClientRect();
			if (!r.height) { return; }
			engine.setVolume(clamp((r.bottom - y) / r.height, 0, 1) * 100);
		}
		function openVol() { el["vol-pop"].classList.add("is-open"); el["vol-btn"].classList.add("is-open"); el["vol-btn"].setAttribute("aria-expanded", "true"); }
		function closeVol(returnFocus) {
			var had = el["vol-pop"].contains(doc.activeElement);
			el["vol-pop"].classList.remove("is-open"); el["vol-btn"].classList.remove("is-open"); el["vol-btn"].setAttribute("aria-expanded", "false");
			if (returnFocus && had) { try { el["vol-btn"].focus(); } catch (e) { /* ignore */ } }
		}
		function endDrag() {
			var was = dragging;
			dragging = false; draggingVol = false; pointerId = null;
			if (was && finite(audio.duration)) { setProgress((audio.currentTime / audio.duration) * 100); }
		}
		function releaseCapture(node) { try { if (pointerId !== null && node.releasePointerCapture) { node.releasePointerCapture(pointerId); } } catch (e) { /* ignore */ } }

		try {
			// Volume popover
			on(el["vol-btn"], "click", function (e) {
				e.stopPropagation();
				if (el["vol-pop"].classList.contains("is-open")) { closeVol(); } else { openVol(); }
			});
			on(el["vol-pop"], "click", function (e) { e.stopPropagation(); });
			on(doc, "click", function () { closeVol(); });
			on(doc, "keydown", function (e) { if (e.key === "Escape") { closeVol(true); } });

			// Dragging with pointer events. A drag belongs to the pointer that started it, and also ends on cancel,
			// lost capture and window blur, so a lost button release can never leave a slider stuck.
			on(el.scrubber, "pointerdown", function (e) {
				if (dragging || draggingVol) { return; }
				dragging = true; pointerId = e.pointerId;
				try { if (el.scrubber.setPointerCapture) { el.scrubber.setPointerCapture(e.pointerId); } } catch (err) { /* ignore */ }
				seekFromX(e.clientX);
			});
			on(el["vol-scrubber"], "pointerdown", function (e) {
				e.stopPropagation();
				if (dragging || draggingVol) { return; }
				draggingVol = true; pointerId = e.pointerId;
				try { if (el["vol-scrubber"].setPointerCapture) { el["vol-scrubber"].setPointerCapture(e.pointerId); } } catch (err) { /* ignore */ }
				volFromY(e.clientY);
			});
			on(doc, "pointermove", function (e) {
				if (e.pointerId !== pointerId) { return; }
				if (draggingVol) { volFromY(e.clientY); }
				if (dragging) { seekFromX(e.clientX); }
			});
			function up(e) { if (e.pointerId === pointerId) { releaseCapture(el.scrubber); releaseCapture(el["vol-scrubber"]); endDrag(); } }
			on(doc, "pointerup", up);
			on(doc, "pointercancel", up);
			on(el.scrubber, "lostpointercapture", up);
			on(el["vol-scrubber"], "lostpointercapture", up);
			on(root, "blur", endDrag);

			// Keyboard
			on(el.scrubber, "keydown", function (e) {
				if (!finite(audio.duration)) { return; }
				if (e.key === "Home") { engine.seek(0); e.preventDefault(); return; }
				if (e.key === "End") { engine.seek(audio.duration - Math.min(1, audio.duration / 10)); e.preventDefault(); return; }
				var step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 5 : (e.key === "ArrowLeft" || e.key === "ArrowDown" ? -5 : 0);
				if (!step) { return; }
				engine.seek(audio.currentTime + step);
				e.preventDefault();
			});
			on(el["vol-scrubber"], "keydown", function (e) {
				var cur = volumePct();
				if (e.key === "Home") { engine.setVolume(0); e.preventDefault(); return; }
				if (e.key === "End") { engine.setVolume(100); e.preventDefault(); return; }
				var step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 5 : (e.key === "ArrowLeft" || e.key === "ArrowDown" ? -5 : 0);
				if (!step) { return; }
				engine.setVolume(cur + step);
				e.preventDefault();
			});

			// Engine state -> UI
			on(audio, "loadedmetadata", function () { el.dur.textContent = fmt(audio.duration); progressText(); });
			on(audio, "durationchange", function () { el.dur.textContent = fmt(audio.duration); progressText(); });
			on(audio, "timeupdate", function () {
				if (!finite(audio.duration)) { return; }
				if (!dragging) { setProgress((audio.currentTime / audio.duration) * 100); }
				el.cur.textContent = fmt(audio.currentTime);
				progressText();
			});
			on(audio, "ended", function () {
				if (engine.tracks.length < 2) { setPlaying(false); setProgress(0); el.cur.textContent = "0:00"; }
			});
			on(audio, "play", function () { setPlaying(true); });
			on(audio, "pause", function () { setPlaying(false); });
			on(audio, "volumechange", function () { setVolumeUI(volumePct()); });
			on(root, "fluxplayer:track", function () { showTrack(); setProgress(0); el.cur.textContent = "0:00"; el.dur.textContent = fmt(audio.duration); setState(); });
			on(root, "fluxplayer:error", setState);
			on(root, "fluxplayer:recovered", setState);
			on(root, "pageshow", function (e) { if (e.persisted) { sync(); } });

			// Buttons: only commands, the engine does the work
			on(el.play, "click", function () {
				if (!audio.paused && !audio.ended && !engine.error) { engine.pause(); } else { engine.play(); }
			});
			on(el.prev, "click", function () { engine.prev(); });
			on(el.next, "click", function () { engine.next(); });

			sync();
		} catch (err) {
			release();   // nothing is left registered if the markup was not what we expected
			return null;
		}
		rootEl.removeAttribute("hidden");
		rootEl.setAttribute("data-fxp-ready", "");

		// The bottom bar can ask for room under the page: an empty element as tall as the bar is added at the end of
		// the page, so the theme's own padding and margins are not touched. A failure here only means no spacer.
		var ro = null, spacer = null;
		if (rootEl.getAttribute("data-bar-space") === "1" && doc.body) {
			try {
				spacer = doc.createElement("div");
				spacer.setAttribute("data-fxp-spacer", "");
				spacer.setAttribute("aria-hidden", "true");
				spacer.style.cssText = "height:0;margin:0;padding:0;border:0;pointer-events:none";
				doc.body.appendChild(spacer);
				var apply = function () { spacer.style.height = Math.ceil(rootEl.getBoundingClientRect().height) + "px"; };
				apply();
				if (typeof root.ResizeObserver === "function") { ro = new root.ResizeObserver(apply); ro.observe(rootEl); }
			} catch (e2) { /* no spacer: the bar still works */ }
		}
		var nodes = [];
		for (var n = 0; n < REQUIRED.length; n++) { nodes.push(el[REQUIRED[n]]); }
		return {
			root: rootEl,
			// False when the player's inner markup was replaced: the controls we are bound to are no longer in it.
			valid: function () {
				for (var v = 0; v < nodes.length; v++) { if (!rootEl.contains(nodes[v])) { return false; } }
				return true;
			},
			unbind: function () {
				release();
				if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } }
				if (spacer && spacer.parentNode) { spacer.parentNode.removeChild(spacer); }
				rootEl.removeAttribute("data-fxp-ready");
				rootEl.setAttribute("hidden", "");
			}
		};
	}

	function connected(el) { return el.isConnected !== undefined ? el.isConnected : doc.documentElement.contains(el); }
	function isBound(el) {
		for (var i = 0; i < bindings.length; i++) { if (bindings[i].root === el) { return true; } }
		return false;
	}

	function scan() {
		// Let go of players that were removed from the page. The registry, not an attribute, says what is bound.
		for (var i = bindings.length - 1; i >= 0; i--) {
			if (!connected(bindings[i].root) || !bindings[i].valid()) { bindings[i].unbind(); bindings.splice(i, 1); }
		}
		var all = doc.querySelectorAll("[data-fxp-root]");
		var fresh = [];
		for (var j = 0; j < all.length; j++) { if (!isBound(all[j])) { fresh.push(all[j]); } }
		if (!fresh.length) { return; }
		var engine = root.FluxPlayer;
		var audio = engine && engine.__engine ? engine.ensure() : null;
		if (!audio) { return; }   // no engine or no tracks: the UI stays hidden, nothing else happens
		for (var k = 0; k < fresh.length; k++) {
			var b = null;
			try { b = bind(fresh[k], engine, audio); } catch (e) { b = null; }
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

	// Only nodes that are, or contain, a player matter.
	function touchesPlayer(list) {
		for (var i = 0; i < list.length; i++) {
			var n = list[i];
			if (n.nodeType !== 1) { continue; }
			if ((n.hasAttribute && (n.hasAttribute("data-fxp-root") || n.hasAttribute("data-fxp"))) || (n.querySelector && n.querySelector("[data-fxp-root], [data-fxp]"))) { return true; }
		}
		return false;
	}
	function onMutations(records) {
		for (var i = 0; i < records.length; i++) {
			if (touchesPlayer(records[i].addedNodes) || touchesPlayer(records[i].removedNodes)) { schedule(); return; }
		}
	}

	function start() {
		scan();
		if (typeof root.MutationObserver === "function") {
			new root.MutationObserver(onMutations).observe(doc.documentElement, { childList: true, subtree: true });
		}
	}
	if (doc.readyState === "loading") { doc.addEventListener("DOMContentLoaded", start); } else { start(); }
})(typeof window !== "undefined" ? window : this);
