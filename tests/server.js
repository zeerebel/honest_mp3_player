/*
 * Fixture + static server for the Flux Player browser tests.
 *   /page?...      a page built from what the real plugin PHP prints (tests/render.php against WordPress stubs)
 *   /audio/NAME.wav  silent WAV files generated on the fly (a: 20 s, b: 12 s, c: 8 s) with HTTP Range support
 *   everything else: static files from the repo root (so /assets/... works)
 *
 * /page switches (all optional):
 *   cfg=<json>     options for the plugin (tracks, autoplay, loop, volume, accent, bar ...)
 *   sc=0           do not print the shortcode on the page      body=<html> replaces the page body
 *   css=1          hostile host CSS (Salient-like global button rules, transitions)
 *   nocss=1        drop the stylesheet         nojs=1         drop both scripts           noengine=1  drop the engine script only
 *   nodata=1       drop the data attribute settings (the inline global stays)
 *   nosettings=1   drop both settings carriers  twice=1     include the engine script twice
 *   pre=<js>       raw inline script before everything
 */
"use strict";
var http = require("http");
var fs = require("fs");
var path = require("path");
var url = require("url");
var cp = require("child_process");

var ROOT = path.join(__dirname, "..");
var TYPES = { ".js": "application/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8" };
var LENGTHS = { a: 20, b: 12, c: 8 };
var cache = {};

function wav(seconds) {
	var rate = 8000, n = rate * seconds, buf = Buffer.alloc(44 + n * 2);
	buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
	buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
	buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
	return buf;   // the samples stay zero: silence
}

function render(cfg) {
	var key = JSON.stringify(cfg);
	if (!cache[key]) {
		var r = cp.spawnSync("php", [path.join(__dirname, "render.php"), key], { encoding: "utf8" });
		if (r.status !== 0) { throw new Error("render.php failed: " + r.stderr + r.stdout); }
		// The stubs print the plugin URL of a fake site: point it at this server.
		cache[key] = JSON.parse(r.stdout.split("http:\\/\\/example.test\\/wp-content\\/plugins\\/flux-player\\/").join("\\/"));
	}
	return cache[key];
}

function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }

var HOST_CSS = [
	"body{margin:0;font:16px/1.4 Georgia,serif;background:#222;color:#eee}",
	"*{transition:all 3s !important}",
	"body[data-form-style] button{background:#f0f;color:#fff;padding:30px 40px;border-radius:40px;border:3px solid #f00;box-shadow:0 0 20px #0f0;width:200px;height:90px;text-transform:uppercase;letter-spacing:6px}",
	"body[data-form-style] input{padding:20px;border-radius:30px}",
	"a{display:inline-block}img{max-width:100%;height:auto}",
	"#header-outer{position:fixed;top:0;left:0;right:0;z-index:9998;background:#fff;height:48px}"
].join("\n");

