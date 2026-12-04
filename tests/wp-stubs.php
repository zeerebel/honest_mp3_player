<?php
/**
 * Shared WordPress function stubs for the Flux Player tests (no WordPress needed).
 */

define( 'ABSPATH', __DIR__ . '/' );

$GLOBALS['t_filters']  = array();
$GLOBALS['t_actions']  = array();
$GLOBALS['t_flags']    = array( 'admin' => false, 'customize' => false, 'embed' => false, 'feed' => false, 'vc' => false, 'multisite' => false, 'core_registered' => true, 'can' => true );
$GLOBALS['t_deleted']  = array();
$GLOBALS['t_switched'] = array();
$GLOBALS['t_sites']    = array();
$GLOBALS['t_enqueued'] = array();
$GLOBALS['t_registered'] = array();
$GLOBALS['t_inline']   = array();
$GLOBALS['t_settings'] = array();
$GLOBALS['t_menu']     = array();

function add_action( $name = '', $cb = null ) { $GLOBALS['t_actions'][ $name ][] = $cb; }
function has_action( $name, $cb = false ) { return ! empty( $GLOBALS['t_actions'][ $name ] ); }
function admin_url( $p = '' ) { return 'http://example.test/wp-admin/' . $p; }
function add_filter( $name, $cb, $prio = 10, $args = 1 ) { $GLOBALS['t_filters'][ $name ][] = $cb; }
function apply_filters( $name, $value ) {
	$args = func_get_args();
	array_shift( $args );
	if ( ! empty( $GLOBALS['t_filters'][ $name ] ) ) {
		foreach ( $GLOBALS['t_filters'][ $name ] as $cb ) {
			if ( is_callable( $cb ) && ! is_array( $cb ) ) {
				$args[0] = call_user_func_array( $cb, $args );
				$value   = $args[0];
			}
		}
	}
	return $value;
}
function plugin_dir_url( $f ) { return 'http://example.test/wp-content/plugins/flux-player/'; }
function plugin_basename( $f ) { return 'flux-player/flux-player.php'; }
function register_activation_hook() {}
$GLOBALS['t_options'] = array();
function get_option( $k, $d = false ) { return array_key_exists( $k, $GLOBALS['t_options'] ) ? $GLOBALS['t_options'][ $k ] : $d; }
function wp_parse_args( $a, $d ) { return array_merge( $d, (array) $a ); }
function is_admin() { return $GLOBALS['t_flags']['admin']; }
function is_customize_preview() { return $GLOBALS['t_flags']['customize']; }
function is_embed() { return $GLOBALS['t_flags']['embed']; }
function is_feed() { return $GLOBALS['t_flags']['feed']; }
function vc_is_page_editable() { return $GLOBALS['t_flags']['vc']; }
function wp_json_encode( $v ) { return json_encode( $v ); }
function esc_attr( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES, 'UTF-8' ); }
function __( $s ) { return $s; }
function _n( $a, $b, $n ) { return 1 === $n ? $a : $b; }
function esc_html( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES, 'UTF-8' ); }
function esc_html__( $s ) { return esc_html( $s ); }
function esc_html_e( $s ) { echo esc_html( $s ); }
function esc_url( $u ) { return esc_html( $u ); }
function esc_url_raw( $u, $protocols = null ) {
	$p = parse_url( $u );
	if ( empty( $p['scheme'] ) || ( $protocols && ! in_array( strtolower( $p['scheme'] ), $protocols, true ) ) ) { return ''; }
	return $u;
}
function home_url( $p = '' ) { return 'https://example.test' . $p; }
function add_settings_error( $a, $b, $m, $t = 'error' ) { $GLOBALS['t_settings_errors'][] = array( $a, $b, $m, $t ); }
$GLOBALS['wp_version'] = '6.4';
function is_ssl() { return ! empty( $GLOBALS['t_flags']['ssl'] ); }
function wp_set_script_translations( $h, $d = 'default', $p = null ) { $GLOBALS['t_translations'][ $h ] = $d; }
function settings_errors( $s = '' ) {}
function esc_attr__( $s ) { return esc_attr( $s ); }
function esc_attr_e( $s ) { echo esc_attr( $s ); }
function wp_parse_url( $u, $c = -1 ) { return parse_url( $u, $c ); }
function absint( $n ) { return abs( (int) $n ); }
function wp_enqueue_media() { $GLOBALS['t_enqueued'][] = 'media'; }
function add_option( $k, $v ) { $GLOBALS['t_options'][ $k ] = $v; return true; }
function add_shortcode( $tag, $cb ) { $GLOBALS['t_shortcodes'][ $tag ] = $cb; }
function shortcode_atts( $pairs, $atts, $sc = '' ) { return array_merge( $pairs, array_intersect_key( (array) $atts, $pairs ) ); }
function register_block_type( $name, $args = array() ) { $GLOBALS['t_blocks'][ $name ] = $args; return true; }
function esc_js( $s ) { return addslashes( (string) $s ); }
function sanitize_key( $k ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( $k ) ); }
function wp_kses_post( $s ) { return $s; }
function current_user_can( $c ) { return $GLOBALS['t_flags']['can']; }
function checked( $a, $b = true, $echo = true ) { $r = (string) $a === (string) $b ? ' checked="checked"' : ''; if ( $echo ) { echo $r; } return $r; }
function selected( $a, $b = true, $echo = true ) { $r = (string) $a === (string) $b ? ' selected="selected"' : ''; if ( $echo ) { echo $r; } return $r; }
function settings_fields( $g ) { echo '<input type="hidden" name="option_page" value="' . $g . '">'; }
function submit_button() { echo '<input type="submit">'; }
function add_options_page( $a, $b, $cap, $slug ) { $GLOBALS['t_menu'][] = array( $cap, $slug ); return 'settings_page_' . $slug; }
function register_setting( $group, $name, $args ) { $GLOBALS['t_settings'][ $name ] = $args; }
function wp_register_script( $h, $src, $deps = array(), $ver = false, $args = array() ) { $GLOBALS['t_registered']['script'][ $h ] = $src; $GLOBALS['t_deps'][ $h ] = $deps; $GLOBALS['t_script_args'][ $h ] = $args; }
function wp_script_is( $h, $list = 'enqueued' ) { return 'registered' === $list && ! empty( $GLOBALS['t_flags']['core_registered'] ) && 'flux-core' === $h; }
function sanitize_text_field( $s ) { return trim( preg_replace( '/\s+/', ' ', strip_tags( (string) $s ) ) ); }
function wp_register_style( $h, $src ) { $GLOBALS['t_registered']['style'][ $h ] = $src; }
function wp_enqueue_script( $h ) { if ( ! in_array( "script:$h", $GLOBALS['t_enqueued'], true ) ) { $GLOBALS['t_enqueued'][] = "script:$h"; } }
function wp_enqueue_style( $h ) { if ( ! in_array( "style:$h", $GLOBALS['t_enqueued'], true ) ) { $GLOBALS['t_enqueued'][] = "style:$h"; } }
function wp_add_inline_script( $h, $code, $pos = 'after' ) { $GLOBALS['t_inline'][ $h ] = $code; }
function t_do( $name ) { foreach ( isset( $GLOBALS['t_actions'][ $name ] ) ? $GLOBALS['t_actions'][ $name ] : array() as $cb ) { call_user_func( $cb ); } }
function is_multisite() { return $GLOBALS['t_flags']['multisite']; }
function get_sites( $args ) { return array_slice( $GLOBALS['t_sites'], (int) $args['offset'], (int) $args['number'] ); }
function switch_to_blog( $id ) { $GLOBALS['t_switched'][] = $id; $GLOBALS['t_current'] = $id; }
function restore_current_blog() { $GLOBALS['t_current'] = 0; }
$GLOBALS['t_plugins'] = array( 'flux-magnetic/flux-magnetic.php' => array() );
function get_plugins() { return $GLOBALS['t_plugins']; }
function delete_option( $k ) { $GLOBALS['t_deleted'][] = array( $k, isset( $GLOBALS['t_current'] ) ? $GLOBALS['t_current'] : 0 ); }

