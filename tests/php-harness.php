<?php
/**
 * Flux Player: PHP checks against stubbed WordPress functions. No WordPress needed.
 * Usage: php tests/php-harness.php
 */

require __DIR__ . '/wp-stubs.php';

$fails  = 0;
$passes = 0;
function check( $name, $ok, $detail = '' ) {
	global $fails, $passes;
	if ( $ok ) {
		$passes++;
		echo "PASS  $name\n";
	} else {
		$fails++;
		echo "FAIL  $name" . ( $detail ? "  ($detail)" : '' ) . "\n";
	}
}

$root   = dirname( __DIR__ );
$plugin = $root . '/flux-player.php';
$main   = file_get_contents( $plugin );
$readme = file_get_contents( $root . '/readme.txt' );

$GLOBALS['t_options']['flux_player_options'] = array(
	'tracks'   => array(
		array( 'url' => 'https://example.test/wp-content/uploads/2026/06/8D-Music_Bad-Habits.mp3', 'title' => '', 'artist' => 'Someone', 'id' => 7 ),
		array( 'url' => 'https://example.test/two.mp3', 'title' => 'Two <script>alert(1)</script>', 'artist' => '' ),
	),
	'autoplay' => 1,
	'accent'   => '#00aa66',
);
require $plugin;
$fx = Flux_Player::instance();
$d  = Flux_Player::defaults();

// ---- header, constants, readme -------------------------------------------------------------------------
check( 'constants defined', defined( 'FLUXPLAYER_VERSION' ) && defined( 'FLUXPLAYER_OPTION' ) && 'flux_player_options' === FLUXPLAYER_OPTION );
preg_match( '/^ \* Version:\s+(\S+)$/m', $main, $hv );
preg_match( '/^Stable tag:\s*(\S+)/m', $readme, $rv );
check( 'header version, constant and readme Stable tag agree', ( $hv[1] ?? '' ) === FLUXPLAYER_VERSION && ( $rv[1] ?? '' ) === FLUXPLAYER_VERSION, ( $hv[1] ?? '?' ) . ' / ' . FLUXPLAYER_VERSION . ' / ' . ( $rv[1] ?? '?' ) );
check( 'text domain equals the slug', 1 === preg_match( '/^ \* Text Domain:\s+flux-player$/m', $main ) );
check( 'does not use the FLUXPL_ (preloader), FLUXSP_, FLUXSPLIT_ or FLUXMAG_ prefixes', 0 === preg_match( '/define\( \'(FLUXPL_|FLUXSP_|FLUXSPLIT_|FLUXMAG_|FLUXMQ_|FLUXDIS_)/', $main ) );
check( 'ABSPATH guard', false !== strpos( $main, "defined( 'ABSPATH' )" ) );
check( 'hooks: shortcode and block registered on init, engine on wp_enqueue_scripts, bar in wp_footer', has_action( 'init' ) && has_action( 'wp_enqueue_scripts' ) && has_action( 'wp_footer' ) );

