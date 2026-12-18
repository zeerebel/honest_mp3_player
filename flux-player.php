<?php
/**
 * Plugin Name:       Flux Player
 * Plugin URI:        https://github.com/zeerebel/flux-player
 * Description:       A playlist music player for your site. Pick MP3 files from the Media Library or paste links, then show the player with a shortcode, a block or a site-wide bottom bar. The music keeps playing while visitors move between pages on themes that load pages with AJAX, and resumes where it left off on themes that do not.
 * Version:           1.1.1
 * Requires at least: 5.6
 * Requires PHP:      7.2
 * Author:            Mark Phu
 * Author URI:        https://mongphu.com
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       flux-player
 *
 * Part of the Flux suite. All original GPL code. No libraries are bundled.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// Second copy (old folder left behind, manual re-upload): stop here. Nothing below is declared
// unconditionally, because PHP hoists top-level class/function declarations at compile time.
if ( defined( 'FLUXPLAYER_VERSION' ) ) {
	if ( is_admin() ) {
		add_action(
			'admin_notices',
			function () {
				echo '<div class="notice notice-warning"><p>' . esc_html__( 'Flux Player is installed twice. Deactivate the extra copy; the first one loaded is in use. Both copies share the same settings.', 'flux-player' ) . '</p></div>';
			}
		);
	}
	return;
}

define( 'FLUXPLAYER_VERSION', '1.1.1' );
define( 'FLUXPLAYER_FILE', __FILE__ );
define( 'FLUXPLAYER_URL', plugin_dir_url( __FILE__ ) );
define( 'FLUXPLAYER_OPTION', 'flux_player_options' );
define( 'FLUXPLAYER_MAX_TRACKS', 50 );

// Flux Family Kit (admin-only; registering is just an array write on the front end).
// Do not edit includes/flux-family/: change the kit in the family hub and sync it.
// Group "ui", not "cursor": this plugin draws no cursor, so the kit's one-cursor warning must never count it.
require_once __DIR__ . '/includes/flux-family/loader.php';
flux_family_offer( '1.0.2', __DIR__ . '/includes/flux-family/core.php' );
flux_family_register(
	array(
		'slug'         => 'flux-player',
		'name'         => 'Flux Player',
		'version'      => FLUXPLAYER_VERSION,
		'group'        => 'ui',
		'description'  => 'Playlist music player that keeps playing between pages.',
		'settings_url' => function () {
			return admin_url( 'options-general.php?page=flux-player' );
		},
	)
);

if ( ! class_exists( 'Flux_Player', false ) ) {

	final class Flux_Player {

		private static $instance = null;

		/** Set when a player was printed on this request (shortcode, block or bar). */
		private $controller_needed = false;

		public static function instance() {
			if ( null === self::$instance ) {
				self::$instance = new self();
			}
			return self::$instance;
		}

		private function __construct() {
			add_action( 'init', array( $this, 'register_block' ) );
			add_action( 'init', array( $this, 'register_shortcode' ) );
			add_action( 'wp_enqueue_scripts', array( $this, 'register_assets' ), 5 );
			add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_engine' ) );
			add_action( 'wp_footer', array( $this, 'render_bar' ), 20 );
			add_filter( 'script_loader_tag', array( $this, 'script_tag' ), 10, 2 );
			add_filter( 'style_loader_tag', array( $this, 'style_tag' ), 10, 2 );
			add_action( 'admin_menu', array( $this, 'add_settings_page' ) );
			add_action( 'admin_init', array( $this, 'register_settings' ) );
			add_action( 'admin_enqueue_scripts', array( $this, 'admin_assets' ) );
			add_filter( 'plugin_action_links_' . plugin_basename( FLUXPLAYER_FILE ), array( $this, 'action_links' ) );
		}

		/* ------------------------------- Options ------------------------------- */

		public static function defaults() {
			return array(
				'enabled'  => 1,
				'tracks'   => array(),
				'autoplay' => 0,
				'volume'   => 80,
				'loop'     => 1,
				'accent'   => '#FF4B33',
				'bar'      => 0,
				'bar_space' => 1,
			);
		}

		public static function get_options() {
			$saved = get_option( FLUXPLAYER_OPTION, array() );
			$o     = wp_parse_args( is_array( $saved ) ? $saved : array(), self::defaults() );
			// Re-validate on read too: an option written by code or an import never skipped sanitize().
			$o['tracks']   = self::clean_tracks( $o['tracks'] );
			$o['volume']   = (int) max( 0, min( 100, (int) $o['volume'] ) );
			$o['accent']   = self::clean_color( $o['accent'], '#FF4B33' );
			$o['enabled']  = empty( $o['enabled'] ) ? 0 : 1;
			$o['autoplay'] = empty( $o['autoplay'] ) ? 0 : 1;
			$o['loop']     = empty( $o['loop'] ) ? 0 : 1;
			$o['bar']      = empty( $o['bar'] ) ? 0 : 1;
			$o['bar_space'] = empty( $o['bar_space'] ) ? 0 : 1;
			return $o;
		}

		private static function clean_color( $value, $fallback ) {
			$value = is_string( $value ) ? trim( $value ) : '';
			if ( preg_match( '/^#([A-Fa-f0-9])([A-Fa-f0-9])([A-Fa-f0-9])$/', $value, $m ) ) {
				// #f43 -> #ff4433: the colour input of the settings page only understands six digits and would show black.
				return '#' . $m[1] . $m[1] . $m[2] . $m[2] . $m[3] . $m[3];
			}
			return preg_match( '/^#[A-Fa-f0-9]{6}$/', $value ) ? $value : $fallback;
		}

		/** A readable title from a file name when the owner left the title empty: "8D-Music_Bad-Habits.mp3" becomes "8D Music Bad Habits". */
		private static function title_from_url( $url ) {
			$path = (string) wp_parse_url( $url, PHP_URL_PATH );
			$base = rawurldecode( basename( $path ) );
			$base = preg_replace( '/\.[A-Za-z0-9]{2,5}$/', '', $base );
			$base = trim( preg_replace( '/[-_\s]+/', ' ', (string) $base ) );
			return $base;
		}

		/**
		 * Clean a list of tracks: absolute http(s) URLs only (a root-relative path is made absolute with the site address),
		 * plain-text title and artist, at most FLUXPLAYER_MAX_TRACKS. $dropped receives how many valid tracks were over the limit.
		 */
		public static function clean_tracks( $tracks, &$dropped = null ) {
			$out     = array();
			$dropped = 0;
			if ( ! is_array( $tracks ) ) {
				return $out;
			}
			foreach ( $tracks as $t ) {
				if ( ! is_array( $t ) || empty( $t['url'] ) || ! is_string( $t['url'] ) ) {
					continue;
				}
				$raw = trim( $t['url'] );
				if ( 0 === strpos( $raw, '/' ) && 0 !== strpos( $raw, '//' ) ) {
					$raw = home_url( $raw );   // /wp-content/uploads/song.mp3 -> https://example.com/wp-content/uploads/song.mp3
				}
				$url = esc_url_raw( $raw, array( 'http', 'https' ) );
				if ( '' === $url || ! preg_match( '#^https?://[^/]#i', $url ) || '' === (string) wp_parse_url( $url, PHP_URL_HOST ) ) {
					continue;   // the player needs an absolute address with a host
				}
				if ( count( $out ) >= FLUXPLAYER_MAX_TRACKS ) {
					$dropped++;
					continue;
				}
				$title = isset( $t['title'] ) ? sanitize_text_field( (string) $t['title'] ) : '';
				if ( '' === $title ) {
					$title = sanitize_text_field( self::title_from_url( $url ) );
				}
				$out[] = array(
					'url'    => $url,
					'title'  => $title,
					'artist' => isset( $t['artist'] ) ? sanitize_text_field( (string) $t['artist'] ) : '',
					'id'     => isset( $t['id'] ) ? absint( $t['id'] ) : 0,
				);
			}
			return $out;
		}

		/* ------------------------------ Front end ------------------------------ */

		private function is_editor_or_preview() {
			if ( function_exists( 'is_customize_preview' ) && is_customize_preview() ) {
				return true;
			}
			if ( function_exists( 'is_embed' ) && is_embed() ) {
				return true;
			}
			if ( function_exists( 'is_feed' ) && is_feed() ) {
				return true;
			}
			foreach ( array( 'vc_editable', 'vc_action', 'elementor-preview', 'et_fb', 'fl_builder', 'bricks', 'ct_builder' ) as $arg ) {
				if ( isset( $_GET[ $arg ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only guard, nothing is changed.
					return true;
				}
			}
			return false;
		}

		private function should_load( $o = null ) {
			if ( is_admin() ) {
				return false;
			}
			$o    = null === $o ? self::get_options() : $o;
			$load = ! empty( $o['enabled'] ) && ! empty( $o['tracks'] ) && ! $this->is_editor_or_preview();
			return (bool) apply_filters( 'flux_player_should_load', $load, $o );
		}

		public function register_assets() {
			wp_register_style( 'flux-player', FLUXPLAYER_URL . 'assets/css/flux-player.css', array(), FLUXPLAYER_VERSION );
			// The array form (footer + defer strategy) needs WordPress 6.3; older versions only understand the flag.
			$wp_version = isset( $GLOBALS['wp_version'] ) ? (string) $GLOBALS['wp_version'] : '6.3';
			$args       = version_compare( $wp_version, '6.3', '>=' ) ? array( 'in_footer' => true, 'strategy' => 'defer' ) : true;
			wp_register_script( 'flux-player-engine', FLUXPLAYER_URL . 'assets/js/flux-player-engine.js', array(), FLUXPLAYER_VERSION, $args );
			wp_register_script( 'flux-player-controller', FLUXPLAYER_URL . 'assets/js/flux-player-controller.js', array( 'flux-player-engine' ), FLUXPLAYER_VERSION, $args );
		}

		/**
		 * The engine is small and runs on every page, so the music continues (AJAX themes) or resumes
		 * (full reloads) wherever the visitor goes. The player UI and its stylesheet are only enqueued
		 * when something prints one (shortcode, block, bar).
		 */
		public function enqueue_engine() {
			$o = self::get_options();
			if ( ! $this->should_load( $o ) ) {
				return;
			}
			wp_enqueue_script( 'flux-player-engine' );
			wp_add_inline_script( 'flux-player-engine', 'window.FluxPlayerSettings = ' . wp_json_encode( $this->js_settings( $o ) ) . ';', 'before' );
			if ( ! empty( $o['bar'] ) ) {
				$this->need_controller();
			}
		}

		private function need_controller() {
			$this->controller_needed = true;
			wp_enqueue_style( 'flux-player' );
			wp_enqueue_script( 'flux-player-controller' );
		}

		private function js_settings( $o ) {
			$tracks = array();
			foreach ( $o['tracks'] as $t ) {
				$tracks[] = array(
					'url'    => $t['url'],
					'title'  => $t['title'],
					'artist' => $t['artist'],
				);
			}
			return apply_filters(
				'flux_player_js_settings',
				array(
					'tracks'   => $tracks,
					'autoplay' => (bool) $o['autoplay'],
					'volume'   => (int) $o['volume'],
					'loop'     => (bool) $o['loop'],
				),
				$o
			);
		}

		private function optout_attrs() {
			return array( 'data-no-optimize="1"', 'data-no-defer="1"', 'data-noptimize="1"', 'data-cfasync="false"', 'data-nowprocket', 'data-pagespeed-no-defer', 'data-no-minify' );
		}

		private function ours( $handle ) {
			return in_array( $handle, array( 'flux-player', 'flux-player-engine', 'flux-player-controller' ), true );
		}

		/** Optimizer opt-outs on every <script> of our handles; the settings JSON rides on the engine's src tag. */
		public function script_tag( $tag, $handle ) {
			if ( ! $this->ours( $handle ) ) {
				return $tag;
			}
			$optout   = $this->optout_attrs();
			$settings = 'flux-player-engine' === $handle ? esc_attr( wp_json_encode( $this->js_settings( self::get_options() ) ) ) : '';

			return preg_replace_callback(
				'/<script\b[^>]*>/i',
				function ( $m ) use ( $optout, $settings ) {
					$open = $m[0];
					$add  = '';
					foreach ( $optout as $attr ) {
						$name = strtok( $attr, '=' );
						if ( false === stripos( $open, ' ' . $name ) ) {
							$add .= ' ' . $attr;
						}
					}
					if ( '' !== $settings && preg_match( '/\ssrc\s*=/i', $open ) && false === stripos( $open, 'data-flux-player-settings' ) ) {
						$add .= ' data-flux-player-settings="' . $settings . '"';
					}
					return substr( $open, 0, 7 ) . $add . substr( $open, 7 );
				},
				$tag
			);
		}

		public function style_tag( $tag, $handle ) {
			if ( ! $this->ours( $handle ) ) {
				return $tag;
			}
			$optout = $this->optout_attrs();
			return preg_replace_callback(
				'/<link\b[^>]*>/i',
				function ( $m ) use ( $optout ) {
					$open = $m[0];
					$add  = '';
					foreach ( $optout as $attr ) {
						$name = strtok( $attr, '=' );
						if ( false === stripos( $open, ' ' . $name ) ) {
							$add .= ' ' . $attr;
						}
					}
					return substr( $open, 0, 5 ) . $add . substr( $open, 5 );
				},
				$tag
			);
		}

		/**
		 * The player markup. Hidden by the stylesheet until the controller script confirms the engine is running
		 * (data-fxp-ready), so without JavaScript nothing dead is shown. The first track is printed as the
		 * initial title so the layout does not jump.
		 */
		public function render_player( $variant = 'inline', $class = '' ) {
			$o = self::get_options();
			if ( ! $this->should_load( $o ) ) {
				return '';
			}
			$this->need_controller();
			$first   = $o['tracks'][0];
			$classes = array( 'fxp-root', 'bar' === $variant ? 'fxp-bar' : 'fxp-inline' );
			foreach ( preg_split( '/\s+/', (string) $class ) as $c ) {
				$c = preg_replace( '/[^A-Za-z0-9_-]/', '', (string) $c );
				if ( '' !== $c ) {
					$classes[] = $c;
				}
			}
			$style = sprintf( '--fxp-accent:%s;', $o['accent'] );

			ob_start();
			?>
<div class="<?php echo esc_attr( implode( ' ', $classes ) ); ?>" data-fxp-root hidden<?php echo ( 'bar' === $variant && ! empty( $o['bar_space'] ) ) ? ' data-bar-space="1"' : ''; ?> style="<?php echo esc_attr( $style ); ?>" role="group" aria-label="<?php esc_attr_e( 'Music player', 'flux-player' ); ?>" data-label-play="<?php esc_attr_e( 'Play', 'flux-player' ); ?>" data-label-pause="<?php esc_attr_e( 'Pause', 'flux-player' ); ?>" data-label-mute="<?php esc_attr_e( 'Muted', 'flux-player' ); ?>" data-label-of="<?php esc_attr_e( 'of', 'flux-player' ); ?>">
	<div class="fxp-body">
		<div class="fxp-head">
			<div class="fxp-info">
				<p class="fxp-title" data-fxp="title"><?php echo esc_html( $first['title'] ); ?></p>
				<p class="fxp-artist" data-fxp="artist"><?php echo esc_html( $first['artist'] ); ?></p>
			</div>
			<div class="fxp-controls">
				<button type="button" class="fxp-btn fxp-btn-prev" data-fxp="prev" aria-label="<?php esc_attr_e( 'Previous', 'flux-player' ); ?>"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"></path></svg></button>
				<button type="button" class="fxp-btn fxp-btn-play" data-fxp="play" aria-label="<?php esc_attr_e( 'Play', 'flux-player' ); ?>"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-fxp="play-svg"><path d="M8 5v14l11-7z"></path></svg></button>
				<button type="button" class="fxp-btn fxp-btn-next" data-fxp="next" aria-label="<?php esc_attr_e( 'Next', 'flux-player' ); ?>"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 18l8.5-6L6 6v12zM16 6h2v12h-2z"></path></svg></button>
			</div>
		</div>
		<div class="fxp-scrubber" data-fxp="scrubber" role="slider" tabindex="0" aria-label="<?php esc_attr_e( 'Seek', 'flux-player' ); ?>" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
			<div class="fxp-track" data-fxp="track">
				<div class="fxp-fill" data-fxp="fill"></div>
				<div class="fxp-handle" data-fxp="handle"></div>
			</div>
		</div>
		<div class="fxp-time">
			<span class="fxp-cur" data-fxp="cur">0:00</span>
			<div class="fxp-time-right">
				<span class="fxp-dur" data-fxp="dur">0:00</span>
				<div class="fxp-vol-wrap">
					<div class="fxp-vol-pop" data-fxp="vol-pop">
						<span class="fxp-vol-pct" data-fxp="vol-pct">80</span>
						<div class="fxp-vol-scrubber" data-fxp="vol-scrubber" role="slider" tabindex="0" aria-label="<?php esc_attr_e( 'Volume', 'flux-player' ); ?>" aria-valuemin="0" aria-valuemax="100" aria-valuenow="80">
							<div class="fxp-vol-track" data-fxp="vol-track">
								<div class="fxp-vol-fill" data-fxp="vol-fill"></div>
								<div class="fxp-vol-handle" data-fxp="vol-handle"></div>
							</div>
						</div>
					</div>
					<button type="button" class="fxp-vol-btn" data-fxp="vol-btn" aria-label="<?php esc_attr_e( 'Volume', 'flux-player' ); ?>" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-fxp="vol-svg"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z"></path></svg></button>
				</div>
			</div>
		</div>
	</div>
</div>
			<?php
			return (string) ob_get_clean();
		}

		public function register_shortcode() {
			add_shortcode( 'flux_player', array( $this, 'shortcode' ) );
		}

		/** [flux_player class="my-extra-class"] */
		public function shortcode( $atts ) {
			$atts = shortcode_atts( array( 'class' => '' ), is_array( $atts ) ? $atts : array(), 'flux_player' );
			return $this->render_player( 'inline', $atts['class'] );
		}

		public function register_block() {
			if ( ! function_exists( 'register_block_type' ) ) {
				return;
			}
			wp_register_script(
				'flux-player-block',
				FLUXPLAYER_URL . 'assets/js/flux-player-block.js',
				array( 'wp-blocks', 'wp-element', 'wp-i18n' ),
				FLUXPLAYER_VERSION,
				true
			);
			if ( function_exists( 'wp_set_script_translations' ) ) {
				wp_set_script_translations( 'flux-player-block', 'flux-player' );
			}
			register_block_type(
				'flux-player/player',
				array(
					'api_version'     => 2,
					'title'           => __( 'Flux Player', 'flux-player' ),
					'editor_script'   => 'flux-player-block',
					'render_callback' => array( $this, 'render_block' ),
				)
			);
		}

		public function render_block( $attributes = array() ) {
			$class = is_array( $attributes ) && ! empty( $attributes['className'] ) ? (string) $attributes['className'] : '';
			return $this->render_player( 'inline', $class );
		}

		public function render_bar() {
			$o = self::get_options();
			if ( empty( $o['bar'] ) || ! $this->should_load( $o ) ) {
				return;
			}
			echo $this->render_player( 'bar' ) . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- every part is escaped in render_player().
		}

		/* --------------------------------- Admin --------------------------------- */

		public function add_settings_page() {
			add_options_page(
				__( 'Flux Player', 'flux-player' ),
				__( 'Flux Player', 'flux-player' ),
				'manage_options',
				'flux-player',
				array( $this, 'render_settings_page' )
			);
		}

		public function action_links( $links ) {
			$url = admin_url( 'options-general.php?page=flux-player' );
			array_unshift( $links, '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'flux-player' ) . '</a>' );
			return $links;
		}

		public function admin_assets( $hook ) {
			if ( 'settings_page_flux-player' !== $hook ) {
				return;
			}
			wp_enqueue_media();
			wp_enqueue_style( 'flux-player-admin', FLUXPLAYER_URL . 'assets/css/flux-player-admin.css', array(), FLUXPLAYER_VERSION );
			wp_enqueue_script( 'flux-player-admin', FLUXPLAYER_URL . 'assets/js/flux-player-admin.js', array(), FLUXPLAYER_VERSION, true );
		}

		public function register_settings() {
			register_setting(
				'flux_player_group',
				FLUXPLAYER_OPTION,
				array(
					'type'              => 'array',
					'sanitize_callback' => array( $this, 'sanitize' ),
					'default'           => self::defaults(),
				)
			);
		}

		public function sanitize( $input ) {
			// options.php already verified the settings nonce; this is a defence-in-depth capability check.
			if ( function_exists( 'current_user_can' ) && ! current_user_can( 'manage_options' ) ) {
				return self::get_options();
			}
			$d     = self::defaults();
			$input = is_array( $input ) ? $input : array();
			$vol   = isset( $input['volume'] ) && is_numeric( $input['volume'] ) ? (int) $input['volume'] : $d['volume'];
			$dropped = 0;
			$tracks  = self::clean_tracks( isset( $input['tracks'] ) ? array_values( (array) $input['tracks'] ) : array(), $dropped );
			if ( $dropped > 0 ) {
				add_settings_error(
					FLUXPLAYER_OPTION,
					'fxp_too_many',
					/* translators: 1: number of tracks that were left out, 2: the limit */
					sprintf( __( '%1$d track(s) were not saved: a playlist can hold at most %2$d tracks.', 'flux-player' ), $dropped, FLUXPLAYER_MAX_TRACKS )
				);
			}
			if ( is_ssl() ) {
				$insecure = 0;
				foreach ( $tracks as $t ) {
					if ( 0 === stripos( $t['url'], 'http://' ) ) {
						$insecure++;
					}
				}
				if ( $insecure > 0 ) {
					add_settings_error(
						FLUXPLAYER_OPTION,
						'fxp_mixed_content',
						/* translators: %d: number of tracks with an http address */
						sprintf( __( '%d track(s) use an http:// address. Browsers block them on an https site, so they will not play. Use an https:// address or upload the file to the Media Library.', 'flux-player' ), $insecure ),
						'warning'
					);
				}
			}
			return array(
				'enabled'  => empty( $input['enabled'] ) ? 0 : 1,
				'tracks'   => $tracks,
				'autoplay' => empty( $input['autoplay'] ) ? 0 : 1,
				'volume'   => (int) max( 0, min( 100, $vol ) ),
				'loop'     => empty( $input['loop'] ) ? 0 : 1,
				'accent'   => self::clean_color( isset( $input['accent'] ) ? $input['accent'] : '', $d['accent'] ),
				'bar'      => empty( $input['bar'] ) ? 0 : 1,
				'bar_space' => empty( $input['bar_space'] ) ? 0 : 1,
			);
		}

		private function track_row( $i, $t ) {
			$n  = FLUXPLAYER_OPTION . '[tracks][' . $i . ']';
			$id = 'fxp-' . (int) $i . '-';   // unique per row; the admin script renumbers ids and labels when rows move
			?>
			<tr class="fxp-row" data-fxp-row>
				<td class="fxp-col-num"><span class="fxp-num" data-fxp-num></span></td>
				<td class="fxp-col-meta">
					<input type="hidden" id="<?php echo esc_attr( $id ); ?>id" name="<?php echo esc_attr( $n ); ?>[id]" value="<?php echo esc_attr( (string) $t['id'] ); ?>" data-field="id">
					<label class="screen-reader-text" for="<?php echo esc_attr( $id ); ?>title" data-label-for="title"><?php esc_html_e( 'Title', 'flux-player' ); ?></label>
					<input type="text" class="widefat" id="<?php echo esc_attr( $id ); ?>title" name="<?php echo esc_attr( $n ); ?>[title]" value="<?php echo esc_attr( $t['title'] ); ?>" data-field="title" placeholder="<?php esc_attr_e( 'Title', 'flux-player' ); ?>">
					<label class="screen-reader-text" for="<?php echo esc_attr( $id ); ?>artist" data-label-for="artist"><?php esc_html_e( 'Artist', 'flux-player' ); ?></label>
					<input type="text" class="widefat" id="<?php echo esc_attr( $id ); ?>artist" name="<?php echo esc_attr( $n ); ?>[artist]" value="<?php echo esc_attr( $t['artist'] ); ?>" data-field="artist" placeholder="<?php esc_attr_e( 'Artist (optional)', 'flux-player' ); ?>">
				</td>
				<td class="fxp-col-file">
					<label class="screen-reader-text" for="<?php echo esc_attr( $id ); ?>url" data-label-for="url"><?php esc_html_e( 'Audio file URL', 'flux-player' ); ?></label>
					<input type="text" inputmode="url" class="widefat code" id="<?php echo esc_attr( $id ); ?>url" name="<?php echo esc_attr( $n ); ?>[url]" value="<?php echo esc_attr( $t['url'] ); ?>" data-field="url" placeholder="https://">
					<button type="button" class="button-link" data-fxp-action="choose"><?php esc_html_e( 'Replace from Media Library', 'flux-player' ); ?></button>
				</td>
				<td class="fxp-col-actions">
					<button type="button" class="button" data-fxp-action="up" aria-label="<?php esc_attr_e( 'Move up', 'flux-player' ); ?>">&uarr;</button>
					<button type="button" class="button" data-fxp-action="down" aria-label="<?php esc_attr_e( 'Move down', 'flux-player' ); ?>">&darr;</button>
					<button type="button" class="button-link button-link-delete" data-fxp-action="remove"><?php esc_html_e( 'Remove', 'flux-player' ); ?></button>
				</td>
			</tr>
			<?php
		}

		public function render_settings_page() {
			if ( ! current_user_can( 'manage_options' ) ) {
				return;
			}
			$o = self::get_options();
			$n = FLUXPLAYER_OPTION;
			?>
			<div class="wrap fxp-admin">
				<h1><?php esc_html_e( 'Flux Player', 'flux-player' ); ?></h1>
				<p><?php esc_html_e( 'A playlist music player. Add your tracks, then show the player where you want it.', 'flux-player' ); ?></p>
				<?php settings_errors( FLUXPLAYER_OPTION ); ?>
				<form method="post" action="options.php">
					<?php settings_fields( 'flux_player_group' ); ?>

					<h2 class="title"><?php esc_html_e( 'Playlist', 'flux-player' ); ?></h2>
					<p class="description"><?php esc_html_e( 'The tracks play in this order. Upload a file or pick one you already uploaded; you can also paste a link to an audio file. MP3 is the most widely supported format.', 'flux-player' ); ?></p>
					<table class="widefat striped fxp-playlist">
						<thead>
							<tr>
								<th scope="col" class="fxp-col-num">#</th>
								<th scope="col"><?php esc_html_e( 'Track', 'flux-player' ); ?></th>
								<th scope="col"><?php esc_html_e( 'Audio file', 'flux-player' ); ?></th>
								<th scope="col"><span class="screen-reader-text"><?php esc_html_e( 'Actions', 'flux-player' ); ?></span></th>
							</tr>
						</thead>
						<tbody data-fxp-list data-max="<?php echo esc_attr( (string) FLUXPLAYER_MAX_TRACKS ); ?>" data-label-max="<?php esc_attr_e( 'A playlist can hold at most this many tracks.', 'flux-player' ); ?>" data-label-choose="<?php esc_attr_e( 'Choose audio files', 'flux-player' ); ?>" data-label-use="<?php esc_attr_e( 'Add to playlist', 'flux-player' ); ?>">
							<?php
							foreach ( $o['tracks'] as $i => $t ) {
								$this->track_row( $i, $t );
							}
							?>
						</tbody>
					</table>
					<p class="fxp-empty description" data-fxp-empty<?php echo empty( $o['tracks'] ) ? '' : ' hidden'; ?>><?php esc_html_e( 'No tracks yet. Choose "Upload or choose audio" to add your first one.', 'flux-player' ); ?></p>
					<p class="fxp-add">
						<button type="button" class="button button-primary" data-fxp-add><?php esc_html_e( 'Upload or choose audio', 'flux-player' ); ?></button>
						<button type="button" class="button" data-fxp-add-blank><?php esc_html_e( 'Add a link', 'flux-player' ); ?></button>
					</p>
					<template data-fxp-template>
						<?php $this->track_row( '__INDEX__', array( 'url' => '', 'title' => '', 'artist' => '', 'id' => 0 ) ); ?>
					</template>

					<h2 class="title"><?php esc_html_e( 'Playback', 'flux-player' ); ?></h2>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row"><?php esc_html_e( 'Player', 'flux-player' ); ?></th>
							<td><label><input type="checkbox" name="<?php echo esc_attr( $n ); ?>[enabled]" value="1" <?php checked( $o['enabled'], 1 ); ?>> <?php esc_html_e( 'Turn the player on', 'flux-player' ); ?></label></td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Autoplay', 'flux-player' ); ?></th>
							<td>
								<label><input type="checkbox" name="<?php echo esc_attr( $n ); ?>[autoplay]" value="1" <?php checked( $o['autoplay'], 1 ); ?>> <?php esc_html_e( 'Start the music when a visitor arrives', 'flux-player' ); ?></label>
								<p class="description"><?php esc_html_e( 'Browsers may restrict sound before a visitor interacts with the page. The player then starts muted (or waits) and turns the sound on at the first click, tap or key press; a mouse move or scroll is tried too, but the browser decides. A visitor who pauses the music keeps it paused on the next pages.', 'flux-player' ); ?></p>
							</td>
						</tr>
						<tr>
							<th scope="row"><label for="fxp-volume"><?php esc_html_e( 'Starting volume', 'flux-player' ); ?></label></th>
							<td><input id="fxp-volume" type="number" class="small-text" min="0" max="100" step="1" name="<?php echo esc_attr( $n ); ?>[volume]" value="<?php echo esc_attr( (string) $o['volume'] ); ?>"> <span class="description">%</span></td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Loop', 'flux-player' ); ?></th>
							<td><label><input type="checkbox" name="<?php echo esc_attr( $n ); ?>[loop]" value="1" <?php checked( $o['loop'], 1 ); ?>> <?php esc_html_e( 'Start again after the last track', 'flux-player' ); ?></label></td>
						</tr>
					</table>

					<h2 class="title"><?php esc_html_e( 'Look', 'flux-player' ); ?></h2>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row"><label for="fxp-accent"><?php esc_html_e( 'Accent colour', 'flux-player' ); ?></label></th>
							<td><input id="fxp-accent" type="color" name="<?php echo esc_attr( $n ); ?>[accent]" value="<?php echo esc_attr( $o['accent'] ); ?>"> <span class="description"><?php esc_html_e( 'The playhead and the volume marker. Everything else follows the Flux Reel colours when that plugin is active.', 'flux-player' ); ?></span></td>
						</tr>
					</table>

					<h2 class="title"><?php esc_html_e( 'Where it runs', 'flux-player' ); ?></h2>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row"><?php esc_html_e( 'On a page or post', 'flux-player' ); ?></th>
							<td>
								<p><?php esc_html_e( 'Use the shortcode', 'flux-player' ); ?> <code>[flux_player]</code> <?php esc_html_e( 'or add the Flux Player block (Media category).', 'flux-player' ); ?></p>
							</td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Site-wide bar', 'flux-player' ); ?></th>
							<td>
								<label><input type="checkbox" name="<?php echo esc_attr( $n ); ?>[bar]" value="1" <?php checked( $o['bar'], 1 ); ?>> <?php esc_html_e( 'Show a player bar fixed to the bottom of every page', 'flux-player' ); ?></label><br>
								<label><input type="checkbox" name="<?php echo esc_attr( $n ); ?>[bar_space]" value="1" <?php checked( $o['bar_space'], 1 ); ?>> <?php esc_html_e( 'Leave room for the bar at the bottom of the page, so the last content is not covered', 'flux-player' ); ?></label>
							</td>
						</tr>
					</table>
					<div class="notice notice-info inline"><p><?php esc_html_e( 'Between pages: on themes that load pages with AJAX (Salient with page transitions, for example) the music keeps playing while visitors browse. On themes that reload the whole page there is a short gap, and the music resumes at the same track and position (the browser may need a click before the sound comes back).', 'flux-player' ); ?></p></div>
					<?php submit_button(); ?>
				</form>
				<?php flux_family_render_card( 'Flux Player' ); ?>
			</div>
			<?php
		}
	}

}

if ( ! function_exists( 'flux_player_activate' ) ) {
	function flux_player_activate() {
		if ( false === get_option( FLUXPLAYER_OPTION, false ) ) {
			add_option( FLUXPLAYER_OPTION, Flux_Player::defaults() );
		}
	}
}
register_activation_hook( __FILE__, 'flux_player_activate' );

Flux_Player::instance();
