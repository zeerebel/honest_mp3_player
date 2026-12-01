/*! Flux Player block 1.0.0 - editor placeholder for the dynamic block; the player itself is printed by PHP on the front end. GPL-2.0-or-later. */
(function (wp) {
	"use strict";
	if (!wp || !wp.blocks || !wp.element) { return; }
	var el = wp.element.createElement;
	var __ = wp.i18n && wp.i18n.__ ? wp.i18n.__ : function (s) { return s; };
	wp.blocks.registerBlockType("flux-player/player", {
		apiVersion: 2,
		title: __("Flux Player", "flux-player"),
		description: __("Shows the Flux Player playlist player. Set the tracks under Settings > Flux Player.", "flux-player"),
		icon: "controls-play",
		category: "media",
		supports: { html: false, className: true },
		edit: function () {
			return el("div", { style: { padding: "20px", border: "1px dashed #8c8f94", textAlign: "center" } },
				__("Flux Player: the music player appears here. Set the tracks under Settings > Flux Player.", "flux-player"));
		},
		save: function () { return null; }
	});
})(window.wp);
