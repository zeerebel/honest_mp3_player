/*! Flux Player admin 1.1.1 - playlist rows on the settings page: add, reorder, remove, pick from the Media Library. GPL-2.0-or-later. */
(function (root) {
	"use strict";
	var doc = root.document;
	var list = doc.querySelector("[data-fxp-list]");
	var tpl = doc.querySelector("[data-fxp-template]");
	if (!list || !tpl) { return; }

	var next = list.querySelectorAll("[data-fxp-row]").length;

	function rows() { return Array.prototype.slice.call(list.querySelectorAll("[data-fxp-row]")); }

	// Row order is the form order: renumber the field names after any move so the saved order matches the screen.
	function renumber() {
		rows().forEach(function (row, i) {
			Array.prototype.forEach.call(row.querySelectorAll("[data-field]"), function (input) {
				var f = input.getAttribute("data-field");
				input.name = "flux_player_options[tracks][" + i + "][" + f + "]";
				if (input.id) { input.id = "fxp-" + i + "-" + f; }
			});
			// Labels point at the input of their own row, so ids stay unique and every field keeps its label after a move.
			Array.prototype.forEach.call(row.querySelectorAll("[data-label-for]"), function (label) {
				label.setAttribute("for", "fxp-" + i + "-" + label.getAttribute("data-label-for"));
			});
		});
	}

	var max = parseInt(list.getAttribute("data-max"), 10) || 50;
	function full(omitted) {
		if (rows().length < max) { return false; }
		root.alert(list.getAttribute("data-label-max") + " (" + max + ")" + (omitted > 1 ? ": " + omitted : ""));
		return true;
	}

	var empty = doc.querySelector("[data-fxp-empty]");
	function showEmpty() { if (empty) { empty.hidden = rows().length > 0; } }

	function addRow(values, quiet) {
		if (rows().length >= max) { if (!quiet) { full(1); } return null; }
		var holder = doc.createElement("tbody");
		var html = (tpl.innerHTML || "").replace(/__INDEX__/g, String(next++));
		holder.innerHTML = html;
		var row = holder.querySelector("[data-fxp-row]");
		if (!row) { return null; }
		list.appendChild(row);
		if (values) {
			Object.keys(values).forEach(function (k) {
				var f = row.querySelector('[data-field="' + k + '"]');
				if (f) { f.value = values[k]; }
			});
		}
		renumber();
		showEmpty();
		return row;
	}

	function pick(row) {
		if (!root.wp || !root.wp.media) { return; }
		if (!row && rows().length >= max) { full(1); return; }
		var frame = root.wp.media({
			title: list.getAttribute("data-label-choose") || "Choose audio files",
			button: { text: list.getAttribute("data-label-use") || "Use these files" },
			library: { type: "audio" },
			multiple: !row
		});
		frame.on("select", function () {
			var items = frame.state().get("selection").toJSON();
			// Fill what fits and say once how many were left out, instead of one alert per file.
			var room = row ? items.length : Math.max(0, max - rows().length);
			var omitted = Math.max(0, items.length - (row ? 1 : room));
			if (omitted > 0) { items = items.slice(0, row ? 1 : room); }
			items.forEach(function (att, i) {
				var values = {
					url: att.url || "",
					title: att.title || "",
					artist: (att.meta && att.meta.artist) || "",   // the uploader's name is not the artist
					id: String(att.id || 0)
				};
				var target = row && i === 0 ? row : addRow(null, true);
				if (!target) { return; }
				Object.keys(values).forEach(function (k) {
					var f = target.querySelector('[data-field="' + k + '"]');
					if (f) { f.value = values[k]; }
				});
			});
			if (omitted > 0) { full(omitted); }
		});
		// With an empty playlist the first thing wanted is an upload: open the modal on its upload tab.
		frame.on("open", function () {
			try { if (!rows().length && frame.content && frame.content.mode) { frame.content.mode("upload"); } } catch (e) { /* the library tab is fine too */ }
		});
		frame.open();
	}

	doc.addEventListener("click", function (e) {
		var t = e.target;
		if (!t || !t.closest) { return; }
		if (t.closest("[data-fxp-add]")) { e.preventDefault(); pick(null); return; }
		if (t.closest("[data-fxp-add-blank]")) { e.preventDefault(); var r = addRow(); var u = r && r.querySelector('[data-field="url"]'); if (u) { u.focus(); } return; }
		var btn = t.closest("[data-fxp-action]");
		if (!btn || !list.contains(btn)) { return; }
		e.preventDefault();
		var row = btn.closest("[data-fxp-row]");
		var action = btn.getAttribute("data-fxp-action");
		if (action === "remove") { row.parentNode.removeChild(row); showEmpty(); }
		else if (action === "up" && row.previousElementSibling) { list.insertBefore(row, row.previousElementSibling); }
		else if (action === "down" && row.nextElementSibling) { list.insertBefore(row.nextElementSibling, row); }
		else if (action === "choose") { pick(row); return; }
		renumber();
	});
})(window);
