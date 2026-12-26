/*
 * Flux Player: browser tests (Playwright, Chromium only). Run via tests/run.sh or: node tests/browser.test.js
 * Firefox and WebKit are NOT exercised. Audio is silent generated WAV (tests/server.js), software audio only.
 */
"use strict";
var playwright = require("playwright");
var server = require("./server");

var PORT = parseInt(process.env.FLUXPLAYER_TEST_PORT || "9236", 10);
var BASE = "http://127.0.0.1:" + PORT;
var ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, "i") : null;

var tests = [], checks = 0;
function test(name, fn) { tests.push({ name: name, fn: fn }); }
function ok(c, m) { checks++; if (!c) { throw new Error(m || "assertion failed"); } }
function eq(a, b, m) { checks++; if (JSON.stringify(a) !== JSON.stringify(b)) { throw new Error((m || "not equal") + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b)); } }
function near(a, b, tol, m) { checks++; if (!(Math.abs(a - b) <= tol)) { throw new Error((m || "not near") + ": got " + a + ", expected " + b + " +/- " + tol); } }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function until(page, expr, ms) {
	var end = Date.now() + (ms || 4000);
	while (Date.now() < end) { if (await page.evaluate(expr)) { return true; } await sleep(40); }
	return false;
}

var browsers = {};   // "allowed": autoplay with sound permitted; "blocked": a user gesture is required (the real-world default)
async function launch(kind) {
	if (!browsers[kind]) {
		browsers[kind] = await playwright.chromium.launch({ args: ["--autoplay-policy=" + (kind === "allowed" ? "no-user-gesture-required" : "document-user-activation-required")] });
	}
	return browsers[kind];
}

// opts.policy "allowed" (default) | "blocked"; opts.ctx: context options; opts.init: init script
async function open(q, opts) {
	opts = opts || {};
	var browser = await launch(opts.policy || "allowed");
	var context = await browser.newContext(Object.assign({ viewport: { width: 1000, height: 700 } }, opts.ctx || {}));
	var page = await context.newPage();
	page.ctx = context;
	page.errors = [];
	page.on("pageerror", function (e) { page.errors.push("pageerror: " + e.message); });
	page.on("console", function (m) {
		// A track that does not exist makes the browser log the failed request: that is the scenario, not a script error.
		if (m.type() === "error" && !/Failed to load resource/.test(m.text())) { page.errors.push("console: " + m.text()); }
	});
	if (opts.init) { await page.addInitScript(opts.init); }
	if (opts.before) { await opts.before(page); }
	var qs = Object.keys(q || {}).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(q[k]); }).join("&");
	await page.goto(BASE + "/page" + (qs ? "?" + qs : ""), { waitUntil: "load" });
	page.url0 = BASE + "/page" + (qs ? "?" + qs : "");
	page.done = async function (allowErrors) {
		var errs = page.errors.slice();
		await context.close();
		if (!allowErrors) { eq(errs, [], "console/page errors"); }
	};
	return page;
}
function ready(page) { return until(page, "!!document.querySelector('[data-fxp-root][data-fxp-ready]')"); }
function audio(page, expr) { return page.evaluate("(function(){var a=window.FluxPlayer&&window.FluxPlayer.audio;return a?(" + expr + "):null})()"); }
function title(page) { return page.evaluate(function () { return document.querySelector("[data-fxp-root] [data-fxp='title']").textContent; }); }
function cfg(o) { return JSON.stringify(o); }
var PORT_URL = function (n) { return "http://127.0.0.1:" + PORT + "/audio/" + n + ".wav"; };
function tracks(names) {
	return names.map(function (n, i) { return { url: PORT_URL(n), title: "Song " + n.toUpperCase(), artist: "Artist " + (i + 1) }; });
}

/* ---------------- basics ---------------- */
test("shortcode player: bound to the engine, shows the first track, play and pause work, time advances", async function () {
	var page = await open({});
	ok(await ready(page), "player is shown only once it is bound");
	eq(await title(page), "First Song");
	eq(await audio(page, "a.paused"), true, "no autoplay by default");
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused"), "playing");
	ok(await until(page, "window.FluxPlayer.audio.currentTime > 0.4", 5000), "time advances");
	eq(await page.getAttribute("[data-fxp='play']", "aria-label"), "Pause");
	ok(await until(page, "document.querySelector('[data-fxp=cur]').textContent !== '0:00'", 4000), "elapsed time text updates");
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio.paused"), "paused");
	ok(await until(page, "document.querySelector('[data-fxp=play]').getAttribute('aria-label') === 'Play'"), "label back to Play");
	await page.done();
});

test("no JavaScript: the player stays hidden, nothing dead is shown, no errors", async function () {
	var page = await open({ nojs: "1" });
	eq(await page.evaluate("getComputedStyle(document.querySelector('[data-fxp-root]')).display"), "none");
	await page.done();
});

test("engine script missing: the controller leaves the player hidden and touches nothing", async function () {
	var page = await open({ noengine: "1" });
	await sleep(300);
	eq(await page.evaluate("getComputedStyle(document.querySelector('[data-fxp-root]')).display"), "none");
	eq(await page.evaluate("document.querySelector('[data-fxp-root]').hasAttribute('data-fxp-ready')"), false);
	await page.done();
});

test("settings carriers: data attribute, then the inline global, then nothing (idle, hidden, no errors)", async function () {
	var a = await open({});
	ok(await ready(a), "data attribute + global");
	await a.done();
	var b = await open({ nodata: "1" });
	ok(await ready(b), "inline global alone is enough");
	eq(await title(b), "First Song");
	await b.done();
	var c = await open({ nosettings: "1" });
	await sleep(300);
	eq(await c.evaluate("getComputedStyle(document.querySelector('[data-fxp-root]')).display"), "none", "no settings: stays hidden");
	eq(await c.evaluate("window.FluxPlayer.audio"), null, "no audio object created");
	await c.done();
});

