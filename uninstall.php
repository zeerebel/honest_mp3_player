<?php
/**
 * Flux Player: uninstall cleanup. Runs when the plugin is deleted (not on deactivation).
 * On multisite every site has its own option, so each site is visited in batches.
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

// Another copy of the plugin (a leftover folder, a manual re-upload) shares this option. Deleting one copy must not
// wipe the settings of the copy that stays, so cleanup only runs when no other copy is installed.
// This copy is recognised by its own location, not by WP_UNINSTALL_PLUGIN: a bulk delete uninstalls several plugins
// in one request and that constant keeps the name of the first one. A listed copy whose files are already gone (the
// plugin list is cached during a bulk delete) does not count.
if ( function_exists( 'get_plugins' ) || ( defined( 'ABSPATH' ) && file_exists( ABSPATH . 'wp-admin/includes/plugin.php' ) && ( include_once ABSPATH . 'wp-admin/includes/plugin.php' ) ) ) {
	$flux_player_self = realpath( __DIR__ . '/flux-player.php' );
	foreach ( array_keys( (array) get_plugins() ) as $flux_player_copy_file ) {
		if ( 'flux-player.php' !== basename( $flux_player_copy_file ) ) {
			continue;
		}
		if ( defined( 'WP_PLUGIN_DIR' ) ) {
			$flux_player_copy_path = realpath( WP_PLUGIN_DIR . '/' . $flux_player_copy_file );
			if ( $flux_player_copy_path && $flux_player_copy_path !== $flux_player_self ) {
				return;
			}
		} elseif ( WP_UNINSTALL_PLUGIN !== $flux_player_copy_file ) {
			return;
		}
	}
}

if ( is_multisite() ) {
	$flux_player_offset = 0;
	do {
		$flux_player_sites = get_sites(
			array(
				'fields' => 'ids',
				'number' => 100,
				'offset' => $flux_player_offset,
			)
		);
		foreach ( $flux_player_sites as $flux_player_site_id ) {
			switch_to_blog( $flux_player_site_id );
			delete_option( 'flux_player_options' );
			restore_current_blog();
		}
		$flux_player_offset += 100;
	} while ( count( $flux_player_sites ) === 100 );
} else {
	delete_option( 'flux_player_options' );
}
