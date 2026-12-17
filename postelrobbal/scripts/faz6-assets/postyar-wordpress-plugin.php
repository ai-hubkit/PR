<?php
/**
 * Plugin Name: Postyar Connect
 * Description: اتصال وردپرس و ووکامرس به پلتفرم پست‌یار — ارسال خودکار سفارش‌ها و مطالب به پست‌یار و دریافت بازخورد انتشار.
 * Version: 1.0.0
 * Author: Postyar (پست‌یار)
 * Text Domain: postyar
 * Requires PHP: 7.2+
 */
if (!defined('ABSPATH')) { exit; }

final class PostyarConnect {

    const OPT_KEY = 'postyar_connect_options';

    private static $instance = null;

    public static function instance() {
        if (null === self::$instance) { self::$instance = new self(); }
        return self::$instance;
    }

    private function __construct() {
        add_action('admin_menu', array($this, 'register_menu'));
        add_action('admin_init', array($this, 'register_settings'));
        add_action('rest_api_init', array($this, 'register_routes'));
        add_action('woocommerce_new_order', array($this, 'send_order_to_postyar'), 10, 1);
        add_action('transition_post_status', array($this, 'send_post_to_postyar'), 10, 3);
    }

    private function options() {
        $o = get_option(self::OPT_KEY, array());
        if (!is_array($o)) { $o = array(); }
        return wp_parse_args($o, array(
            'api_url'      => '',
            'api_key'      => '',
            'enabled'      => '1',
            'send_orders'  => '1',
            'send_posts'   => '1',
            'log'          => '',
        ));
    }

    private function api_post($path, $payload) {
        $o = $this->options();
        $base = untrailingslashit(trim($o['api_url']));
        $key  = trim($o['api_key']);
        if ('' === $base || '' === $key) {
            return array('ok' => false, 'error' => 'postyar_not_configured');
        }
        $url  = $base . '/' . ltrim($path, '/');
        $body = wp_json_encode($payload);
        $res  = wp_remote_post($url, array(
            'timeout' => 15,
            'headers' => array(
                'Content-Type'  => 'application/json',
                'X-Postyar-Key' => $key,
            ),
            'body'    => $body,
        ));
        $ok = (!is_wp_error($res) && isset($res['response']['code']) && $res['response']['code'] >= 200 && $res['response']['code'] < 300);
        $code = is_wp_error($res) ? 0 : (int) $res['response']['code'];
        $this->log('POST ' . $url . ' => ' . $code);
        return array('ok' => $ok, 'code' => $code);
    }

    private function log($line) {
        $o = $this->options();
        $stamp = '[' . current_time('mysql') . '] ' . $line;
        $o['log'] = substr($stamp . "\n" . (string) $o['log'], 0, 8000);
        update_option(self::OPT_KEY, $o);
    }

    public function send_order_to_postyar($order_id) {
        $o = $this->options();
        if ('1' !== $o['enabled'] || '1' !== $o['send_orders']) { return; }
        if (!class_exists('WooCommerce') || !function_exists('wc_get_order')) { return; }
        $order = wc_get_order($order_id);
        if (!$order) { return; }
        $items = array();
        foreach ($order->get_items() as $item) {
            $items[] = array(
                'name'     => $item->get_name(),
                'qty'      => $item->get_quantity(),
                'total'    => $item->get_total(),
            );
        }
        $payload = array(
            'event'       => 'woocommerce.order.created',
            'order_id'    => $order->get_id(),
            'number'      => $order->get_order_number(),
            'status'      => $order->get_status(),
            'total'       => $order->get_total(),
            'currency'    => $order->get_currency(),
            'customer'    => $order->get_billing_email(),
            'items'       => $items,
            'site'        => home_url(),
            'created_at'  => $order->get_date_created() ? $order->get_date_created()->date('c') : gmdate('c'),
        );
        $this->api_post('integrations/wordpress/orders', $payload);
    }

    public function send_post_to_postyar($new_status, $old_status, $post) {
        $o = $this->options();
        if ('1' !== $o['enabled'] || '1' !== $o['send_posts']) { return; }
        if ('publish' !== $new_status || 'publish' === $old_status || !$post) { return; }
        if (in_array($post->post_type, array('nav_menu_item', 'revision', 'attachment'), true)) { return; }
        $payload = array(
            'event'      => 'wordpress.post.published',
            'id'         => $post->ID,
            'title'      => get_the_title($post),
            'url'        => get_permalink($post),
            'excerpt'    => wp_strip_all_tags(get_the_excerpt($post)),
            'type'       => $post->post_type,
            'site'       => home_url(),
            'created_at' => gmdate('c', strtotime($post->post_date_gmt)),
        );
        $this->api_post('integrations/wordpress/posts', $payload);
    }

    public function register_menu() {
        add_options_page('پست‌یار', 'پست‌یار', 'manage_options', 'postyar-connect', array($this, 'render_page'));
    }