/* ---------------- playlist ---------------- */
test("playlist: next, previous (restart first), track end advances, loop wraps, no loop stops", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.click("[data-fxp='next']");
	ok(await until(page, "window.FluxPlayer.index === 1"), "next goes to track 2");
	ok(await until(page, "isFinite(window.FluxPlayer.audio.duration)"), "metadata loaded");
	eq(await title(page), "Second Song");
	ok(await until(page, "!window.FluxPlayer.audio.paused"), "next starts playing");
	await sleep(3500);
	await page.click("[data-fxp='prev']");   // past 3 s: restarts the track
	eq(await page.evaluate("window.FluxPlayer.index"), 1, "previous restarts first");
	near(await audio(page, "a.currentTime"), 0, 1.2, "restarted");
	await page.click("[data-fxp='prev']");   // now within 3 s: goes back
	ok(await until(page, "window.FluxPlayer.index === 0"), "previous goes back");
	ok(await until(page, "isFinite(window.FluxPlayer.audio.duration)"), "metadata loaded");
	await audio(page, "(a.currentTime = a.duration - 0.4, 1)");
	ok(await until(page, "window.FluxPlayer.index === 1", 4000), "end of a track starts the next one");
	await page.evaluate("window.FluxPlayer.goTo(2, true)");
	ok(await until(page, "isFinite(window.FluxPlayer.audio.duration) && window.FluxPlayer.audio.duration < 9"), "metadata of track 3");
	await audio(page, "(a.currentTime = a.duration - 0.4, 1)");
	ok(await until(page, "window.FluxPlayer.index === 0", 4000), "after the last track the loop starts again");
	await page.done();
	var once = await open({ cfg: cfg({ tracks: tracks(["a", "c"]), loop: 0 }) });
	ok(await ready(once));
	await once.evaluate("window.FluxPlayer.goTo(1, true)");
	ok(await until(once, "isFinite(window.FluxPlayer.audio.duration) && window.FluxPlayer.audio.duration < 9"), "metadata");
	await audio(once, "(a.currentTime = a.duration - 0.4, 1)");
	ok(await until(once, "window.FluxPlayer.audio.ended || window.FluxPlayer.audio.paused", 4000), "loop off: stops after the last track");
	eq(await once.evaluate("window.FluxPlayer.index"), 1);
	await once.done();
});

test("single track: loops by default, previous restarts it, next jumps to the end and loops", async function () {
	var page = await open({ cfg: cfg({ tracks: tracks(["a"]) }) });
	ok(await ready(page));
	eq(await audio(page, "a.loop"), true);
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio.currentTime > 0.5", 4000));
	await page.click("[data-fxp='prev']");
	near(await audio(page, "a.currentTime"), 0, 1, "previous restarts");
	await page.click("[data-fxp='next']");
	ok(await until(page, "window.FluxPlayer.audio.currentTime < 2 && !window.FluxPlayer.audio.paused", 4000), "still playing after jumping to the end (looped)");
	await page.done();
	var off = await open({ cfg: cfg({ tracks: tracks(["a"]), loop: 0 }) });
	ok(await ready(off));
	eq(await audio(off, "a.loop"), false);
	await off.done();
});

/* ---------------- persistence ---------------- */
var COUNT_LISTENERS = "(function(){var add=EventTarget.prototype.addEventListener,rem=EventTarget.prototype.removeEventListener;window.__net={};function key(t,e){return e;}" +
	"EventTarget.prototype.addEventListener=function(t,f,o){if(this instanceof HTMLMediaElement){window.__net[t]=(window.__net[t]||0)+1;}return add.call(this,t,f,o);};" +
	"EventTarget.prototype.removeEventListener=function(t,f,o){if(this instanceof HTMLMediaElement){window.__net[t]=(window.__net[t]||0)-1;}return rem.call(this,t,f,o);};})();";

test("AJAX page swap: the same Audio object keeps playing, the new player binds, listeners do not pile up", async function () {
	var page = await open({}, { init: COUNT_LISTENERS });
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio.currentTime > 0.6", 5000));
	await page.evaluate("window.FluxPlayer.audio.__mark = 'same'");
	var markup = await page.evaluate("document.querySelector('[data-fxp-root]').outerHTML");
	var baseline = null;
	for (var i = 0; i < 6; i++) {
		var before = await audio(page, "a.currentTime");
		await page.evaluate(function (html) {
			document.getElementById("content").innerHTML = html + "<p>page " + Math.random() + "</p>";
		}, markup.replace(/ data-fxp-ready=""/, ""));
		ok(await ready(page), "swap " + i + ": the new player is bound");
		ok(await until(page, "document.querySelectorAll('[data-fxp-root]').length === 1"), "one player");
		var after = await audio(page, "a.currentTime");
		ok(after >= before, "swap " + i + ": position did not reset (" + before + " -> " + after + ")");
		eq(await audio(page, "a.__mark"), "same", "same Audio object");
		eq(await audio(page, "a.paused"), false, "still playing");
		eq(await page.getAttribute("[data-fxp='play']", "aria-label"), "Pause", "new UI shows the live state at once");
		var net = await page.evaluate("window.__net.timeupdate + '/' + window.__net.play");
		if (baseline === null) { baseline = net; }
		eq(net, baseline, "swap " + i + ": net audio listeners stay constant");
		await sleep(250);
	}
	await page.done();
});

test("full reload: track, position and volume are restored from the session", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.evaluate("window.FluxPlayer.goTo(1, false)");
	await audio(page, "(a.currentTime = 5, a.volume = 0.4, 1)");
	await page.evaluate("sessionStorage.setItem('fxp-volume','0.4')");
	await audio(page, "(a.dispatchEvent(new Event('timeupdate')), 1)");
	await page.reload({ waitUntil: "load" });
	ok(await ready(page));
	eq(await page.evaluate("window.FluxPlayer.index"), 1, "same track");
	ok(await until(page, "window.FluxPlayer.audio.currentTime > 4.5", 4000), "position restored");
	near(await audio(page, "a.volume"), 0.4, 0.001, "volume restored");
	eq(await title(page), "Second Song");
	await page.done();
});

test("a saved track that is no longer in the playlist is ignored", async function () {
	var page = await open({}, { init: "sessionStorage.setItem('fxp-src','http://gone.test/x.mp3');sessionStorage.setItem('fxp-pos','7');" });
	ok(await ready(page));
	eq(await page.evaluate("window.FluxPlayer.index"), 0);
	ok((await audio(page, "a.currentTime")) < 1, "starts at the beginning");
	await page.done();
});

test("engine included twice (optimizer, combiner): one Audio object", async function () {
	var page = await open({ twice: "1" }, { init: "(function(){var n=0,A=window.Audio;window.__made=0;window.Audio=function(){window.__made++;return new A();};})();" });
	ok(await ready(page));
	eq(await page.evaluate("window.__made"), 1);
	await page.done();
});

/* ---------------- autoplay ---------------- */
test("autoplay fully blocked (Chromium default for an Audio object, like Safari): waits, the first interaction starts it with sound", async function () {
	var page = await open({ cfg: cfg({ autoplay: 1 }) }, { policy: "blocked" });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.audio && window.FluxPlayer.autoMuted === true", 5000), "muted fallback was tried");
	eq(await audio(page, "a.paused"), true, "still blocked before any interaction");
	eq(await page.evaluate("document.querySelector('[data-fxp=vol-pct]').textContent !== '0'"), true, "the auto-mute does not show as 'volume 0'");
	for (var m = 0; m < 6 && (await audio(page, "a.paused")); m++) { await page.mouse.move(300 + m * 20, 300 + m * 10); await sleep(300); }   // a visitor keeps moving the mouse
	ok(await until(page, "window.FluxPlayer.audio.muted === false && !window.FluxPlayer.audio.paused", 5000), "playing with sound after the first moves");
	eq(await page.evaluate("window.FluxPlayer.autoMuted"), false);
	ok(await until(page, "window.FluxPlayer.started === true"), "audible playback reached");
	await page.done();
});