// ---- sanitising -----------------------------------------------------------------------------------------
$o = $fx->sanitize( array(
	'tracks'   => array(
		array( 'url' => 'https://example.test/a%20song_one-two.mp3', 'title' => '', 'artist' => '<b>Art</b>', 'id' => '12' ),
		array( 'url' => 'javascript:alert(1)', 'title' => 'bad' ),
		array( 'url' => 'ftp://example.test/x.mp3', 'title' => 'ftp' ),
		array( 'url' => '   ', 'title' => 'blank' ),
		array( 'title' => 'no url' ),
		'not an array',
		array( 'url' => 'http://example.test/ok.mp3', 'title' => "Line\nBreak <i>x</i>" ),
	),
	'volume'   => '250',
	'accent'   => 'red;}body{display:none',
	'autoplay' => '1',
) );
check( 'sanitize: keeps only http(s) tracks, in order', 2 === count( $o['tracks'] ) && 'https://example.test/a%20song_one-two.mp3' === $o['tracks'][0]['url'] && 'http://example.test/ok.mp3' === $o['tracks'][1]['url'], json_encode( $o['tracks'] ) );
check( 'sanitize: javascript: and ftp: URLs are dropped', ! in_array( 'javascript:alert(1)', array_column( $o['tracks'], 'url' ), true ) );
check( 'sanitize: an empty title is made from the file name', 'a song one two' === $o['tracks'][0]['title'], $o['tracks'][0]['title'] );
check( 'sanitize: tags are stripped from artist and title', 'Art' === $o['tracks'][0]['artist'] && false === strpos( $o['tracks'][1]['title'], '<' ) );
check( 'sanitize: attachment id kept as an integer', 12 === $o['tracks'][0]['id'] );
check( 'sanitize: volume clamped to 0..100', 100 === $o['volume'] && 0 === $fx->sanitize( array( 'volume' => '-5' ) )['volume'] );
check( 'sanitize: a colour that is not hex falls back to the default', $d['accent'] === $o['accent'] );
check( 'sanitize: unchecked boxes become 0', 0 === $o['bar'] && 0 === $o['loop'] && 0 === $o['enabled'] && 1 === $o['autoplay'] );
$many = array();
for ( $i = 0; $i < 80; $i++ ) { $many[] = array( 'url' => "https://example.test/t$i.mp3" ); }
check( 'sanitize: playlist is capped at FLUXPLAYER_MAX_TRACKS', FLUXPLAYER_MAX_TRACKS === count( $fx->sanitize( array( 'tracks' => $many ) )['tracks'] ) );
check( 'sanitize: garbage input gives defaults without notices', is_array( $fx->sanitize( 'x' ) ) && array() === $fx->sanitize( null )['tracks'] );
$GLOBALS['t_flags']['can'] = false;
check( 'sanitize: a user without manage_options cannot change settings', $fx->sanitize( array( 'volume' => 3 ) ) === Flux_Player::get_options() );
$GLOBALS['t_flags']['can'] = true;

// ---- get_options re-validates what was stored by code ---------------------------------------------------
$GLOBALS['t_options']['flux_player_options']['accent'] = 'red;}x{';
$GLOBALS['t_options']['flux_player_options']['volume'] = 999;
$ro = Flux_Player::get_options();
check( 'get_options: a stored colour that is not hex never reaches the page; volume clamped', $d['accent'] === $ro['accent'] && 100 === $ro['volume'] );
$GLOBALS['t_options']['flux_player_options']['accent'] = '#00aa66';
$GLOBALS['t_options']['flux_player_options']['volume'] = 80;

// ---- loading rules --------------------------------------------------------------------------------------
function t_reset_enqueued() { $GLOBALS['t_enqueued'] = array(); $GLOBALS['t_inline'] = array(); }
t_reset_enqueued();
$fx->register_assets();
$fx->enqueue_engine();
check( 'engine is enqueued with the playlist settings before it', in_array( 'script:flux-player-engine', $GLOBALS['t_enqueued'], true ) && false !== strpos( $GLOBALS['t_inline']['flux-player-engine'] ?? '', 'FluxPlayerSettings' ) && false !== strpos( $GLOBALS['t_inline']['flux-player-engine'], 'two.mp3' ) );
check( 'without the bar or a shortcode the player UI and its stylesheet are not enqueued', ! in_array( 'script:flux-player-controller', $GLOBALS['t_enqueued'], true ) && ! in_array( 'style:flux-player', $GLOBALS['t_enqueued'], true ) );
$deps = $GLOBALS['t_deps']['flux-player-controller'] ?? array();
check( 'controller depends on the engine', array( 'flux-player-engine' ) === $deps, json_encode( $deps ) );

foreach ( array( 'customize', 'embed', 'feed', 'vc' ) as $flag ) {
	t_reset_enqueued();
	$GLOBALS['t_flags'][ $flag ] = true;
	if ( 'vc' === $flag ) { $_GET['vc_editable'] = '1'; }
	$fx->enqueue_engine();
	check( "not loaded in context: $flag", array() === $GLOBALS['t_enqueued'] );
	$GLOBALS['t_flags'][ $flag ] = false;
	unset( $_GET['vc_editable'] );
}
foreach ( array( 'vc_action', 'elementor-preview', 'et_fb', 'fl_builder', 'bricks', 'ct_builder' ) as $arg ) {
	t_reset_enqueued();
	$_GET[ $arg ] = '1';
	$fx->enqueue_engine();
	check( "not loaded with ?$arg", array() === $GLOBALS['t_enqueued'] );
	unset( $_GET[ $arg ] );
}
t_reset_enqueued();
$GLOBALS['t_flags']['admin'] = true;
$fx->enqueue_engine();
check( 'not loaded in the admin', array() === $GLOBALS['t_enqueued'] );
$GLOBALS['t_flags']['admin'] = false;
$GLOBALS['t_filters']['flux_player_should_load'][] = function ( $load ) { return false; };
t_reset_enqueued();
$fx->enqueue_engine();
check( 'flux_player_should_load filter has the last word', array() === $GLOBALS['t_enqueued'] );
$GLOBALS['t_filters']['flux_player_should_load'] = array();

