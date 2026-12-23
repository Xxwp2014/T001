/**
 * 飞快TV（feikuai.in）—— drpy2 rule 脚本
 *
 * 站点是 maccms10 内核（自定义 "mxprocms" 主题），自带标准 JSON 采集接口：
 *   https://feikuai.in/api.php/provide/vod/?ac=list                 分类+分页信息
 *   https://feikuai.in/api.php/provide/vod/?ac=videolist&t=6&pg=1  分类列表（2000+ 字节目录）
 *   https://feikuai.in/api.php/provide/vod/?ac=videolist&ids=114785 详情（含 vod_play_url）
 *   https://feikuai.in/api.php/provide/vod/?ac=videolist&wd=冬至&pg=1 搜索
 * 实测：任意 UA 均 200；vod_play_url 里直接是 m3u8 直链（多线路 $$$、多集 #），
 *      不需要解析播放页，play_parse:false 直接播。
 *
 * 注意点（实测）：
 *   - 父分类 1电影/2剧集/3综艺/4动漫 只挂了自己名下的少量片（如 t=1 仅 11 条），
 *     真正的片子都在子分类（6-12、13-16、20-24、25-29、30-32、34），所以 class_url 只用子分类
 *   - t=33「幕间」返回 0 条，不使用
 *   - vod_pic 部分是相对路径（/upload/vod/...），直接拼 https://feikuai.in 可正常访问，
 *     统一由 _pic() 处理
 *   - '一级'/'二级'/'搜索' 对 input 做了兼容：JSON 字符串 / URL / 空（自己按 fyclass、fypage、
 *     MY_CATE、MY_PAGE、MY_URL、KEY 重拼地址），不同壳都能跑
 *
 * 配置（影视仓 drpy2）：
 *   { "name":"飞快TV", "type":3, "api":"csp_Drpy2", "ext":"assets://js/lib/drpy2.min.js",
 *     "searchable":1, "quickSearch":0, "filterable":0 }
 */

