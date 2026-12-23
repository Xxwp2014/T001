/**
 * 泥视频（nivod.cc → www.nivod.cc）—— drpy2 rule 脚本
 *
 * 站点结构（实测，SSR 页面 + JSON XHR）：
 *   - 分类：/filter.html?channel={movie|tv|show|anime}&page={n}   每页 48 条，翻页有效
 *           （/class.html?channel=xxx 是固定 78 条的“最近添加+合集”页，不支持翻页，不用）
 *           channel=doc 返回 404，不使用
 *   - 详情：/voddetail/{id}   服务端渲染，含标题/海报/评分/类型/年份/地区/语言/导演/演员/简介/剧集列表
 *           （注意：没有 .html 后缀！/voddetail/{id}.html 会 404）
 *           剧集链接形如 /vodplay/{id}/ep49（剧集）或 /vodplay/{id}/v#hd、v#zheng_pian（电影，带 hash）
 *   - 播放页 /vodplay/... 本身不含 m3u8，真正地址由页面 JS 再请求：
 *           /xhr_playinfo/{id}-{epSlug}   （电影 slug 为 v 时是 /xhr_playinfo/{id}）
 *     返回 JSON：{ pdatas:[{playurl:"https://.../index.m3u8", from:"ffzy", name:"第49集"}...],
 *                  ep_slug, more_eps:[{name,slug,plays:[...]}] }
 *     其中 pdatas 就是“线路列表”，from 是线路名（ffzy/hnzy/jszy/mdzy/...），
 *     每条线路对同一集都有 m3u8；不同集可用的线路可能不同（如第1集12条、第10集只剩3条）
 *   - 搜索：/search.html?keyword={关键词}&page={n}    每页 48 条，翻页有效
 *
 * rule 的线路策略：
 *   二级取详情页的选集列表，再各请求“最老一集 + 最新一集”的 xhr_playinfo 取线路名并集
 *   作为 vod_play_from；每个选集链接 = /vodplay/{id}/{slug}?from={线路}；
 *   lazy 再按 id+slug 请求 xhr_playinfo，优先取 from 相同的 pdata，缺线时回退 pdatas[0]
 *
 * 注意：
 *   - 页面、接口、图片（/imgs/...）都为相对路径，统一由 _abs() 拼 https://www.nivod.cc
 *   - 若某壳给 '一级'/'搜索' 的 input 不是 HTML（URL 或空），会自动重拼地址再请求
 *   - 该站无 maccms 采集接口（api.php 不存在），只能走页面 + xhr_playinfo
 *
 * 配置（影视仓 drpy2）：
 *   { "name":"泥视频", "type":3, "api":"csp_Drpy2", "ext":"assets://js/lib/drpy2.min.js",
 *     "searchable":1, "quickSearch":0, "filterable":0 }
 */