$saved = $GLOBALS['t_options']['flux_player_options'];
$GLOBALS['t_options']['flux_player_options']['tracks'] = array();
t_reset_enqueued();
$fx->enqueue_engine();
check( 'no tracks: nothing is enqueued and the shortcode prints nothing', array() === $GLOBALS['t_enqueued'] && '' === $fx->shortcode( array() ) );
$GLOBALS['t_options']['flux_player_options'] = $saved;
$GLOBALS['t_options']['flux_player_options']['enabled'] = 0;
t_reset_enqueued();
$fx->enqueue_engine();
check( 'disabled: nothing is enqueued', array() === $GLOBALS['t_enqueued'] );
$GLOBALS['t_options']['flux_player_options'] = $saved;

// ---- shortcode, block, bar ------------------------------------------------------------------------------
$fx->register_shortcode();
t_reset_enqueued();
$html = $fx->shortcode( array( 'class' => 'my-class bad"class<x' ) );
check( 'shortcode registered', isset( $GLOBALS['t_shortcodes']['flux_player'] ) );
check( 'shortcode: enqueues the controller and the stylesheet', in_array( 'script:flux-player-controller', $GLOBALS['t_enqueued'], true ) && in_array( 'style:flux-player', $GLOBALS['t_enqueued'], true ) );
check( 'shortcode: markup has the root, the first title (made from the file name) and the artist', false !== strpos( $html, 'data-fxp-root' ) && false !== strpos( $html, '8D Music Bad Habits' ) && false !== strpos( $html, 'Someone' ), $html );
check( 'shortcode: extra class is sanitised, no attribute breakout', false !== strpos( $html, 'my-class badclassx' ) && false === strpos( $html, 'bad"class' ) );
check( 'shortcode: accent colour lands in the inline style variables', false !== strpos( $html, '--fxp-accent:#00aa66' ) );
$GLOBALS['t_options']['flux_player_options']['tracks'][0]['title'] = 'T <script>alert(1)</script> & "q"';
$esc = $fx->shortcode( array() );
check( 'shortcode: title is escaped (quotes and ampersands cannot break out of the markup)', false === strpos( $esc, '<script>alert' ) && false !== strpos( $esc, '&amp;' ) && false !== strpos( $esc, '&quot;q&quot;' ), $esc );
$GLOBALS['t_options']['flux_player_options'] = $saved;
check( 'shortcode: every control has an accessible name', 6 <= preg_match_all( '/aria-label="/', $html ) );
$fx->register_block();
check( 'block registered as flux-player/player with a render callback', isset( $GLOBALS['t_blocks']['flux-player/player']['render_callback'] ) );
check( 'block render prints the player', false !== strpos( $fx->render_block( array( 'className' => 'x' ) ), 'data-fxp-root' ) );

t_reset_enqueued();
ob_start();
$fx->render_bar();
check( 'bar off: nothing printed', '' === ob_get_clean() );
$GLOBALS['t_options']['flux_player_options']['bar'] = 1;
t_reset_enqueued();
ob_start();
$fx->render_bar();
$bar = ob_get_clean();
check( 'bar on: bar variant printed', false !== strpos( $bar, 'fxp-bar' ) );
t_reset_enqueued();
$fx->enqueue_engine();
check( 'bar on: controller and stylesheet enqueued with the engine', in_array( 'script:flux-player-controller', $GLOBALS['t_enqueued'], true ) && in_array( 'style:flux-player', $GLOBALS['t_enqueued'], true ) );
$GLOBALS['t_options']['flux_player_options'] = $saved;

