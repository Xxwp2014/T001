/**
 * 独立.js —— 裸 JS Spider 实战版：接口地址来自配置 ext（牛牛 maccms）
 *
 * 配置:
 * {
 *   "key": "bz", "name": "牛牛[独立js]", "type": 3,
 *   "api": "独立.js",
 *   "ext": "https://api.niuniuzy.me/api.php/provide/vod/",
 *   "searchable": 1, "quickSearch": 0, "filterable": 0, "changeable": 1
 * }
 *
 * 已验证的影视仓3.2.3 独立spider约定:
 *   - 方法必须【同步 return】+ 返回【JSON.stringify 字符串】
 *   - 同时给 export {…} 和 export default {…}
 *   - ext 通过 init(cfg) 注入：cfg 可能是字符串本身，也可能是对象(cfg.ext)
 *
 * 不同壳注入的网络函数名不同(req / request / http)，下面 fetchText 做兼容。
 */
var proxy="http://netbook.watano.top/cdn/";
var API = '';   // 真实接口地址，由 init 从 ext 取得
var HOST='';
var UA = 'MOBILE_UA';//'Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 Chrome/95 Mobile Safari/537.36';

// ===== 兼容读取 ext（cfg 可能是字符串或对象） =====
function init(cfg) {
   /* try {
        if (cfg && typeof cfg === 'string') {
            API = cfg.indexOf('http') === 0 ? cfg : (cfg.ext ? cfg.ext : '');
            // 纯字符串直接当地址；若像 JSON 再尝试解析
            if (cfg.indexOf('{') === 0) { try { API = JSON.parse(cfg).ext || API; } catch (e) {} }
        } else if (cfg && typeof cfg === 'object') {
            API = cfg.ext ;
        }
    } catch (e) {
        API = '';
    }*/
	API = cfg ;
    API = API.replace(/\/?$/, '');  // 去尾斜杠统一
	if(API.indexOf("HTTP")>-1)API=proxy+API;
	HOST=API.substr(API.indexOf("://")+3);
	HOST=HOST.substr(0,HOST.indexOf("/"));
	if(HOST.indexOf(":")>0)HOST=HOST.substr(0,HOST.indexOf(":"));

}

// ===== 兼容多种注入的请求函数，统一拿回字符串正文 =====
function fetchText(url) {
   /* var fns = ['fetch','req', 'request', 'http'];
    for (var i = 0; i < fns.length; i++) {
        var fn = (typeof globalThis !== 'undefined') ? globalThis[fns[i]] : eval('typeof ' + fns[i] + '!=="undefined"?' + fns[i] + ':null');
        if (typeof fn !== 'function') continue;
		lastFn=fns[i];
        try {
            var r = fn(url);
            if (r && typeof r === 'object' && typeof r.content === 'string') return r.content;
            if (typeof r === 'string') return r;
        } catch (e) {}
    }
    return '';*/
	 try {
            var r = req(url, {
                headers: { 'User-Agent': UA },
                timeout: 150000
            });
            if (r && typeof r === 'object' && typeof r.content === 'string') return r.content;
            if (typeof r === 'string') return r;
        } catch (e) {
			return "";
		}
}

function getJson(url) {
    var t = fetchText(url);
	if (!t&&API.indexOf(proxy)<0){
		API=proxy+API;
		t = fetchText(proxy+url);
	}
    if (!t) return null;
    try { return JSON.parse(t); } catch (e) { return null; }
}

// ===== 首页分类：完全动态，全部来自接口 class 字段 =====
// 不再写死任何分类：换站点、接口增删分类都自动生效，无需改脚本。
function home(filter) {
    var d = getJson(API + '?ac=list');   // ac=list 返回体里带 class 数组
    var classes = [];
   if (d && d.class && d.class.length) {
        for (var i = 0; i < d.class.length; i++) {
            var c = d.class[i];
            if (c.type_id === undefined || !c.type_name) continue;
            classes.push({ type_id: String(c.type_id), type_name: c.type_name });
        }
    }
    return JSON.stringify({ class: classes });
}

// ===== 分类页 =====
function category(tid, pg, filter, extend) {
    pg = parseInt(pg) || 1;
    var d = getJson(API + '?ac=videolist&t=' + tid + '&pg=' + pg);
    var list = [];
    if (d && d.list) {
        for (var i = 0; i < d.list.length; i++) {
            var it = d.list[i];
            list.push({
                vod_id: String(it.vod_id),
                vod_name: it.vod_name,
                vod_pic: it.vod_pic,
                vod_remarks: it.vod_remarks
            });
        }
    }
    return JSON.stringify({ list: list, page: pg, pagecount: (d && d.pagecount) || 999, limit: 20, total: (d && d.total) || 0 });
}

// ===== 详情：透传 play_from / play_url =====
function detail(ids) {
    var id = Object.prototype.toString.call(ids) === '[object Array]' ? ids[0] : ids;
    var d = getJson(API + '?ac=videolist&ids=' + id);
    var it = (d && d.list && d.list[0]) ? d.list[0] : {};
	var VOD={
            vod_id: String(it.vod_id || id),
            vod_name: it.vod_name || '',
            type_name: it.type_name || '',
            vod_pic: it.vod_pic || '',
            vod_year: it.vod_year || '',
            vod_area: it.vod_area || '',
            vod_actor: it.vod_actor || '',
            vod_director: it.vod_director || '',
            vod_content: (it.vod_blurb || it.vod_content || '').replace(/<[^>]+>/g, '').trim(),
            vod_remarks: it.vod_remarks || '',
            vod_play_from: it.vod_play_from || '',
            vod_play_url: it.vod_play_url || ''
        };
    return JSON.stringify({ list: [VOD]});
}

// ===== 播放：maccms 直链 m3u8，parse:0 直接播 =====
function play(flag, id, flags) {
    return JSON.stringify({ parse: 0, url: id || '' });
}

// ===== 搜索 =====
function search(wd, quick, pg) {
    pg = parseInt(pg) || 1;
    var d = getJson(API + '?ac=videolist&wd=' + encodeURIComponent(wd) + '&pg=' + pg);
    var list = [];
    if (d && d.list) {
        for (var i = 0; i < d.list.length; i++) {
            var it = d.list[i];
            list.push({
                vod_id: String(it.vod_id),
                vod_name: it.vod_name,
                vod_pic: it.vod_pic,
                vod_remarks: it.vod_remarks
            });
        }
    }
    return JSON.stringify({ list: list, page: pg, pagecount: 999, limit: 20, total: (d && d.total) || 0 });
}

export { init, home, homeVod, category, detail, play, search };
export default { init, home, homeVod, category, detail, play, search };

// 首页推荐（可选，简单返回空，避免额外请求）
function homeVod() { return JSON.stringify({ list: [] }); }