var rule = {
    title: '泥视频',
    host: 'https://www.nivod.cc',

    url: '/filter.html?channel=fyclass&page=fypage',
    detailUrl: '/voddetail/fyid',
    searchUrl: '/search.html?keyword=**&page=fypage',

    searchable: 1,
    quickSearch: 0,
    filterable: 0,
    play_parse: true,
    limit: 48,
    timeout: 20000,

    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9'
    },

    class_name: '电影&电视剧&综艺&动漫',
    class_url: 'movie&tv&show&anime',

    // ===================== 首页推荐 =====================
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
        .replace(/\\s+/g, ' ')
        .trim();
}
function _abs(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
function _cards(h) {
    var out = [];
    var seen = {};
    var re = /<li[^>]*class="qy-mod-li[^"]*"[^>]*>([\\s\\S]*?)<\\/li>/g;
    var m;
    while ((m = re.exec(h))) {
        var blk = m[1];
        var idm = blk.match(/\\/voddetail\\/(\\d+)/);
        if (!idm) continue;
        var id = idm[1];
        if (seen[id]) continue;
        seen[id] = 1;
        var nm = blk.match(/<a[^>]+title="([^"]+)"[^>]+class="link-txt"/);
        if (!nm) nm = blk.match(/class="link-txt"[^>]*>[\\s\\S]*?<span[^>]*>([\\s\\S]*?)<\\/span>/);
        var pic = '';
        var pm = blk.match(/background-image:\\s*url\\(([^)]+)\\)/);
        if (pm) pic = pm[1];
        if (!pic) {
            var pm2 = blk.match(/(?:data-original|src)="([^"]*\\/imgs\\/[^"]+)"/);
            if (pm2) pic = pm2[1];
        }
        pic = String(pic || '').replace(/^['"]+|['"]+$/g, '');
        var lm = blk.match(/class="qy-mod-label"[^>]*>([\\s\\S]*?)<\\/span>/);
        out.push({
            vod_id: id,
            vod_name: nm ? _txt(nm[1]) : ('影片' + id),
            vod_pic: _abs(pic),
            vod_remarks: lm ? _txt(lm[1]) : ''
        });
    }
    return out;
}
var html = String(_get(host + '/'));
VODS = _cards(html);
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
function _txt(s) {
    return String(s || '')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\\s+/g, ' ')
        .trim();
}
function _abs(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
function _cards(h) {
    var out = [];
    var seen = {};
    var re = /<li[^>]*class="qy-mod-li[^"]*"[^>]*>([\\s\\S]*?)<\\/li>/g;
    var m;
    while ((m = re.exec(h))) {
        var blk = m[1];
        var idm = blk.match(/\\/voddetail\\/(\\d+)/);
        if (!idm) continue;
        var id = idm[1];
        if (seen[id]) continue;
        seen[id] = 1;
        var nm = blk.match(/<a[^>]+title="([^"]+)"[^>]+class="link-txt"/);
        if (!nm) nm = blk.match(/class="link-txt"[^>]*>[\\s\\S]*?<span[^>]*>([\\s\\S]*?)<\\/span>/);
        var pic = '';
        var pm = blk.match(/background-image:\\s*url\\(([^)]+)\\)/);
        if (pm) pic = pm[1];
        if (!pic) {
            var pm2 = blk.match(/(?:data-original|src)="([^"]*\\/imgs\\/[^"]+)"/);
            if (pm2) pic = pm2[1];
        }
        pic = String(pic || '').replace(/^['"]+|['"]+$/g, '');
        var lm = blk.match(/class="qy-mod-label"[^>]*>([\\s\\S]*?)<\\/span>/);
        out.push({
            vod_id: id,
            vod_name: nm ? _txt(nm[1]) : ('影片' + id),
            vod_pic: _abs(pic),
            vod_remarks: lm ? _txt(lm[1]) : ''
        });
    }
    return out;
}
var h = input;
if (h && typeof h === 'object') h = String(h.content || h.url || h.input || '');
h = String(h || '');
var list = [];
if (h.indexOf('qy-mod-li') >= 0) list = _cards(h);
if (!list.length) {
    var u = '';
    if (h && h.indexOf('http') === 0) u = h;
    else if (h && h.charAt(0) === '/') u = host + h;
    if (!u && typeof MY_URL === 'string' && MY_URL) u = String(MY_URL);
    if (!u) {
        var tp = '';
        var pg = '1';
        try { if (typeof fyclass !== 'undefined' && fyclass) tp = String(fyclass); } catch (e) { }
        try { if (!tp && typeof MY_CATE !== 'undefined' && MY_CATE) tp = String(MY_CATE); } catch (e) { }
        try { if (typeof fypage !== 'undefined' && fypage) pg = String(fypage); } catch (e) { }
        try { if (pg === '1' && typeof MY_PAGE !== 'undefined' && MY_PAGE) pg = String(MY_PAGE); } catch (e) { }
        u = host + '/filter.html?channel=' + tp + '&page=' + pg;
    }
    if (u) list = _cards(String(_get(u)));
}
VODS = list;
`,

    // ===================== 二级：详情（含线路发现 + 选集拼接） =====================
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
function _abs(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
function _json(u) {
    try { return JSON.parse(String(_get(u))); } catch (e) { return null; }
}
function _fid(s) {
    var m = String(s || '').match(/\\/voddetail\\/(\\d+)/);
    if (m) return m[1];
    var m2 = String(s || '').match(/^\\d+$/);
    return m2 ? m2[0] : '';
}
var vid = '';
var raw = '';
if (typeof input === 'string' || typeof input === 'number') raw = String(input);
else if (Object.prototype.toString.call(input) === '[object Array]') raw = String(input[0] || '');
else if (input && typeof input === 'object') raw = String(input.url || input.id || input.content || '');
vid = _fid(raw);
if (!vid && typeof MY_URL === 'string' && MY_URL) vid = _fid(MY_URL);
if (!vid) vid = raw;

var h = '';
if (raw.indexOf('right-title') >= 0) h = raw;
if (!h && vid) h = String(_get(host + '/voddetail/' + vid));
h = String(h || '');

if (!h || h.indexOf('right-title') < 0) {
    VOD = {
        vod_id: String(vid || '0'),
        vod_name: '详情获取失败',
        vod_pic: '',
        vod_content: '',
        vod_play_from: '',
        vod_play_url: ''
    };
} else {
    var nameM = h.match(/class="right-title"[^>]*>([\\s\\S]*?)<\\/div>/);
    var name = nameM ? _txt(nameM[1]).replace(/\\s+/g, ' ').trim() : '';
    var imgTag = h.match(/<img[^>]+class="left-img"[^>]*>/);
    var pic = '';
    if (imgTag) {
        var sm = imgTag[0].match(/src="([^"]+)"/);
        if (sm) pic = sm[1];
    }
    function _f(k) {
        var m = h.match(new RegExp('id="' + k + '"[^>]*>([\\\\s\\\\S]*?)<\\\\/div>'));
        return m ? _txt(m[1]) : '';
    }
    var typeName = _f('types-label');
    var year = _f('postYear');
    var area = _f('region');
    var remarks = _f('updateTxt');
    var lang = _f('langName');
    var director = _f('director');
    var actors = _f('actors');
    var content = _f('show-desc');

    // 选集：<a href="/vodplay/{id}/ep49"> <div class="item">第49集</div> </a>
    var eps = [];
    var seenEp = {};
    var ere = /<a\\s+href="(\\/vodplay\\/[^"]+)"[^>]*>\\s*<div[^>]*class="item"[^>]*>([\\s\\S]*?)<\\/div>\\s*<\\/a>/g;
    var em;
    while ((em = ere.exec(h))) {
        var href = em[1];
        var label = _txt(em[2]);
        var key = href + '|' + label;
        if (seenEp[key]) continue;
        seenEp[key] = 1;
        var slug = href.replace(/^.*\\/vodplay\\/\\d+\\//, '').replace(/[?#].*$/, '');
        if (!slug) continue;
        if (!label) label = '第' + (eps.length + 1) + '集';
        eps.push({ label: label, slug: slug });
    }
    // 站点按倒序（最新集在前）输出，翻成升序更符合习惯
    eps.reverse();

    // 发现线路：取“第一集 + 最后一集”的 xhr_playinfo，合并 pdatas[].from
    var lines = [];
    var xcache = {};
    function _xhr(slug) {
        var k = (slug === 'v' || !slug) ? '' : ('-' + slug);
        if (xcache[k] !== undefined) return xcache[k];
        var d = _json(host + '/xhr_playinfo/' + vid + k);
        xcache[k] = d;
        return d;
    }
    function _addLine(n) {
        n = String(n || '');
        if (n && lines.indexOf(n) < 0) lines.push(n);
    }
    function _pick(data) {
        if (!data) return;
        if (data.pdatas) {
            for (var i = 0; i < data.pdatas.length; i++) _addLine(data.pdatas[i].from);
        }
        if (data.more_eps) {
            for (var j = 0; j < data.more_eps.length; j++) {
                var plays = data.more_eps[j].plays || [];
                for (var k2 = 0; k2 < plays.length; k2++) _addLine(plays[k2].from);
            }
        }
    }
    if (eps.length) {
        _pick(_xhr(eps[0].slug));
        if (eps.length > 1) _pick(_xhr(eps[eps.length - 1].slug));
    }
    if (!lines.length) lines.push('泥视频');

    // 每条线路一份完整选集；选集 id 带上 ?from=线路，lazy 时按线路取对应 pdata
    var fromGroups = [];
    for (var li = 0; li < lines.length; li++) {
        var arr = [];
        for (var ei = 0; ei < eps.length; ei++) {
            arr.push(eps[ei].label + '$' + host + '/vodplay/' + vid + '/' + eps[ei].slug + '?from=' + encodeURIComponent(lines[li]));
        }
        fromGroups.push(arr.join('#'));
    }

    VOD = {
        vod_id: String(vid || '0'),
        vod_name: name,
        type_name: typeName,
        vod_pic: _abs(pic),
        vod_year: year,
        vod_area: area,
        vod_lang: lang,
        vod_actor: actors,
        vod_director: director,
        vod_content: content,
        vod_remarks: remarks,
        vod_play_from: lines.join('$$$'),
        vod_play_url: fromGroups.join('$$$')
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
function _txt(s) {
    return String(s || '')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\\s+/g, ' ')
        .trim();
}
function _abs(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
function _cards(h) {
    var out = [];
    var seen = {};
    var re = /<li[^>]*class="qy-mod-li[^"]*"[^>]*>([\\s\\S]*?)<\\/li>/g;
    var m;
    while ((m = re.exec(h))) {
        var blk = m[1];
        var idm = blk.match(/\\/voddetail\\/(\\d+)/);
        if (!idm) continue;
        var id = idm[1];
        if (seen[id]) continue;
        seen[id] = 1;
        var nm = blk.match(/<a[^>]+title="([^"]+)"[^>]+class="link-txt"/);
        if (!nm) nm = blk.match(/class="link-txt"[^>]*>[\\s\\S]*?<span[^>]*>([\\s\\S]*?)<\\/span>/);
        var pic = '';
        var pm = blk.match(/background-image:\\s*url\\(([^)]+)\\)/);
        if (pm) pic = pm[1];
        if (!pic) {
            var pm2 = blk.match(/(?:data-original|src)="([^"]*\\/imgs\\/[^"]+)"/);
            if (pm2) pic = pm2[1];
        }
        pic = String(pic || '').replace(/^['"]+|['"]+$/g, '');
        var lm = blk.match(/class="qy-mod-label"[^>]*>([\\s\\S]*?)<\\/span>/);
        out.push({
            vod_id: id,
            vod_name: nm ? _txt(nm[1]) : ('影片' + id),
            vod_pic: _abs(pic),
            vod_remarks: lm ? _txt(lm[1]) : ''
        });
    }
    return out;
}
var h = input;
if (h && typeof h === 'object') h = String(h.content || h.url || h.input || '');
h = String(h || '');
var list = [];
if (h.indexOf('qy-mod-li') >= 0) list = _cards(h);
if (!list.length) {
    var u = '';
    if (h && h.indexOf('http') === 0) u = h;
    else if (h && h.charAt(0) === '/') u = host + h;
    if (!u && typeof KEY !== 'undefined') {
        var pg = '1';
        try { if (typeof fypage !== 'undefined' && fypage) pg = String(fypage); } catch (e) { }
        try { if (pg === '1' && typeof MY_PAGE !== 'undefined' && MY_PAGE) pg = String(MY_PAGE); } catch (e) { }
        u = host + '/search.html?keyword=' + encodeURIComponent(KEY) + '&page=' + pg;
    }
    if (u) list = _cards(String(_get(u)));
}
VODS = list;
`,

    // ===================== 播放：请求 xhr_playinfo 取真实 m3u8 =====================
    'lazy': `js:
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
var s = input;
if (s && typeof s === 'object') s = s.url || s.id || '';
s = String(s || '');
var from = '';
var fm = s.match(/[?&]from=([^&#]+)/);
if (fm) {
    from = fm[1];
    try { from = decodeURIComponent(from); } catch (e) { }
}
var vid = '';
var slug = '';
var mm = s.match(/\\/vodplay\\/(\\d+)\\/([^?#]+)/);
if (mm) {
    vid = mm[1];
    slug = mm[2];
} else {
    var m2 = s.match(/(\\d+)/);
    if (m2) vid = m2[1];
}
var url = '';
if (vid) {
    var x = host + '/xhr_playinfo/' + vid + ((slug && slug !== 'v') ? ('-' + slug) : '');
    var d = null;
    try { d = JSON.parse(String(_get(x))); } catch (e) { d = null; }
    var pd = (d && d.pdatas) ? d.pdatas : [];
    var i;
    if (from) {
        for (i = 0; i < pd.length; i++) {
            if (pd[i].from === from && pd[i].playurl) { url = pd[i].playurl; break; }
        }
    }
    if (!url) {
        for (i = 0; i < pd.length; i++) {
            if (pd[i].playurl) { url = pd[i].playurl; break; }
        }
    }
    if (!url && d && d.more_eps) {
        for (var j = 0; j < d.more_eps.length && !url; j++) {
            var plays = d.more_eps[j].plays || [];
            for (var k = 0; k < plays.length; k++) {
                if (from && plays[k].from !== from) continue;
                if (plays[k].playurl) { url = plays[k].playurl; break; }
            }
        }
    }
}
if (url && url.indexOf('//') === 0) url = 'https:' + url;
input = { parse: 0, jx: 0, url: url, header: rule.headers || {} };
`
};