// ---- optimizer opt-outs and the settings carrier --------------------------------------------------------
$raw   = "<script id='flux-player-engine-js-before'>window.FluxPlayerSettings={};</script>\n<script src='/e.js' id='flux-player-engine-js' defer data-wp-strategy='defer'></script>";
$tag   = $fx->script_tag( $raw, 'flux-player-engine' );
$src   = preg_match( '/<script[^>]*src=[^>]*>/', $tag, $m ) ? $m[0] : '';
$attrs = array( 'data-no-optimize="1"', 'data-no-defer="1"', 'data-noptimize="1"', 'data-cfasync="false"', 'data-nowprocket', 'data-pagespeed-no-defer', 'data-no-minify' );
$all   = true;
foreach ( $attrs as $a ) { if ( 2 !== substr_count( $tag, $a ) ) { $all = false; } }
check( 'engine script tags (inline and src) carry all six optimizer opt-outs', $all, $tag );
check( 'settings JSON rides on the src tag only, and holds the tracks', 1 === substr_count( $tag, 'data-flux-player-settings=' ) && false !== strpos( $src, 'data-flux-player-settings=' ) && false !== strpos( $src, 'two.mp3' ) );
check( 'defer attribute preserved', false !== strpos( $src, 'defer' ) );
check( 'controller script gets the opt-outs but no settings JSON', false === strpos( $fx->script_tag( "<script src='/c.js'></script>", 'flux-player-controller' ), 'data-flux-player-settings' ) && false !== strpos( $fx->script_tag( "<script src='/c.js'></script>", 'flux-player-controller' ), 'data-no-optimize' ) );
$link = $fx->style_tag( "<link rel='stylesheet' id='flux-player-css' href='/c.css' />", 'flux-player' );
$allc = true;
foreach ( $attrs as $a ) { if ( false === strpos( $link, $a ) ) { $allc = false; } }
check( 'stylesheet link carries the opt-outs', $allc, $link );
check( 'other handles are untouched', "<script src='x'></script>" === $fx->script_tag( "<script src='x'></script>", 'other' ) && "<link href='x'>" === $fx->style_tag( "<link href='x'>", 'other' ) );

$front_kit_loaded = class_exists( 'Flux_Family_Core', false );
// ---- settings page --------------------------------------------------------------------------------------
$GLOBALS['t_flags']['admin'] = true;
flux_family_boot();
ob_start();
$fx->render_settings_page();
$page = ob_get_clean();
check( 'settings page: two saved rows plus the blank template, each with url, title, artist and a media-library button', 3 === substr_count( $page, 'data-field="url"' ) && 3 === substr_count( $page, 'data-field="title"' ) && 3 === substr_count( $page, 'data-field="artist"' ) && 3 === substr_count( $page, 'data-fxp-action="choose"' ), (string) substr_count( $page, 'data-field="url"' ) );
check( 'settings page: has a blank-row template, add buttons and the settings nonce group', false !== strpos( $page, 'data-fxp-template' ) && false !== strpos( $page, 'data-fxp-add' ) && false !== strpos( $page, 'flux_player_group' ) );
check( 'settings page: the saved URLs are printed escaped inside value=""', false !== strpos( $page, 'value="https://example.test/two.mp3"' ) );
check( 'settings page: family strip after the form', strrpos( $page, '</form>' ) < strpos( $page, 'flux-family-strip' ) );
$fx->admin_assets( 'settings_page_flux-player' );
check( 'admin: media library enqueued on this page only', in_array( 'media', $GLOBALS['t_enqueued'], true ) );
$GLOBALS['t_enqueued'] = array();
$fx->admin_assets( 'edit.php' );
check( 'admin: nothing enqueued on other screens', array() === $GLOBALS['t_enqueued'] );
$GLOBALS['t_flags']['admin'] = false;