function page(q, port) {
	var cfg = { options: q.cfg ? JSON.parse(q.cfg) : {}, shortcode: q.sc !== "0" };
	if (!cfg.options.tracks) {
		cfg.options.tracks = [
			{ url: "http://127.0.0.1:" + port + "/audio/a.wav", title: "First Song", artist: "Artist One" },
			{ url: "http://127.0.0.1:" + port + "/audio/b.wav", title: "Second Song", artist: "Artist Two" },
			{ url: "http://127.0.0.1:" + port + "/audio/c.wav", title: "Third Song", artist: "" }
		];
	}
	var r = render(cfg);
	var scripts = r.scripts;
	if (q.nodata) { scripts = scripts.replace(/ data-flux-player-settings='[^']*'| data-flux-player-settings="[^"]*"/g, ""); }
	if (q.nosettings) { scripts = scripts.replace(/ data-flux-player-settings="[^"]*"/g, "").replace(/<script[^>]*flux-player-engine-js-before[^>]*>[\s\S]*?<\/script>\s*/, ""); }
	if (q.noengine) { scripts = scripts.replace(/<script[^>]*flux-player-engine-js-before[^>]*>[\s\S]*?<\/script>\s*/, "").replace(/<script[^>]*id='flux-player-engine-js'[^>]*><\/script>\s*/, ""); }
	if (q.nojs) { scripts = ""; }
	if (q.twice) { scripts = scripts.replace(/(<script[^>]*id='flux-player-engine-js'[^>]*><\/script>)/, "$1$1"); }
	var body = q.body !== undefined ? q.body : '<div id="header-outer">Header</div><main id="content" style="padding:80px 20px 200px">' + r.shortcode + "<p>Page text</p></main>";
	return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>fixture</title>" +
		(q.css ? "<style>" + HOST_CSS + "</style>" : "<style>body{margin:0;background:#222;color:#eee}</style>") +
		(q.nocss ? "" : r.styles) + (q.pre ? "<script>" + q.pre + "</script>" : "") + "</head><body data-form-style=\"default\">" + body + r.bar + scripts + "</body></html>";
}

function adminPage(q, port) {
	var opts = q.cfg ? JSON.parse(q.cfg) : { tracks: [] };
	var r = cp.spawnSync("php", [path.join(__dirname, "render.php"), JSON.stringify({ mode: "admin", options: opts })], { encoding: "utf8" });
	if (r.status !== 0) { throw new Error("render.php failed: " + r.stderr + r.stdout); }
	var html = JSON.parse(r.stdout).html;
	// A stand-in for the WordPress media modal: choosing files returns window.__picked.
	var fake = "window.__mode='';window.__opened=0;window.wp={media:function(o){var h={};return {on:function(e,f){h[e]=f;},open:function(){window.__opened++;if(h.open)h.open();if(h.select)h.select();},content:{mode:function(m){window.__mode=m;}},state:function(){return {get:function(){return {toJSON:function(){return window.__picked||[];}};}};}};}};";
	return "<!doctype html><html><head><meta charset=\"utf-8\"><title>admin</title><link rel=\"stylesheet\" href=\"/assets/css/flux-player-admin.css\"><style>body{font:13px/1.4 -apple-system,Segoe UI,sans-serif;background:#f0f0f1;color:#3c434a;margin:0;padding:20px}.widefat{border:1px solid #c3c4c7;border-collapse:collapse;width:100%;background:#fff}.widefat th,.widefat td{padding:8px 10px;text-align:left;border-bottom:1px solid #f0f0f1}.widefat.striped tbody tr:nth-child(odd){background:#f6f7f7}.button{padding:0 10px;line-height:2;border:1px solid #2271b1;color:#2271b1;background:#f6f7f7;border-radius:3px}.button-primary{background:#2271b1;color:#fff}.widefat input,.large-text{box-sizing:border-box}.screen-reader-text{position:absolute;left:-9999px}</style></head><body>" + html + "<script>" + fake + "</script><script src=\"/assets/js/flux-player-admin.js\"></script></body></html>";
}

function create(port) {
	return http.createServer(function (req, res) {
		var u = url.parse(req.url, true);
		var p = decodeURIComponent(u.pathname);
		if (p === "/page") {
			try {
				res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" });
				res.end(page(u.query, port));
			} catch (e) { res.writeHead(500); res.end(String(e)); }
			return;
		}
		if (p === "/admin") {
			try { res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" }); res.end(adminPage(u.query, port)); } catch (e) { res.writeHead(500); res.end(String(e)); }
			return;
		}
		var m = /^\/audio\/([abc])\.wav$/.exec(p);
		if (m) {
			var data = wav(LENGTHS[m[1]]);
			var range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
			if (range) {
				var s = range[1] === "" ? 0 : parseInt(range[1], 10), e = range[2] === "" ? data.length - 1 : Math.min(parseInt(range[2], 10), data.length - 1);
				res.writeHead(206, { "Content-Type": "audio/wav", "Content-Range": "bytes " + s + "-" + e + "/" + data.length, "Content-Length": e - s + 1, "Accept-Ranges": "bytes" });
				res.end(data.slice(s, e + 1));
			} else {
				res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": data.length, "Accept-Ranges": "bytes" });
				res.end(data);
			}
			return;
		}
		var file = path.join(ROOT, p);
		if (file.indexOf(ROOT) !== 0 || file.indexOf(path.join(ROOT, ".git")) === 0 || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("nope"); return; }
		res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "text/plain", "Cache-Control": "no-store" });
		res.end(fs.readFileSync(file));
	});
}

module.exports = { create: create };
if (require.main === module) {
	var port = parseInt(process.env.FLUXPLAYER_TEST_PORT || "9236", 10);
	create(port).listen(port, "127.0.0.1", function () { console.log("flux-player fixture on http://127.0.0.1:" + port); });
}
