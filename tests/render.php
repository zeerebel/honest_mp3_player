<?php
/**
 * Flux Player: print what the real plugin would put on a page, as JSON, for the browser tests.
 *   php tests/render.php '{"options":{...},"mode":"shortcode"|"none","filters":{}}'
 * Runs wp_enqueue_scripts, the shortcode (when asked) and wp_footer against the WordPress stubs, then prints
 * the script/style tags the way WordPress would, passed through the plugin's own tag filters.
 */
require __DIR__ . '/wp-stubs.php';
$cfg = json_decode( isset( $argv[1] ) ? $argv[1] : '{}', true );
$cfg = is_array( $cfg ) ? $cfg : array();
if ( isset( $cfg['options'] ) ) {
	$GLOBALS['t_options']['flux_player_options'] = $cfg['options'];
}
$_GET = isset( $cfg['get'] ) ? $cfg['get'] : array();
require dirname( __DIR__ ) . '/flux-player.php';
$fx = Flux_Player::instance();
$fx->register_shortcode();
if ( isset( $cfg['mode'] ) && 'admin' === $cfg['mode'] ) {
	$GLOBALS['t_flags']['admin'] = true;
	flux_family_boot();
	ob_start();
	$fx->render_settings_page();
	echo json_encode( array( 'html' => ob_get_clean() ) );
	exit( 0 );
}
t_do( 'wp_enqueue_scripts' );

$out = array( 'shortcode' => '', 'bar' => '', 'scripts' => '', 'styles' => '' );
if ( ! empty( $cfg['shortcode'] ) ) {
	$out['shortcode'] = $fx->shortcode( array() );
}
ob_start();
t_do( 'wp_footer' );
$out['bar'] = ob_get_clean();

// Styles, then scripts (dependencies first), the way WordPress prints them.
foreach ( $GLOBALS['t_enqueued'] as $e ) {
	list( $type, $h ) = explode( ':', $e, 2 );
	if ( 'style' === $type ) {
		$href = $GLOBALS['t_registered']['style'][ $h ];
		$out['styles'] .= $fx->style_tag( "<link rel='stylesheet' id='{$h}-css' href='{$href}' media='all' />\n", $h );
	}
}
$order = array( 'flux-player-engine', 'flux-player-controller' );
foreach ( $order as $h ) {
	if ( ! in_array( "script:$h", $GLOBALS['t_enqueued'], true ) ) {
		continue;
	}
	$src    = $GLOBALS['t_registered']['script'][ $h ];
	$before = isset( $GLOBALS['t_inline'][ $h ] ) ? "<script id='{$h}-js-before'>\n{$GLOBALS['t_inline'][ $h ]}\n</script>\n" : '';
	$raw    = $before . "<script src='{$src}' id='{$h}-js' defer data-wp-strategy='defer'></script>\n";
	$out['scripts'] .= $fx->script_tag( $raw, $h );
}
$out['enqueued'] = $GLOBALS['t_enqueued'];
echo json_encode( $out );