// ---- 1.0.1: outside audit (FP-nn) ------------------------------------------------------------------------
$GLOBALS['t_options']['flux_player_options'] = $saved;
$rel = $fx->sanitize( array( 'tracks' => array( array( 'url' => '/wp-content/uploads/music.mp3', 'title' => 'Rel' ), array( 'url' => '//evil.test/x.mp3' ), array( 'url' => 'music.mp3' ), array( 'url' => 'https://ok.test/x.mp3' ) ) ) );
check( 'FP-15: a root-relative URL becomes an absolute one; protocol-relative and bare names are dropped', 2 === count( $rel['tracks'] ) && 'https://example.test/wp-content/uploads/music.mp3' === $rel['tracks'][0]['url'] && 'https://ok.test/x.mp3' === $rel['tracks'][1]['url'], json_encode( $rel['tracks'] ) );
$GLOBALS['t_settings_errors'] = array();
$fx->sanitize( array( 'tracks' => $many ) );
check( 'FP-16: more tracks than the limit gives the owner a notice', 1 === count( $GLOBALS['t_settings_errors'] ) && false !== strpos( $GLOBALS['t_settings_errors'][0][2], (string) FLUXPLAYER_MAX_TRACKS ), json_encode( $GLOBALS['t_settings_errors'] ) );
$GLOBALS['t_settings_errors'] = array();
$fx->sanitize( array( 'tracks' => array_slice( $many, 0, 3 ) ) );
check( 'FP-16: no notice within the limit', array() === $GLOBALS['t_settings_errors'] );
check( 'FP-23: the player markup carries the native hidden attribute until the script shows it', 1 === preg_match( '/<div class="fxp-root[^"]*" data-fxp-root hidden/', $fx->shortcode( array() ) ) );
check( 'bar_space option: on by default, sanitised to 0/1', 1 === $d['bar_space'] && 0 === $fx->sanitize( array() )['bar_space'] && 1 === $fx->sanitize( array( 'bar_space' => '1' ) )['bar_space'] );
$GLOBALS['t_options']['flux_player_options']['bar'] = 1;
$GLOBALS['t_options']['flux_player_options']['bar_space'] = 1;
ob_start(); $fx->render_bar(); $barhtml = ob_get_clean();
check( 'bar markup asks for room under the page when bar_space is on', false !== strpos( $barhtml, 'data-bar-space="1"' ) );
$GLOBALS['t_options']['flux_player_options']['bar_space'] = 0;
ob_start(); $fx->render_bar(); $barhtml = ob_get_clean();
check( 'bar markup does not when it is off', false === strpos( $barhtml, 'data-bar-space' ) );
$GLOBALS['t_options']['flux_player_options'] = $saved;
$GLOBALS['wp_version'] = '5.9';
$GLOBALS['t_script_args'] = array();
$fx->register_assets();
check( 'WordPress before 6.3: the script is registered with the plain in-footer flag, not the strategy array', true === ( $GLOBALS['t_script_args']['flux-player-engine'] ?? null ) );
$GLOBALS['wp_version'] = '6.4';
$fx->register_assets();
check( 'WordPress 6.3 and later: footer + defer strategy', is_array( $GLOBALS['t_script_args']['flux-player-engine'] ) && 'defer' === $GLOBALS['t_script_args']['flux-player-engine']['strategy'] );
$docs = $readme . file_get_contents( $root . '/README.md' );
check( 'FP-22: the docs do not claim "no outside requests" or that only the position is stored', ! preg_match( '/does not talk to any outside service|nothing .* except the playback position/i', $docs ) && false !== stripos( $docs, 'configured URLs' ) );

// ---- 1.1.1: second outside audit (FQ-nn) ----------------------------------------------------------------
$GLOBALS['t_options']['flux_player_options'] = $saved;
check( 'FQ-09: a 3-digit accent colour is expanded to 6 digits so the colour input keeps it', '#ff4433' === $fx->sanitize( array( 'accent' => '#f43' ) )['accent'] && '#FF4B33' === $fx->sanitize( array( 'accent' => '#FF4B33' ) )['accent'] );
$bad = $fx->sanitize( array( 'tracks' => array( array( 'url' => 'https://?track=1' ), array( 'url' => 'http://' ), array( 'url' => 'https://ok.test/a.mp3' ) ) ) );
check( 'FQ-27: an address without a host is dropped', 1 === count( $bad['tracks'] ) && 'https://ok.test/a.mp3' === $bad['tracks'][0]['url'], json_encode( $bad['tracks'] ) );
$GLOBALS['t_flags']['ssl'] = true;
$GLOBALS['t_settings_errors'] = array();
$fx->sanitize( array( 'tracks' => array( array( 'url' => 'http://insecure.test/a.mp3' ), array( 'url' => 'https://ok.test/b.mp3' ) ) ) );
check( 'FQ-25: an http track on an https site gives the owner a warning', 1 === count( $GLOBALS['t_settings_errors'] ) && 'warning' === $GLOBALS['t_settings_errors'][0][3] && false !== stripos( $GLOBALS['t_settings_errors'][0][2], 'https' ), json_encode( $GLOBALS['t_settings_errors'] ) );
$GLOBALS['t_flags']['ssl'] = false;
$GLOBALS['t_settings_errors'] = array();
$fx->sanitize( array( 'tracks' => array( array( 'url' => 'http://insecure.test/a.mp3' ) ) ) );
check( 'FQ-25: no warning on an http site', array() === $GLOBALS['t_settings_errors'] );
$GLOBALS['t_translations'] = array();
$fx->register_block();
check( 'FQ-26: the block script gets its translations registered', 'flux-player' === ( $GLOBALS['t_translations']['flux-player-block'] ?? '' ) );
check( 'FQ-28: the unused glow variable is gone from the markup', false === strpos( $fx->shortcode( array() ), '--fxp-glow' ) );
$GLOBALS['t_flags']['admin'] = true;
ob_start();
$fx->render_settings_page();
$page2 = ob_get_clean();
check( 'FQ-08: the file address field is a text field, so a relative path can be typed (the server makes it absolute)', false === strpos( $page2, 'type="url"' ) && false !== strpos( $page2, 'inputmode="url"' ) );
check( 'FQ-07: every playlist input has a label that points at it (ids and for are generated per row)', 3 === preg_match_all( '/<label class="screen-reader-text" for="fxp-[^"]*-url"/', $page2 ) && 3 === preg_match_all( '/<input[^>]*id="fxp-[^"]*-url"/', $page2 ) );
$GLOBALS['t_flags']['admin'] = false;

