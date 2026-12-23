/**
 * 多多追剧（duoduozhuiju.com）—— drpy2 rule 脚本
 *
 * 重要：duoduozhuiju.com 只是"官方地址发布页"（/js/config.js 里列出真正站点线路）：
 *   线路1 https://323433ssdfd.top      ← rule.host 默认用这条
 *   线路2 https://duoduosdf12223234334.top
 *   线路3 https://xds2435u23422342342u.top
 *   dduotv01.top 实测 https 打不开，未采用；线路失效时改 rule.host 即可
 *
 * 站点是 Vue SPA + 私有 JSON API（不是 maccms）。所有 API 必须带两个请求头，否则返回 457：
 *   X-Client: 8f3d2a1c7b6e5d4c9a0b1f2e3d4c5b6a
 *   web-sign: ddtvf65f3a83d8d9ad6f
 *
 * 用到的接口（GET，全部返回 {code:200, data:...}）：
 *   /api.php/web/index/home                       首页：recommend[] + categories[].videos[]
 *   /api.php/web/filter/vod?type_id=&type_name=&page=&sort=hits
 *                                                 分类列表，每页 24 条；type_id 与 type_name 要同时给
 *                                                 分类：1电影 2剧集 3动漫 4综艺
 *   /api.php/web/vod/get_detail?vod_id=           详情：data[0] 含 vod_play_from/vod_play_url；
 *                                                 vodplayer[] 给线路中文名(show)、decode_status、sort
 *   /api.php/web/search/index?wd=&page=&limit=15  搜索，每页 15 条
 *
 * 播放地址是加密串：vod_play_url 里形如 `第1集$PAN1-KUDiv...==` / `第2集$zijian_xxx`，
 * 需要 POST protobuf 到 https://<host>/api.php/web/decode/url 换取真实 m3u8：
 *   body: 1=密文 2=线路from 3=毫秒时间戳 4=32位随机hex 5=签名 6=com.web.player 7=1
 *   签名 = SHA256("finger=WF-2c06...&id=com.web.player&nonce=<nonce>&sk=WEB-50a8...&time=<ts>&v=1") 大写hex
 *   实测部分线路解码后：PAN1→pan1.php?token=...m3u8(可播) / zijianm3u8→meilinvps(可播) / qsvip→shenhua7(可播)
 *   个别线路：CO4K 返回 PLATFORM_NOT_ALLOWED（仅 APP），NBY 返回原始串（解不开）——属源站限制
 *
 * 解码通道（lazy 里）：
 *   ① 首选 Worker 中转：GET <DD_WORKER>/dd/decode?h=<host>&f=<线路>&u=<密文> → {ok,url}
 *      —— 该接口已加到 vod-worker.js（/dd/decode），部署后把下面的 DD_WORKER 改成你的 worker 地址
 *   ② 未配 DD_WORKER 或中转失败时，规则内直接签 protobuf 并 POST（纯 JS SHA-256 + 二进制串请求体，
 *      仅当壳的 request 支持二进制 data 时才有效，失败不影响 ①）
 *
 * 配置（影视仓 drpy2）：
 *   { "name":"多多追剧", "type":3, "api":"csp_Drpy2", "ext":"assets://js/lib/drpy2.min.js",
 *     "searchable":1, "quickSearch":0, "filterable":0 }
 */