test("autoplay with sound refused but muted allowed: plays muted, the first click turns the sound on", async function () {
	// Same browser rules as real Chrome: unmuted play needs a click or key; unmuting without one pauses the audio.
	var page = await open({ cfg: cfg({ autoplay: 1 }) }, { init: CHROME_RULES });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused && window.FluxPlayer.audio.muted", 5000), "running muted");
	await sleep(700);   // a replayed mouse move from an earlier page may try to unmute: it must end up muted and playing again
	ok(await until(page, "window.FluxPlayer.audio.muted && !window.FluxPlayer.audio.paused", 3000), "still playing muted");
	eq(await page.evaluate("window.FluxPlayer.autoMuted"), true, "waiting for a real click");
	eq(await page.evaluate("window.FluxPlayer.started"), false, "not audible yet");
	await page.mouse.click(500, 500);
	ok(await until(page, "window.FluxPlayer.audio.muted === false && window.FluxPlayer.started === true", 3000), "sound on after the click");
	eq(await audio(page, "a.paused"), false, "playing");
	await page.done();
});

test("autoplay allowed: plays with sound at once", async function () {
	var page = await open({ cfg: cfg({ autoplay: 1 }) });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused", 5000), "playing");
	eq(await audio(page, "a.muted"), false);
	ok(await until(page, "window.FluxPlayer.started === true"));
	await page.done();
});

test("autoplay off: nothing starts and no audio object is made on a page without a player", async function () {
	var page = await open({ sc: "0" });
	await sleep(400);
	eq(await page.evaluate("window.FluxPlayer.audio"), null, "no download for a visitor who never asked for music");
	await page.done();
});

test("a pause by the visitor is respected: the gesture handler does not restart it", async function () {
	var page = await open({ cfg: cfg({ autoplay: 1 }) });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.started === true", 5000));
	await page.click("[data-fxp='play']");   // pause
	ok(await until(page, "window.FluxPlayer.audio.paused"));
	await page.mouse.move(100, 100);
	await page.mouse.move(120, 120);
	await sleep(400);
	eq(await audio(page, "a.paused"), true, "stays paused");
	await page.done();
});

/* ---------------- controls ---------------- */
test("volume: keyboard and popover set the volume, it is saved, auto-mute is cleared", async function () {
	var page = await open({ cfg: cfg({ volume: 50 }) });
	ok(await ready(page));
	near(await audio(page, "a.volume"), 0.5, 0.001, "default volume from the settings");
	await page.click("[data-fxp='vol-btn']");
	ok(await until(page, "document.querySelector('[data-fxp=vol-pop]').classList.contains('is-open')"), "popover opens");
	await page.focus("[data-fxp='vol-scrubber']");
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("ArrowUp");
	near(await audio(page, "a.volume"), 0.6, 0.001, "two steps of 5");
	eq(await page.evaluate("sessionStorage.getItem('fxp-volume')"), "0.6");
	ok(await until(page, "document.querySelector('[data-fxp=vol-scrubber]').getAttribute('aria-valuenow') === '60'"), "the slider shows 60");
	await page.keyboard.press("Escape");
	ok(await until(page, "!document.querySelector('[data-fxp=vol-pop]').classList.contains('is-open')"), "Escape closes it");
	await page.click("[data-fxp='vol-btn']");
	await sleep(400);   // let the popover finish its opening animation before measuring it
	var box = await page.locator("[data-fxp='vol-track']").boundingBox();
	await page.mouse.click(box.x + 2, box.y + box.height * 0.2);   // near the top: loud
	ok((await audio(page, "a.volume")) > 0.7, "clicking the slider sets the volume");
	// A real drag from inside the slider to below its bottom edge (the value clamps to 0).
	// Firefox and WebKit round pointer positions to whole pixels, so a click 0.2 px above
	// the edge, as this used to be, landed 0.8 px up there.
	await page.mouse.move(box.x + 2, box.y + box.height * 0.5);
	await page.mouse.down();
	await page.mouse.move(box.x + 2, box.y + box.height * 0.8, { steps: 3 });
	await page.mouse.move(box.x + 2, box.y + box.height + 12, { steps: 3 });
	await page.mouse.up();
	eq(await audio(page, "a.muted"), true, "dragging to the bottom mutes");
	await page.done();
});

test("seek: keyboard arrows move 5 seconds, a click on the track seeks, ARIA values follow", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio.currentTime > 0.3", 4000));
	await page.focus("[data-fxp='scrubber']");
	var t0 = await audio(page, "a.currentTime");
	await page.keyboard.press("ArrowRight");
	near((await audio(page, "a.currentTime")) - t0, 5, 1.2, "+5 s");
	await page.keyboard.press("Home");
	ok((await audio(page, "a.currentTime")) < 1.2, "Home");
	var box = await page.locator("[data-fxp='track']").boundingBox();
	await page.mouse.click(box.x + box.width * 0.5, box.y + 1);
	near(await audio(page, "a.currentTime"), 10, 1.5, "click at 50% of a 20 s track");
	ok(/ of /.test(await page.getAttribute("[data-fxp='scrubber']", "aria-valuetext")), "readable value text");
	await page.done();
});

test("a drag that loses its release (window blur) does not leave the scrubber stuck", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio.currentTime > 0.3", 4000));
	var box = await page.locator("[data-fxp='track']").boundingBox();
	await page.mouse.move(box.x + box.width * 0.25, box.y + 1);
	await page.mouse.down();
	await page.evaluate("window.dispatchEvent(new Event('blur'))");
	await page.mouse.move(box.x + box.width * 0.9, box.y + 1);   // still "down" for the browser, but the drag ended
	await sleep(150);
	near(await audio(page, "a.currentTime"), 5, 2, "stayed near 25%, did not follow the pointer to 90%");
	await page.mouse.up();
	await page.done();
});

test("two players on one page stay in step, and a removed player lets go of the audio", async function () {
	var page = await open({});
	ok(await ready(page));
	var markup = await page.evaluate("document.querySelector('[data-fxp-root]').outerHTML");
	await page.evaluate(function (m) { document.getElementById("content").insertAdjacentHTML("beforeend", m); }, markup.replace(/ data-fxp-ready=""/, ""));
	ok(await until(page, "document.querySelectorAll('[data-fxp-root][data-fxp-ready]').length === 2"), "second player bound");
	await page.locator("[data-fxp='play']").nth(1).click();
	ok(await until(page, "Array.prototype.every.call(document.querySelectorAll('[data-fxp=play]'), function(b){return b.getAttribute('aria-label')==='Pause'})"), "both show Pause");
	await page.evaluate("document.querySelectorAll('[data-fxp-root]')[1].remove()");
	await sleep(200);
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio.paused"), "the remaining player still controls the audio");
	await page.done();
});