// ---- family kit -----------------------------------------------------------------------------------------
global $flux_family_registry;
$reg = isset( $flux_family_registry['flux-player'] ) ? $flux_family_registry['flux-player'] : null;
check( 'family: kit core not loaded on the front end', ! $front_kit_loaded );
check( 'family: registered as flux-player, group ui (draws no cursor)', $reg && 'ui' === $reg['group'] && FLUXPLAYER_VERSION === $reg['version'] );

// ---- duplicate copy -------------------------------------------------------------------------------------
$GLOBALS['t_flags']['admin'] = true;
$before = isset( $GLOBALS['t_actions']['admin_notices'] ) ? count( $GLOBALS['t_actions']['admin_notices'] ) : 0;
require $plugin;
$after = isset( $GLOBALS['t_actions']['admin_notices'] ) ? count( $GLOBALS['t_actions']['admin_notices'] ) : 0;
check( 'duplicate copy: no fatal, one admin notice', $after === $before + 1 );
ob_start();
call_user_func( end( $GLOBALS['t_actions']['admin_notices'] ) );
$dup = ob_get_clean();
check( 'duplicate copy: notice says Deactivate, never tells the owner to delete, and does not claim one folder owns the settings', false !== strpos( $dup, 'Deactivate' ) && false === stripos( $dup, 'Delete the extra' ) && false === stripos( $dup, 'holds your settings' ) && false !== stripos( $dup, 'share the same settings' ), $dup );
$GLOBALS['t_flags']['admin'] = false;

// ---- uninstall.php --------------------------------------------------------------------------------------
define( 'WP_UNINSTALL_PLUGIN', 'flux-player/flux-player.php' );
$GLOBALS['t_plugins'] = array( 'flux-player/flux-player.php' => array() );
$GLOBALS['t_deleted'] = array();
include $root . '/uninstall.php';
check( 'uninstall (single site): deletes the option once', array( array( 'flux_player_options', 0 ) ) === $GLOBALS['t_deleted'] );
$GLOBALS['t_deleted']            = array();
$GLOBALS['t_switched']           = array();
$GLOBALS['t_flags']['multisite'] = true;
$GLOBALS['t_sites']              = range( 1, 250 );
include $root . '/uninstall.php';
$hit = array_map( function ( $x ) { return $x[1]; }, $GLOBALS['t_deleted'] );
check( 'uninstall (multisite, 250 sites): every site, in batches', $hit === range( 1, 250 ) && $GLOBALS['t_switched'] === range( 1, 250 ) );
$GLOBALS['t_deleted']            = array();
$GLOBALS['t_flags']['multisite'] = false;
$GLOBALS['t_plugins']            = array( 'flux-player/flux-player.php' => array(), 'flux-player-old/flux-player.php' => array() );
include $root . '/uninstall.php';
check( 'uninstall: another installed copy keeps the shared option', array() === $GLOBALS['t_deleted'] );

echo "\nPHP: $passes passed, $fails failed\n";
exit( $fails ? 1 : 0 );
