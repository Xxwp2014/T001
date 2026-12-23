/**
 * 网飞猫（ncat22.com）—— drpy2 rule 脚本
 *
 * 说明：
 *   - ncat22.com 首页会 301 到 www.ncat21.com（且子路径跳转会丢斜杠），
 *     所以 rule.host 直接写 https://www.ncat21.com
 *   - 站点是服务端渲染 HTML，无可用 maccms 接口（api.php 全部 403）
 *   - 列表：/show/{type}-{class}-{area}-{year}-{sort}-{page}.html（每页 18 条，翻页有效）
 *     分类：1=电影 2=电视剧 3=动漫 4=综艺 6=短剧
 *   - 详情：/detail/{id}.html（一页内含全部线路 + 各线路选集链接）
 *   - 播放：/play/{vodId}-{源Id}-{集Id}.html，真实 m3u8 直接内联在页面
 *     `const playSource = { src: "https://...m3u8?..." }` 里，无需解密
 *   - 搜索：/search?k={关键词}&t={令牌}&page={页码}
 *     令牌 t 是页面里的隐藏表单字段（站点级固定值），下面同时内置了兜底
 *
 * 配置（影视仓 drpy2）：
 *   { "name":"网飞猫", "type":3, "api":"csp_Drpy2", "ext":"assets://js/lib/drpy2.min.js",
 *     "searchable":1, "quickSearch":0, "filterable":0 }
 *   或把本文件放本地/图床后用 ext 指向它。
 *
 * 注意：
 *   - 必须带桌面浏览器 UA，裸 curl UA 访问详情页会 403
 *   - 海报：页面里 data-original 是相对路径 /vod1/vod/cover/...，
 *     直接拼 www.ncat21.com 会 403；站点前端 resourceDomainChecker.js 规定图片域名是
 *     https://vres.jzxjlj.com（备用 https://103.39.111.180:51050），故 _pic() 统一拼 img 域名
 *   - 一级分类：不同壳给 '一级' 的 input 可能是 HTML / URL / 空，已做三路兼容，
 *     拿不到内容时用 fyclass+fypage（或 MY_CATE/MY_PAGE/MY_URL）自己拼 URL 重新请求
 *   - 播放地址部分线路（如“4K”线）在源站本身就是空 src，选中会拿不到地址，换条线路即可
 *   - m3u8 首请求通常 302 到 CDN，TVBox 播放器会自动跟随
 */