/* ---------------- host CSS, bar, print, errors ---------------- */
test("hostile theme CSS (global button rules, transitions): controls keep their size and look", async function () {
	var page = await open({ css: "1" });
	ok(await ready(page));
	var g = await page.evaluate(function () {
		var b = document.querySelector("[data-fxp=play]"), cs = getComputedStyle(b), r = b.getBoundingClientRect();
		var v = getComputedStyle(document.querySelector("[data-fxp=vol-btn]"));
		return { bg: cs.backgroundColor, pad: cs.paddingLeft, radius: cs.borderTopLeftRadius, border: cs.borderTopWidth, w: Math.round(r.width), h: Math.round(r.height), shadow: cs.boxShadow, vbg: v.backgroundColor, vpad: v.paddingLeft };
	});
	eq(g.bg, "rgba(0, 0, 0, 0)", "transparent background");
	eq(g.pad, "8px"); eq(g.border, "0px"); eq(g.radius, "0px"); eq(g.shadow, "none");
	near(g.w, 42, 2, "icon-sized button"); near(g.h, 42, 2);
	eq(g.vbg, "rgba(0, 0, 0, 0)"); eq(g.vpad, "6px");
	await page.done();
});

test("site-wide bar: fixed to the bottom, under the admin bar level, page content stays clickable", async function () {
	var page = await open({ cfg: cfg({ bar: 1 }), sc: "0", body: '<main id="content" style="padding:20px;height:2000px"><a id="lnk" href="#x" style="position:absolute;left:20px;top:100px">link</a></main>' });
	ok(await ready(page));
	var g = await page.evaluate(function () {
		var r = document.querySelector(".fxp-bar"), b = r.getBoundingClientRect(), cs = getComputedStyle(r);
		return { pos: cs.position, z: cs.zIndex, bottom: Math.round(b.bottom), vh: innerHeight, w: Math.round(b.width), vw: document.documentElement.clientWidth };
	});
	eq(g.pos, "fixed"); eq(g.z, "99200"); eq(g.bottom, g.vh); near(g.w, g.vw, 1);
	await page.click("#lnk");
	eq(await page.evaluate("location.hash"), "#x", "a link above the bar is clickable");
	await page.click(".fxp-bar [data-fxp='play']");
	ok(await until(page, "!window.FluxPlayer.audio.paused"), "the bar plays");
	await page.done();
});

test("print: the player is not printed", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.emulateMedia({ media: "print" });
	eq(await page.evaluate("getComputedStyle(document.querySelector('[data-fxp-root]')).display"), "none");
	await page.done();
});

test("a track that cannot be loaded: the player shows the error state, no script error, next track still works", async function () {
	var page = await open({ cfg: cfg({ tracks: [{ url: "http://127.0.0.1:" + PORT + "/audio/missing.wav", title: "Broken" }, { url: PORT_URL("a"), title: "Good" }] }) });
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "document.querySelector('[data-fxp-root]').getAttribute('data-fxp-state') === 'error'", 5000), "error state");
	await page.click("[data-fxp='next']");
	ok(await until(page, "window.FluxPlayer.index === 1 && !window.FluxPlayer.audio.paused && !window.FluxPlayer.error", 5000), "the next track plays");
	eq(await page.getAttribute("[data-fxp-root]", "data-fxp-state"), "ready", "the error look is gone once the next track works");
	await page.done();
});

test("storage blocked (private mode): playback still works", async function () {
	var page = await open({}, { init: "Object.defineProperty(window,'sessionStorage',{get:function(){throw new Error('blocked')}});" });
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused"), "plays without storage");
	await page.done();
});


/* ---------------- 1.0.1: outside audit (FP-nn), each reproduced first ---------------- */
var CHROME_RULES = "(function(){window.__act=false;['pointerdown','mousedown','keydown','touchend','click'].forEach(function(t){addEventListener(t,function(){window.__act=true;},true);});" +
	"var d=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'muted');" +
	"Object.defineProperty(HTMLMediaElement.prototype,'muted',{get:d.get,configurable:true,set:function(v){var was=d.get.call(this);d.set.call(this,v);if(was&&!v&&!window.__act&&!this.paused){var el=this;setTimeout(function(){if(!window.__act){el.pause();}},30);}}});" +
	"var p=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){if(!this.muted&&!window.__act){return Promise.reject(new DOMException('blocked','NotAllowedError'));}return p.call(this);};})();";

test("FP-01: a pause by the visitor survives a reload, even with autoplay on", async function () {
	var page = await open({ cfg: cfg({ autoplay: 1 }) });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.started === true", 5000));
	await page.click("[data-fxp='play']");   // pause
	ok(await until(page, "window.FluxPlayer.audio.paused"));
	await page.reload({ waitUntil: "load" });
	ok(await ready(page));
	await sleep(900);
	eq(await audio(page, "a.paused"), true, "still paused after the reload");
	await page.click("[data-fxp='play']");
	ok(await until(page, "!window.FluxPlayer.audio.paused"), "and it plays again on request");
	await page.done();
});

test("FP-01: leaving a page before the browser allowed any sound does not count as a pause", async function () {
	var page = await open({ cfg: cfg({ autoplay: 1 }) }, { policy: "blocked" });
	ok(await ready(page), "FP-01b: the player is ready on the first page");
	ok(await until(page, "window.FluxPlayer.autoMuted === true", 5000), "FP-01b: first page falls back to muted autoplay");
	await page.reload({ waitUntil: "load" });
	ok(await ready(page), "FP-01b: the player is ready after the reload");
	ok(await until(page, "window.FluxPlayer.autoMuted === true || (window.FluxPlayer.audio && !window.FluxPlayer.audio.paused)", 5000), "autoplay is attempted again on the next page");
	await page.done();
});

test("FP-02: music the visitor started keeps going on a page that has no player (autoplay off)", async function () {
	var seed = "sessionStorage.setItem('fxp-src','" + PORT_URL("a") + "');sessionStorage.setItem('fxp-playing','1');sessionStorage.setItem('fxp-pos','2');";
	var page = await open({ sc: "0" }, { init: seed });
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused", 5000), "resumed without any player on the page");
	ok(await until(page, "window.FluxPlayer.audio.currentTime >= 2", 4000), "at the saved position");
	await page.done();
});

test("FP-03: a stale play() rejection cannot mute or restart a newer choice", async function () {
	var stub = "(function(){var p=HTMLMediaElement.prototype.play,n=0;HTMLMediaElement.prototype.play=function(){n++;if(n===1){return new Promise(function(_,rej){setTimeout(function(){rej(new DOMException('interrupted','AbortError'));},500);});}return p.call(this);};})();";
	var page = await open({ cfg: cfg({ autoplay: 1 }) }, { init: stub });
	ok(await ready(page));
	await page.click("[data-fxp='next']");
	ok(await until(page, "window.FluxPlayer.index === 1 && !window.FluxPlayer.audio.paused", 4000), "track 2 is playing");
	await sleep(900);   // the stale rejection arrives now
	eq(await audio(page, "a.muted"), false, "not muted by the old request");
	eq(await page.evaluate("window.FluxPlayer.autoMuted"), false);
	eq(await audio(page, "a.paused"), false);
	await page.done();
});