var rule = {
    title: '多多追剧',
    host: 'https://323433ssdfd.top',

    url: '/api.php/web/filter/vod?type_id=fyclass&page=fypage&sort=hits',
    detailUrl: '/api.php/web/vod/get_detail?vod_id=fyid',
    searchUrl: '/api.php/web/search/index?wd=**&page=fypage&limit=15',

    searchable: 1,
    quickSearch: 0,
    filterable: 0,
    play_parse: true,
    limit: 24,
    timeout: 15000,

    // ↓ 解码中转：填你部署好的 Cloudflare Worker 地址（vod-worker.js 里的 /dd/decode），
    //   例如 'https://vod.xxxx.workers.dev'，不要带结尾斜杠；留空则只走规则内直接签名（多数壳不一定支持二进制请求体）
    ddWorker: '',

    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'application/json',
        'X-Client': '8f3d2a1c7b6e5d4c9a0b1f2e3d4c5b6a',
        'web-sign': 'ddtvf65f3a83d8d9ad6f'
    },

    class_name: '电影&剧集&动漫&综艺',
    class_url: '1&2&3&4',

    // ===================== 首页推荐 =====================
    '推荐': `js:
var host = rule.host;
var HDR = {
    'User-Agent': rule.headers['User-Agent'],
    'Accept': 'application/json',
    'X-Client': '8f3d2a1c7b6e5d4c9a0b1f2e3d4c5b6a',
    'web-sign': 'ddtvf65f3a83d8d9ad6f'
};
function _get(u) {
    try {
        var r = request(u, { headers: HDR });
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
VODS = [];
var d = null;
try { d = JSON.parse(String(_get(host + '/api.php/web/index/home'))); } catch (e) { d = null; }
if (d && d.code === 200 && d.data) {
    var arr = [];
    if (d.data.recommend && d.data.recommend.length) arr = arr.concat(d.data.recommend);
    var cats = d.data.categories || [];
    for (var i = 0; i < cats.length; i++) {
        var vs = cats[i].videos || [];
        for (var j = 0; j < vs.length; j++) arr.push(vs[j]);
    }
    var seen = {};
    for (var k = 0; k < arr.length; k++) {
        var it = arr[k];
        var id = String(it.vod_id || '');
        if (!id || seen[id]) continue;
        seen[id] = 1;
        VODS.push({
            vod_id: id,
            vod_name: it.vod_name || '',
            vod_pic: it.vod_pic || '',
            vod_remarks: it.vod_remarks || ''
        });
    }
}
`,

    // ===================== 一级：分类/翻页列表 =====================
    '一级': `js:
var host = rule.host;
var HDR = {
    'User-Agent': rule.headers['User-Agent'],
    'Accept': 'application/json',
    'X-Client': '8f3d2a1c7b6e5d4c9a0b1f2e3d4c5b6a',
    'web-sign': 'ddtvf65f3a83d8d9ad6f'
};
function _get(u) {
    try {
        var r = request(u, { headers: HDR });
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
var tp = '';
var pg = '1';
try { if (typeof fyclass !== 'undefined' && fyclass) tp = String(fyclass); } catch (e) { }
try { if (!tp && typeof MY_CATE !== 'undefined' && MY_CATE) tp = String(MY_CATE); } catch (e) { }
try { if (typeof fypage !== 'undefined' && fypage) pg = String(fypage); } catch (e) { }
try { if (pg === '1' && typeof MY_PAGE !== 'undefined' && MY_PAGE) pg = String(MY_PAGE); } catch (e) { }
var src = (typeof input === 'string') ? input : '';
if (!src && typeof MY_URL === 'string' && MY_URL) src = String(MY_URL);
if (src) {
    var m1 = src.match(/type_id=(\\d+)/);
    if (!tp && m1) tp = m1[1];
    var m2 = src.match(/[?&]page=(\\d+)/);
    if (m2 && pg === '1') pg = m2[1];
}
var names = { '1': '电影', '2': '剧集', '3': '动漫', '4': '综艺' };
var u = host + '/api.php/web/filter/vod?type_id=' + encodeURIComponent(tp) + '&type_name=' + encodeURIComponent(names[tp] || '') + '&page=' + encodeURIComponent(pg) + '&sort=hits';
var d = null;
try { d = JSON.parse(String(_get(u))); } catch (e) { d = null; }
VODS = [];
if (d && d.code === 200 && d.data) {
    for (var i = 0; i < d.data.length; i++) {
        var it = d.data[i];
        VODS.push({
            vod_id: String(it.vod_id),
            vod_name: it.vod_name || '',
            vod_pic: it.vod_pic || '',
            vod_remarks: it.vod_remarks || ''
        });
    }
}
`,

    // ===================== 二级：详情（多线路 + 加密选集） =====================
    '二级': `js:
var host = rule.host;
var HDR = {
    'User-Agent': rule.headers['User-Agent'],
    'Accept': 'application/json',
    'X-Client': '8f3d2a1c7b6e5d4c9a0b1f2e3d4c5b6a',
    'web-sign': 'ddtvf65f3a83d8d9ad6f'
};
function _get(u) {
    try {
        var r = request(u, { headers: HDR });
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _txt(s) {
    return String(s || '')
        .replace(/<br\\s*\\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/<br\\s*\\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/\\s+/g, ' ')
        .trim();
}
var vid = '';
var raw = '';
if (typeof input === 'string' || typeof input === 'number') raw = String(input);
else if (Object.prototype.toString.call(input) === '[object Array]') raw = String(input[0] || '');
else if (input && typeof input === 'object') raw = String(input.url || input.id || input.content || '');
var vm = raw.match(/vod_id=(\\d+)/);
if (vm) vid = vm[1];
if (!vid && /^\\d+$/.test(raw)) vid = raw;
if (!vid && typeof MY_URL === 'string' && MY_URL) {
    var um = String(MY_URL).match(/vod_id=(\\d+)/);
    if (um) vid = um[1];
}
if (!vid) vid = raw;

var d = null;
try { d = JSON.parse(String(_get(host + '/api.php/web/vod/get_detail?vod_id=' + encodeURIComponent(vid)))); } catch (e) { d = null; }
var it = (d && d.data && d.data[0]) ? d.data[0] : null;
if (!it) {
    VOD = {
        vod_id: String(vid || '0'),
        vod_name: '详情获取失败',
        vod_pic: '',
        vod_content: '',
        vod_play_from: '',
        vod_play_url: ''
    };
} else {
    // 线路显示名：vodplayer 里 from -> show（PO蓝光/ZJ4K/CO4K/...）
    var vp = (d.vodplayer && d.vodplayer.length) ? d.vodplayer : [];
    var showMap = {};
    for (var p = 0; p < vp.length; p++) {
        if (vp[p] && vp[p].from) showMap[String(vp[p].from)] = vp[p].show || String(vp[p].from);
    }
    var froms = String(it.vod_play_from || '').split('$$$');
    var groups = String(it.vod_play_url || '').split('$$$');
    var outFrom = [];
    var outUrls = [];
    for (var i = 0; i < froms.length; i++) {
        var from = String(froms[i] || '').trim();
        if (!from) continue;
        var g = groups[i] || '';
        var eps = g.split('#');
        var arr = [];
        for (var j = 0; j < eps.length; j++) {
            var ep = String(eps[j] || '');
            if (!ep) continue;
            var pos = ep.indexOf('$');
            var label = pos >= 0 ? ep.substring(0, pos) : ('第' + (j + 1) + '集');
            var token = pos >= 0 ? ep.substring(pos + 1) : ep;
            if (!token) continue;
            // 选集 id = from|密文（from 里无竖线，lazy 按第一个竖线切分；密文本身可能含竖线，如 NBY）
            arr.push(label + '$' + from + '|' + token);
        }
        if (!arr.length) continue;
        outFrom.push(showMap[from] || from);
        outUrls.push(arr.join('#'));
    }
    var typeNames = { '1': '电影', '2': '剧集', '3': '动漫', '4': '综艺' };
    VOD = {
        vod_id: String(it.vod_id || vid),
        vod_name: it.vod_name || '',
        type_name: typeNames[String(it.type_id)] || '',
        vod_pic: it.vod_pic || '',
        vod_year: it.vod_year ? String(it.vod_year) : '',
        vod_area: it.vod_area || '',
        vod_actor: it.vod_actor || '',
        vod_director: it.vod_director || '',
        vod_content: _txt(it.vod_content || it.vod_blurb || ''),
        vod_remarks: it.vod_remarks || '',
        vod_play_from: outFrom.join('$$$'),
        vod_play_url: outUrls.join('$$$')
    };
}
`,

    // ===================== 搜索 =====================
    '搜索': `js:
var host = rule.host;
var HDR = {
    'User-Agent': rule.headers['User-Agent'],
    'Accept': 'application/json',
    'X-Client': '8f3d2a1c7b6e5d4c9a0b1f2e3d4c5b6a',
    'web-sign': 'ddtvf65f3a83d8d9ad6f'
};
function _get(u) {
    try {
        var r = request(u, { headers: HDR });
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
var kw = '';
try { if (typeof KEY !== 'undefined' && KEY) kw = String(KEY); } catch (e) { }
if (!kw && typeof input === 'string') {
    var km = input.match(/[?&]wd=([^&]+)/);
    if (km) { try { kw = decodeURIComponent(km[1]); } catch (e2) { kw = km[1]; } }
}
var pg = '1';
try { if (typeof fypage !== 'undefined' && fypage) pg = String(fypage); } catch (e3) { }
try { if (pg === '1' && typeof MY_PAGE !== 'undefined' && MY_PAGE) pg = String(MY_PAGE); } catch (e4) { }
VODS = [];
if (kw) {
    var d = null;
    try { d = JSON.parse(String(_get(host + '/api.php/web/search/index?wd=' + encodeURIComponent(kw) + '&page=' + encodeURIComponent(pg) + '&limit=15'))); } catch (e5) { d = null; }
    if (d && d.code === 200 && d.data) {
        for (var i = 0; i < d.data.length; i++) {
            var it = d.data[i];
            VODS.push({
                vod_id: String(it.vod_id),
                vod_name: it.vod_name || '',
                vod_pic: it.vod_pic || '',
                vod_remarks: it.vod_remarks || (it.vod_year ? String(it.vod_year) : '')
            });
        }
    }
}
`,

    // ===================== 播放：加密串 -> 真实 m3u8 =====================
    // 选集 id 形如  PAN1|PAN1-KUDiv...==   或   zijianm3u8|zijian_xxx
    'lazy': `js:
var host = rule.host;
var DD_WORKER = rule.ddWorker || '';
var hostNoScheme = host.replace(/^https?:\\/\\//i, '').replace(/\\/.*$/, '');
function _get(u) {
    try {
        var r = request(u, { headers: { 'User-Agent': rule.headers['User-Agent'] } });
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _httpUrl(txt) {
    var m = String(txt || '').match(/https?:\\/\\/[A-Za-z0-9\\-._~:\\/?#\\[\\]@!$&'()*+,;=%]+/);
    return m ? m[0] : '';
}

/* ---- 纯 JS SHA-256（大写 hex），给"规则内直接解码"用 ---- */
function _rrot(x, n) { return (x >>> n) | (x << (32 - n)); }
function _sha256up(str) {
    var K = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var b = [];
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i);
        if (c < 128) b.push(c);
        else if (c < 2048) b.push(192 | (c >> 6), 128 | (c & 63));
        else b.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    var l = b.length;
    b.push(128);
    while (b.length % 64 !== 56) b.push(0);
    var bits = l * 8;
    var hi = Math.floor(bits / 4294967296), lo = bits >>> 0;
    b.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    b.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var w = new Array(64);
    for (var off = 0; off < b.length; off += 64) {
        for (i = 0; i < 16; i++) w[i] = (b[off + i * 4] << 24) | (b[off + i * 4 + 1] << 16) | (b[off + i * 4 + 2] << 8) | b[off + i * 4 + 3];
        for (i = 16; i < 64; i++) {
            var s0 = _rrot(w[i - 15], 7) ^ _rrot(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            var s1 = _rrot(w[i - 2], 17) ^ _rrot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        var A = h0, B = h1, C = h2, D = h3, E = h4, F = h5, G = h6, Hh = h7;
        for (i = 0; i < 64; i++) {
            var S1 = _rrot(E, 6) ^ _rrot(E, 11) ^ _rrot(E, 25);
            var ch = (E & F) ^ ((~E) & G);
            var t1 = (Hh + S1 + ch + K[i] + w[i]) | 0;
            var S0 = _rrot(A, 2) ^ _rrot(A, 13) ^ _rrot(A, 22);
            var maj = (A & B) ^ (A & C) ^ (B & C);
            var t2 = (S0 + maj) | 0;
            Hh = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
        }
        h0 = (h0 + A) | 0; h1 = (h1 + B) | 0; h2 = (h2 + C) | 0; h3 = (h3 + D) | 0;
        h4 = (h4 + E) | 0; h5 = (h5 + F) | 0; h6 = (h6 + G) | 0; h7 = (h7 + Hh) | 0;
    }
    var hs = [h0, h1, h2, h3, h4, h5, h6, h7];
    var hex = '';
    for (i = 0; i < 8; i++) {
        var x = (hs[i] >>> 0).toString(16);
        while (x.length < 8) x = '0' + x;
        hex += x;
    }
    return hex.toUpperCase();
}
function _varint(n) {
    n = Number(n);
    var out = [];
    while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); }
    out.push(n);
    return out;
}
function _utf8(s) {
    var b = [];
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c < 128) b.push(c);
        else if (c < 2048) b.push(192 | (c >> 6), 128 | (c & 63));
        else b.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return b;
}
function _fstr(no, s) {
    var b = _utf8(String(s == null ? '' : s));
    return [(no << 3) | 2].concat(_varint(b.length), b);
}
function _fvar(no, v) { return [(no << 3) | 0].concat(_varint(v)); }

var s = input;
if (s && typeof s === 'object') s = s.url || s.id || '';
s = String(s || '');
if (s.indexOf('http') === 0) {
    input = { parse: 0, jx: 0, url: s, header: rule.headers || {} };
} else {
    var bar = s.indexOf('|');
    var from = bar > 0 ? s.substring(0, bar) : '';
    var token = bar > 0 ? s.substring(bar + 1) : s;
    var url = '';

    // ① Worker 中转解码（推荐；接口在 vod-worker.js 的 /dd/decode）
    if (!url && DD_WORKER) {
        var wk = String(DD_WORKER).replace(/\\/+$/, '');
        var wr = String(_get(wk + '/dd/decode?h=' + encodeURIComponent(hostNoScheme) + '&f=' + encodeURIComponent(from) + '&u=' + encodeURIComponent(token)));
        try {
            var wj = JSON.parse(wr);
            if (wj && wj.ok && wj.url && String(wj.url).indexOf('http') === 0) url = String(wj.url);
        } catch (eW) { }
        if (!url) {
            var wu = _httpUrl(wr);
            if (wu && wu.indexOf(wk) !== 0) url = wu;
        }
    }

    // ② 规则内直接签名 + 二进制 protobuf POST（壳支持二进制 data 时有效）
    if (!url && from && token) {
        var time = new Date().getTime();
        var nonce = '';
        var hx = '0123456789abcdef';
        for (var n = 0; n < 32; n++) nonce += hx.charAt(Math.floor(Math.random() * 16));
        var canon = 'finger=WF-2c064bc5b3400788f31b848849bc3a60f835423ba2dfe69d7ea93974c216e4f2&id=com.web.player&nonce=' + nonce + '&sk=WEB-50a8e9c84a1dc05669a692ded99a2dac46527229e607a7be15db88dbc59059d1&time=' + time + '&v=1';
        var sign = _sha256up(canon);
        var bytes = [].concat(
            _fstr(1, token), _fstr(2, from), _fvar(3, time), _fstr(4, nonce),
            _fstr(5, sign), _fstr(6, 'com.web.player'), _fvar(7, 1)
        );
        var bstr = '';
        for (var bi = 0; bi < bytes.length; bi++) bstr += String.fromCharCode(bytes[bi]);
        var ph = {
            'Accept': 'application/x-protobuf',
            'Content-Type': 'application/x-protobuf',
            'X-Client': '8f3d2a1c7b6e5d4c9a0b1f2e3d4c5b6a',
            'web-sign': 'ddtvf65f3a83d8d9ad6f',
            'User-Agent': rule.headers['User-Agent'],
            'Origin': host,
            'Referer': host + '/'
        };
        var optsList = [
            { method: 'POST', headers: ph, data: bstr },
            { method: 'POST', headers: ph, body: bstr }
        ];
        for (var oi = 0; oi < optsList.length && !url; oi++) {
            var respTxt = '';
            try {
                var pr = request(host + '/api.php/web/decode/url', optsList[oi]);
                if (typeof pr === 'string') respTxt = pr;
                else if (pr && typeof pr.content === 'string') respTxt = pr.content;
            } catch (eP) { respTxt = ''; }
            var cu = _httpUrl(respTxt);
            if (cu) url = cu;
        }
    }
    input = { parse: 0, jx: 0, url: url, header: rule.headers || {} };
}
`
};