var rule = {
    title: '网飞猫1.0',
    host: 'https://www.ncat21.com',

    // 分类页：/show/2-----1-2.html 这种格式，分页有效
    url: '/show/fyclass-----1-fypage.html',
    detailUrl: '/detail/fyid.html',
    // 搜索：t 为页面隐藏令牌（站点固定值）；若失效，'搜索' 里会自动重新取
    searchUrl: '/search?k=**&t=E%2B7JBSLYA7SUaBGLxqZRTQ%3D%3D&page=fypage',

    searchable: 1,
    quickSearch: 0,
    filterable: 0,
    play_parse: true,
    limit: 18,
    timeout: 15000,

    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9'
    },

    class_name: '电影&电视剧&动漫&综艺&短剧',
    class_url: '1&2&3&4&6',

    // ===================== 首页推荐（取首页的影片卡片） =====================
    '推荐': `js:
var host = rule.host;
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
function _get(u) {
    try {
        var r = request(u, { headers: rule.headers });
        if (r && typeof r === 'object' && typeof r.content === 'string') return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _pic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.indexOf('/vod1/') === 0) return 'https://vres.jzxjlj.com' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
function _cards(h) {
    var out = [];
    var seen = {};
    var re = /<a\\s+[^>]*class="v-item"[^>]*>([\\s\\S]*?)<\\/a>/g;
    var m;
    while ((m = re.exec(h))) {
        var tag = m[0].substring(0, m[0].indexOf('>') + 1);
        var hm = tag.match(/href="([^"]+)"/);
        if (!hm) continue;
        var idm = hm[1].match(/\\/detail\\/(\\d+)\\.html/);
        if (!idm) continue;
        var id = idm[1];
        if (seen[id]) continue;
        seen[id] = 1;
        var card = m[1];
        var card2 = card.replace(/<div[^>]*display:\\s*none[^>]*>[\\s\\S]*?<\\/div>/g, '');
        var nm = card2.match(/class="v-item-title">([\\s\\S]*?)<\\/div>/);
        var pics = card.match(/data-original="([^"]+)"/g) || [];
        var pic = '';
        for (var i = 0; i < pics.length; i++) {
            var u = pics[i].replace(/^data-original="/, '').replace(/"$/, '');
            if (u && u.indexOf('logo_placeholder') < 0) { pic = u; break; }
        }
        if (!pic && pics.length) {
            pic = pics[0].replace(/^data-original="/, '').replace(/"$/, '');
        }
        var rm = card.match(/class="v-item-bottom"[^>]*>([\\s\\S]*?)<\\/div>/);
        out.push({
            vod_id: id,
            vod_name: nm ? _txt(nm[1]) : ('影片' + id),
            vod_pic: _pic(pic),
            vod_remarks: rm ? _txt(rm[1]) : ''
        });
    }
    return out;
}
var h = _get(host + '/');
VODS = _cards(String(h || ''));
`,

    // ===================== 一级：分类/翻页列表 =====================
    // 兼容不同壳：input 可能是 HTML，也可能是 URL，也可能为空（此时自己拼 URL 重新请求）
    '一级': `js:
var host = rule.host;
var IMG_HOST = 'https://vres.jzxjlj.com';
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
function _pic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.indexOf('/vod1/') === 0) return IMG_HOST + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
function _get(u) {
    try {
        var r = request(u, { headers: rule.headers });
        if (r && typeof r === 'object' && typeof r.content === 'string') return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _parse(h) {
    var out = [];
    var re = /<a\\s+[^>]*class="v-item"[^>]*>([\\s\\S]*?)<\\/a>/g;
    var m;
    while ((m = re.exec(h))) {
        var tag = m[0].substring(0, m[0].indexOf('>') + 1);
        var hm = tag.match(/href="([^"]+)"/);
        if (!hm) continue;
        var idm = hm[1].match(/\\/detail\\/(\\d+)\\.html/);
        if (!idm) continue;
        var id = idm[1];
        var card = m[1];
        var card2 = card.replace(/<div[^>]*display:\\s*none[^>]*>[\\s\\S]*?<\\/div>/g, '');
        var nm = card2.match(/class="v-item-title">([\\s\\S]*?)<\\/div>/);
        var pics = card.match(/data-original="([^"]+)"/g) || [];
        var pic = '';
        for (var i = 0; i < pics.length; i++) {
            var u = pics[i].replace(/^data-original="/, '').replace(/"$/, '');
            if (u && u.indexOf('logo_placeholder') < 0) { pic = u; break; }
        }
        if (!pic && pics.length) {
            pic = pics[0].replace(/^data-original="/, '').replace(/"$/, '');
        }
        var rm = card.match(/class="v-item-bottom"[^>]*>([\\s\\S]*?)<\\/div>/);
        out.push({
            vod_id: id,
            vod_name: nm ? _txt(nm[1]) : ('影片' + id),
            vod_pic: _pic(pic),
            vod_remarks: rm ? _txt(rm[1]) : ''
        });
    }
    return out;
}
var h = input;
if (h && typeof h === 'object') h = h.content || h.url || h.input || '';
h = String(h || '');
var list = [];
if (h.indexOf('v-item') >= 0) list = _parse(h);
if (!list.length) {
    // input 不是 HTML：可能是 URL，也可能为空 → 自己拼分类地址再请求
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
        if (tp.indexOf('----') >= 0) {
            u = host + '/show/' + tp.replace('fypage', pg) + '.html';
        } else {
            u = host + '/show/' + tp + '-----1-' + pg + '.html';
        }
    }
    if (u) list = _parse(String(_get(u)));
}
VODS = list;
`,

    // ===================== 二级：详情（线路 + 选集） =====================
    '二级': `js:
var host = rule.host;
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
function _get(u) {
    try {
        var r = request(u, { headers: rule.headers });
        if (r && typeof r === 'object' && typeof r.content === 'string') return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _pic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.indexOf('/vod1/') === 0) return 'https://vres.jzxjlj.com' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
var vid = '';
var h = '';
if (typeof input === 'string' && input.indexOf('detail-title') >= 0) {
    h = input;
}
if (!h) {
    var cand = '';
    if (typeof input === 'string' || typeof input === 'number') cand = String(input);
    else if (Object.prototype.toString.call(input) === '[object Array]') cand = String(input[0] || '');
    if (cand && !/^\\d+$/.test(cand)) {
        var vm = cand.match(/\\/detail\\/(\\d+)/);
        cand = vm ? vm[1] : '';
    }
    if (!cand && typeof MY_URL === 'string') {
        var um = MY_URL.match(/\\/detail\\/(\\d+)/);
        if (um) cand = um[1];
    }
    vid = cand || '0';
    h = _get(host + '/detail/' + vid + '.html');
}
h = String(h || '');

// 标题：隐藏广告 strong 与真实标题交替出现，真实标题是第 2 个 strong
var name = '';
var nblk = h.match(/class="detail-title"[^>]*>([\\s\\S]*?)<\\/div>/);
if (nblk) {
    var ss = nblk[1].match(/<strong>([\\s\\S]*?)<\\/strong>/g) || [];
    if (ss.length >= 2) name = _txt(ss[1]);
    else if (ss.length === 1) name = _txt(ss[0]);
}
if (!name) {
    var tm = h.match(/<title>([\\s\\S]*?)<\\/title>/);
    if (tm) name = _txt(String(tm[1]).split('-')[0]);
}

// 海报
var pic = '';
var pblk = h.match(/class="detail-pic"[^>]*>([\\s\\S]*?)<\\/div>/);
if (pblk) {
    var pm = pblk[1].match(/data-original="([^"]+)"/);
    if (pm) pic = pm[1];
}

// 标签：年份 / 地区 / 类型...
var tags = [];
var tblk = h.match(/class="detail-tags[^"]*">([\\s\\S]*?)<\\/div>/);
if (tblk) {
    var tre = />([^<>]+)<\\/a>/g;
    var tmm;
    while ((tmm = tre.exec(tblk[1]))) {
        var tv = _txt(tmm[1]);
        if (tv) tags.push(tv);
    }
}
var year = '', area = '', typeName = '';
var usedYear = 0, usedArea = 0;
for (var ti = 0; ti < tags.length; ti++) {
    if (!usedYear && /^(19|20)\\d{2}$/.test(tags[ti])) { year = tags[ti]; usedYear = 1; continue; }
    if (usedYear && !usedArea) { area = tags[ti]; usedArea = 1; }
}
var cls = [];
for (var tj = 0; tj < tags.length; tj++) {
    if (tags[tj] === year || tags[tj] === area) continue;
    cls.push(tags[tj]);
}
typeName = cls.join(',');

// 信息行：导演 / 演员 / 首映 / 片长 / 备注 / 影评
var info = {};
var ire = /class="detail-info-row-side">([^<]+)<\\/div>\\s*<div class="detail-info-row-main">([\\s\\S]*?)<\\/div>/g;
var im;
while ((im = ire.exec(h))) {
    var key = _txt(im[1]).replace(/[:：]/g, '');
    info[key] = _txt(im[2]);
}

// 简介
var content = '';
var dblk = h.match(/class="detail-desc"[^>]*>([\\s\\S]*?)<\\/div>/);
if (dblk) content = _txt(dblk[1]);

// 线路名称
var froms = [];
var nre = /class="source-item-label">([\\s\\S]*?)<\\/span>/g;
var nm2;
while ((nm2 = nre.exec(h))) {
    var fv = _txt(nm2[1]);
    if (fv) froms.push(fv);
}

// 各线路选集：.episode-list 与 .source-item 一一按序对应
var epsStart = h.indexOf('class="episode-list-box-main"');
var groups = [];
if (epsStart >= 0) {
    var rest = h.substring(epsStart);
    var ere = /<div class="episode-list"[^>]*>([\\s\\S]*?)<\\/div>/g;
    var em;
    while ((em = ere.exec(rest))) {
        var one = [];
        var are = /<a\\s+([^>]*class="episode-item"[^>]*)>([\\s\\S]*?)<\\/a>/g;
        var am;
        while ((am = are.exec(em[1]))) {
            var hh = am[1].match(/href="([^"]+)"/);
            if (!hh) continue;
            var href = _abs(hh[1]);
            var lab = _txt(am[2]) || ('第' + (one.length + 1) + '集');
            one.push(lab + '$' + href);
        }
        groups.push(one.join('#'));
    }
}
if (groups.length < froms.length) froms = froms.slice(0, groups.length);
for (var fi = froms.length; fi < groups.length; fi++) froms.push('线路' + (fi + 1));
if (!froms.length && groups.length) froms = ['默认'];
for (var gi = 0; gi < groups.length; gi++) {
    if (froms[gi] === '') froms[gi] = '线路' + (gi + 1);
}

VOD = {
    vod_id: vid,
    vod_name: name,
    vod_pic: _pic(pic),
    type_name: typeName,
    vod_year: year,
    vod_area: area,
    vod_actor: info['演员'] || '',
    vod_director: info['导演'] || '',
    vod_remarks: info['备注'] || '',
    vod_content: content,
    vod_play_from: froms.join('$$$'),
    vod_play_url: groups.join('$$$')
};
`,

    // ===================== 搜索 =====================
    '搜索': `js:
var host = rule.host;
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
function _get(u) {
    try {
        var r = request(u, { headers: rule.headers });
        if (r && typeof r === 'object' && typeof r.content === 'string') return r.content;
        if (typeof r === 'string' && r) return r;
    } catch (e) { }
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') return r2.content;
        return typeof r2 === 'string' ? r2 : '';
    } catch (e2) { return ''; }
}
function _pic(u) {
    u = String(u || '');
    if (!u) return '';
    if (u.indexOf('http') === 0) return u;
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.indexOf('/vod1/') === 0) return 'https://vres.jzxjlj.com' + u;
    return host + (u.charAt(0) === '/' ? '' : '/') + u;
}
var h = input;
if (h && typeof h === 'object') h = h.content || h.url || h.input || '';
h = String(h || '');

// 兜底：拿到的不是搜索结果页时，重新取令牌再请求一次
if (h.indexOf('search-result-item') < 0) {
    if (h.indexOf('http') === 0) {
        h = String(_get(h));
    } else if (h.charAt(0) === '/') {
        h = String(_get(host + h));
    }
    if (h.indexOf('search-result-item') < 0 && typeof KEY !== 'undefined') {
        try {
            var home = String(_get(host + '/'));
            var tk = home.match(/name="t"\\s+value="([^"]+)"/);
            var tok = tk ? tk[1] : '';
            var pgv = 1;
            if (typeof fypage !== 'undefined' && fypage) pgv = fypage;
            h = String(_get(host + '/search?k=' + encodeURIComponent(KEY) + (tok ? '&t=' + encodeURIComponent(tok) : '') + '&page=' + pgv));
        } catch (e) { }
    }
}

VODS = [];
var re = /<a\\s+[^>]*class="search-result-item"[^>]*>([\\s\\S]*?)<\\/a>/g;
var m;
while ((m = re.exec(h))) {
    var tag = m[0].substring(0, m[0].indexOf('>') + 1);
    var hm = tag.match(/href="([^"]+)"/);
    if (!hm) continue;
    var idm = hm[1].match(/\\/detail\\/(\\d+)\\.html/);
    if (!idm) continue;
    var id = idm[1];
    var card = m[1];
    var nm = card.match(/class="title">([\\s\\S]*?)<\\/div>/);
    var pics = card.match(/data-original="([^"]+)"/g) || [];
    var pic = '';
    for (var i = 0; i < pics.length; i++) {
        var u = pics[i].replace(/^data-original="/, '').replace(/"$/, '');
        if (u && u.indexOf('logo_placeholder') < 0) { pic = u; break; }
    }
    var tg = card.match(/class="tags">([\\s\\S]*?)<\\/div>/);
    var tagTxt = tg ? _txt(tg[1]) : '';
    var ym = tagTxt.match(/(19|20)\\d{2}/);
    VODS.push({
        vod_id: id,
        vod_name: nm ? _txt(nm[1]) : ('影片' + id),
        vod_pic: _pic(pic),
        vod_remarks: ym ? ym[0] : tagTxt
    });
}
`,

    // ===================== 播放：取播放页内联的真实 m3u8 =====================
    'lazy': `js:
var id = input;
if (id && typeof id === 'object') id = id.url || id.id || '';
id = String(id || '');
var u = id.indexOf('http') === 0 ? id : rule.host + (id.charAt(0) === '/' ? '' : '/') + id;
var h = '';
try {
    var r = request(u, { headers: rule.headers });
    if (r && typeof r === 'object' && typeof r.content === 'string') h = r.content;
    else if (typeof r === 'string') h = r;
} catch (e) { h = ''; }
if (!h) {
    try {
        var r2 = request(u);
        if (r2 && typeof r2 === 'object' && typeof r2.content === 'string') h = r2.content;
        else if (typeof r2 === 'string') h = r2;
    } catch (e2) { h = ''; }
}
h = String(h || '');
var url = '';
var m = h.match(/src:\\s*"([^"]+\\.m3u8[^"]*)"/);
if (m) url = m[1];
if (!url) {
    var m2 = h.match(/https?:\\/\\/[^"'\\s<>]+\\.(?:m3u8|mp4)[^"'\\s<>]*/);
    if (m2) url = m2[0];
}
if (url.indexOf('//') === 0) url = 'https:' + url;
input = { parse: 0, jx: 0, url: url, header: rule.headers || {} };
`
};