test("FP-04: a saved position is only applied to the track it was saved for", async function () {
	// Switch to track 2 the moment the engine announces track 1, i.e. before track 1's metadata has arrived.
	var seed = "sessionStorage.setItem('fxp-src','" + PORT_URL("a") + "');sessionStorage.setItem('fxp-pos','8');" +
		"window.addEventListener('fluxplayer:track',function h(){window.removeEventListener('fluxplayer:track',h);window.FluxPlayer.goTo(1,false);});";
	var page = await open({}, { init: seed });
	ok(await ready(page));
	await sleep(1200);
	eq(await page.evaluate("window.FluxPlayer.index"), 1);
	ok((await audio(page, "a.currentTime")) < 1, "track 2 starts at the beginning (got " + (await audio(page, "a.currentTime")) + ")");
	await page.done();
});

test("FP-05/06: a mouse move alone does not break muted autoplay; a real click turns the sound on", async function () {
	var page = await open({ cfg: cfg({ autoplay: 1 }) }, { init: CHROME_RULES });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused && window.FluxPlayer.audio.muted", 5000), "playing muted");
	await page.mouse.move(300, 300);
	await page.mouse.move(340, 320);
	await sleep(900);
	eq(await audio(page, "a.paused"), false, "still playing after a hover (the browser would pause an unmute without a click)");
	eq(await page.evaluate("window.FluxPlayer.autoMuted"), true, "still waiting for a real interaction");
	await page.mouse.click(500, 500);
	ok(await until(page, "window.FluxPlayer.audio.muted === false && !window.FluxPlayer.audio.paused", 4000), "sound on after the click");
	ok(await until(page, "window.FluxPlayer.started === true", 3000), "audible playback confirmed");
	await page.done();
});

test("FP-05: pausing through the engine cancels waiting autoplay for good", async function () {
	var page = await open({ cfg: cfg({ autoplay: 1 }) }, { init: CHROME_RULES });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused", 5000));
	await page.evaluate("window.FluxPlayer.pause()");
	await page.mouse.move(100, 100);
	await page.mouse.click(120, 120);
	await sleep(600);
	eq(await audio(page, "a.paused"), true, "no gesture restarts it");
	eq(await page.evaluate("sessionStorage.getItem('fxp-playing')"), "0");
	await page.done();
});

test("FP-07: a player that was removed and put back (or cloned) is bound again", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.evaluate(function () { window.__p = document.querySelector("[data-fxp-root]"); window.__p.remove(); });
	await sleep(250);
	await page.evaluate(function () { document.getElementById("content").appendChild(window.__p); });
	ok(await ready(page), "bound again after re-insertion");
	await page.click("[data-fxp='play']");
	ok(await until(page, "!window.FluxPlayer.audio.paused"), "its play button works");
	await page.evaluate(function () { document.getElementById("content").appendChild(document.querySelector("[data-fxp-root]").cloneNode(true)); });
	ok(await until(page, "document.querySelectorAll('[data-fxp-root][data-fxp-ready]').length === 2"), "a clone is bound too");
	await page.locator("[data-fxp='play']").nth(1).click();
	ok(await until(page, "window.FluxPlayer.audio.paused"), "and the clone's button works");
	await page.done();
});

test("FP-08: markup that is incomplete is rejected without leaving listeners behind", async function () {
	var page = await open({}, { init: COUNT_LISTENERS });
	ok(await ready(page));
	var base = await page.evaluate("JSON.stringify(window.__net)");
	await page.evaluate(function () {
		var c = document.querySelector("[data-fxp-root]").cloneNode(true);
		c.removeAttribute("data-fxp-ready"); c.removeAttribute("data-fxp-bound");
		c.id = "broken";
		var h = c.querySelector("[data-fxp='vol-handle']");   // the last element the controller needs
		h.parentNode.removeChild(h);
		document.getElementById("content").appendChild(c);
	});
	await sleep(500);
	eq(await page.evaluate("document.getElementById('broken').hasAttribute('data-fxp-ready')"), false, "not shown");
	eq(await page.evaluate("JSON.stringify(window.__net)"), base, "no audio listeners were added");
	await page.done();
});

test("FP-09: an endless stream cannot be seeked into an exception", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.evaluate("Object.defineProperty(window.FluxPlayer.audio,'duration',{get:function(){return Infinity;},configurable:true})");
	var box = await page.locator("[data-fxp='track']").boundingBox();
	await page.mouse.click(box.x + box.width * 0.5, box.y + 1);
	await page.focus("[data-fxp='scrubber']");
	await page.keyboard.press("End");
	await page.keyboard.press("ArrowRight");
	await sleep(200);
	ok(await audio(page, "isFinite(a.currentTime)"), "currentTime is still a number");
	await page.done();   // fails on any uncaught error
});

test("FP-10/18: the closed volume slider is not reachable by keyboard; Escape returns focus to the button; Home and End work", async function () {
	var page = await open({});
	ok(await ready(page));
	eq(await page.evaluate("getComputedStyle(document.querySelector('[data-fxp=vol-scrubber]')).visibility"), "hidden", "closed: hidden from focus and from assistive technology");
	await page.click("[data-fxp='vol-btn']");
	ok(await until(page, "getComputedStyle(document.querySelector('[data-fxp=vol-scrubber]')).visibility === 'visible'"), "open: visible");
	await page.focus("[data-fxp='vol-scrubber']");
	await page.keyboard.press("Home");
	eq(await audio(page, "a.muted"), true, "Home = 0");
	await page.keyboard.press("End");
	near(await audio(page, "a.volume"), 1, 0.001, "End = 100");
	await page.keyboard.press("Escape");
	ok(await until(page, "document.activeElement && document.activeElement.getAttribute('data-fxp') === 'vol-btn'"), "focus is back on the volume button");
	await page.done();
});

test("FP-11: unrelated page changes do not make the controller rescan the page", async function () {
	var count = "(function(){window.__scans=0;var q=Document.prototype.querySelectorAll;Document.prototype.querySelectorAll=function(s){if(typeof s==='string'&&s.indexOf('data-fxp-root')>-1){window.__scans++;}return q.apply(this,arguments);};})();";
	var page = await open({}, { init: count });
	ok(await ready(page));
	await sleep(300);
	var before = await page.evaluate("window.__scans");
	await page.evaluate(function () {
		var w = document.createElement("div"); w.id = "busy"; document.body.appendChild(w);
		var n = 0; window.__busy = setInterval(function () { w.textContent = String(++n); w.appendChild(document.createElement("i")); }, 16);
	});
	await sleep(1200);
	var scans = (await page.evaluate("window.__scans")) - before;
	ok(scans <= 3, "scans caused by an unrelated animating widget: " + scans);
	await page.done();
});

