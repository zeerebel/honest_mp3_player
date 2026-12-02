/*! Flux Player admin 1.0.0 - playlist rows on the settings page: add, reorder, remove, pick from the Media Library. GPL-2.0-or-later. */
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
				input.name = "flux_player_options[tracks][" + i + "][" + input.getAttribute("data-field") + "]";
			});
		});
	}

	var max = parseInt(list.getAttribute("data-max"), 10) || 50;
	function full() {
		if (rows().length < max) { return false; }
		root.alert(list.getAttribute("data-label-max") + " (" + max + ")");
		return true;
	}

	var empty = doc.querySelector("[data-fxp-empty]");
	function showEmpty() { if (empty) { empty.hidden = rows().length > 0; } }

	function addRow(values) {
		if (full()) { return null; }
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
		if (!row && rows().length >= max) { full(); return; }
		var frame = root.wp.media({
			title: list.getAttribute("data-label-choose") || "Choose audio files",
			button: { text: list.getAttribute("data-label-use") || "Use these files" },
			library: { type: "audio" },
			multiple: !row
		});
		frame.on("select", function () {
			var items = frame.state().get("selection").toJSON();
			items.forEach(function (att, i) {
				var values = {
					url: att.url || "",
					title: att.title || "",
					artist: (att.meta && att.meta.artist) || att.authorName || "",
					id: String(att.id || 0)
				};
				var target = row && i === 0 ? row : addRow();
				if (!target) { return; }
				Object.keys(values).forEach(function (k) {
					var f = target.querySelector('[data-field="' + k + '"]');
					if (f) { f.value = values[k]; }
				});
			});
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