    public function register_settings() {
        register_setting('postyar_connect', self::OPT_KEY, array('sanitize_callback' => array($this, 'sanitize')));
        add_settings_section('postyar_main', 'تنظیمات اتصال به پست‌یار', '__return_false', 'postyar-connect');
        add_settings_field('api_url', 'نشانی API پست‌یار', array($this, 'field_api_url'), 'postyar-connect', 'postyar_main');
        add_settings_field('api_key', 'کلید API', array($this, 'field_api_key'), 'postyar-connect', 'postyar_main');
        add_settings_field('enabled', 'فعال باشد', array($this, 'field_enabled'), 'postyar-connect', 'postyar_main');
        add_settings_field('send_orders', 'ارسال سفارش‌های ووکامرس', array($this, 'field_send_orders'), 'postyar-connect', 'postyar_main');
        add_settings_field('send_posts', 'ارسال انتشار مطالب', array($this, 'field_send_posts'), 'postyar-connect', 'postyar_main');
    }

    public function sanitize($in) {
        $o = $this->options();
        $out = is_array($in) ? $in : array();
        $o['api_url']     = isset($out['api_url']) ? esc_url_raw(trim($out['api_url'])) : $o['api_url'];
        $o['api_key']     = isset($out['api_key']) ? sanitize_text_field(trim($out['api_key'])) : $o['api_key'];
        $o['enabled']     = !empty($out['enabled']) ? '1' : '0';
        $o['send_orders'] = !empty($out['send_orders']) ? '1' : '0';
        $o['send_posts']  = !empty($out['send_posts']) ? '1' : '0';
        return $o;
    }

    public function field_api_url() {
        $o = $this->options();
        echo '<input type="url" class="regular-text" dir="ltr" name="' . esc_attr(self::OPT_KEY) . '[api_url]" value="' . esc_attr($o['api_url']) . '" placeholder="https://your-postyar-domain.com" />';
    }
    public function field_api_key() {
        $o = $this->options();
        echo '<input type="text" class="regular-text" dir="ltr" name="' . esc_attr(self::OPT_KEY) . '[api_key]" value="' . esc_attr($o['api_key']) . '" />';
    }
    public function field_enabled() {
        $o = $this->options();
        echo '<label><input type="checkbox" name="' . esc_attr(self::OPT_KEY) . '[enabled]" value="1" ' . checked('1', $o['enabled'], false) . ' /> فعال</label>';
    }
    public function field_send_orders() {
        $o = $this->options();
        echo '<label><input type="checkbox" name="' . esc_attr(self::OPT_KEY) . '[send_orders]" value="1" ' . checked('1', $o['send_orders'], false) . ' /> ارسال خودکار سفارش‌ها</label>';
    }
    public function field_send_posts() {
        $o = $this->options();
        echo '<label><input type="checkbox" name="' . esc_attr(self::OPT_KEY) . '[send_posts]" value="1" ' . checked('1', $o['send_posts'], false) . ' /> ارسال خودکار مطالب</label>';
    }

    public function render_page() {
        if (!current_user_can('manage_options')) { return; }
        $o = $this->options();
        ?>
        <div class="wrap" dir="rtl">
            <h1>پست‌یار — اتصال وردپرس</h1>
            <p>این افزونه سفارش‌های ووکامرس و مطالب منتشرشدهٔ سایت را به‌صورت خودکار به پست‌یار ارسال می‌کند.</p>
            <form method="post" action="options.php">
                <?php settings_fields('postyar_connect'); do_settings_sections('postyar-connect'); submit_button('ذخیرهٔ تنظیمات'); ?>
            </form>
            <h2>تست اتصال</h2>
            <p><button type="button" class="button button-primary" id="postyar-test-btn">تست اتصال به پست‌یار</button> <span id="postyar-test-result"></span></p>
            <script>
                (function () {
                    var btn = document.getElementById('postyar-test-btn');
                    var out = document.getElementById('postyar-test-result');
                    if (!btn) { return; }
                    btn.addEventListener('click', function () {
                        out.textContent = 'در حال بررسی...';
                        fetch('<?php echo esc_url_raw(rest_url('postyar/v1/selftest')); ?>', { headers: { 'X-WP-Nonce': '<?php echo esc_js(wp_create_nonce('wp_rest')); ?>' } })
                            .then(function (r) { return r.json(); })
                            .then(function (j) {
                                out.textContent = j && j.ok ? 'اتصال تنظیمات ذخیره شده معتبر است. کد: ' + j.code : 'تنظیمات کامل نیست یا نشانی/کلید نامعتبر است.';
                            })
                            .catch(function () { out.textContent = 'خطای شبکه.'; });
                    });
                })();
            </script>
            <h2>گزارش رویدادها</h2>
            <textarea readonly rows="6" class="large-text code" dir="ltr"><?php echo esc_textarea($o['log']); ?></textarea>
        </div>
        <?php
    }

    public function register_routes() {
        register_rest_route('postyar/v1', '/selftest', array(
            'methods'             => 'GET',
            'permission_callback' => function () { return current_user_can('manage_options'); },
            'callback'            => function () {
                $o = $this->options();
                $configured = ('' !== trim($o['api_url']) && '' !== trim($o['api_key']));
                return rest_ensure_response(array('ok' => $configured, 'code' => $configured ? 'ready' : 'not_configured'));
            },
        ));
    }
}

PostyarConnect::instance();