test("FP-12: a drag belongs to the pointer that started it", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio.currentTime > 0.3", 4000));
	var res = await page.evaluate(function () {
		var sc = document.querySelector("[data-fxp=scrubber]"), tr = document.querySelector("[data-fxp=track]").getBoundingClientRect(), a = window.FluxPlayer.audio;
		function ev(type, id, x, target) { (target || document).dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: "touch", clientX: x, clientY: tr.top + 1, isPrimary: id === 1 })); }
		ev("pointerdown", 1, tr.left + tr.width * 0.25, sc);
		var t1 = a.currentTime;
		ev("pointermove", 2, tr.left + tr.width * 0.9);   // another finger
		var t2 = a.currentTime;
		ev("pointerup", 2, tr.left + tr.width * 0.9);      // another finger lifts
		ev("pointermove", 1, tr.left + tr.width * 0.5);   // the first finger keeps dragging
		var t3 = a.currentTime;
		ev("pointerup", 1, tr.left + tr.width * 0.5);
		return { t1: t1, t2: t2, t3: t3, dur: a.duration };
	});
	near(res.t1, res.dur * 0.25, 1.5, "first finger seeks to 25%");
	near(res.t2, res.t1, 1.5, "a second pointer does not move the seek");
	near(res.t3, res.dur * 0.5, 1.5, "the first pointer still controls the drag after the second lifted");
	await page.done();
});

test("FP-13: the controller never writes to the audio element; every command goes through the engine", async function () {
	var src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "flux-player-controller.js"), "utf8");
	ok(!/audio\.(currentTime|volume|muted)\s*=[^=]/.test(src), "no direct assignment of currentTime, volume or muted");
	ok(!/audio\.(play|pause)\(/.test(src), "no direct play() or pause()");
	ok(!/engine\.(autoMuted|started)\s*=[^=]/.test(src), "no writes to the engine's flags");
	ok(!/sessionStorage\.setItem/.test(src), "no storage writes");
});

test("FP-14: a malformed saved volume is ignored", async function () {
	var page = await open({ cfg: cfg({ volume: 30 }) }, { init: "sessionStorage.setItem('fxp-volume','0.5garbage');" });
	ok(await ready(page));
	near(await audio(page, "a.volume"), 0.3, 0.001, "falls back to the configured default");
	await page.done();
});

test("FP-19: the bar leaves room at the bottom of the page so the last controls stay reachable", async function () {
	var page = await open({ cfg: cfg({ bar: 1, bar_space: 1 }), sc: "0", body: '<main style="padding:20px"><div style="height:1500px"></div><button id="last" style="display:block">Accept terms</button></main>' });
	ok(await ready(page));
	await page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)");
	await sleep(400);
	var g = await page.evaluate(function () { var b = document.getElementById("last").getBoundingClientRect(), bar = document.querySelector(".fxp-bar").getBoundingClientRect(); return { lastBottom: b.bottom, barTop: bar.top }; });
	ok(g.lastBottom <= g.barTop + 0.5, "the last control ends above the bar (" + Math.round(g.lastBottom) + " <= " + Math.round(g.barTop) + ")");
	await page.done();
});

test("FP-21: saving the position is throttled", async function () {
	var count = "(function(){window.__w=0;var s=Storage.prototype.setItem;Storage.prototype.setItem=function(){window.__w++;return s.apply(this,arguments);};})();";
	var page = await open({}, { init: count });
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	await sleep(300);
	var before = await page.evaluate("window.__w");
	await sleep(3000);
	var writes = (await page.evaluate("window.__w")) - before;
	ok(writes <= 5, "storage writes in 3 s of playback: " + writes);
	await page.done();
});

test("FP-23: with the stylesheet and the scripts both missing, the player markup stays hidden", async function () {
	var page = await open({ nocss: "1", nojs: "1" });
	eq(await page.evaluate("getComputedStyle(document.querySelector('[data-fxp-root]')).display"), "none");
	await page.done();
});


/* ---------------- look and settings page ---------------- */
test("look: flat like Flux Reel (no glass, glow, shadow or rounded corners) and it picks up the Reel colours", async function () {
	var page = await open({});
	ok(await ready(page));
	var g = await page.evaluate(function () {
		var r = document.querySelector("[data-fxp-root]"), cs = getComputedStyle(r), h = getComputedStyle(document.querySelector("[data-fxp=handle]"));
		return { bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, filter: cs.backdropFilter || cs.webkitBackdropFilter || "none", handleShadow: h.boxShadow, handleRadius: h.borderTopLeftRadius, handleW: h.width, font: cs.fontFamily };
	});
	eq(g.bg, "rgb(10, 11, 13)", "the Reel background");
	eq(g.radius, "0px"); eq(g.shadow, "none"); eq(g.handleShadow, "none"); eq(g.handleRadius, "0px"); eq(g.filter, "none");
	eq(g.handleW, "1.5px", "the playhead is a hairline");
	ok(/mono|Menlo|Consolas/i.test(g.font), "a mono face for the timecode: " + g.font);
	await page.evaluate("document.documentElement.style.setProperty('--fxr-bg','#112233');document.documentElement.style.setProperty('--fxr-text','#ddeeff')");
	eq(await page.evaluate("getComputedStyle(document.querySelector('[data-fxp-root]')).backgroundColor"), "rgb(17, 34, 51)", "follows --fxr-bg when Flux Reel is active");
	await page.done();
});

test("settings page: add from the media library, reorder, remove, keep the field names in step, enforce the limit", async function () {
	var browser = await launch("allowed");
	var context = await browser.newContext({ viewport: { width: 1100, height: 800 } });
	var page = await context.newPage();
	var errors = [];
	page.on("pageerror", function (e) { errors.push(e.message); });
	var alerts = [];
	page.on("dialog", function (d) { alerts.push(d.message()); d.dismiss(); });
	await page.goto(BASE + "/admin?cfg=" + encodeURIComponent(JSON.stringify({ tracks: [] })));
	ok(await page.evaluate("!document.querySelector('[data-fxp-empty]').hidden"), "empty state shown for an empty playlist");
	await page.evaluate("window.__picked=[{id:11,url:'https://x.test/a.mp3',title:'First',meta:{artist:'Ann'}},{id:12,url:'https://x.test/b.mp3',title:'Second',authorName:'Bob'}]");
	await page.click("[data-fxp-add]");
	eq(await page.evaluate("document.querySelectorAll('[data-fxp-row]').length"), 2, "two files chosen: two rows");
	eq(await page.evaluate("window.__mode"), "upload", "with an empty playlist the modal opens on the upload tab");
	ok(await page.evaluate("document.querySelector('[data-fxp-empty]').hidden"), "empty state hidden");
	eq(await page.evaluate("Array.prototype.map.call(document.querySelectorAll('[data-field=title]'),function(i){return i.value+'/'+i.name;}).join()"), "First/flux_player_options[tracks][0][title],Second/flux_player_options[tracks][1][title]");
	eq(await page.evaluate("document.querySelectorAll('[data-field=artist]')[1].value"), "", "the uploader's name is not the artist");
	eq(await page.evaluate("document.querySelectorAll('[data-field=artist]')[0].value"), "Ann", "the artist tag is used when the file has one");
	await page.locator("[data-fxp-action='down']").first().click();
	eq(await page.evaluate("Array.prototype.map.call(document.querySelectorAll('[data-field=title]'),function(i){return i.value+'/'+i.name.match(/\\[(\\d)\\]/)[1];}).join()"), "Second/0,First/1", "moving keeps the numbering in step with the screen");
	await page.click("[data-fxp-add-blank]");
	eq(await page.evaluate("document.querySelectorAll('[data-fxp-row]').length"), 3);
	await page.locator("[data-fxp-action='remove']").nth(1).click();
	eq(await page.evaluate("Array.prototype.map.call(document.querySelectorAll('[data-field=url]'),function(i){return i.name.match(/\\[(\\d)\\]/)[1];}).join()"), "0,1", "removing renumbers");
	eq(await page.evaluate("getComputedStyle(document.querySelector('[data-fxp-row]')).counterIncrement"), "fxp-row 1", "the row number is drawn by a CSS counter, so it always follows the order");
	for (var i = 0; i < 60; i++) { await page.click("[data-fxp-add-blank]"); }
	eq(await page.evaluate("document.querySelectorAll('[data-fxp-row]').length"), 50, "never more than the limit");
	ok(alerts.length >= 1 && /at most/.test(alerts[0]), "the owner is told why");
	eq(errors, [], "no script errors");
	await context.close();
});