var rule = {
    title: '飞快TV',
    host: 'https://feikuai.in',

    url: '/api.php/provide/vod/?ac=videolist&t=fyclass&pg=fypage',
    detailUrl: '/api.php/provide/vod/?ac=videolist&ids=fyid',
    searchUrl: '/api.php/provide/vod/?ac=videolist&wd=**&pg=fypage',

    searchable: 1,
    quickSearch: 0,
    filterable: 0,
    play_parse: false,
    limit: 20,
    timeout: 20000,

    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9'
    },

    class_name: '喜剧片&动作片&科幻片&爱情片&战争片&恐怖片&剧情片&其它片&内地剧&港台剧&日韩剧&欧美剧&其它剧&短剧&大陆综艺&港台综艺&欧美综艺&日韩综艺&其它综艺&纪录片&大陆动漫&港台动漫&日韩动漫&欧美动漫&其它动漫',
    class_url: '6&7&8&9&10&11&12&30&13&14&15&16&31&32&20&21&22&23&24&34&25&26&27&28&29',

    // ===================== 首页推荐（最新入库） =====================
    '推荐': `js:
var host = rule.host;
function _get(u) {
    try {
        var r = request(u);
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u, { headers: rule.headers });
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _pic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
function _map(data) {
    var out = [];
    if (!data || !data.list) return out;
    for (var i = 0; i < data.list.length; i++) {
        var it = data.list[i];
        out.push({
            vod_id: String(it.vod_id),
            vod_name: it.vod_name || '',
            vod_pic: _pic(it.vod_pic_display_url || it.vod_pic || it.vod_pic_local_url || ''),
            vod_remarks: it.vod_remarks || ''
        });
    }
    return out;
}
var data = null;
try { data = JSON.parse(String(_get(host + '/api.php/provide/vod/?ac=videolist&pg=1'))); } catch (e) { data = null; }
VODS = _map(data);
`,

    // ===================== 一级：分类/翻页列表 =====================
    '一级': `js:
var host = rule.host;
function _get(u) {
    try {
        var r = request(u);
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u, { headers: rule.headers });
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _pic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
var h = input;
if (h && typeof h === 'object') {
    if (h.list) h = JSON.stringify(h);
    else h = String(h.content || h.url || h.input || '');
}
h = String(h || '');
var data = null;
if (h.indexOf('"list"') >= 0) {
    try { data = JSON.parse(h); } catch (e) { data = null; }
}
if (!data || !data.list) {
    // input 不是可解析的 JSON：当 URL 用，或按分类/页码自己拼接口地址
    var u = '';
    if (h.indexOf('http') === 0) u = h;
    else if (h.charAt(0) === '/') u = host + h;
    if (!u && typeof MY_URL === 'string' && MY_URL) u = String(MY_URL);
    if (!u) {
        var tp = '';
        var pg = '1';
        try { if (typeof fyclass !== 'undefined' && fyclass) tp = String(fyclass); } catch (e) { }
        try { if (!tp && typeof MY_CATE !== 'undefined' && MY_CATE) tp = String(MY_CATE); } catch (e) { }
        try { if (typeof fypage !== 'undefined' && fypage) pg = String(fypage); } catch (e) { }
        try { if (pg === '1' && typeof MY_PAGE !== 'undefined' && MY_PAGE) pg = String(MY_PAGE); } catch (e) { }
        u = host + '/api.php/provide/vod/?ac=videolist&t=' + tp + '&pg=' + pg;
    }
    if (u) {
        try { data = JSON.parse(String(_get(u))); } catch (e) { data = null; }
    }
}
VODS = [];
if (data && data.list) {
    for (var i = 0; i < data.list.length; i++) {
        var it = data.list[i];
        VODS.push({
            vod_id: String(it.vod_id),
            vod_name: it.vod_name || '',
            vod_pic: _pic(it.vod_pic_display_url || it.vod_pic || it.vod_pic_local_url || ''),
            vod_remarks: it.vod_remarks || ''
        });
    }
}
`,

    // ===================== 二级：详情（多线路 + 选集，全来自接口） =====================
    '二级': `js:
var host = rule.host;
function _get(u) {
    try {
        var r = request(u);
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u, { headers: rule.headers });
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _pic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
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
else if (input && typeof input === 'object') raw = String(input.content || input.url || input.id || '');

var data = null;
if (raw.indexOf('"list"') >= 0) {
    try { data = JSON.parse(raw); } catch (e) { data = null; }
}
if (!data || !data.list) {
    if (raw && raw.indexOf('"list"') < 0) {
        if (/^\\d+$/.test(raw)) vid = raw;
        else {
            var vm = raw.match(/ids=(\\d+)/);
            if (vm) vid = vm[1];
        }
    }
    if (!vid && typeof MY_URL === 'string' && MY_URL) {
        var um = String(MY_URL).match(/ids=(\\d+)/);
        if (um) vid = um[1];
    }
    if (!vid) vid = '0';
    var u = host + '/api.php/provide/vod/?ac=videolist&ids=' + vid;
    if (typeof MY_URL === 'string' && MY_URL && String(MY_URL).indexOf('ids=') >= 0) u = String(MY_URL);
    try { data = JSON.parse(String(_get(u))); } catch (e) { data = null; }
}
var it = (data && data.list && data.list[0]) ? data.list[0] : null;
if (!it) {
    VOD = {
        vod_id: vid || '0',
        vod_name: '详情获取失败',
        vod_pic: '',
        vod_content: '',
        vod_play_from: '',
        vod_play_url: ''
    };
} else {
    VOD = {
        vod_id: String(it.vod_id || vid),
        vod_name: it.vod_name || '',
        type_name: it.type_name || '',
        vod_pic: _pic(it.vod_pic_display_url || it.vod_pic || it.vod_pic_local_url || ''),
        vod_year: it.vod_year || '',
        vod_area: it.vod_area || '',
        vod_actor: it.vod_actor || '',
        vod_director: it.vod_director || '',
        vod_content: _txt(it.vod_content || it.vod_blurb || ''),
        vod_remarks: it.vod_remarks || '',
        vod_play_from: it.vod_play_from || '',
        vod_play_url: it.vod_play_url || ''
    };
}
`,

    // ===================== 搜索 =====================
    '搜索': `js:
var host = rule.host;
function _get(u) {
    try {
        var r = request(u);
        if (r && typeof r === 'object' && typeof r.content === 'string' && r.content) return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u, { headers: rule.headers });
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _pic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
var h = input;
if (h && typeof h === 'object') {
    if (h.list) h = JSON.stringify(h);
    else h = String(h.content || h.url || h.input || '');
}
h = String(h || '');
var data = null;
if (h.indexOf('"list"') >= 0) {
    try { data = JSON.parse(h); } catch (e) { data = null; }
}
if (!data) {
    var u = '';
    if (h.indexOf('http') === 0) u = h;
    else if (h.charAt(0) === '/') u = host + h;
    if (!u && typeof KEY !== 'undefined') {
        var pg = '1';
        try { if (typeof fypage !== 'undefined' && fypage) pg = String(fypage); } catch (e) { }
        try { if (pg === '1' && typeof MY_PAGE !== 'undefined' && MY_PAGE) pg = String(MY_PAGE); } catch (e) { }
        u = host + '/api.php/provide/vod/?ac=videolist&wd=' + encodeURIComponent(KEY) + '&pg=' + pg;
    }
    if (u) {
        try { data = JSON.parse(String(_get(u))); } catch (e) { data = null; }
    }
}
VODS = [];
if (data && data.list) {
    for (var i = 0; i < data.list.length; i++) {
        var it = data.list[i];
        VODS.push({
            vod_id: String(it.vod_id),
            vod_name: it.vod_name || '',
            vod_pic: _pic(it.vod_pic_display_url || it.vod_pic || it.vod_pic_local_url || ''),
            vod_remarks: it.vod_remarks || ''
        });
    }
}
`
};
