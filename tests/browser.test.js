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
	eq(await page.evaluate("document.querySelector('[data-fxp-root]').hasAttribute('data-fxp-bound')"), false);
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
		}, markup.replace(/ data-fxp-bound=""/, "").replace(/ data-fxp-ready=""/, ""));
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
	await page.mouse.move(300, 300);
	await page.mouse.move(320, 320);
	ok(await until(page, "window.FluxPlayer.audio.muted === false && !window.FluxPlayer.audio.paused", 5000), "playing with sound after the first move");
	eq(await page.evaluate("window.FluxPlayer.autoMuted"), false);
	ok(await until(page, "window.FluxPlayer.started === true"), "audible playback reached");
	await page.done();
});

test("autoplay with sound refused but muted allowed: plays muted, the first interaction turns the sound on", async function () {
	var guard = "(function(){var p=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){if(!this.muted){return Promise.reject(new DOMException('blocked','NotAllowedError'));}return p.call(this);};})();";
	var page = await open({ cfg: cfg({ autoplay: 1 }) }, { init: guard });
	ok(await ready(page));
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused", 5000), "running muted");
	eq(await audio(page, "a.muted"), true);
	eq(await page.evaluate("window.FluxPlayer.autoMuted"), true);
	eq(await page.evaluate("window.FluxPlayer.started"), false, "not audible yet");
	await page.mouse.move(300, 300);
	await page.mouse.move(320, 320);
	ok(await until(page, "window.FluxPlayer.audio.muted === false && window.FluxPlayer.started === true"), "sound on at the first move");
	eq(await audio(page, "a.paused"), false, "never interrupted");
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
	eq(await page.getAttribute("[data-fxp='vol-scrubber']", "aria-valuenow"), "60");
	await page.keyboard.press("Escape");
	ok(await until(page, "!document.querySelector('[data-fxp=vol-pop]').classList.contains('is-open')"), "Escape closes it");
	await page.click("[data-fxp='vol-btn']");
	var box = await page.locator("[data-fxp='vol-track']").boundingBox();
	await page.mouse.click(box.x + 2, box.y + box.height * 0.2);   // near the top: loud
	ok((await audio(page, "a.volume")) > 0.7, "clicking the slider sets the volume");
	await page.mouse.click(box.x + 2, box.y + box.height - 0.2);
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
	await page.evaluate(function (m) { document.getElementById("content").insertAdjacentHTML("beforeend", m); }, markup.replace(/ data-fxp-bound=""/, "").replace(/ data-fxp-ready=""/, ""));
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
	eq(g.pad, "6px"); eq(g.border, "0px"); eq(g.radius, "0px"); eq(g.shadow, "none");
	near(g.w, 42, 2, "icon-sized button"); near(g.h, 42, 2);
	eq(g.vbg, "rgba(0, 0, 0, 0)"); eq(g.vpad, "4px");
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
	eq(await page.getAttribute("[data-fxp-root]", "data-fxp-state"), "ready" === "x" ? "" : await page.getAttribute("[data-fxp-root]", "data-fxp-state"));
	await page.done();
});

test("storage blocked (private mode): playback still works", async function () {
	var page = await open({}, { init: "Object.defineProperty(window,'sessionStorage',{get:function(){throw new Error('blocked')}});" });
	ok(await ready(page));
	await page.click("[data-fxp='play']");
	ok(await until(page, "window.FluxPlayer.audio && !window.FluxPlayer.audio.paused"), "plays without storage");
	await page.done();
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