/* ---------------- 1.1.1: second outside audit (FQ-nn) ---------------- */
test("FQ-01: next pressed before the first track is playable is not followed by a second, stale autoplay start", async function () {
	var init = "(function(){var p=HTMLMediaElement.prototype.play;window.__plays=0;HTMLMediaElement.prototype.play=function(){window.__plays++;return p.apply(this,arguments);};" +
		"window.addEventListener('fluxplayer:track',function h(){window.removeEventListener('fluxplayer:track',h);window.FluxPlayer.next();});})();";
	var page = await open({ cfg: cfg({ autoplay: 1 }) }, { init: init });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.index === 1 && !window.FluxPlayer.audio.paused", 5000), "track 2 plays");
	await sleep(800);
	eq(await page.evaluate("window.__plays"), 1, "play() was asked for once (the Next), not again by the old autoplay");
	await page.done();
});

test("FQ-05: with the same file twice in the playlist, a reload resumes the right entry", async function () {
	var a = PORT_URL("a"), b = PORT_URL("b");
	var page = await open({ cfg: cfg({ tracks: [{ url: a, title: "Intro" }, { url: b, title: "Interlude" }, { url: a, title: "Finale" }] }) });
	ok(await ready(page));
	await page.evaluate("window.FluxPlayer.goTo(2, false)");
	await page.reload({ waitUntil: "load" });
	ok(await ready(page));
	eq(await page.evaluate("window.FluxPlayer.index"), 2, "the third entry, not the first with the same address");
	eq(await title(page), "Finale");
	await page.done();
});

test("FQ-06: a seek is saved at once, not only on the next throttled update", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio.currentTime > 0.3", 4000));
	await sleep(1100);
	await page.focus("[data-fxp='scrubber']");
	await page.keyboard.press("ArrowRight");
	await sleep(150);
	var saved = parseFloat(await page.evaluate("sessionStorage.getItem('fxp-pos')"));
	near(saved, await audio(page, "a.currentTime"), 1.2, "saved position follows the seek");
	ok(saved > 4, "and it is the new place, not the old one (" + saved + ")");
	await page.done();
});

test("FQ-12: a player whose inner markup is replaced (page builder, AJAX) is bound again", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.evaluate(function () { var p = document.querySelector("[data-fxp-root]"); p.innerHTML = p.innerHTML; });
	await sleep(500);
	await page.click("[data-fxp='play']");
	ok(await until(page, "!window.FluxPlayer.audio.paused", 3000), "the new play button works");
	ok(await until(page, "document.querySelector(\"[data-fxp='play']\").getAttribute('aria-label') === 'Pause'", 3000), "the new button shows Pause");
	await page.done();
});

test("FQ-13: if the bar's size observer cannot be created, the player still works and is bound once", async function () {
	var page = await open({ cfg: cfg({ bar: 1, bar_space: 1 }), sc: "0" }, { init: "window.ResizeObserver=function(){throw new Error('injected');};" });
	ok(await ready(page));
	await page.evaluate(function () { var c = document.querySelector("[data-fxp-root]").cloneNode(true); c.removeAttribute("data-fxp-ready"); c.setAttribute("hidden", ""); c.style.display = "none"; c.classList.remove("fxp-bar"); document.body.appendChild(c); });   // makes the controller scan again
	await sleep(500);
	await page.evaluate("document.querySelectorAll('[data-fxp=play]')[0].click()");
	await sleep(500);
	eq(await audio(page, "a.paused"), false, "one click starts it (a double binding would start and stop it)");
	await page.done();
});

test("FQ-14: dragging the playhead while paused moves it with the pointer", async function () {
	var page = await open({});
	ok(await ready(page));
	await audio(page, "(0)");
	ok(await until(page, "isFinite(window.FluxPlayer.audio.duration)", 4000), "metadata");
	var box = await page.locator("[data-fxp='track']").boundingBox();
	await page.mouse.move(box.x + box.width * 0.2, box.y + 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.8, box.y + 2, { steps: 8 });
	await sleep(120);
	var left = parseFloat(await page.evaluate("document.querySelector('[data-fxp=handle]').style.left"));
	near(left, 80, 6, "the playhead is at the pointer while the button is still down (" + left + "%)");
	await page.mouse.up();
	await page.done();
});

test("FQ-16: in a narrow column the controls stay inside the player", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.evaluate(function () { var w = document.createElement("div"); w.id = "narrow"; w.style.width = "160px"; document.getElementById("content").appendChild(w); w.appendChild(document.querySelector("[data-fxp-root]")); });
	await sleep(500);
	var g = await page.evaluate(function () {
		var r = document.querySelector("[data-fxp-root]").getBoundingClientRect(), out = { w: r.width, over: [] };
		["prev", "play", "next", "vol-btn"].forEach(function (n) { var b = document.querySelector("[data-fxp=" + n + "]").getBoundingClientRect(); if (b.right > r.right + 0.5 || b.left < r.left - 0.5) { out.over.push(n); } });
		out.scroll = document.querySelector("[data-fxp-root]").scrollWidth - document.querySelector("[data-fxp-root]").clientWidth;
		return out;
	});
	eq(g.over, [], "no control sticks out of the " + Math.round(g.w) + "px player");
	ok(g.scroll <= 1, "no horizontal overflow (" + g.scroll + ")");
	await page.done();
});

test("FQ-17: in a right-to-left page the transport buttons keep their order", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.evaluate("document.documentElement.dir='rtl'");
	var x = await page.evaluate("['prev','play','next'].map(function(n){return Math.round(document.querySelector('[data-fxp='+n+']').getBoundingClientRect().left);})");
	ok(x[0] < x[1] && x[1] < x[2], "previous, play, next run left to right like their icons: " + x.join(" < "));
	await page.done();
});

test("FQ-18: the bar's spacing is added to the page, the theme's own bottom padding stays", async function () {
	var page = await open({ cfg: cfg({ bar: 1, bar_space: 1 }), sc: "0", body: '<main style="height:900px"><button id="last" style="display:block;margin-top:800px">Accept</button></main>' });
	ok(await ready(page));
	await page.evaluate("var s=document.createElement('style');s.textContent='body{padding-bottom:120px}';document.head.appendChild(s)");
	await sleep(300);
	eq(await page.evaluate("getComputedStyle(document.body).paddingBottom"), "120px", "the theme's padding is untouched");
	await page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)");
	await sleep(300);
	var g = await page.evaluate(function () { return { last: document.getElementById("last").getBoundingClientRect().bottom, bar: document.querySelector(".fxp-bar").getBoundingClientRect().top }; });
	ok(g.last <= g.bar + 0.5, "the last control ends above the bar");
	await page.done();
});

test("FQ-19: in forced-colors (high contrast) mode the playhead stays distinguishable", async function () {
	var page = await open({});
	ok(await ready(page));
	await page.emulateMedia({ forcedColors: "active" });
	var g = await page.evaluate(function () { var h = getComputedStyle(document.querySelector("[data-fxp=handle]")), r = getComputedStyle(document.querySelector("[data-fxp-root]")); return { handle: h.backgroundColor, root: r.backgroundColor, border: getComputedStyle(document.querySelector("[data-fxp=track]")).borderBottomColor }; });
	ok(g.handle !== g.root && g.handle !== "rgba(0, 0, 0, 0)", "playhead colour " + g.handle + " differs from the player's " + g.root);
	await page.done();
});

test("FQ-20: the unplayed timeline has at least 3:1 contrast against the player", async function () {
	var page = await open({});
	ok(await ready(page));
	var ratio = await page.evaluate(function () {
		function lum(c) { var m = c.match(/[\d.]+/g).map(Number); var a = m.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
		var l1 = lum(getComputedStyle(document.querySelector("[data-fxp=track]")).borderBottomColor), l2 = lum(getComputedStyle(document.querySelector("[data-fxp-root]")).backgroundColor);
		return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
	});
	ok(ratio >= 3, "contrast " + ratio.toFixed(2) + ":1");
	await page.done();
});

test("FQ-21: a play request that fails is not remembered as music being on", async function () {
	var page = await open({ cfg: cfg({ tracks: [{ url: "http://127.0.0.1:" + PORT + "/audio/missing.wav", title: "Broken" }] }) });
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "document.querySelector('[data-fxp-root]').getAttribute('data-fxp-state') === 'error'", 5000), "the failure is shown");
	eq(await page.evaluate("sessionStorage.getItem('fxp-playing')"), null, "nothing says music is on");
	await page.done();
});

test("FQ-22: the track address is saved as soon as the engine starts", async function () {
	var page = await open({});
	ok(await ready(page));
	eq(await page.evaluate("sessionStorage.getItem('fxp-src')"), PORT_URL("a"));
	await page.done();
});

test("FQ-23: pressing Play again after a failed load retries it and clears the error look", async function () {
	var page = await open({ cfg: cfg({ tracks: tracks(["c"]) }) }, { before: function (pg) { pg.__fail = true; return pg.route("**/audio/c.wav", function (route) { if (pg.__fail) { return route.fulfill({ status: 404, contentType: "text/plain", body: "gone" }); } return route.continue(); }); } });
	ok(await ready(page));
	// The engine loads the track at start-up, so the 404 is already on the player when it appears.
	ok(await until(page, "document.querySelector('[data-fxp-root]').getAttribute('data-fxp-state') === 'error' && window.FluxPlayer.error === true", 5000), "failed");
	page.__fail = false;
	await page.click("[data-fxp='play']");
	ok(await until(page, "!window.FluxPlayer.audio.paused && window.FluxPlayer.audio.currentTime > 0.2", 5000), "playing after the retry");
	ok(await until(page, "document.querySelector('[data-fxp-root]').getAttribute('data-fxp-state') === 'ready'", 3000), "the error look is gone");
	await page.done(true);
});

test("settings page (FQ-07, FQ-10): every input has a label, and a selection beyond the limit gives one notice", async function () {
	var browser = await launch("allowed");
	var context = await browser.newContext({ viewport: { width: 1100, height: 800 } });
	var page = await context.newPage();
	var alerts = [];
	page.on("dialog", function (d) { alerts.push(d.message()); d.dismiss(); });
	await page.goto(BASE + "/admin?cfg=" + encodeURIComponent(JSON.stringify({ tracks: [{ url: "https://x.test/a.mp3", title: "A" }] })));
	await page.click("[data-fxp-add-blank]");
	eq(await page.evaluate("Array.prototype.filter.call(document.querySelectorAll('[data-fxp-row] [data-field]:not([type=hidden])'),function(i){return i.labels.length!==1;}).length"), 0, "every visible playlist input has exactly one label");
	eq(await page.evaluate("new Set(Array.prototype.map.call(document.querySelectorAll('[data-fxp-row] [data-field]'),function(i){return i.id;})).size === document.querySelectorAll('[data-fxp-row] [data-field]').length"), true, "ids are unique");
	for (var i = 0; i < 47; i++) { await page.click("[data-fxp-add-blank]"); }
	eq(await page.evaluate("document.querySelectorAll('[data-fxp-row]').length"), 49);
	await page.evaluate("window.__picked=Array.from({length:10},function(_,i){return {id:100+i,url:'https://x.test/p'+i+'.mp3',title:'P'+i};})");
	alerts.length = 0;
	await page.click("[data-fxp-add]");
	eq(await page.evaluate("document.querySelectorAll('[data-fxp-row]').length"), 50, "one of ten fitted");
	eq(alerts.length, 1, "one notice, not nine");
	ok(/9/.test(alerts[0]), "it says how many were left out: " + alerts[0]);
	await context.close();
});

/* ---------------- runner ---------------- */
(async function () {
	var srv = server.create(PORT);
	await new Promise(function (r) { srv.listen(PORT, "127.0.0.1", r); });
	var passed = 0, failed = 0;
	for (var i = 0; i < tests.length; i++) {
		var t = tests[i];
		if (ONLY && !ONLY.test(t.name)) { continue; }
		try { await t.fn(); passed++; console.log("PASS  " + t.name); }
		catch (e) { failed++; console.log("FAIL  " + t.name + "\n      " + (e && e.message)); }
	}
	for (var k in browsers) { await browsers[k].close(); }
	srv.close();
	console.log("\nBrowser (Chromium only; Firefox/Safari not run): " + passed + " tests passed, " + failed + " failed, " + checks + " assertions");
	process.exit(failed ? 1 : 0);
})();
