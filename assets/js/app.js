/* =========================================================
   白日梦AI生成库 · 图片 / 视频 / 文本 提示词库 —— 前端逻辑
   数据均为开放内容，可自由查看与复制
   ---------------------------------------------------------
   紧凑记录格式（为减小体积）
   文本: [id,title,body,cat,author,lang,type,dev,srcIdx]
   图片: [id,title,body,cat,desc,cover]
   视频: [id,title,body,cat,desc,cover,videoUrl,model,author,lang,srcKey,bodyLang]
   ========================================================= */
(function () {
  'use strict';

  var PAGE_SIZE = (function () {
    try { var n = parseInt(localStorage.getItem('br_page_size'), 10); if (n === 48 || n === 72) return n; } catch (e) {}
    return 24;
  })();
  var state = {
    tab: 'gal', cat: '', q: '', lang: '', sort: 'newest', page: 1, openId: '',
    onlyRefs: false, gender: '', kookSub: '', favKind: 'image',
    text: [], image: [], video: [], gal: [], zz: [], fav: [], list: [], manifest: null, loading: {},
    fails: { text: 0, image: 0, video: 0, gal: 0, zz: 0 },
    chunks: { text: 0, image: 0, video: 0, gal: 0, zz: 0, fav: 1 },
    done: { text: false, image: false, video: false, gal: false, zz: false, fav: true },
    chunkDone: { text: [], image: [], video: [], gal: [], zz: [] }
  };
  var $ = function (s) { return document.querySelector(s); };

  /* ---------- 举报/纠错记录（纯静态站，本地生效 + 可复制反馈） ----------
     结构: { hidden: [id...], recat: { id: '目标分类' } }
     - hidden: 本地隐藏，不再出现在列表里（可在设置里一键恢复）
     - recat : 本地把这张图"转移"到用户选定的分类（原分类里消失，新分类里出现）
     静态站没有后端，所以改动只存在本机 localStorage；同时提供「复制反馈内容」
     让用户把问题发给站长，做真正的数据修正。 */
  var REPORT_KEY = 'br_reports';
  var reportCache = null;
  function loadReports() {
    if (reportCache) return reportCache;
    var r = { hidden: [], recat: {} };
    try {
      var raw = localStorage.getItem(REPORT_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && Array.isArray(o.hidden)) r.hidden = o.hidden;
        if (o && o.recat && typeof o.recat === 'object') r.recat = o.recat;
      }
    } catch (e) {}
    reportCache = r;
    return r;
  }
  function saveReports() {
    try { localStorage.setItem(REPORT_KEY, JSON.stringify(reportCache || { hidden: [], recat: {} })); } catch (e) {}
  }
  function isHiddenId(id) {
    var r = loadReports();
    for (var i = 0; i < r.hidden.length; i++) if (r.hidden[i] === id) return true;
    return false;
  }
  function recatOf(id) { return loadReports().recat[id] || ''; }
  function addHidden(id) {
    var r = loadReports();
    if (r.hidden.indexOf(id) === -1) r.hidden.push(id);
    if (r.recat[id]) delete r.recat[id];
    saveReports();
  }
  function addRecat(id, cat) {
    var r = loadReports();
    r.recat[id] = cat;
    var hi = r.hidden.indexOf(id);
    if (hi !== -1) r.hidden.splice(hi, 1);
    saveReports();
  }
  function undoReport(id) {
    var r = loadReports();
    var hi = r.hidden.indexOf(id);
    if (hi !== -1) r.hidden.splice(hi, 1);
    if (r.recat[id]) delete r.recat[id];
    saveReports();
  }
  function clearReports() {
    reportCache = { hidden: [], recat: {} };
    saveReports();
  }

  /* ---------- 收藏（本机 localStorage，无需登录） ----------
     结构: { id: 条目快照(含 favAt 收藏时间) }
     存快照而不是只存 id: 收藏库不依赖原分片加载, 点开即看;
     若条目已在当前数据池里(如即梦签名直链每日刷新), 渲染时用最新行覆盖快照。 */
  var FAV_KEY = 'br_favs';
  var favMap = null;
  var modalItem = null;   // 当前弹窗条目(轮播直开时可能不在任何数据池里)
  function loadFavs() {
    if (favMap) return favMap;
    favMap = {};
    try {
      var raw = localStorage.getItem(FAV_KEY);
      if (raw) { var o = JSON.parse(raw); if (o && typeof o === 'object' && !Array.isArray(o)) favMap = o; }
    } catch (e) {}
    return favMap;
  }
  function saveFavs() {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(favMap || {})); return true; }
    catch (e) { toast('收藏保存失败：浏览器存储空间不足'); return false; }
  }
  function isFav(id) { return !!loadFavs()[id]; }
  function favCount() { return Object.keys(loadFavs()).length; }
  function favList() {
    var fm = loadFavs();
    return Object.keys(fm).map(function (k) { return fm[k]; })
      .sort(function (a, b) { return (b.favAt || 0) - (a.favAt || 0); });
  }
  function findAnyItem(id) {
    var tabs = ['gal', 'video', 'vibe', 'h3', 'text'];
    for (var t = 0; t < tabs.length; t++) {
      var arr = state[tabs[t]] || [];
      for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    }
    if (modalItem && modalItem.id === id) return modalItem;
    return loadFavs()[id] || null;
  }
  function snapshotOf(p, favAt) {
    var q = {};
    for (var k in p) { if (k.charAt(0) !== '_') q[k] = p[k]; }  // 去掉 _date/_g/_pt 等运行期缓存
    q.favAt = favAt || Date.now();
    return q;
  }
  function toggleFav(id) {
    var fm = loadFavs();
    if (fm[id]) {
      delete fm[id];
      saveFavs();
      syncFavUi(id);
      toast('已取消收藏');
      return false;
    }
    var p = findAnyItem(id);
    if (!p || p.kind === 'text') return false;
    fm[id] = snapshotOf(p);
    if (!saveFavs()) { delete fm[id]; return false; }
    syncFavUi(id);
    toast('已收藏 · 顶部「⭐ 我的收藏」里查看');
    return true;
  }
  function syncFavUi(id) {
    var on = isFav(id);
    document.querySelectorAll('#grid .fav-btn').forEach(function (b) {
      if (b.dataset.fav !== id) return;
      b.classList.toggle('is-fav', on);
      b.textContent = on ? '★' : '☆';
      b.title = on ? '取消收藏' : '收藏';
    });
    if (state.openId === id) updateFavModalBtn();
    var c = $('#tabFavCnt');
    if (c) c.textContent = fmtNum(favCount());
    if (state.tab === 'fav') { syncFavBar(); apply(); }
  }
  function updateFavModalBtn() {
    var b = $('#favBtn');
    if (!b) return;
    var on = isFav(state.openId);
    b.textContent = on ? '★ 已收藏' : '☆ 收藏';
    b.classList.toggle('is-fav', on);
  }
  /* 收藏池: 快照按收藏时间倒序; 已在数据池里的条目用最新行覆盖(图片直链可能已刷新) */
  function refreshFavPool() {
    var live = {};
    ['gal', 'video', 'vibe', 'h3'].forEach(function (t) {
      (state[t] || []).forEach(function (p) { live[p.id] = p; });
    });
    state.fav = favList().map(function (s) {
      var p = live[s.id];
      return p ? snapshotOf(p, s.favAt) : s;
    });
  }
  function syncFavBar() {
    var bar = $('#favBar');
    if (!bar) return;
    var show = state.tab === 'fav';
    bar.hidden = !show;
    if (!show) return;
    var fm = loadFavs(), ni = 0, nv = 0;
    Object.keys(fm).forEach(function (k) { if (fm[k].kind === 'video') nv++; else ni++; });
    var box = $('#favKindGroup');
    if (!box) return;
    box.innerHTML =
      '<button data-favkind="image"' + (state.favKind === 'image' ? ' class="active"' : '') + '>🖼 图片 ' + ni + '</button>' +
      '<button data-favkind="video"' + (state.favKind === 'video' ? ' class="active"' : '') + '>▶ 视频 ' + nv + '</button>';
  }

  /* 图片地址处理分三层:
     1) IMG_BASE       —— 兼容保留: 相对路径拼前缀(留空 = 同域)
     2) IMG_SHRINK     —— 静态图床二次缩图: 把原图改写成 Worker 代理地址,
                          由 Cloudflare 侧转 webp + 限宽 600px
     3) IMG_FALLBACK   —— 备用代理(历史机制, 保留) */
  var IMG_BASE = (window.SITE_CONFIG && window.SITE_CONFIG.IMG_BASE) || '';
  var IMG_FALLBACK = (window.SITE_CONFIG && window.SITE_CONFIG.IMG_FALLBACK) || '';
  var IMG_SHRINK = (window.SITE_CONFIG && window.SITE_CONFIG.IMG_SHRINK) || null;
  var SHRINK_HOSTS = (IMG_SHRINK && IMG_SHRINK.hosts) || [];
  var SHRINK_BASE = (IMG_SHRINK && IMG_SHRINK.base) || '';
  var SHRINK_TAG = (IMG_SHRINK && IMG_SHRINK.tag) || 'o';
  var IMG_HOSTS = (window.SITE_CONFIG && window.SITE_CONFIG.IMG_HOSTS) || {};
  /* 画廊数据里的封面是 /m/<代号>/<路径> —— 用不到图床域名, 体积更小。
     但要能显示, 就得在这里把代号换回主机, 并补上各家图床的缩图参数
     (不补参数会拿到几 MB 的原图, 首屏 24 张直接卡死)。 */
  var IMG_HOST_QUERY = {
    i: '?x-oss-process=image/resize,w_600/format,webp/quality,q_80',
    q: '?imageMogr2/thumbnail/600x/format/webp/quality/80',
    // 模型提示词库的图床(火山 TOS): 原图动辄 1.3MB, 带缩图参数后约 23KB
    z: '?x-tos-process=image/resize,w_600/format,webp/quality,q_80'
  };
  /* 视频/流媒体绝不走缩图代理: Worker 对 .mp4 等会原样流式转发, 但大文件在国内
     中间设备会 ECONNRESET(实测视频代理 0/3 成功), 而直连视频反而 206 正常(最快 379ms)。
     所以视频必须保持直连, 只给图片(静态图床原图)做代理缩图。 */
  var NO_SHRINK_EXT = /\.(mp4|webm|ogg|mov|m4v|m3u8|ts)(\?|$|#)/i;
  function shrinkUrl(u) {
    if (!SHRINK_BASE || !SHRINK_HOSTS.length) return '';
    if (NO_SHRINK_EXT.test(u)) return '';          // 视频/流媒体: 不代理
    var m = /^https?:\/\/([^\/]+)(\/.*)$/.exec(u);
    if (!m) return '';
    var host = m[1].toLowerCase();
    if (!SHRINK_HOSTS.some(function (h) { return host === h || host.slice(-h.length - 1) === '.' + h; })) return '';
    return SHRINK_BASE.replace(/\/+$/, '') + '/m/' + SHRINK_TAG + m[2];
  }
  function coverUrl(u) {
    if (!u) return '';
    if (/^https?:\/\//.test(u)) {
      var s = shrinkUrl(u);
      return s || u;
    }
    // /m/<代号>/<路径> -> 图床完整地址 + 该图床的缩图参数
    var m = /^\/m\/([a-z])\/(.+)$/.exec(u);
    if (m) {
      var host = IMG_HOSTS[m[1]];
      if (host) {
        var path = m[2];
        var q = IMG_HOST_QUERY[m[1]] || '';
        if (path.indexOf('?') !== -1) q = '';   // 路径自带参数就不再补
        return host.replace(/\/+$/, '') + '/' + path + q;
      }
    }
    return IMG_BASE ? IMG_BASE.replace(/\/+$/, '') + u : u;
  }
  /* 缩图代理(Worker 域名在国内会间歇性被 RST)加载失败时, 自动回退到源图床原图。
     宁可慢一点、大一点, 也不能破图。回退只做一次。 */
  var SHRINK_PREFIX = SHRINK_BASE ? SHRINK_BASE.replace(/\/+$/, '') + '/m/' + SHRINK_TAG : '';
  function toOrig(src) {
    if (!SHRINK_PREFIX || src.indexOf(SHRINK_PREFIX) !== 0) return '';
    var tail = src.slice(SHRINK_PREFIX.length);   // 形如 /images/<id>/<n>.jpg
    var host = SHRINK_HOSTS.length ? SHRINK_HOSTS[0] : '';
    if (!host) return '';
    return 'https://' + host + tail;
  }
  document.addEventListener('error', function (e) {
    var el = e.target;
    // 图片的兜底交给 app.js 里的 imgFail(分级: 代理->原图->图片代理->占位),
    // 这里只管视频, 避免两个处理器同时改 src 互相打断。
    if (!el || el.tagName !== 'VIDEO') return;
    var src = el.getAttribute('src') || '';
    // 1) 缩图代理 -> 源图床原图
    if (SHRINK_PREFIX && src.indexOf(SHRINK_PREFIX) === 0) {
      var orig = toOrig(src);
      if (orig) {
        el.setAttribute('src', orig);
        try { el.load(); } catch (err) {}
        return;
      }
    }
    // 2) 主代理 -> 备用代理
    if (!IMG_FALLBACK) return;
    var main = IMG_BASE.replace(/\/+$/, '');
    var fb = IMG_FALLBACK.replace(/\/+$/, '');
    if (main && fb && src.indexOf(main) === 0 && src.indexOf(fb) !== 0) {
      el.setAttribute('src', fb + src.slice(main.length));
      try { el.load(); } catch (err) {}
    }
  }, true);
  /* 预热图片代理连接: 首屏几十张图, 提前做完 DNS + TLS 握手能省一大截等待 */
  [IMG_BASE, IMG_FALLBACK, SHRINK_BASE].forEach(function (b) {
    if (!b) return;
    var l = document.createElement('link');
    l.rel = 'preconnect'; l.href = b.replace(/\/+$/, ''); l.crossOrigin = 'anonymous';
    document.head.appendChild(l);
  });

  /* data 分片缓存击穿: GitHub Pages 返回 max-age=600, 数据刷新(每日 Actions 或
     手动接入)后, 旧 manifest / 旧分片会在 CDN 上残留最多 10 分钟, 期间用户可能
     拿到"缺 wf 数据 / Vibe 页签空白"的旧版。make_ghpages 把 data/manifest.json
     的内容哈希写进 SITE_CONFIG.DATA_VER, 数据一变版本号就变, URL 随之改变,
     浏览器/CDN 都绕过缓存去取新文件。 */
  var DATA_VER = (window.SITE_CONFIG && window.SITE_CONFIG.DATA_VER) || '';
  function dataUrl(f) {
    return 'data/' + f + (DATA_VER ? '?v=' + DATA_VER : '');
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtNum(n) {
    n = n || 0;
    if (n >= 10000) return (n / 10000).toFixed(1).replace('.0', '') + 'w';
    if (n >= 1000) return (n / 1000).toFixed(1).replace('.0', '') + 'k';
    return String(n);
  }
  function toast(m, act) {
    var t = $('#toast');
    t.textContent = '';
    t.appendChild(document.createTextNode(m));
    t.style.pointerEvents = act ? 'auto' : 'none';
    if (act) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'toast-act'; b.textContent = act.label;
      b.addEventListener('click', function () {
        act.onClick();
        t.style.opacity = '0'; t.style.transform = 'translate(-50%,20px)';
      });
      t.appendChild(b);
    }
    t.style.opacity = '1'; t.style.transform = 'translate(-50%,0)';
    clearTimeout(t._tid);
    t._tid = setTimeout(function () { t.style.opacity = '0'; t.style.transform = 'translate(-50%,20px)'; }, act ? 5000 : 1800);
  }
  function busy(on, msg) {
    $('#loading').style.display = on ? '' : 'none';
    if (msg) $('#loadingText').textContent = msg;
    $('#grid').style.opacity = on ? .35 : 1;
  }

  /* ---------- 封面加载失败的兜底链 ----------
     部分图床对第三方 referer 直接 403(实测 media.openimages... 带 github.io 的 referer
     返回 403, 去掉 referer 才 200), 所以所有封面 img 都带 referrerpolicy="no-referrer"。
     万一某图床在当前网络仍取不到, 再退一层图片代理(服务端拉取, 不看 referer, 顺带缩到
     600px), 最后让卡片回到"渐变 + 分类图标"的占位 —— 绝不再把整屏换成同一张兜底图。 */
  var IMG_PROXY = 'https://wsrv.nl/?url=';
  function proxyUrl(u) {
    return /^https?:\/\//i.test(u) ? IMG_PROXY + encodeURIComponent(u) + '&w=600&output=webp' : '';
  }
  function imgFail(el) {
    if (!el) return;
    var stage = +(el.getAttribute('data-stage') || 0);
    var src = el.getAttribute('src') || '';
    /* 分级兜底, 每级只试一次:
       1) 缩图代理地址 -> 源图床原图(直连 + no-referrer 一般能过, 也比代理快)
       2) 图片代理(服务端拉取, 绕开本机网络对某个图床的限制)
       3) 占位: 渐变 + 分类图标 + 常显标题 —— 绝不整屏换成同一张兜底图 */
    if (stage === 0 && typeof toOrig === 'function') {
      var o = toOrig(src);
      if (o && o !== src) { el.setAttribute('data-stage', '1'); el.setAttribute('src', o); return; }
    }
    if (stage <= 1) {
      var p = proxyUrl(src);
      if (p) { el.setAttribute('data-stage', '2'); el.setAttribute('src', p); return; }
    }
    el.style.display = 'none';
    var w = el.parentNode;
    if (w && w.classList) w.classList.remove('has-img');
  }
  window.__imgFail = imgFail;

  /* ---------- 稳定色相 ---------- */
  function hue(id) {
    var h = 2166136261, s = String(id);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822507);
    h ^= h >>> 13; h = Math.imul(h, 3266489909);
    h ^= h >>> 16;
    return Math.abs(h) % 360;
  }
  function grad(id) {
    // 黑金主题: 色相限定在琥珀-金区间, 不再全谱随机
    var h = 34 + (hue(id) % 24);
    return 'linear-gradient(135deg,hsl(' + h + ',74%,52%),hsl(' + ((h + 16) % 360) + ',80%,34%))';
  }

  function looksJson(s) {
    var t = String(s).trim();
    return (t.charAt(0) === '{' && t.charAt(t.length - 1) === '}') ||
           (t.charAt(0) === '[' && t.charAt(t.length - 1) === ']');
  }
  function excerpt(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length <= n ? s : s.slice(0, n) + '…';
  }
  function pool() { return state[state.tab] || []; }
  // 外部媒体一律经本机 /media 代理转发，浏览器只连 localhost
  function m(u) {
    if (!u) return '';
    try { return '/media?u=' + btoa(encodeURIComponent(u)); }
    catch (e) { return u; }
  }
  function mergeCats() {
    // 灵感画廊只装图片提示词，分类表就用画廊自己的，不再混视频分类。
    return state.manifest.galCats || {};
  }
  function catMap() {
    var m = state.manifest;
    if (state.tab === 'text') return m.cats;
    if (state.tab === 'video') return m.videoCats || {};
    if (state.tab === 'vibe') return m.vibeCats || {};
    if (state.tab === 'h3') return m.h3Cats || {};
    if (state.tab === 'zz') return m.zzCats || {};
    if (state.tab === 'gal') return mergeCats();
    return m.imageCats;
  }

  /* ---------- 记录展开 ---------- */
  function expandText(r) {
    var m = state.manifest;
    var c = m.cats[r[3]] || ['综合其他', '✨'];
    var key = Object.keys(m.sources)[r[8]];
    var src = m.sources[key] || ['', ''];
    return {
      id: r[0], kind: 'text', title: r[1], body: r[2], cat: r[3],
      catLabel: c[0], catIcon: c[1], author: r[4], lang: r[5], type: r[6],
      dev: !!r[7], chars: r[2].length, isJson: looksJson(r[2]),
      license: src[0], url: src[1], source: key, cover: ''
    };
  }
  function expandImage(r) {
    var m = state.manifest;
    var c = m.imageCats[r[3]] || ['综合其他', '✨'];
    var src = m.sources['ai-image-prompts-skill'] || ['MIT', ''];
    return {
      id: r[0], kind: 'image', title: r[1], body: r[2], cat: r[3],
      catLabel: c[0], catIcon: c[1], desc: r[4], cover: r[5],
      author: 'YouMind OpenLab', lang: 'en', type: 'IMAGE', dev: false,
      chars: r[2].length, isJson: false, license: src[0], url: src[1],
      source: 'ai-image-prompts-skill'
    };
  }
  function expandVideo(r) {
    var m = state.manifest;
    var c = (m.videoCats || {})[r[3]] || ['综合其他', '🎬'];
    var key = r[10];
    var src = m.sources[key] || ['', ''];
    return {
      id: r[0], kind: 'video', title: r[1], body: r[2], cat: r[3],
      catLabel: c[0], catIcon: c[1], desc: r[4], cover: r[5],
      videoUrl: r[6], model: r[7], author: r[8], lang: r[9],
      license: src[0], url: src[1], source: key,
      bodyLang: r[11], type: 'VIDEO', dev: false,
      chars: r[2].length, isJson: looksJson(r[2]), refs: r[12] || [],
      // 「热门视频」那批是 AI 生成的静音片(实测文件里没有音轨)；
      // 其余来源(外链案例)带原声。标出来, 免得用户以为播放器坏了。
      silent: key === 'hotvideo',
      fb: 'assets/img/cat-others.jpg'
    };
  }
  function expandGal(r) {
    var m = state.manifest;
    var c = (m.galCats || {})[r[3]] || ['综合其他', '✨'];
    /* 即梦行第 9/10 字段: 画面主体是否是人(1/0) + 性别('F'/'M'/'')。
       来自抓取时的逐张判定, 前端不再靠标题猜——这是「即梦·人像」和 ♀/♂ 的数据口径。 */
    var isJm = /^jimeng-/.test(String(r[3] || ''));
    return {
      id: r[0], kind: 'image', gal: true, title: r[1], body: r[2], cat: r[3],
      catLabel: c[0], catIcon: c[1], desc: r[4], cover: r[5],
      author: '', lang: 'zh', type: 'IMAGE', dev: false,
      chars: r[2].length, isJson: false, license: '', url: '',
      source: 'gal', fb: 'assets/img/cat-others.jpg', refs: r[6] || [],
      /* KOOK 三个最新分类在快照里补了第 8 字段: 发布时间 YYYY-MM-DD */
      time: r[7] || '',
      /* 首屏包只带 ~90 字摘要(为了把首屏数据从 421KB 压到 91KB),
         点开卡片时再按 id 取全文。带省略号 = 这是摘要。 */
      slim: /…$/.test(String(r[2] || '')),
      jimeng: isJm,
      /* 人像标记只在数据层明确给了 0/1 时生效; 其他来源为 undefined(走原有标题兜底逻辑) */
      portraitFlag: isJm ? (r[8] === 1 ? 1 : (r[8] === 0 ? 0 : null)) : null,
      pgender: isJm ? String(r[9] || '') : ''
    };
  }
  /* 「日期最新」用的发布日期。图片和视频统一按这个倒序：
     1) KOOK 快照行自带第 8 字段 YYYY-MM-DD；
     2) oi-/wf-x-/h3-x- 的编号是 X(Twitter) 雪花 ID，右移 22 位 + 2011-11-04 就是发帖时间；
     3) wf-arc-YYMMDD / wf-own-xxxx-YYYYMMDD 这类编号里直接写了日期。
     没有日期的老数据（g-/lp-/hv- 等）排在最后，并保持原本顺序不跳动。 */
  var SNOW_EPOCH = 1288834974657;
  function dateFromSnowflake(s) {
    var m = /(?:^|[^0-9])((?:1|2)[0-9]{18})(?:[^0-9]|$)/.exec(s);
    if (!m) return 0;
    // 用除法而不是 >>：19 位 ID 超过 JS 32 位位运算范围，右移会溢出成错误年份。
    var d = new Date(m[1] / 4194304 + SNOW_EPOCH);
    if (isNaN(d.getTime())) return 0;
    var y = d.getUTCFullYear();
    if (y < 2015 || y > 2035) return 0;
    return Date.UTC(y, d.getUTCMonth(), d.getUTCDate());
  }
  function dateFromId(id) {
    var s = String(id || '');
    var m = /(?:^|[^0-9])(20[0-9]{6})(?:[^0-9]|$)/.exec(s);   // YYYYMMDD
    if (!m) m = /(?:^|[^0-9])([0-9]{2})([0-9]{2})([0-9]{2})(?:[^0-9]|$)/.exec(s); // YYMMDD
    if (!m) return 0;
    var y, mo, da;
    if (m[1].length === 8) { y = +m[1].slice(0, 4); mo = +m[1].slice(4, 6); da = +m[1].slice(6, 8); }
    else { y = 2000 + +m[1]; mo = +m[2]; da = +m[3]; }
    if (y < 2015 || y > 2035 || mo < 1 || mo > 12 || da < 1 || da > 31) return 0;
    return Date.UTC(y, mo - 1, da);
  }
  function itemDate(p) {
    if (p._date != null) return p._date;
    var d = 0;
    var t = String(p.time || '');
    var id = String(p.id || '');
    // 1) 快照自带的真实发布日期（KOOK 等），最可信
    if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(t)) {
      var parsed = Date.parse(t.slice(0, 10));
      if (!isNaN(parsed)) d = parsed;
    }
    // 2) X/Twitter 雪花 ID 还原的发帖时间（oi-/h3-x- 等）
    if (!d) d = dateFromSnowflake(id);
    // 3) 编号里写死的日期（wf-arc-YYMMDD / wf-own-xxxx-YYYYMMDD）
    //    只对明确带日期段的前缀解析；g-/lp-/hv- 这类老数据 ID 里的 6 位
    //    随机数字会被误读成 2035 年假日期、霸占「日期最新」前排，必须跳过。
    if (!d && /^(wf|kook|oi|h3)-/.test(id)) d = dateFromId(id);
    p._date = d || 0;
    return p._date;
  }
  function dateLabel(p) {
    var d = itemDate(p);
    return d ? new Date(d).toISOString().slice(0, 10) : '';
  }
  function freshness(p) {
    // 有日期的按日期倒序；没日期的保持原顺序、稳稳排在最后。
    return itemDate(p) || 1;
  }
  /* 最新收录的三个分类（KOOK 灵绘库） */
  // 最新收录（KOOK）：合并后 key 变成 "kook"（没有横杠），所以这里两个都要认
  function isNewCat(key) { return /^(kook(-|$)|zz-)/.test(String(key || '')); }
  /* 模型提示词（zz）：按模型分桶的公开图库，每个模型一个分类。
     行 = [id, title, body, cat, desc, cover, refs, time, videoUrl, modelLabel, mediaType, author]
     有 videoUrl 的行渲染成视频卡，其余是图片卡。 */
  function expandZZ(r) {
    var m = state.manifest;
    var c = (m.zzCats || {})[r[3]] || [r[9] || '其他模型', '🎨'];
    var isVid = r[10] === 'video';
    return {
      id: r[0], kind: isVid ? 'video' : 'image', gal: true,
      title: r[1], body: r[2], cat: r[3], catLabel: c[0], catIcon: c[1],
      desc: r[4], cover: r[5], refs: r[6] || [], time: r[7] || '',
      videoUrl: isVid ? (r[8] || '') : '', model: r[9], author: r[11] || '',
      lang: 'zh', type: isVid ? 'VIDEO' : 'IMAGE', dev: false,
      chars: r[2].length, isJson: false, license: '', url: '',
      source: 'zz', fb: 'assets/img/cat-others.jpg',
      silent: true      // 这批视频多为生成式静音片, 不显示"原声"徽标
    };
  }

  // Vibe Coding 行(14 字段): 尾缀 r[13]=media_type('image'/'video')决定渲染成图片卡还是视频卡
  function expandVibe(r) {
    var m = state.manifest;
    var c = (m.vibeCats || {})[r[3]] || ['Vibe Coding', '⚡'];
    var src = (m.sources || {})[r[10]] || ['', ''];
    var isVideo = (r[13] || 'video') !== 'image';
    return {
      id: r[0], title: r[1], body: r[2], cat: r[3], desc: r[4], cover: r[5],
      catLabel: c[0], catIcon: c[1], model: r[7], author: r[8], lang: r[9],
      license: src[0], url: src[1], source: r[10], refs: r[12] || [],
      dev: false, chars: (r[2] || '').length, isJson: looksJson(r[2]),
      fb: 'assets/img/cat-others.jpg',
      kind: isVideo ? 'video' : 'image', type: isVideo ? 'VIDEO' : 'IMAGE',
      videoUrl: isVideo ? r[6] : '', silent: false, bodyLang: r[11], gal: !isVideo
    };
  }
  // 开源 MiniMax H3 行(14 字段): 与 Vibe 同行结构, 分类表换成 h3Cats。
  // 数据只存相对媒体路径, 域名(config.js H3_MEDIA)在这里拼 —— 与 IMG_BASE 同款。
  function expandH3(r) {
    var m = state.manifest;
    var c = (m.h3Cats || {})[r[3]] || ['H3 案例', '⚡'];
    var src = (m.sources || {})[r[10]] || ['', ''];
    var isVideo = (r[13] || 'video') !== 'image';
    var h3base = (window.SITE_CONFIG && window.SITE_CONFIG.H3_MEDIA) || '';
    var h3u = function (p) {
      if (!p) return '';
      return /^https?:\/\//i.test(p) ? p : (h3base + p);
    };
    return {
      id: r[0], title: r[1], body: r[2], cat: r[3], desc: r[4], cover: h3u(r[5]),
      catLabel: c[0], catIcon: c[1], model: r[7], author: r[8], lang: r[9],
      license: src[0], url: src[1], source: r[10], refs: r[12] || [],
      dev: false, chars: (r[2] || '').length, isJson: looksJson(r[2]),
      fb: 'assets/img/cat-others.jpg',
      kind: isVideo ? 'video' : 'image', type: isVideo ? 'VIDEO' : 'IMAGE',
      videoUrl: isVideo ? h3u(r[6]) : '', silent: false, bodyLang: r[11], gal: !isVideo
    };
  }
  var EXPAND = { text: expandText, image: expandImage, video: expandVideo, gal: expandGal, zz: expandZZ, vibe: expandVibe, h3: expandH3 };

  /* ---------- 分类 ---------- */
  /* ---------- 人像性别识别（人像分类 &「人像（全部）」的 ♀/♂ 子筛选） ----------
     判断顺序：标题主语区(前 30 字) -> 标题全文 -> 提示词正文(去掉负面词，前 400 字)。
     正文兜底能把"标题没写男女、但提示词里写着 1girl / a woman"的条目也认出来，
     不然男/女视图里会漏掉一大半（用户反馈"分完类人怎么少了"的主因）。
     识别不出返回 ''，归到「全部」，不会漏掉任何条目。 */
  /* KOOK：数据里仍是 kook-yaoguang / kook-rumengsihuan 两个原始分类（每日同步脚本按栏目打标），
     这里在界面上折叠成一个「KOOK」芯片，点进去再用子筛选只看某个栏目。 */
  var KOOK_GROUP = 'kook';
  function isKookKey(k) { return /^kook-/.test(String(k || '')); }
  /* 即梦(jimeng-*): 独立数据源, 未登录公开探索页抓的图文作品。 */
  function isJimengKey(k) { return /^jimeng-/.test(String(k || '')); }
  // 即梦组内展示顺序: 人像 -> 平面设计 -> 电商 -> 其他(固定顺序, 不随条数变)
  function jimengRank(c) {
    var k = String((c && c.key) || '');
    if (k === JIMENG_PORTRAIT) return 0;   // 人像排最前(最常用)
    if (k === 'jimeng-平面设计') return 1;
    if (k === 'jimeng-电商') return 2;
    if (k === 'jimeng-其他') return 3;
    return 4;
  }
  function kookKeys() {
    var cats = (state.manifest && state.manifest.galCats) || {};
    return Object.keys(cats).filter(isKookKey);
  }
  function kookLabel(key) {
    var cats = (state.manifest && state.manifest.galCats) || {};
    return (cats[key] || [key])[0];
  }

  var PORTRAIT_ALL = '人像全部';
  var PORTRAIT_ALL_LABEL = '人像（全部）';
  var PORTRAIT_KEYS = { '人像写真': 1, '人像人物': 1, '人像动漫': 1 };
  function isPortraitCat(key) { return !!PORTRAIT_KEYS[key]; }

  /* 即梦·人像：即梦三个分类(平面设计/电商/其他)里画面主体是人的作品。
     它是"虚拟分类"——条目不搬走, 人像照仍在原分类里, 这里只是另一个视图,
     跟前端拿标题猜性别完全不同: 用的是抓取时逐张看画面打上的第 9/10 字段。 */
  var JIMENG_PORTRAIT = 'jimeng-人像';
  function isJimengPortraitKey(k) { return k === JIMENG_PORTRAIT; }
  function isJimengPortraitItem(p) { return p.jimeng === true && p.portraitFlag === 1; }
  // 标题里明确是"人"的词 —— 用来把散落在其他分类里的人物图也收进「人像（全部）」
  var PERSON_TITLE = new RegExp(
    '女人|男人|女孩|男孩|女性|男性|少女|少年|女士|先生|模特|新娘|新郎|老人|小孩|儿童|婴儿|' +
    '姑娘|小伙|夫人|王子|公主|女王|国王|战士|仙女|精灵|舞者|歌手|演员|人物|人像|肖像|自拍|' +
    '美女|帅哥|女神|小姐姐|老板娘|护士|教师|老师|医生|警察|军人|白领|学生|' +
    'woman|women|man\\b|men\\b|girl|boy|female|male|model|lady|gentleman|' +
    'portrait|selfie|headshot|person|people|human', 'i');
  function titleHasPerson(p) {
    if (p._pt != null) return p._pt;
    p._pt = PERSON_TITLE.test(String(p.title || '').slice(0, 40));
    return p._pt;
  }
  function isPortraitItem(p) {
    return isPortraitCat(p.cat) || titleHasPerson(p);
  }

  var FEM_WORDS = ['女','女孩','女人','女性','少女','女士','她','新娘','妈妈','母亲','姐姐','妹妹','阿姨','姑娘','奶奶','外婆','女儿','嫂','美女','女神','女仆','妻子','老婆','女生','大小姐','御姐','woman','women','girl','female','lady','she','her','bride','actress','princess','queen','mom','mother'];
  var MAS_WORDS = ['男','男孩','男人','男性','少年','先生','他','新郎','爸爸','父亲','哥哥','弟弟','叔叔','爷爷','儿子','小伙','男子','男生','帅哥','大叔','老头','大爷','爷爷','man','men','boy','male','gentleman','he','his','groom','actor','prince','king','dad','father'];
  function hasWord(text, words) {
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      // 英文词用词边界，避免 "she" 命中 "sheer"、"he" 命中 "the"
      if (/^[a-z]+$/i.test(w)) {
        if (new RegExp('\\b' + w + '\\b', 'i').test(text)) return true;
      } else if (text.indexOf(w) !== -1) return true;
    }
    return false;
  }
  function detectGender(title) {
    var t = String(title || '');
    // 取主语区（前 30 字）优先判断，避免句尾附带的人名/亲属干扰
    var head = t.slice(0, 30);
    var fHead = hasWord(head, FEM_WORDS), mHead = hasWord(head, MAS_WORDS);
    if (fHead && !mHead) return 'F';
    if (mHead && !fHead) return 'M';
    if (fHead && mHead) {
      // 两者都在主语区：取最先出现的位置
      var fp = -1, mp = -1, i, w;
      for (i = 0; i < FEM_WORDS.length; i++) {
        w = FEM_WORDS[i];
        var fi = /^[a-z]+$/i.test(w) ? head.toLowerCase().search(new RegExp('\\b' + w.toLowerCase() + '\\b')) : head.indexOf(w);
        if (fi >= 0 && (fp < 0 || fi < fp)) fp = fi;
      }
      for (i = 0; i < MAS_WORDS.length; i++) {
        w = MAS_WORDS[i];
        var mi = /^[a-z]+$/i.test(w) ? head.toLowerCase().search(new RegExp('\\b' + w.toLowerCase() + '\\b')) : head.indexOf(w);
        if (mi >= 0 && (mp < 0 || mi < mp)) mp = mi;
      }
      return fp >= 0 && fp <= mp ? 'F' : 'M';
    }
    // 主语区没有，再看全文（缩小误判风险：全文同时出现时仍按先出现者）
    var fAll = hasWord(t, FEM_WORDS), mAll = hasWord(t, MAS_WORDS);
    if (fAll && !mAll) return 'F';
    if (mAll && !fAll) return 'M';
    return '';
  }
  // 正文兜底：先剥掉负面提示词段（--no / negative prompt / 负面提示词）
  function detectGenderBody(body) {
    var b = String(body || '');
    if (!b) return '';
    b = b.split(/--no\b|negative\s*prompt|负面提示词|负面词/i)[0].slice(0, 400);
    if (!b) return '';
    var g = detectGender(b);
    if (g) return g;
    // 二次元/写实提示词常见的数量标签
    if (/\b\d+\s*girls?\b|\bsolo\s+girl|\b1girl\b|\bfemale\b/i.test(b)) return 'F';
    if (/\b\d+\s*boys?\b|\bsolo\s+boy|\b1boy\b|\bmale\b/i.test(b)) return 'M';
    return '';
  }
  function genderOf(p) {
    if (p._g != null) return p._g;
    /* 即梦条目用抓取时的画面判定结果（第 10 字段），不再拿标题猜：
       人像照的标题常常是"南宫婉，质感，细闪珠光…"这种纯风格词，靠文本会把
       男女判反或判漏。数据层没给出结论的仍回落到文本识别。 */
    if (p.jimeng && p.portraitFlag === 1) {
      p._g = p.pgender || '';
      return p._g;
    }
    var g = detectGender(p.title) || detectGenderBody(p.body);
    p._g = g;
    return g;
  }

  function currentCats() {
    var src = catMap();
    var cnt = {};
    pool().forEach(function (p) { cnt[p.cat] = (cnt[p.cat] || 0) + 1; });
    var out = Object.keys(cnt).map(function (k) {
      return { key: k, label: (src[k] || ['其他'])[0], icon: (src[k] || ['', '✨'])[1], n: cnt[k] };
    });
    out.sort(function (a, b) { return b.n - a.n; });
    return out;
  }

  var CHIP_TITLE = {
    'jimeng-人像': '即梦三个分类里的人像视图（逐张看画面判定，不是靠标题猜）· 点进去可按 ♀ / ♂ 筛',
    'kook': 'KOOK（瑶光 / 如梦似幻 合在这里，点进去可再按栏目筛）',
    'GPT Image': 'GPT 系列全部合并在这里（GPT Image / 2 / 2.5 / 2.6 / GPT-6 Astra）'
  };
  /* 模型提示词页的分类栏：九十多个模型塞不进一排 chip，改用「下拉选择 + 热门快捷」。
     选中后把剩余分片并发拉完（模型分散在各个分片里，必须全扫才筛得全）。 */
  /* 原生 select 在深色主题下会弹出白底浅灰字，看不清；分类栏又是 overflow:hidden，
     所以把自定义面板挂到 body 上用 fixed 定位，并自动判断向上/向下展开。 */
  function closeZZMenu() {
    var m = document.getElementById('zzModelMenu');
    if (m) m.hidden = true;
    var b = document.getElementById('zzModelSel');
    if (b) { b.setAttribute('aria-expanded', 'false'); b.classList.remove('open'); }
  }
  function placeZZMenu(btn, menu) {
    var r = btn.getBoundingClientRect();
    var margin = 10, gap = 8;
    var w = Math.min(430, window.innerWidth - margin * 2, Math.max(310, r.width + 140));
    menu.style.width = w + 'px';
    menu.style.left = Math.max(margin, Math.min(r.left, window.innerWidth - w - margin)) + 'px';
    var maxH = Math.min(560, Math.max(200, window.innerHeight * 0.66));
    var below = window.innerHeight - r.bottom - gap - margin;
    if (below < 180 && r.top > below) {
      var hUp = Math.min(maxH, Math.max(180, r.top - gap - margin));
      menu.style.maxHeight = hUp + 'px';
      menu.style.top = Math.max(margin, r.top - hUp - gap) + 'px';
    } else {
      menu.style.maxHeight = Math.min(maxH, Math.max(180, below)) + 'px';
      menu.style.top = (r.bottom + gap) + 'px';
    }
    // 最后再收一次口：无论向上还是向下，都不能超出可视区域
    var topPx = parseFloat(menu.style.top) || margin;
    var room = window.innerHeight - topPx - margin;
    if (parseFloat(menu.style.maxHeight) > room) {
      menu.style.maxHeight = Math.max(120, room) + 'px';
    }
  }
  /* 原来的图片模型入口：在画廊里是 GPT Image / 瑶光 / 如梦似幻 三个独立分类。
     这里再加一排快捷入口，点了直接回到画廊对应分类——新增页签不覆盖老板块。 */
  var ZZ_IMG_MODELS = ['GPT Image', 'kook-yaoguang', 'kook-rumengsihuan'];
  function buildZZBar() {
    closeZZMenu();
    var oldMenu = document.getElementById('zzModelMenu');
    if (oldMenu && oldMenu.parentNode) oldMenu.parentNode.removeChild(oldMenu);
    var man = state.manifest || {};
    var list = man.zzModels || [];
    var total = man.zzCount || 0;
    var hot = list.slice(0, 8);
    var cur = null;
    for (var i = 0; i < list.length; i++) { if (list[i].k === state.cat) { cur = list[i]; break; } }
    var curText = cur ? (cur.label + ' · ' + fmtNum(cur.n)) : ('全部模型 · ' + fmtNum(total));
    var gcats = man.galCats || {};
    var gcnt = ((man.catCounts || {}).gal) || {};
    var html = '<div class="zz-wrap"><div class="zz-bar">' +
      '<div class="zz-pick" id="zzPick"><span class="zz-pick-label">🤖 选模型</span>' +
      '<button type="button" class="zz-pick-value" id="zzModelSel" aria-haspopup="listbox" aria-expanded="false" ' +
      'title="' + esc(curText) + '"><span class="zz-pick-text">' + esc(curText) + '</span>' +
      '<span class="zz-pick-arrow">▾</span></button></div>' +
      '<div class="zz-hot">' + hot.map(function (x) {
        return '<button class="chip' + (state.cat === x.k ? ' active' : '') + '" data-cat="' + esc(x.k) + '">' +
          esc(x.icon) + ' ' + esc(x.label) + '<span class="cnt">' + fmtNum(x.n) + '</span></button>';
      }).join('') + '</div></div>' +
      '<div class="zz-imgmodels"><span class="chip-group-label">🖼️ 图片模型</span>' +
      ZZ_IMG_MODELS.map(function (k) {
        var c = gcats[k] || [k, '🖼️'];
        return '<button type="button" class="zz-img-chip" data-galcat="' + esc(k) + '">' +
          esc(c[1]) + ' ' + esc(c[0]) + '<span class="cnt">' + fmtNum(gcnt[k] || 0) + '</span></button>';
      }).join('') + '</div></div>';
    var box = $('#categoriesScroll');
    box.innerHTML = html;

    var menu = document.createElement('div');
    menu.className = 'zz-menu';
    menu.id = 'zzModelMenu';
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;
    menu.innerHTML =
      '<button type="button" class="zz-opt' + (!state.cat ? ' selected' : '') + '" role="option" ' +
      'aria-selected="' + (!state.cat ? 'true' : 'false') + '" data-cat="">' +
      '<span class="zz-opt-name">全部模型</span><span class="zz-opt-count">' + fmtNum(total) + '</span></button>' +
      list.map(function (x) {
        var on = state.cat === x.k;
        return '<button type="button" class="zz-opt' + (on ? ' selected' : '') + '" role="option" ' +
          'aria-selected="' + (on ? 'true' : 'false') + '" data-cat="' + esc(x.k) + '">' +
          '<span class="zz-opt-name">' + esc(x.icon) + ' ' + esc(x.label) + '</span>' +
          '<span class="zz-opt-count">' + fmtNum(x.n) + '</span></button>';
      }).join('');
    document.body.appendChild(menu);

    var btn = $('#zzModelSel');
    btn.onclick = function (e) {
      e.stopPropagation();
      if (!menu.hidden) { closeZZMenu(); return; }
      placeZZMenu(btn, menu);
      menu.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      btn.classList.add('open');
      var on = menu.querySelector('.zz-opt.selected');
      if (on) menu.scrollTop = Math.max(0, on.offsetTop - menu.clientHeight / 2 + on.offsetHeight / 2);
    };
    menu.onclick = function (e) {
      var o = e.target.closest ? e.target.closest('.zz-opt') : null;
      if (!o) return;
      e.stopPropagation();
      closeZZMenu();
      pickZZ(o.getAttribute('data-cat'));
    };
    box.querySelectorAll('.chip').forEach(function (b) {
      b.onclick = function () { pickZZ(b.dataset.cat); };
    });
    box.querySelectorAll('.zz-img-chip').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-galcat');
        switchTab('gal');
        if (k) selectCat(k);
      };
    });
    if ($('#popularLinks')) $('#popularLinks').innerHTML = '';
  }

  function pickZZ(key) {
    state.cat = key || '';
    state.page = 1;
    apply();
    if (!state.done.zz) streamChunks('zz', true);
    buildZZBar();          // 刷新选中态
  }

  function buildCategories() {
    if (state.tab === 'zz') { buildZZBar(); return; }
    // 收藏库没有分类芯片, 只有「图片 / 视频」切换栏
    if (state.tab === 'fav') {
      $('#categoriesScroll').innerHTML = '';
      syncFavBar();
      return;
    }
    syncFavBar();
    var src = catMap();
    var cnt = (state.manifest && state.manifest.catCounts[state.tab]) || {};
    var keys = Object.keys(src);
    var total = 0;
    keys.forEach(function (k) { total += (cnt[k] || 0); });
    // 人像组固定顺序: 「人像（全部）」在最前，再接 写真→人物→动漫，作为一组排在「综合精选」之后
    var PORTRAIT_ORDER = { '人像全部': -1, '人像（全部）': -1, '人像写真': 0, '人像人物': 1, '人像动漫': 2 };
    function isPortrait(c) { return Object.prototype.hasOwnProperty.call(PORTRAIT_ORDER, c.label) || Object.prototype.hasOwnProperty.call(PORTRAIT_ORDER, c.key); }
    function portraitRank(c) { return PORTRAIT_ORDER[c.label] != null ? PORTRAIT_ORDER[c.label] : PORTRAIT_ORDER[c.key]; }
    var items = keys.map(function (k) {
      return { key: k, label: src[k][0], icon: src[k][1], n: cnt[k] || 0 };
    });
    // 「人像（全部）」不是真分类：它跨全部 42 个分类抓人物图，专门给 ♀/♂ 筛选当池子。
    // 条数来自 manifest.portraitAllCount（数据侧统计），不参与「全部」的总数求和。
    if (state.tab === 'gal') {
      // 即梦·人像：即梦三个分类里的人像视图（条数来自数据层逐张判定）
      var jpTotal = (state.manifest && state.manifest.jimengPortraitCount) || 0;
      if (jpTotal) items.push({
        key: JIMENG_PORTRAIT, label: '即梦·人像', icon: '👤', n: jpTotal, virtual: true, jimengPortrait: true
      });
      var paTotal = (state.manifest && state.manifest.portraitAllCount) || 0;
      if (paTotal) items.push({ key: PORTRAIT_ALL, label: PORTRAIT_ALL_LABEL, icon: '👤', n: paTotal, virtual: true });
      // KOOK：把瑶光 / 如梦似幻两个键折叠成一个芯片（条数合计）
      var kk = kookKeys();
      if (kk.length) {
        var kn = 0;
        kk.forEach(function (k) { kn += cnt[k] || 0; });
        // 保留原来的「瑶光 / 如梦似幻」独立芯片（这是用户熟悉的图片模型入口），
        // 只在最后额外补一个 KOOK 汇总入口，不再把两者折叠掉。
        items.push({ key: KOOK_GROUP, label: 'KOOK', icon: '🎨', n: kn, virtual: true, kook: true });
      }
    }
    items.sort(function (a, b) {
      // 「综合精选」第一；其后人像组(写真→人物→动漫)连续排列；再是最新收录；其余按条数降序。
      function rank(c) {
        if (c.key === '综合精选' || c.label === '综合精选') return 0;
        if (isJimengKey(c.key)) return 1;   // 「即梦·人像」也在即梦组内(组内排第一)
        if (isPortrait(c)) return 2;
        if (isNewCat(c.key)) return 3;
        return 4;
      }
      var d = rank(a) - rank(b);
      if (d) return d;
      if (isPortrait(a) && isPortrait(b)) return portraitRank(a) - portraitRank(b);
      // 即梦组内固定顺序: 人像 -> 平面设计 -> 电商 -> 其他(不按条数排)
      if (isJimengKey(a.key) && isJimengKey(b.key)) return jimengRank(a) - jimengRank(b);
      return b.n - a.n;
    });

    var html = '<button class="chip active" data-cat="">全部<span class="cnt">' + fmtNum(total) + '</span></button>';
    var newLabelDone = false, portraitLabelDone = false, jimengLabelDone = false;
    items.forEach(function (c) {
      var isNew = isNewCat(c.key);
      if (isJimengKey(c.key) && !jimengLabelDone) {
        html += '<span class="chip-group-label">✨ 即梦AI</span>';
        jimengLabelDone = true;
      }
      if (isPortrait(c) && !portraitLabelDone) {
        html += '<span class="chip-group-label">👤 人像</span>';
        portraitLabelDone = true;
      }
      if (isNew && !newLabelDone) {
        html += '<span class="chip-group-label">🆕 最新收录</span>';
        newLabelDone = true;
      }
      html += '<button class="chip' + (isNew ? ' is-new' : '') + (c.virtual ? ' is-virtual' : '') +
        '" data-cat="' + esc(c.key) + '"' +
        (CHIP_TITLE[c.key] ? ' title="' + esc(CHIP_TITLE[c.key]) + '"' : '') + '>' +
        c.icon + ' ' + esc(c.label) + '<span class="cnt">' + fmtNum(c.n) + '</span></button>';
    });
    var box = $('#categoriesScroll');
    box.innerHTML = html;
    // 重建芯片后把当前分类的选中态还原: 以前统一落在「全部」上,
    // 数据刷新 / 重绘时选中态会莫名跳回「全部」, 列表却还在按分类筛。
    box.querySelectorAll('.chip').forEach(function (x) {
      x.classList.toggle('active', (x.dataset.cat || '') === (state.cat || ''));
    });
    box.onclick = function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      box.querySelectorAll('.chip').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      state.cat = b.dataset.cat;
      state.page = 1;
      state.kookSub = '';          // 换分类时栏目筛选复位
      syncGenderBar();
      syncKookBar();
      apply();
      /* 先拉该分类的「首屏包」(单个小文件, 1~2 秒就有图), 再在后台按分片慢慢补全。
         全程不遮罩: 没数据时显示"正在加载该分类", 有数据就画, 条数持续增长。 */
      if (state.cat) {
        var t0 = state.tab, c0 = state.cat;
        catWait[catKey(t0, c0)] = 1;   // 首屏包还在路上, 界面要显示"正在加载该分类"
        // 后台预取的大分片立刻停: 不然 20KB 的分类包会被饿到十几秒(线上实测过)
        stopStream(t0);
        if (t0 === 'gal') {
          var man = state.manifest;
          var cpMap = (man && man.galCatPack) || {};
          // KOOK 是"折叠"出来的分类：要把它下面每个栏目的首屏包都拉一遍
          var pks = c0 === KOOK_GROUP
            ? kookKeys().map(function (k) { return cpMap[k]; }).filter(Boolean)
            : (c0 === JIMENG_PORTRAIT
              // 即梦·人像有自己的跨分类人像包（数据层产出），比 cp_* 更全
              ? [(man && man.jimengPortraitPack) || 'jimeng_portrait']
              : (cpMap[c0] ? [cpMap[c0]] : []));
          pauseWarmup();   // 用户点了分类: 立刻掐掉后台预热, 把 6 个 CDN 连接让给"被点的分类包"
          var after = function () {
            if (state.tab === t0 && state.cat === c0) pullForCat(t0, c0);
            else delete catWait[catKey(t0, c0)];
            resumeWarmupSoon(6000);   // 补分片先跑, 6s 后再续后台预热(不与补分片抢连接)
          };
          // 先等首屏包(单文件), 到了再补分片 —— 否则两个请求抢带宽, 首屏反而更慢
          if (pks.length) {
            var left = pks.length;
            pks.forEach(function (nm) {
              loadPack(t0, nm, 'gal', c0, function () { if (--left <= 0) after(); });
            });
          } else after();
        } else if (!state.done[t0]) {
          // 视频/文本等页签分片少(几个到几十个), 直接后台并发拉完, 边拉边刷
          streamChunks(t0, true);
        }
      } else if (!state.done[t0] && state.chunks[t0] < autoLimit(t0)) {
        // 回到「全部」: 后台预取可能被之前的分类点击掐过, 这里续上(只补到上限)
        streamChunks(t0);
      }
    };

    syncKookBar();
    $('#popularLinks').innerHTML = items.filter(function (c) { return !c.virtual; }).slice(0, 9).map(function (c) {
      return '<a href="#" data-q="' + esc(c.label) + '">' + c.icon + ' ' + esc(c.label) + '</a>';
    }).join('');
    $('#popularLinks').onclick = function (e) {
      var a = e.target.closest('a[data-q]');
      if (!a) return;
      e.preventDefault();
      $('#searchInput').value = a.dataset.q;
      state.q = a.dataset.q; state.page = 1; apply();
    };
  }

  // 按分类 key 选中某个 chip（找不到就直接按 key 筛）
  /* 性别栏只在该分类是人像时显示；切换走时重置到「全部」，避免残留筛选导致空结果 */
  function syncGenderBar() {
    var bar = $('#genderBar');
    if (!bar) return;
    var show = state.tab === 'gal' &&
      (state.cat === PORTRAIT_ALL || state.cat === JIMENG_PORTRAIT || isPortraitCat(state.cat));
    bar.hidden = !show;
    /* 口径写清楚：即梦·人像是逐张看画面判定的，其他人像分类仍是标题+提示词识别。
       用户看到"识别不出"时不至于以为是漏数据。 */
    var hint = bar.querySelector('.gender-bar-hint');
    if (hint) hint.textContent = state.cat === JIMENG_PORTRAIT
      ? '按画面逐张判定（不是靠标题猜）· 多人 / 背影 / 剪影不判男女，保留在「全部」'
      : '按标题 + 提示词智能识别，识别不出的保留在「全部」';
    if (!show && state.gender) {
      state.gender = '';
      var g = $('#genderGroup');
      if (g) g.querySelectorAll('button').forEach(function (x, i) { x.classList.toggle('active', i === 0); });
    }
  }

  /* KOOK 栏目子筛选：只在 KOOK 分类下出现（全部 / 瑶光 / 如梦似幻…按钮由 manifest 动态生成） */
  function syncKookBar() {
    var bar = $('#kookBar');
    if (!bar) return;
    var show = state.tab === 'gal' && state.cat === KOOK_GROUP;
    bar.hidden = !show;
    if (!show) { state.kookSub = ''; return; }
    var box = $('#kookGroup');
    if (!box) return;
    var html = '<button data-sub=""' + (state.kookSub ? '' : ' class="active"') + '>全部</button>';
    kookKeys().forEach(function (k) {
      html += '<button data-sub="' + esc(k) + '"' + (state.kookSub === k ? ' class="active"' : '') + '>' +
        esc(kookLabel(k)) + '</button>';
    });
    box.innerHTML = html;
  }

  function selectCat(key) {
    var box = $('#categoriesScroll');
    var b = box.querySelector('.chip[data-cat="' + esc(key || '') + '"]');
    if (b) { b.click(); return; }
    state.cat = key || ''; state.page = 1; syncGenderBar(); apply();
  }

  /* ---------- 过滤 ---------- */
  /* 收藏库视图: 只按 图片/视频 + 搜索词筛, 排序默认按收藏时间倒序 */
  function applyFav() {
    refreshFavPool();
    var q = state.q.trim().toLowerCase();
    var qs = q ? q.split(/\s+/).filter(Boolean) : [];
    var list = state.fav.filter(function (p) {
      if (p.kind !== state.favKind) return false;
      if (!qs.length) return true;
      var hay = (p.title + ' ' + p.body + ' ' + (p.catLabel || '') + ' ' +
        (p.desc || '') + ' ' + (p.model || '')).toLowerCase();
      for (var i = 0; i < qs.length; i++) if (hay.indexOf(qs[i]) === -1) return false;
      return true;
    });
    if (state.sort === 'long') list.sort(function (a, b) { return b.chars - a.chars; });
    else if (state.sort === 'short') list.sort(function (a, b) { return a.chars - b.chars; });
    else if (state.sort === 'default') list.sort(function (a, b) { return (a.favAt || 0) - (b.favAt || 0); });
    state.list = list;
    render();
  }
  function apply() {
    if (state.tab === 'fav') { applyFav(); return; }
    var q = state.q.trim().toLowerCase();
    // 多词搜索按"空格分词、全部命中"处理（原来整串匹配，"女性 肖像"这种会 0 条）
    var qs = q ? q.split(/\s+/).filter(Boolean) : [];
    var rep = loadReports();
    var recat = rep.recat;
    var listSeen = {};
    var list = pool().filter(function (p) {
      if (listSeen[p.id]) return false;   // 同一张图只出现一次
      listSeen[p.id] = 1;
      // 本地举报：已隐藏的直接不显示
      if (isHiddenId(p.id)) return false;
      // 本地纠错：用户把这图转移到别的分类后，按"有效分类"判断
      var effCat = recat[p.id] || p.cat;
      // 「人像（全部）」= 跨全部分类的人像池（人像三类 + 其他分类里标题明确是人物的图）
      // 注意：被本地转移过的图必须严格按"目标分类"判定 —— 不能再靠标题兜底，
      // 否则转移到插画漫画后仍会因标题里有"女人/女孩"留在本视图（用户看到的 bug）。
      if (state.cat === JIMENG_PORTRAIT) {
        // 即梦·人像 = 即梦三个分类里「画面主体是人」的作品（数据层第 9 字段）
        if (!isJimengPortraitItem(p)) return false;
      } else if (state.cat === PORTRAIT_ALL) {
        if (recat[p.id]) {
          if (!isPortraitCat(effCat)) return false;
        } else if (!isPortraitItem(p)) return false;
      } else if (state.cat === KOOK_GROUP) {
        if (!isKookKey(effCat)) return false;
        if (state.kookSub && effCat !== state.kookSub) return false;
      } else if (state.cat && effCat !== state.cat) return false;
      // 男/女子筛选：识别不出的（''）只在「全部」显示，男/女视图里排除
      if (state.gender && genderOf(p) !== state.gender) return false;
      if (state.onlyRefs) {
        // 灵感画廊现在只装图片提示词，视频提示词在独立页签里。
        // 这里仍留一道兜底：画廊里只认带 gal 标记的图片条目。
        if (state.tab === 'gal' && !p.gal) return false;
        if (!(p.refs && p.refs.length)) return false;
      }
      if (state.tab !== 'gal' && state.lang && p.lang !== state.lang) return false;
      if (!qs.length) return true;
      var hay = (p.title + ' ' + p.body + ' ' + p.catLabel + ' ' + (p.author || '') + ' ' +
        (p.desc || '') + ' ' + (p.model || '')).toLowerCase();
      for (var qi = 0; qi < qs.length; qi++) {
        if (hay.indexOf(qs[qi]) === -1) return false;
      }
      return true;
    });
    if (state.sort === 'newest') list.sort(function (a, b) { return freshness(b) - freshness(a); });
    else if (state.sort === 'long') list.sort(function (a, b) { return b.chars - a.chars; });
    else if (state.sort === 'short') list.sort(function (a, b) { return a.chars - b.chars; });
    // 被本地转移到别的分类的条目：浅拷贝并更新分类标签，保证卡片上显示的分类与所在分类一致
    var hasRecat = false;
    for (var _k in recat) { hasRecat = true; break; }
    if (hasRecat) {
      var cmap = (state.manifest && state.manifest.galCats) || catMap();
      list = list.map(function (p) {
        var rc = recat[p.id];
        if (!rc) return p;
        var cm = cmap[rc] || [rc, '✨'];
        var q = {};
        for (var k in p) q[k] = p[k];
        q.cat = rc; q.catLabel = cm[0]; q.catIcon = cm[1] || '✨';
        return q;
      });
    }
    state.list = list;
    render();
  }

  /* ---------- 卡片 ---------- */
  // 文本提示词的封面徽标（语言 / JSON / 开发向）
  function textBadges(p) {
    var b = '<span class="badge ' + (p.lang === 'zh' ? 'lang-zh' : 'lang-en') + '">' +
      (p.lang === 'zh' ? '中文' : 'EN') + '</span>';
    if (p.isJson) b += '<span class="badge json">JSON</span>';
    if (p.dev) b += '<span class="badge dev">DEV</span>';
    return b;
  }
  // 画廊/视频卡片：图片与视频都按真实比例完整展示，
  // 不裁切；标题与分类改成悬停浮层。文本提示词没有封面图，保留原来的信息块。
  function cardHtml(p, idx) {
    var fb = p.fb || ('assets/img/cat-' + p.cat + '.jpg');
    var isVid = p.kind === 'video' && p.videoUrl;
    var flowVid = isVid && !p.cover;      // 没海报图: 视频本体当封面, 比例由视频自己决定
    var ar = '3 / 4';
    // 首屏前 8 张给高优先级并立即加载, 其余懒加载 —— 不然一屏金色渐变要等好几秒才出图
    var eager = (idx || 0) < 8;
    var inner = '';
    if (flowVid) {
      // 视频本体当封面（按视频真实比例撑高）；万一视频加载不出来就退回分类图，
      // 不留空白块
      /* 无封面片：先把视频当封面用。src 不在这里写死 —— 由 loadVisibleVideos()
         在卡片快滚进视野时才挂上，否则一进「热门视频」就几十条 mp4 同时拉元数据，
         首屏会被拖慢。#t=0.1 让浏览器在没自动播放时也显示一帧画面，不是黑块。 */
      inner = '<video class="cover-flow" muted loop playsinline preload="none" referrerpolicy="no-referrer" ' +
        'data-src="' + esc(coverUrl(p.videoUrl) + '#t=0.1') + '"' +
        ' onerror="this.style.display=\'none\';var w=this.parentNode;' +
        'w.classList.add(\'has-img\');w.style.backgroundImage=\'url(' + esc(fb) + ')\';' +
        'w.style.backgroundSize=\'cover\';w.style.backgroundPosition=\'center\'"></video>';
    } else if (p.cover) {
      // 封面按真实宽高比撑开容器（加载完成覆写 --ar），所以图片是完整展示而不是裁切。
      // referrerpolicy: 有的图床(openimages)带第三方 referer 会 403, 必须去掉。
      // 后面的 cat-icon 是兜底占位: 图彻底加载不出来时 has-img 被移除, 露出渐变+图标。
      var lazyOn = window.BR_SETTINGS ? window.BR_SETTINGS.lazy !== false : true;
      inner = '<img class="cover"' + (eager ? ' fetchpriority="high"' : (lazyOn ? ' loading="lazy"' : ' loading="eager"')) +
        ' src="' + esc(coverUrl(p.cover)) + '"' +
        ' data-orig="' + esc(coverUrl(p.cover)) + '" referrerpolicy="no-referrer"' +
        ' onload="this.parentNode.classList.add(\'has-img\');' +
        'var r=this.naturalWidth/this.naturalHeight;' +
        'if(r>0.1&&r<10)this.style.aspectRatio=r.toFixed(4)"' +
        ' onerror="window.__imgFail&&window.__imgFail(this)" />' +
        '<span class="cat-icon">' + esc(p.catIcon || '✨') + '</span>';
      if (isVid) {
        inner += '<video class="hovervid" muted loop playsinline preload="none" referrerpolicy="no-referrer" data-src="' +
          esc(coverUrl(p.videoUrl)) + '"></video>';
      }
    } else {
      inner = '<span class="cat-icon">' + esc(p.catIcon || '✨') + '</span>';
    }
    var cover = '<div class="card-cover' + (flowVid ? ' auto-ar' : '') + '"' +
      ' style="background:' + grad(p.id) + ';--ar:' + ar + '">' +
      inner +
      (isVid ? '<span class="play-btn"></span>' : '') +
      (isVid && !p.silent ? '<span class="audio-badge" title="这条带原声">🔊</span>' : '') +
      (p.kind === 'text' ? '' :
        '<button class="fav-btn' + (isFav(p.id) ? ' is-fav' : '') + '" type="button" data-fav="' + esc(p.id) + '" ' +
        'title="' + (isFav(p.id) ? '取消收藏' : '收藏') + '" aria-label="收藏">' + (isFav(p.id) ? '★' : '☆') + '</button>') +
      '<button class="report-flag" type="button" data-report="' + esc(p.id) + '" ' +
        'title="举报 / 纠错" aria-label="举报这张图">' +
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" stroke="none" aria-hidden="true">' +
        '<path d="M4 2.5v19a1 1 0 0 0 2 0v-7h13.2a.8.8 0 0 0 .66-1.25L17.2 9l2.66-4.25A.8.8 0 0 0 19.2 3.5H6a1 1 0 0 1-1-1z"/></svg></button>' +
      (p.kind === 'text' ? textBadges(p) :
        '<span class="tile-overlay"><b class="tile-title">' + esc(p.title) + '</b>' +
        '<i class="tile-cat">' + esc(p.catLabel) + '</i></span>') +
      '</div>';

    /* 卡片下方常显文字：标题 + 提示词 + 分类。
       最新收录的三类（Gpt Image / 瑶光 / 如梦似幻）不截断，提示词整段显示。 */
    var full = isNewCat(p.cat);
    var promptText = String(p.body || p.desc || p.title || '').replace(/\s+/g, ' ').trim();
    /* 最新收录三类的 title 就是提示词开头，卡片上不再重复写标题；
       提示词原文整段进 DOM（不是截断），长文先折叠 5 行，点「展开全文」就地看全文。 */
    var titleHtml = full ? '' : '<h3 class="card-title">' + esc(p.title || p.catLabel) + '</h3>';
    var needFold = full && promptText.length > 110;
    var body = '<div class="card-body">' + titleHtml +
      '<div class="card-excerpt' + (full ? ' full-prompt' : '') + (needFold ? ' can-fold' : '') + '">' +
        esc(full ? promptText : excerpt(promptText, 150)) + '</div>' +
      (needFold ? '<button class="fold-btn" type="button" data-chars="' + p.chars + '">展开全文 · ' +
        fmtNum(p.chars) + ' 字</button>' : '') +
      '<div class="card-foot"><span class="cat-tag">' + esc(p.catLabel) + '</span>' +
        (p.kind === 'video' ? '<span>▶ 视频</span>' : '') +
        '<span class="chars">' + (dateLabel(p) ? esc(dateLabel(p).slice(2)) + ' · ' : '') +
        fmtNum(p.chars) + ' 字</span></div>' +
    '</div>';
    return '<div class="prompt-card" data-id="' + esc(p.id) + '">' + cover + body + '</div>';
  }

  function render() {
    var shown = state.list.slice(0, state.page * PAGE_SIZE);
    $('#grid').innerHTML = shown.map(function (p, i) { return cardHtml(p, i); }).join('');
    var ck = state.cat ? catKey(state.tab, state.cat) : '';
    // 还在补数据: 搜索没拉全, 或分类没拉全(gallery 按分片补, 其他页签整页拉)。
    // catWait 覆盖"点了分类、首屏包还在路上"那 1~2 秒, 不然界面会閃"没有匹配的提示词"。
    // 刚切过来的页签可能一条都还没有(先重绘再加载), 这时也必须显示"加载中"。
    var tabPoolEmpty = !(state[state.tab] || []).length;
    var stillLoading = !state.done[state.tab] &&
      (tabPoolEmpty || !!state.q.trim() || (!!state.cat && (state.tab !== 'gal' || !!catPulling[ck] || !!catWait[ck])));
    var empty = $('#empty');
    if (state.list.length) {
      empty.style.display = 'none';
    } else {
      empty.style.display = '';
      // 分类/搜索的数据可能还在后面的分片里 —— 说清楚"在加载", 别让用户以为分类是空的
      empty.innerHTML = state.tab === 'fav'
        ? (state.q.trim()
          ? '<strong>收藏里没有匹配的条目</strong>换个关键词试试'
          : '<strong>这里还没有收藏</strong>去灵感画廊 / 视频页签，点卡片左上角的 ☆ 就能收藏；收藏保存在本机浏览器')
        : stillLoading
        ? (tabPoolEmpty && !state.cat
          ? '<strong>正在加载…</strong>首次打开这个页签要先拉一批数据，马上就到'
          : '<strong>正在加载该分类…</strong>数据还在后面的分片里，拉到就自动显示，稍等一下')
        : '<strong>没有匹配的提示词</strong>换个关键词或分类试试';
    }
    $('#loadMoreWrap').style.display = shown.length < state.list.length ? '' : 'none';
    // 条数要说老实: 分类 chip 上那个数是全量(比如 1335), 这里只是已经拉到的。
    // 分批拉取(首屏包 120 + 分片补到 240)是为了不把带宽占满, 差额标出来,
    // 想要更多可以点「加载更多」。不然用户会以为数据丢了。
    var catTotal = 0;
    if (state.cat === PORTRAIT_ALL) {
      catTotal = (state.manifest && state.manifest.portraitAllCount) || 0;
    } else if (state.cat === JIMENG_PORTRAIT) {
      catTotal = (state.manifest && state.manifest.jimengPortraitCount) || 0;
    } else if (state.cat === KOOK_GROUP) {
      var kc = (state.manifest && state.manifest.catCounts && state.manifest.catCounts.gal) || {};
      kookKeys().forEach(function (k) { catTotal += kc[k] || 0; });
    } else if (state.tab === 'zz' && !state.cat && state.manifest && state.manifest.zzCount) {
      catTotal = state.manifest.zzCount;
    } else if (state.cat && state.manifest && state.manifest.catCounts) {
      catTotal = (state.manifest.catCounts[state.tab] || {})[state.cat] || 0;
    }
    // 选了性别时条数就只说"筛出来多少"，别写"/共 2813 条"（会被误以为数据丢了）
    var tail = (!state.gender && catTotal > state.list.length) ? ' / 共 ' + catTotal + ' 条' : '';
    $('#resultCount').textContent = '（' + state.list.length + ' 条' + tail +
      (stillLoading ? '，加载中…' : '') + '）';
    var active = $('#categoriesScroll .chip.active');
    var label = state.tab === 'fav' ? ('我的收藏 · ' + (state.favKind === 'video' ? '视频' : '图片'))
      : state.tab === 'zz' ? ((state.cat && ((state.manifest.zzCats || {})[state.cat] || [])[0]) || '全部模型')
      : state.cat === JIMENG_PORTRAIT ? '即梦·人像'
      : state.cat === PORTRAIT_ALL ? PORTRAIT_ALL_LABEL
      : state.cat === KOOK_GROUP ? ('KOOK' + (state.kookSub ? ' · ' + kookLabel(state.kookSub) : ''))
      : (active ? active.textContent.replace(/[\d.]+[wk]?$/, '').trim() : '全部');
    $('#listTitle').firstChild.nodeValue = state.q ? '搜索“' + state.q + '”' : label;
    var gLabel = state.gender === 'F' ? '♀ 女性' : (state.gender === 'M' ? '♂ 男性' : '');
    var hintText = state.tab === 'fav'
      ? '收藏保存在本机浏览器 · 点卡片左上角 ★ 取消收藏 · 图片 / 视频分开查看'
      : state.onlyRefs
      ? '只看带风格参考图的图片条目（点开卡片可看参考图）'
      : (state.tab === 'gal' && state.cat === KOOK_GROUP
        ? 'KOOK 站的两个栏目都在这（瑶光 / 如梦似幻），点上方「栏目」可以只看其中一个'
        : state.tab === 'gal' && state.cat === JIMENG_PORTRAIT
        ? '即梦作品里画面主体是人（真人 / 动漫 / 角色设定都算）· 点上方「性别」只看 ♀ 或 ♂ · 多人、背影、剪影不判男女'
        : state.tab === 'gal' && state.cat === PORTRAIT_ALL
        ? '已跨全站 42 个分类汇总人物图（写实 / 二次元 / 各模型分类里的人都在内），点上方「性别」再筛男女'
        : stillLoading && state.tab === 'gal'
        ? '⟳ 正在补充该分类的数据，数量会继续增长…'
        : (state.tab === 'gal'
          ? '图片提示词 · 点开卡片看完整提示词与风格参考'
          : (state.tab === 'video'
            ? (state.cat === 'hotvideo'
              ? '⚠️ 当前「热门视频」是 AI 生成的静音画面（没有声音）；想听原声 → 点回「全部」或 动作 / 口播 / 音乐MV 等分类（卡片右下角有 🔊）'
              : '✦ 开放精选视频优先展示；进画面自动静音循环，点开卡片可听原声（右下角 🔊 的是带原声的）')
            : '')));
    if (gLabel) hintText = '已只显示「' + gLabel + '」· 识别不出性别的不进这个视图 · ' + hintText;
    $('#hint').textContent = hintText;
    // 静音默认分类给个醒目的黄条
    if ($('#hint')) $('#hint').classList.toggle('hint-warn', state.tab === 'video' && state.cat === 'hotvideo');
    // 卡片重画了, 重新挂一次懒加载 + 自动播放的观察器
    loadVisibleVideos();
    startAutoplay();
  }

  /* ---------- 详情 ---------- */
  function argHighlight(text) {
    // 高亮 {argument name="x" default="y"} 占位符
    return esc(text).replace(/\{argument\s+name=&quot;([^&]*?)&quot;\s+default=&quot;([^&]*?)&quot;\}/g,
      function (_, n, d) {
        return '<span class="arg">{argument <b>' + n + '</b> = <i>' + d + '</i>}</span>';
      });
  }

  function bodyHtml(p) {
    /* 案例类条目(如 H3 库)原帖未公开完整提示词时 body 为空, 这里给一段说明,
       避免弹窗正文区一片空白。desc 里带中文摘要与视频规格。 */
    if (!p.body) {
      return '<div class="prompt-text">' +
        '该案例原帖未公开完整提示词。' +
        (p.desc ? '<br><br>' + esc(p.desc) : '') +
        '</div>';
    }
    if (p.isJson) {
      var pretty;
      try { pretty = JSON.stringify(JSON.parse(p.body), null, 2); }
      catch (e) { pretty = p.body; }
      return '<pre class="code-block"><code>' + esc(pretty) + '</code></pre>';
    }
    return '<div class="prompt-text">' + argHighlight(p.body) + '</div>';
  }

  function openModal(id) {
    // 支持直接传对象（黑金轮播点击时从对应页签的数据池里找好再传入）
    var p = (id && typeof id === 'object') ? id
      : pool().filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    modalItem = p;
    state.openId = p.id;
    stopAutoplay();          // 弹窗里要放原声, 先把网格里的静音循环停掉

    $('#modalHead').style.background = grad(p.id);
    $('#mCat').textContent = p.catLabel;
    $('#mTitle').textContent = p.title;

    var pills = [];
    if (p.gal) pills.push('<span class="pill">灵感画廊</span>');
    else if (p.kind === 'image') pills.push('<span class="pill">图片提示词</span>');
    else if (p.kind === 'video') {
      pills.push('<span class="pill">视频提示词</span>');
      if (p.model) pills.push('<span class="pill">' + esc(p.model) + '</span>');
      pills.push('<span class="pill">正文 ' + (p.bodyLang === 'zh' ? '中文' : 'English') + '</span>');
      pills.push('<span class="pill">' + (p.videoUrl ? '可播放视频' : '仅封面') + '</span>');
    } else {
      pills.push('<span class="pill">' + (p.lang === 'zh' ? '中文' : 'English') + '</span>');
      pills.push('<span class="pill">' + esc(p.type) + '</span>');
      if (p.isJson) pills.push('<span class="pill">JSON 结构化</span>');
      if (p.dev) pills.push('<span class="pill">开发向</span>');
    }
    pills.push('<span class="pill">' + fmtNum(p.chars) + ' 字</span>');
    $('#mMeta').innerHTML = pills.join('');

    // 媒体区：视频优先播放，其次封面（失败回落本地分类图）
    var media = $('#mMedia');
    var mfb = p.fb || ('assets/img/cat-' + p.cat + '.jpg');
    if (p.kind === 'video' && p.videoUrl) {
      // 点卡片算用户操作, 浏览器允许带声音自动播放 —— 有原声的直接出声
      media.innerHTML =
        '<div class="video-wrap">' +
          '<video class="preview-video" controls playsinline autoplay preload="metadata" referrerpolicy="no-referrer" ' +
          (p.cover ? 'poster="' + esc(coverUrl(p.cover)) + '" ' : '') +
          'src="' + esc(coverUrl(p.videoUrl) + '#t=0.1') + '"></video>' +
          '<div class="media-state" id="mVState"><span class="spin"></span>' +
          '<span id="mVStateTxt">视频加载中…</span></div>' +
          '<button class="sound-toggle" id="mVSound" type="button"></button>' +
        '</div>';
      var mv = media.querySelector('video');
      if (mv) {
        mv.volume = 1;
        var st = media.querySelector('#mVState');
        var stTxt = media.querySelector('#mVStateTxt');
        function hideState() { if (st) st.style.display = 'none'; }
        /* readyState=2(已有当前帧)就该撤掉转圈；只等 playing/canplay 的话，
           网络慢时画面其实出来了、转圈却一直压在上面。timeupdate 再兜一层。 */
        mv.addEventListener('loadeddata', hideState);
        mv.addEventListener('playing', hideState);
        mv.addEventListener('canplay', hideState);
        mv.addEventListener('timeupdate', hideState);
        mv.addEventListener('waiting', function () {
          if (st) { st.style.display = 'flex'; if (stTxt) stTxt.textContent = '视频加载中…'; }
        });
        setTimeout(function () {
          if (state.openId === p.id && media.contains(mv) && mv.readyState >= 2) hideState();
        }, 6000);
        mv.addEventListener('error', function () {
          if (st) { st.style.display = 'flex'; if (stTxt) stTxt.textContent = '视频加载失败（外链可能被网络拦截，可关闭重试）；带原声的也可换动作/口播/音乐MV 分类试试'; }
        });
        var pr = mv.play();
        if (pr && pr.catch) pr.catch(function () {
          // 带声音被拦了(极少见): 退回静音播放, 让用户点按钮开声音
          mv.muted = true;
          var pr2 = mv.play();
          if (pr2 && pr2.catch) pr2.catch(function () {});
        });
        // 声音开关按钮(显式手势, 万一带声音被拦也能一键开声)
        var sb = media.querySelector('#mVSound');
        if (sb) {
          if (p.silent) {
            sb.textContent = '🔇 无音轨';
            sb.classList.add('disabled');
            sb.disabled = true;
          } else {
            sb.textContent = mv.muted ? '🔇 已静音' : '🔊 声音已开';
            if (!mv.muted) sb.classList.add('on');
            sb.addEventListener('click', function () {
              if (mv.muted) {
                mv.muted = false; mv.volume = 1;
                var pp = mv.play(); if (pp && pp.catch) pp.catch(function () {});
                sb.textContent = '🔊 声音已开'; sb.classList.add('on');
              } else {
                mv.muted = true; sb.textContent = '🔇 已静音'; sb.classList.remove('on');
              }
            });
          }
        }
      }
    } else if (p.cover) {
      media.innerHTML = '<img class="preview" src="' + esc(coverUrl(p.cover)) + '" ' +
        'data-orig="' + esc(coverUrl(p.cover)) + '" referrerpolicy="no-referrer" ' +
        'title="点击在新窗口查看原图" ' +
        'onerror="window.__imgFail&&window.__imgFail(this)" />';
    } else {
      media.innerHTML = '';
    }

    var descTitle = (p.source === 'oi' || /^oi-/.test(p.id)) ? '简介（中文）'
      : (p.kind === 'video' ? '画面说明' : '画面描述');
    $('#mDesc').innerHTML = p.desc
      ? '<div class="section-label">' + descTitle + '</div><div class="brief">' +
        esc(p.desc).replace(/\n/g, '<br/>') + '</div>' : '';

    // 风格参考：提示词里带的参考图(--sref/--cref 或开头输入图)，走同一个代理
    var refs = p.refs || [];
    var REF_LABEL = { sref: '风格', cref: '角色', dref: '构图', oref: '整体', ref: '输入图' };
    // 模型提示词库(zz)的行结构里没有参考图字段，整块不渲染，免得每次都提示"没有"
    $('#mRefs').innerHTML = (p.source === 'zz' && !refs.length) ? '' : (refs.length
      ? '<div class="section-label">风格参考</div><div class="ref-row">' +
        refs.map(function (rf) {
          var refUrl = rf[1];
          var t = REF_LABEL[rf[0]] || '参考';
          return '<a class="ref-item" href="' + esc(coverUrl(refUrl)) + '" target="_blank" rel="noopener">' +
            '<img src="' + esc(coverUrl(refUrl)) + '" loading="lazy" alt="' + esc(t) + '" ' +
            'data-orig="' + esc(coverUrl(refUrl)) + '" referrerpolicy="no-referrer" ' +
            'onerror="this.parentNode.style.display=\'none\'" />' +
            '<span>' + esc(t) + '</span></a>';
        }).join('') + '</div>'
      : '<div class="section-label">风格参考</div><div class="ref-empty">该条没有风格参考图。<br/>' +
        '带参考图的卡片上有 <b>「风格参考」</b> 红色标记，也可以用工具栏的 <b>「✦ 只看风格参考」</b> 直接筛。</div>');

    $('#mBodyLabel').textContent = p.isJson ? '提示词全文（JSON，已格式化）' : '提示词全文';
    /* 首屏包为了省流量不带正文(120 条 x 2KB 会把首屏数据拖到 400KB+)。
       点开卡片时才按 id 去分片里取全文: 先给占位, 取到再替换。 */
    if (!p.body || p.slim) {
      $('#mBody').innerHTML = '<div class="prompt-text body-loading"><span class="spin"></span>' +
        '正在载入完整提示词…</div>';
      fetchFullBody(p).then(function (full) {
        if (state.openId !== p.id) return;      // 用户已经切到别的卡片了
        if (full) $('#mBody').innerHTML = bodyHtml(p);
        else $('#mBody').innerHTML = '<div class="prompt-text">' +
          '这条的完整提示词还在后面的分片里，未取到。可以稍等一下再点开，或点「加载更多」把数据补全。' +
          '</div>';
      });
    } else {
      $('#mBody').innerHTML = bodyHtml(p);
    }

    // 无声片要讲清楚, 否则用户会以为是播放器坏了
    $('#mAudio').innerHTML = (p.kind === 'video' && p.videoUrl)
      ? '<div class="media-note ' + (p.silent ? 'note-silent' : 'note-audio') + '">' + (p.silent
        ? '🔇 这条是 AI 生成的画面，文件里<b>没有音轨</b>，所以放出来也没有声音（不是播放器坏了）。想听原声请去「动作 / 口播 / 音乐MV」等分类，卡片右下角有 🔊 标记。'
        : '🔊 这条<b>带原声</b>，点开即出声；若没声音，点右下角「🔊 声音已开」按钮或视频自带的喇叭即可。') +
        '</div>'
      : '';
    // 站内不展示任何来源信息，也不出现任何登录/解锁提示
    $('#mSrc').innerHTML = '';
    $('#copyHint').textContent = '';
    // 收藏按钮: 文本条目不参与收藏(收藏库只分图片/视频)
    var fbtn = $('#favBtn');
    if (fbtn) {
      fbtn.style.display = p.kind === 'text' ? 'none' : '';
      updateFavModalBtn();
    }
    $('#modalMask').classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    var v = $('#mMedia').querySelector('video');
    if (v) { try { v.pause(); } catch (e) {} }
    $('#mMedia').innerHTML = '';
    $('#modalMask').classList.remove('open');
    document.body.style.overflow = '';
    startAutoplay();          // 弹窗关了, 网格里的视频接着播
  }

  /* ---------- 举报 / 纠错面板 ---------- */
  var reportId = '';
  /* 首屏包不带正文 -> 按 id 去当前页签的分片里补齐全文。
     命中一次就写回对象, 同一张卡片再点开不用重复请求。 */
  var bodyInflight = {};
  function fetchFullBody(p) {
    if (!p || p.kind !== 'image' || !p.gal) return Promise.resolve(null);
    if (p.body && !p.slim) return Promise.resolve(p);   // 已经是全文, 不用再取
    if (bodyInflight[p.id]) return bodyInflight[p.id];
    var list = shards(state.tab);
    // 即梦条目只在 jimeng_gal_* 里; 其余按分类前缀挑, 挑不到就全量找
    var prefer = isJimengKey(p.cat) ? /^jimeng_gal_/
      : (isKookKey(p.cat) ? /^kook_image_/ : /.*/);
    var order = list.filter(function (d) { return prefer.test(d.f); })
                    .concat(list.filter(function (d) { return !prefer.test(d.f); }));
    var pr = new Promise(function (resolve) {
      var i = 0, active = 0, done = false, MAX = 3;
      function next() {
        if (done) return;
        while (active < MAX && i < order.length) {
          var d = order[i++];
          active++;
          (function (dd) {
            fetch(dataUrl(dd.f + '.json')).then(function (r) {
              return r.ok ? r.json() : null;
            }).catch(function () { return null; }).then(function (rows) {
              active--;
              if (done) return;
              if (rows) {
                for (var k = 0; k < rows.length; k++) {
                  if (rows[k][0] === p.id) {
                    var row = rows[k];
                    p.body = row[2] || '';
                    p.chars = p.body.length;
                    p.refs = row[6] || p.refs || [];
                    if (row[7]) p.time = row[7];
                    done = true; resolve(p);
                    return;
                  }
                }
              }
              if (active === 0 && i >= order.length) { done = true; resolve(null); return; }
              next();
            });
          })(d);
        }
        if (active === 0) { done = true; resolve(null); }
      }
      next();
    });
    bodyInflight[p.id] = pr;
    return pr;
  }

  function findItem(id) {
    var t = state.tab;
    var arr = state[t] || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  function openReport(id) {
    var p = findItem(id);
    if (!p) return;
    reportId = id;
    // 预览
    var img = p.cover ? '<img src="' + esc(coverUrl(p.cover)) + '" referrerpolicy="no-referrer" alt="" />' : '';
    $('#reportPreview').innerHTML = img +
      '<div class="rp-txt"><div class="rp-title">' + esc(p.title || p.catLabel || '') + '</div>' +
      '<div class="rp-cat">当前分类：' + esc(p.catLabel || p.cat) + '</div></div>';
    // 分类下拉：填所有 gal 分类（排除当前分类）
    var man = state.manifest || {};
    var cats = man.galCats || {};
    var opts = '<option value="">选择正确分类…</option>';
    Object.keys(cats).forEach(function (k) {
      if (k === p.cat) return;
      var lab = (cats[k] || [k])[0];
      var ic = (cats[k] || ['', ''])[1] || '';
      opts += '<option value="' + esc(k) + '">' + esc((ic ? ic + ' ' : '') + lab) + '</option>';
    });
    $('#reportCatSelect').innerHTML = opts;
    $('#reportHint').textContent = '';
    $('#reportMask').classList.add('open');
    $('#reportMask').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  function closeReport() {
    $('#reportMask').classList.remove('open');
    $('#reportMask').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    reportId = '';
  }
  function shortTitle(p) {
    var s = String(p.title || p.catLabel || p.id || '这张图').replace(/\s+/g, ' ').trim();
    return s.length > 16 ? s.slice(0, 16) + '…' : s;
  }
  function reportFeedbackText(p, action, targetCat) {
    var man = state.manifest || {};
    var cats = man.galCats || {};
    var tgt = targetCat ? ((cats[targetCat] || [targetCat])[0]) : '';
    return [
      '【白日梦AI生成库 · 图片反馈】',
      '图片ID：' + p.id,
      '标题：' + (p.title || ''),
      '当前分类：' + (p.catLabel || p.cat),
      '问题：' + (action === 'hide' ? '这张图有问题，建议隐藏/下架' : ('分类错误，建议转移到「' + tgt + '」')),
      '链接：' + location.origin + location.pathname + '#' + encodeURIComponent(p.id)
    ].join('\n');
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (res, rej) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        res();
      } catch (e) { rej(e); }
    });
  }

  /* ---------- 数据加载（分片懒加载） ---------- */
  // 数据已按 600 条/片拆分；首屏只取第 0 片，其余在后台渐进拉取，不阻塞渲染
  var LOAD_TIP = {
    text: '正在加载文本提示词…',
    gal: '正在加载灵感画廊…',
    video: '正在加载视频提示词…',
    vibe: '正在加载 Vibe Coding…',
    h3: '正在加载开源 MiniMax H3…',
    zz: '正在加载模型提示词…'
  };

  /* 分片清单：每个页签只装自己的分片。
     「开放精选」(oi_*) 排在最前 => 优先展示；后面跟原有分片。 */
  function shards(tab) {
    var m = state.manifest, out = [], i;
    /* 即梦(jimeng-*) 独立分片: 排在前面, 点进去即可看到。 */
    var nj = (tab === 'gal' ? m.chunks['jimeng_gal'] : 0) || 0;
    for (i = 0; i < nj; i++) out.push({ f: 'jimeng_gal_' + i, k: tab });
    /* 最新收录（KOOK 三个分类）排在最前：首片就是最新的一批，
       默认「最新在前」排序一进站就能看到，不必等用户翻到最后几片。 */
    var nk = (tab === 'gal' ? m.chunks['kook_image'] : 0) || 0;
    for (i = 0; i < nk; i++) out.push({ f: 'kook_image_' + i, k: tab });
    // 外部图库(wf): 图片折进图库 / 视频折进视频页 / Vibe Coding 独立页签
    // 开源 MiniMax H3(h3): 独立页签, 行是 14 字段混合视频卡/图卡
    var wfKey = tab === 'vibe' ? 'wf_vibe' : (tab === 'gal' ? 'wf_image' : (tab === 'video' ? 'wf_video' : (tab === 'h3' ? 'h3_video' : '')));
    if (wfKey) {
      var nw = m.chunks[wfKey] || 0;
      for (i = 0; i < nw; i++) out.push({ f: wfKey + '_' + i, k: tab });
    }
    var no = (m.chunks['oi_' + tab]) || 0;
    for (i = 0; i < no; i++) out.push({ f: 'oi_' + tab + '_' + i, k: tab });
    var n = m.chunks[tab] || ((wfKey || no) ? 0 : 1);
    for (i = 0; i < n; i++) out.push({ f: tab + '_' + i, k: tab });
    return out;
  }

  /* 自动后台预取的分片上限。
     首屏只需第 1 片即可渲染；再往前多备几片让"往下滚"顺滑。
     超过这个数就停下, 等用户点「加载更多」或搜索/筛选(需要全量)时再继续。
     好处: 不再一进站就把该页签全部分片拉完(oi_gal 15 片 + gal 79 片 ≈ 33MB),
     首屏带宽全留给图片, 而不是在后台空转下载用不到的数据。 */
  var AUTO_CHUNKS = 3;
  /* 灵感画廊的前 6 片都是「最新收录」小分片(kook_image_0..5, 合计约 140KB),
     一次性预取完，默认「最新在前」的列表就有 500+ 条可翻；否则首屏只有
     100 条，翻到第 10 页就会被逼去 force 拉全量 34MB，卡住用户。
     其它页签仍维持 3 片。 */
  function autoLimit(tab) { return tab === 'gal' ? 6 : AUTO_CHUNKS; }

  /* 并发拉片: 串行拉 95 个分片太慢(线上单分片 1~2 秒, 全量要好几分钟), 改成 4 路并发。
     结果先放 chunkBuf, 只有轮到 state.chunks[tab] 这一片才真正并入 pool —— 保证
     「加载更多」和首屏顺序不乱。 */
  var PARALLEL = 4;
  var inflight = {}, nextK = {}, chunkBuf = {}, applyTimer = {};
  // 正在飞的分片请求。用户一旦有了明确目标(点分类 / 搜索), 就要把它们掐掉:
  // oi_gal_0 单个就 444KB, 线上实测它一个把 22 秒的带宽全占了, 20KB 的
  // "分类首屏包"被饿到 16 秒才到 —— 用户看到的就是"点了分类一直 0 条"。
  var chunkAbort = {};
  // loadTab 首片请求的中断句柄(与 chunkAbort 分开: 首片有它自己的成功/失败语义)
  var firstAbort = {};

  /* 停掉某页签的后台预取请求。已下载并缓冲的片保留(下次 flushChunks 会并入),
     没下载完的片作废, 之后按需重新拉。 */
  function stopStream(tab) {
    var reqs = chunkAbort[tab];
    if (reqs) {
      Object.keys(reqs).forEach(function (k) {
        try { reqs[k].abort(); } catch (e) {}
        delete reqs[k];
      });
    }
    if (firstAbort[tab]) {
      try { firstAbort[tab].abort(); } catch (e) {}
      delete firstAbort[tab];
    }
    inflight[tab] = 0;
    nextK[tab] = state.chunks[tab];   // 从"下一个该并入的片"重新起算
  }

  function streamChunks(tab, force) {
    if (state.done[tab]) return;
    var list = shards(tab);
    var total = list.length;
    if (!total) { finishChunks(tab); return; }
    // 自动流水线到上限就暂停(force=true 时不受限, 供搜索/筛选/加载更多使用)
    var limit = force ? total : Math.min(total, autoLimit(tab));
    if (!force && state.chunks[tab] >= autoLimit(tab)) return;
    if (nextK[tab] == null || nextK[tab] < state.chunks[tab]) nextK[tab] = state.chunks[tab];
    inflight[tab] = inflight[tab] || 0;
    chunkBuf[tab] = chunkBuf[tab] || {};
    chunkAbort[tab] = chunkAbort[tab] || {};

    while (inflight[tab] < PARALLEL && nextK[tab] < limit) {
      var k = nextK[tab]++;
      inflight[tab]++;
      var ctl = (window.AbortController) ? new AbortController() : null;
      if (ctl) chunkAbort[tab][k] = ctl;
      (function (kk, c) {
        var opts = c ? { signal: c.signal } : undefined;
        fetch(dataUrl(list[kk].f + '.json'), opts)
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function (rows) {
            if (c && c.signal.aborted) return;         // 已被 stopStream 掐掉: 成果作废
            chunkBuf[tab][kk] = rows;
          })
          .catch(function (e) {
            if (c && c.signal.aborted) return;
            chunkBuf[tab][kk] = null;   // 单片失败: 跳过, 不堵后面的
          })
          .then(function () {
            if (c) {
              if (chunkAbort[tab]) delete chunkAbort[tab][kk];
              if (c.signal.aborted) return;           // inflight 已被 stopStream 清零
            }
            inflight[tab]--;
            if (flushChunks(tab, list)) scheduleApply(tab);
            if (state.done[tab]) return;
            if (nextK[tab] < limit) streamChunks(tab, force);
            else if (inflight[tab] === 0 && (limit >= total || force)) finishChunks(tab);
          });
      })(k, ctl);
    }
  }

  // 按分片号顺序并入 pool, 返回是否有新增
  function flushChunks(tab, list) {
    var buf = chunkBuf[tab] || (chunkBuf[tab] = {});
    var grew = false;
    while (buf[state.chunks[tab]] !== undefined) {
      var k = state.chunks[tab];
      var rows = buf[k];
      delete buf[k];
      if (rows && rows.length) {
        var d = list[k] || { k: tab };
        if (mergeRows(tab, rows, d.k)) grew = true;
      }
      state.chunks[tab] = k + 1;
    }
    if (grew) state.fails[tab] = 0;
    return grew;
  }

  /* 分类筛选时数据是"边拉边到"的: 每片到了要重绘一次, 否则用户一直看着 0 条。
     节流 800ms; 只在有分类/搜索条件时刷(纯「全部」浏览交给「加载更多」按钮)。 */
  function scheduleApply(tab) {
    if (state.tab !== tab) return;
    var filtered = !!(state.cat || state.q.trim());
    // 没有筛选时只在前几片补刷一次(让「全部」的条数不再卡在首片), 之后交给「加载更多」
    if (!filtered && state.chunks[tab] > autoLimit(tab) + 1) return;
    if (applyTimer[tab]) return;
    applyTimer[tab] = setTimeout(function () {
      applyTimer[tab] = 0;
      if (state.tab === tab) apply();
    }, 1200);
  }

  /* ---------- 分类专用拉取 ----------
     一个分类的条目只会落在同类分片里(中文分类在 gal_*, oi-* 在 oi_gal_*,
     wf-* 在 wf_image_*), 所以点分类时没必要把 95 个分片全拉一遍 —— 只拉
     相关的那一组, 6 路并发, 哪片先到先并入(筛选时顺序无所谓), 每片完成刷一次。
     这是"点开分类秒出数据"的关键: 拉的量从 ~34MB 降到 0.3~6MB。 */
  var catPulling = {}, catDone = {}, catToken = {};
  // catWait: 点了分类但"分类首屏包"还没到的那小段时间。这段时间 catPulling 还是 0,
  // 不靠它界面会说成"没有匹配的提示词", 用户就以为是分类坏了。
  var catWait = {};

  /* 首屏包: data/cp_all.json 与 data/cp_<hash>.json(每个分类前 120 条)。
     一个 60~300KB 的单文件, 比"拉 4~95 个分片"快一个数量级, 用来做
     首页和分类页的第一屏; 完整数据仍旧由分片渐进补。 */
  var packLoaded = {};
  // 分类首屏包的内存缓存: boot 后后台预热, 点分类时命中缓存零等待(消除 CDN 冷启动白屏)
  var catPackCache = {};
  var seenIds = { gal: {}, text: {}, video: {}, vibe: {}, h3: {} };
  function markSeen(tab, p) {
    var ps = seenIds[tab] || (seenIds[tab] = {});
    if (ps[p.id]) return false;
    ps[p.id] = 1;
    return true;
  }
  function mergeRows(tab, rows, kind) {
    var add = [];
    rows.forEach(function (r) {
      var p = (EXPAND[kind] || EXPAND[tab])(r);
      if (markSeen(tab, p)) add.push(p);
    });
    if (add.length) Array.prototype.push.apply(state[tab], add);
    return add.length;
  }
  /* 带超时的 fetch: 国内直连 github.io 偶尔连接挂死(不返回也不报错),
     没有超时的话首屏会永远空白。12 秒没回来就掐掉重连一次。 */
  var FETCH_TIMEOUT = 12000;
  function timedFetch(url, ctl) {
    if (ctl) {
      ctl._timer = setTimeout(function () { ctl._to = 1; try { ctl.abort(); } catch (e) {} }, FETCH_TIMEOUT);
    }
    return fetch(url, ctl ? { signal: ctl.signal } : undefined).then(function (r) {
      if (ctl && ctl._timer) clearTimeout(ctl._timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) {
      if (ctl && ctl._timer) clearTimeout(ctl._timer);
      throw e;
    });
  }
  function loadPack(tab, name, kind, cat, cb) {
    var key = tab + '|' + name;
    if (!name || packLoaded[key]) { if (cb) cb(); return; }
    // 复用预热缓存: 若 boot 已在后台拉过这个包(或正在拉), 直接共享同一个 promise, 不重复请求
    var pr = catPackCache[name];
    if (!pr) {
      var ctl = (window.AbortController) ? new AbortController() : null;
      pr = timedFetch(dataUrl(name + '.json'), ctl)
        .catch(function () { return null; })   // 失败/超时返回 null, 下面清缓存, 下次可重试
        .then(function (rows) {
          if (!rows) delete catPackCache[name];   // 别让一次失败把该分类永久卡死
          return rows;
        });
      catPackCache[name] = pr;
    }
    pr.then(function (rows) {
      if (!rows || !rows.length) { packLoaded[key] = 0; return; }   // 真拿到才继续, 失败留待重试
      var n = mergeRows(tab, rows, kind);
      if (!n) return;
      // 只有当前页签 + 当前分类还匹配时才重绘
      if (state.tab === tab && (cat == null || state.cat === cat)) apply();
    }).then(function () { if (cb) cb(); });
  }

  function catShardMatch(fname, cat) {
    // GPT 系列在数据侧已合并成一个 "GPT Image" 分类，条目来自 oi / wf / kook 三个来源
    if (cat === 'GPT Image') return /^(oi_gal_|wf_image_|kook_image_)/.test(fname);
    // KOOK（瑶光 / 如梦似幻，含折叠后的组）只落在 kook_image_* 分片
    if (cat === KOOK_GROUP || isKookKey(cat)) return /^kook_image_/.test(fname);
    // 即梦·人像是虚拟分类：条目还在 jimeng_gal_* 分片里，按第 9 字段筛
    if (isJimengKey(cat)) return /^jimeng_gal_/.test(fname);
    if (/^oi-/.test(cat)) return /^oi_gal_/.test(fname);
    if (/^wf-/.test(cat)) return /^wf_image_/.test(fname);
    if (/^kook-/.test(cat)) return /^kook_image_/.test(fname);
    return /^gal_/.test(fname);
  }
  function catKey(tab, cat) { return tab + '|' + cat; }

  /* 一个分类最多补这么多个分片 / 这么多行就停手。
     每个中文分类都有 1000~2400 行、撒在全部 79 个 gal 分片里, 全拉 = 27MB。
     国内网络下一次点分类后台拉 27MB, 能把带宽占满好几分钟, 首屏包(20KB)和
     封面图全被饿死 —— 线上实测 20KB 的分类包被拖到 16 秒才到, 用户看到的就是
     "点了分类一直 0 条 / 不出图"。留一屏多的量(10 页), 想要更多用户会自己点
     「加载更多」, 那条路走的是 loadOneChunk -> streamChunks, 一样能补。 */
  var CAT_SHARD_MAX = 8;
  var CAT_ROW_MAX = 240;

  function pullForCat(tab, cat) {
    var key = catKey(tab, cat);
    if (state.done[tab] || catPulling[key] || catDone[key]) { delete catWait[key]; return; }
    catPulling[key] = 1;
    var myToken = catToken[tab] = (catToken[tab] || 0) + 1;
    // 已经按顺序并入的分片不用再拉(首屏包可能已经带来了它们的条目)
    var loaded = state.chunks[tab];
    // 「人像（全部）」要把全站各来源都翻一遍, 配额比单个分类大得多
    var allPortrait = cat === PORTRAIT_ALL;
    var jmPortrait = cat === JIMENG_PORTRAIT;
    var maxShard = (allPortrait || jmPortrait) ? 8 : CAT_SHARD_MAX;
    var maxRow = allPortrait ? 3000 : (jmPortrait ? 1200 : CAT_ROW_MAX);
    var all = shards(tab).filter(function (d, idx) { return idx >= loaded; });
    // 人像主要沉在 gal_* 分片（中文分类）里，先在那边翻，再补 wf/oi/kook
    if (allPortrait) {
      all = all.filter(function (d) { return /^gal_/.test(d.f); })
               .concat(all.filter(function (d) { return !/^gal_/.test(d.f); }));
    }
    var list = all.filter(function (d) {
      return allPortrait || catShardMatch(d.f, cat);
    }).slice(0, maxShard);
    var seen = {};
    (state[tab] || []).forEach(function (p) { seen[p.id] = 1; });
    var i = 0, active = 0, stopped = false, got = 0, full = false;

    function settle() {
      catDone[key] = 1;
      catPulling[key] = 0;
      delete catWait[key];
      if (state.tab === tab && state.cat === cat) apply();
    }
    function next() {
      if (stopped || full) return;
      while (active < 3 && i < list.length) {
        var d = list[i++];
        active++;
        (function (dd) {
          fetch(dataUrl(dd.f + '.json'))
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (rows) {
              if (catToken[tab] !== myToken) {  // 用户又点了别的分类
                stopped = true; catPulling[key] = 0; delete catWait[key]; return;
              }
              var add = [];
              rows.forEach(function (r) {
                var p = (EXPAND[dd.k] || EXPAND[tab])(r);
                if (!seen[p.id] && markSeen(tab, p)) { seen[p.id] = 1; add.push(p); }
              });
              if (add.length) {
                Array.prototype.push.apply(state[tab], add);
                got += add.length;
                scheduleApply(tab);
              }
            })
            .catch(function () {})
            .then(function () {
              active--;
              if (stopped) return;
              if (got >= maxRow) { full = true; settle(); return; }
              if (active === 0 && i >= list.length) { settle(); return; }
              next();
            });
        })(d);
      }
    }
    if (!list.length) { settle(); return; }
    next();
  }

  function finishChunks(tab) {
    if (state.done[tab]) return;
    state.done[tab] = true;
    (state.chunkDone[tab] || []).forEach(function (fn) { try { fn(); } catch (e) {} });
    state.chunkDone[tab] = [];
    if (state.tab === tab) scheduleApply(tab);
  }

  // 等待某 tab 全部分片加载完成（用于搜索前确保结果完整）
  function ensureAll(tab) {
    return new Promise(function (resolve) {
      if (state.done[tab]) return resolve();
      streamChunks(tab, true);   // force: 绕过自动预取上限, 真的拉完
      var t = setInterval(function () {
        if (state.done[tab]) { clearInterval(t); resolve(); }
      }, 200);
      // 兜底: 网络太慢也别把界面锁死, 120 秒后先放行(后台仍在继续拉)
      setTimeout(function () { clearInterval(t); resolve(); }, 120000);
    });
  }

  // 等待下一片加载完成（用于“加载更多”按需补充）
  function loadOneChunk(tab) {
    return new Promise(function (resolve) {
      var total = shards(tab).length;
      var start = state.chunks[tab];
      if (state.done[tab] || start >= total) { state.done[tab] = true; return resolve(); }
      streamChunks(tab, true);   // force: 用户主动要更多, 不受自动上限限制
      var t = setInterval(function () {
        if (state.chunks[tab] > start || state.done[tab]) { clearInterval(t); resolve(); }
      }, 150);
      setTimeout(function () { clearInterval(t); resolve(); }, 20000);
    });
  }

  /* 首片加载期间又有人来要同一个页签(比如后台的 cp_all 回调 + 用户点页签)，
     回调不能直接丢掉 —— 丢了就没人重绘分类栏，界面会停在上一个页签的旧样子。
     这里排队，加载一结束统一跑。 */
  var tabCbs = {};
  function fireCb(cb) { if (cb) { try { cb(); } catch (e) { console.error(e); } } }
  function flushTabCbs(tab) {
    var arr = tabCbs[tab];
    if (!arr || !arr.length) return;
    tabCbs[tab] = [];
    arr.forEach(fireCb);
  }

  function loadTab(tab, cb, silent, retried) {
    if (state.chunks[tab] > 0) { fireCb(cb); return; }   // 已加载过第 0 片
    if (state.loading[tab]) {                            // 首片还在路上: 回调排队, 别丢
      if (cb) (tabCbs[tab] = tabCbs[tab] || []).push(cb);
      return;
    }
    var list = shards(tab);
    if (!list.length) {                            // 该页签暂无分片(数据未刷新到 CDN / 空源): 显示空态
      state[tab] = state[tab] || [];
      state.chunks[tab] = 1;
      finishChunks(tab);
      fireCb(cb);
      flushTabCbs(tab);
      return;
    }
    state.loading[tab] = 1;
    // 后台替别的页签补数据时不要盖遮罩: 用户已经切到别的页签了, 遮罩该跟着当前页签走
    if (!silent && state.tab === tab) busy(true, LOAD_TIP[tab] || '加载中…');
    var first = list[0];
    // 首片(如 wf_image_0)自己也有一两 MB, 用户点分类时也得能让它把带宽交出来
    var ctl = (window.AbortController) ? new AbortController() : null;
    if (ctl) firstAbort[tab] = ctl;
    timedFetch(dataUrl(first.f + '.json'), ctl).then(function (rows) {
      if (ctl) delete firstAbort[tab];
      var fresh = rows.map(EXPAND[first ? first.k : tab]);
      // 首屏包(cp_all)可能已经先到了: 不要覆盖, 只把新条目追加在后面
      var base = state[tab] || [];
      if (base.length) {
        fresh = fresh.filter(function (p) { return markSeen(tab, p); });
        state[tab] = base.concat(fresh);
      } else {
        state[tab] = fresh;
      }
      state.chunks[tab] = 1;
      state.loading[tab] = 0;
      if (!silent) busy(false);
      fireCb(cb);
      flushTabCbs(tab);
      /* 画廊首屏也预取，但 autoLimit('gal')=6 只覆盖前面的小体积「最新收录」
         分片(合计 ~140KB)，不会碰到后面 444KB 起的大分片；用户一点分类，
         stopStream/pauseWarmup 会立刻掐断，分类首屏包不会被饿死。 */
      streamChunks(tab);   // 后台渐进拉取其余分片
    }).catch(function (e) {
      if (ctl && ctl.signal.aborted) {
        state.loading[tab] = 0;
        // 超时掐断(连接挂死): 换新连接自动重试一次, 别让用户干等
        if (ctl._to && !retried) {
          setTimeout(function () { loadTab(tab, cb, silent, true); }, 400);
          return;
        }
        // 被 stopStream 掐掉(用户点了分类): 不算失败, 别弹 toast 吓人。
        // chunks 还是 0, 之后回这个页签会重新拉首片。
        if (!silent) busy(false);
        flushTabCbs(tab);   // 排队的回调还是要跑, 页面得从"旧页签的样子"切过来
        return;
      }
      if (ctl) delete firstAbort[tab];
      state.loading[tab] = 0;
      if (!silent) busy(false);
      toast('数据加载失败：请检查网络后重试');
      console.error(e);
      flushTabCbs(tab);
    });
  }

  // 图片提示词页已下线(2026-10-13): 看图片请去「灵感画廊」。这里保留白名单,
  // 旧链接 (?tab=image) 会自动落回灵感画廊。
  var TABS = ['gal', 'zz', 'video', 'h3', 'text', 'vibe', 'fav'];

  function tabFromUrl() {
    var t = '';
    try { t = (new URLSearchParams(location.search).get('tab') || '').toLowerCase(); } catch (e) {}
    if (!t) t = (location.hash || '').replace(/^#/, '').toLowerCase();
    return TABS.indexOf(t) >= 0 ? t : '';
  }

  function syncUrl(tab) {
    try {
      var u = new URL(location.href);
      if (tab === 'gal') u.searchParams.delete('tab'); else u.searchParams.set('tab', tab);
      u.hash = '';
      history.replaceState(null, '', u.pathname + (u.search || ''));
    } catch (e) {}
  }

  function switchTab(tab) {
    if (state.tab === tab) {
      // 再点一次当前页签 = 按当前状态重绘一遍。之前若在数据加载中途切过来，
      // 界面可能还停在上一页签的样子；给用户一个"点一下就恢复"的路。
      if (tab === 'fav') refreshFavPool();
      buildCategories();
      apply();
      return;
    }
    stopStream(state.tab);   // 旧页签的后台预取别跟新页签抢带宽
    state.tab = tab;
    state.cat = ''; state.page = 1; state.q = ''; state.lang = ''; state.sort = 'newest';
    state.onlyRefs = false; state.gender = ''; state.kookSub = '';
    if ($('#refGroup')) $('#refGroup').querySelector('button').classList.remove('active');
    syncGenderBar(); syncKookBar(); syncFavBar();
    $('#searchInput').value = '';
    $('#langGroup').style.display = (tab === 'gal' || tab === 'vibe' || tab === 'h3' || tab === 'fav' || tab === 'zz') ? 'none' : '';
    // 收藏库只按图片/视频分, 「只看风格参考」不适用; 模型提示词库的行没有参考图字段, 也不适用
    if ($('#refGroup')) $('#refGroup').style.display = (tab === 'fav' || tab === 'zz') ? 'none' : '';
    // 只有视频/Vibe/收藏页有视频卡片, 自动播放开关就在那儿出现
    if ($('#autoplayGroup')) $('#autoplayGroup').style.display = (tab === 'video' || tab === 'vibe' || tab === 'h3' || tab === 'fav') ? '' : 'none';
    $('#langGroup').querySelectorAll('button').forEach(function (x, i) { x.classList.toggle('active', i === 0); });
    $('#sortGroup').querySelectorAll('button').forEach(function (x, i) { x.classList.toggle('active', i === 0); });
    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    syncUrl(tab);
    // 收藏库: 数据全在本机, 不用拉分片
    if (tab === 'fav') {
      refreshFavPool();
      buildCategories();
      apply();
      return;
    }
    // 关键: 先用手头已有的数据立刻重绘「分类栏 + 列表」，不等任何网络请求。
    // 以前这两步挂在 loadTab 的回调上：首片正在加载时（比如后台 cp_all 回调触发的
    // loadTab 还没回来）回调被直接丢掉，点「灵感画廊」就只换了按钮高亮，
    // 下面还是视频页签的旧芯片和旧卡片。现在先重绘，数据到了再补一次。
    buildCategories();
    apply();
    var afterTab = function () {
      buildCategories();
      // 视频页默认「全部」: 开放精选(oi)视频排在最前; 旧的热门静音视频在分类里按需筛
      apply();
    };
    if (tab === 'gal' && state.manifest && state.manifest.galAllPack) {
      loadPack('gal', state.manifest.galAllPack, 'gal', null, function () { loadTab(tab, afterTab); });
      // 首片也排上: 未加载就拉，正在加载就排队，已加载就直接回调，不会互相顶掉
      loadTab(tab, afterTab);
    } else {
      loadTab(tab, afterTab);
    }
  }

  /* ---------- 视频自动播放 ----------
     视频卡片滚进视野就静音循环播放, 滚出去立刻停 —— 用 IntersectionObserver 管,
     避免一进页面几十个视频同时拉流量。浏览器只放行"静音自动播放", 所以必须 muted。 */
  var AUTOPLAY_KEY = 'brm_autoplay';
  var MAX_AUTOPLAY = 16;          // 同时播放上限(安全阀, 一般一屏也就十来个)
  var autoplayOn = true;
  var playObserver = null;
  var playingNow = [];

  function wantAutoplay() {
    var v = null;
    try { v = localStorage.getItem(AUTOPLAY_KEY); } catch (e) {}
    if (v === '0') return false;
    if (v === '1') return true;
    // 系统开了"减少动态效果"就默认关
    return !(window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function videoOf(card) {
    return card.querySelector('video.cover-flow') || card.querySelector('video.hovervid');
  }
  /* 封面视频(热门视频那批没有海报图)按"快进视野才加载"处理：
     离屏卡片只留 data-src，不产生任何网络请求；进视野前 300px 才挂 src 拉第一帧。
     这样「热门视频」首批 24/48 张不会再一起抢带宽，首屏明显快。 */
  var coverLoadObserver = null;
  function loadVisibleVideos() {
    var vids = document.querySelectorAll('#grid video.cover-flow[data-src]:not([src])');
    if (!vids.length) return;
    if (!('IntersectionObserver' in window)) {
      vids.forEach(function (v) { v.setAttribute('src', v.getAttribute('data-src')); });
      return;
    }
    if (!coverLoadObserver) {
      coverLoadObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var v = en.target;
          coverLoadObserver.unobserve(v);
          var s = v.getAttribute('data-src');
          if (s && !v.getAttribute('src')) {
            v.setAttribute('preload', 'metadata');
            v.setAttribute('src', s);
            try { v.load(); } catch (e) {}
          }
        });
      }, { rootMargin: '300px 0px' });
    }
    vids.forEach(function (v) { coverLoadObserver.observe(v); });
  }
  function playCard(card) {
    var v = videoOf(card);
    if (!v) return;
    if (!v.getAttribute('src')) {
      var s = v.getAttribute('data-src');
      if (s) v.setAttribute('src', s);
    }
    card.classList.add('playing');
    var pr = v.play();
    if (pr && pr.catch) pr.catch(function () {});
  }
  function pauseCard(card) {
    card.classList.remove('playing');
    var v = videoOf(card);
    if (v) { try { v.pause(); v.currentTime = 0; } catch (e) {} }
  }
  function stopAutoplay() {
    if (playObserver) playObserver.disconnect();
    document.querySelectorAll('#grid .prompt-card').forEach(pauseCard);
    playingNow = [];
  }
  function startAutoplay() {
    if (!autoplayOn) return;
    if (!playObserver) {
      playObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var c = en.target, i = playingNow.indexOf(c);
          if (en.isIntersecting) {
            if (i < 0) {
              if (playingNow.length >= MAX_AUTOPLAY) return;
              playingNow.push(c);
            }
            playCard(c);
          } else if (i >= 0) {
            playingNow.splice(i, 1);
            pauseCard(c);
          }
        });
      }, { threshold: 0.4 });
    }
    playObserver.disconnect();
    playingNow = [];
    document.querySelectorAll('#grid .prompt-card').forEach(function (c) {
      if (c.querySelector('video')) playObserver.observe(c);
    });
  }
  function setAutoplay(on) {
    autoplayOn = on;
    try { localStorage.setItem(AUTOPLAY_KEY, on ? '1' : '0'); } catch (e) {}
    var b = $('#autoplayBtn');
    if (b) {
      b.classList.toggle('active', on);
      b.textContent = on ? '⏸ 停自动播放' : '▶ 自动播放';
    }
    if (on) startAutoplay(); else stopAutoplay();
  }

  /* ---------- 事件 ---------- */
  var hoverCard = null;

  function bind() {
    var grid = $('#grid');
    grid.addEventListener('click', function (e) {
      // 收藏星标：优先处理，且不能冒泡成「打开卡片」
      var fv = e.target.closest('.fav-btn');
      if (fv) {
        e.preventDefault();
        e.stopPropagation();
        toggleFav(fv.dataset.fav);
        return;
      }
      // 举报旗标：优先处理，且不能冒泡成「打开卡片」
      var rf = e.target.closest('.report-flag');
      if (rf) {
        e.preventDefault();
        e.stopPropagation();
        openReport(rf.dataset.report);
        return;
      }
      // 「展开全文」就地展开/收起，别把点击冒泡成开弹窗
      var fb = e.target.closest('.fold-btn');
      if (fb) {
        var card = fb.closest('.prompt-card');
        var ex = card && card.querySelector('.card-excerpt');
        if (ex) {
          var opened = ex.classList.toggle('open');
          fb.textContent = opened ? '收起' : ('展开全文 · ' + fmtNum(+fb.dataset.chars) + ' 字');
        }
        e.preventDefault();
        return;
      }
      var c = e.target.closest('.prompt-card');
      if (c) openModal(c.dataset.id);
    });
    // 视频卡片：悬停才挂载并播放，离开即停止
    grid.addEventListener('mouseover', function (e) {
      var c = e.target.closest('.prompt-card');
      if (!c || c === hoverCard) return;
      hoverCard = c;
      var v = c.querySelector('video.hovervid');
      if (!v) return;
      if (!v.getAttribute('src')) v.setAttribute('src', v.dataset.src);
      c.classList.add('playing');
      var pr = v.play();
      if (pr && pr.catch) pr.catch(function () {});
    });
    grid.addEventListener('mouseout', function (e) {
      var c = e.target.closest('.prompt-card');
      if (!c) return;
      if (e.relatedTarget && c.contains(e.relatedTarget)) return;
      if (hoverCard === c) hoverCard = null;
      // 开着自动播放时, 播放/停止一律由 IntersectionObserver 管, 鼠标移出不要抢
      if (autoplayOn) return;
      var v = c.querySelector('video.hovervid');
      c.classList.remove('playing');
      if (v) { try { v.pause(); v.currentTime = 0; } catch (err) {} }
    });

    // 点弹窗里的大图 -> 新窗口看原图（不拦截卡片/关闭按钮的点击）
    if ($('#mMedia')) $('#mMedia').addEventListener('click', function (e) {
      var img = e.target.closest('img.preview');
      if (img && img.src) window.open(img.src, '_blank', 'noopener');
    });
    $('#modalClose').addEventListener('click', closeModal);
    $('#modalMask').addEventListener('click', function (e) { if (e.target === $('#modalMask')) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

    // ---- 举报 / 纠错面板 ----
    if ($('#reportClose')) $('#reportClose').addEventListener('click', closeReport);
    if ($('#reportMask')) $('#reportMask').addEventListener('click', function (e) {
      if (e.target === $('#reportMask')) closeReport();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('#reportMask') && $('#reportMask').classList.contains('open')) closeReport();
    });
    if ($('#reportHide')) $('#reportHide').addEventListener('click', function () {
      var id = reportId;
      var p = findItem(id);
      if (!p) return closeReport();
      var txt = reportFeedbackText(p, 'hide');
      var short = shortTitle(p);
      addHidden(id);
      closeReport();
      apply();               // 立刻从列表移除
      toast('已隐藏「' + short + '」', {
        label: '撤销', onClick: function () { undoReport(id); apply(); toast('已恢复「' + short + '」'); }
      });
      try { copyText(txt); } catch (e) {}
    });
    if ($('#reportMove')) $('#reportMove').addEventListener('click', function () {
      var id = reportId;
      var p = findItem(id);
      if (!p) return closeReport();
      var sel = $('#reportCatSelect');
      var target = sel && sel.value;
      if (!target) { $('#reportHint').textContent = '请先选择一个正确的分类'; return; }
      var txt = reportFeedbackText(p, 'recat', target);
      var short = shortTitle(p);
      if (target === p.cat) undoReport(id);   // 选回原分类 = 撤销转移
      else addRecat(id, target);
      closeReport();
      apply();               // 从当前分类移除（在目标分类里出现）
      var man = state.manifest || {};
      var lab = ((man.galCats || {})[target] || [target])[0];
      toast('已转移「' + short + '」→「' + lab + '」', {
        label: '撤销', onClick: function () { undoReport(id); apply(); toast('已恢复「' + short + '」到原分类'); }
      });
      try { copyText(txt); } catch (e) {}
    });
    if ($('#reportCopy')) $('#reportCopy').addEventListener('click', function () {
      var p = findItem(reportId);
      if (!p) return;
      var sel = $('#reportCatSelect');
      var txt = reportFeedbackText(p, sel && sel.value ? 'recat' : 'hide', sel && sel.value);
      copyText(txt).then(function () {
        $('#reportHint').textContent = '✓ 反馈内容已复制，可直接粘贴发给站长';
      }, function () {
        $('#reportHint').textContent = '复制失败，请手动选择文本';
      });
    });

    $('#searchBtn').addEventListener('click', doSearch);
    $('#searchInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(); });
    var timer;
    $('#searchInput').addEventListener('input', function () {
      clearTimeout(timer); timer = setTimeout(doSearch, 320);
    });
    function doSearch() {
      state.q = $('#searchInput').value; state.page = 1; apply();
      if (!state.done[state.tab]) {
        var q0 = state.q;
        ensureAll(state.tab).then(function () {
          if (state.q === q0) apply();
        });
      }
    }

    document.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });

    $('#langGroup').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-lang]');
      if (!b) return;
      $('#langGroup').querySelectorAll('button').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      state.lang = b.dataset.lang; state.page = 1; apply();
    });
    $('#sortGroup').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-sort]');
      if (!b) return;
      $('#sortGroup').querySelectorAll('button').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      state.sort = b.dataset.sort; state.page = 1; apply();
    });

    // KOOK 栏目子筛选（仅 KOOK 分类可见）
    if ($('#kookGroup')) $('#kookGroup').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-sub]');
      if (!b) return;
      state.kookSub = b.dataset.sub; state.page = 1;
      syncKookBar(); apply();
    });

    // 人像性别子筛选（仅人像分类可见）
    if ($('#genderGroup')) $('#genderGroup').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-gender]');
      if (!b) return;
      $('#genderGroup').querySelectorAll('button').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      state.gender = b.dataset.gender; state.page = 1; apply();
    });

    // 收藏库: 图片 / 视频 切换
    if ($('#favKindGroup')) $('#favKindGroup').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-favkind]');
      if (!b) return;
      state.favKind = b.dataset.favkind; state.page = 1;
      syncFavBar(); apply();
    });
    // 弹窗里的收藏按钮
    if ($('#favBtn')) $('#favBtn').addEventListener('click', function () {
      if (state.openId) toggleFav(state.openId);
    });

    // 「只看风格参考」：打开时若池子还没拉全，先把分片拉完再筛，避免结果不全
    // 「自动播放」开关：默认开，关过一次就记住
    $('#autoplayBtn').addEventListener('click', function () { setAutoplay(!autoplayOn); });

    if ($('#refGroup')) $('#refGroup').addEventListener('click', function () {
      state.onlyRefs = !state.onlyRefs;
      $('#refGroup').querySelector('button').classList.toggle('active', state.onlyRefs);
      state.page = 1;
      apply();
      if (state.onlyRefs && !state.done[state.tab]) {
        var t = state.tab;
        busy(true, '正在汇总全部数据…');
        ensureAll(t).then(function () { if (state.tab === t) { busy(false); apply(); } });
      }
    });

    function doLoadMore() {
      var tab = state.tab, need = (state.page + 1) * PAGE_SIZE;
      function go() { state.page++; render(); }
      if (state[tab].length >= need || state.done[tab]) return go();
      busy(true, '加载更多…');
      loadOneChunk(tab).then(function () { busy(false); go(); });
    }
    $('#loadMoreBtn').addEventListener('click', doLoadMore);
    // 供 settings.js / 下滑自动加载调用: 返回是否真的还有更多可加载
    window.BR_loadMore = function () {
      var tab = state.tab;
      var hasMore = $('#loadMoreWrap').style.display !== 'none' && !state.done[tab];
      if (hasMore) doLoadMore();
      return hasMore;
    };
    window.BR_rerender = function () { render(); };
    window.BR_setPageSize = function (n) { if (n === 24 || n === 48 || n === 72) { PAGE_SIZE = n; state.page = 1; render(); } };
    // 供设置面板: 当前已渲染的可见卡片 id 列表 / 按 id 打开大图 / 关闭弹窗
    window.BR_visibleIds = function () {
      return Array.prototype.map.call(
        document.querySelectorAll('#grid .prompt-card'), function (c) { return c.dataset.id; });
    };
    window.BR_openById = function (id) { if (id) openModal(id); };
    window.BR_closeModal = closeModal;
    window.BR_modalOpen = function () { return $('#modalMask').classList.contains('open'); };
    window.BR_currentId = function () { return state.openId; };
    // 举报记录：设置面板「全部恢复」调用，清本地缓存并重绘
    window.BR_clearReports = function () { clearReports(); apply(); };

    $('#copyBtn').addEventListener('click', function () {
      var open = $('#modalMask').classList.contains('open');
      var txt = '';
      if (open) {
        var p = pool().filter(function (x) { return x.id === state.openId; })[0];
        txt = p ? p.body : $('#mBody').textContent;
      }
      var ok = function () {
        $('#copyHint').textContent = '✓ 已复制全文';
        var st = window.BR_SETTINGS;
        if (st && st.copyClose) setTimeout(function () { if (window.BR_closeModal) window.BR_closeModal(); }, 350);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(ok, function () { fb(txt, ok); });
      } else { fb(txt, ok); }
    });
    function fb(text, cb) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); cb(); } catch (e) { toast('复制失败，请手动选择'); }
      document.body.removeChild(ta);
    }

    $('#logoLink').addEventListener('click', function (e) {
      e.preventDefault();
      // 在收藏库里点 logo = 回首页(灵感画廊)
      if (state.tab === 'fav') { switchTab('gal'); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      state.cat = ''; state.q = ''; state.lang = ''; state.page = 1; state.sort = 'newest';
      state.onlyRefs = false; state.gender = ''; state.kookSub = '';
      if ($('#refGroup')) $('#refGroup').querySelector('button').classList.remove('active');
      if ($('#genderGroup')) $('#genderGroup').querySelectorAll('button').forEach(function (x, i) { x.classList.toggle('active', i === 0); });
      syncGenderBar(); syncKookBar();
      $('#searchInput').value = '';
      $('#langGroup').querySelectorAll('button').forEach(function (x, i) { x.classList.toggle('active', i === 0); });
      $('#sortGroup').querySelectorAll('button').forEach(function (x, i) { x.classList.toggle('active', i === 0); });
      buildCategories(); apply();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function stats() {
    var m = state.manifest;
    var total = (m.textCount || 0) + (m.videoCount || 0) + (m.galCount || 0) + (m.vibeCount || 0) + (m.h3Count || 0) + (m.zzCount || 0);
    var z = m.zh || { text: 0, video: 0 };
    $('#statTotal').textContent = fmtNum(total);
    $('#statTotal2').textContent = fmtNum(total);
    $('#statVideo').textContent = fmtNum(m.videoCount || 0);
    $('#statPlay').textContent = fmtNum(m.videoPlayable || 0);
    $('#statCats').textContent = m.totalCats || 0;
    $('#tabTextCnt').textContent = fmtNum(m.textCount || 0);
    // 灵感画廊只装图片提示词，计数就是画廊自己的条数
    var galAll = m.galCount || 0;
    $('#tabGalCnt').textContent = fmtNum(galAll);
    $('#tabVideoCnt').textContent = fmtNum(m.videoCount || 0);
    if ($('#tabVibeCnt')) $('#tabVibeCnt').textContent = fmtNum(m.vibeCount || 0);
    if ($('#tabH3Cnt')) $('#tabH3Cnt').textContent = fmtNum(m.h3Count || 0);
    if ($('#tabZZCnt')) $('#tabZZCnt').textContent = fmtNum(m.zzCount || 0);
    if ($('#tabFavCnt')) $('#tabFavCnt').textContent = fmtNum(favCount());
    $('#heroZh').textContent = fmtNum(z.text + z.video + (m.galCount || 0));
    if ($('#heroGal')) $('#heroGal').textContent = fmtNum(galAll);
    $('#heroVideo').textContent = fmtNum(m.videoCount || 0);
    $('#heroVideoPlay').textContent = fmtNum(m.videoPlayable || 0);
  }

  /* ---------- 黑金轮播（最新收录 · 自动滑动） ---------- */
  function renderHero() {
    var box = $('#heroCarousel');
    if (!box) return;
    var h = (state.manifest && state.manifest.oiHero) || [];
    if (!h.length) { box.style.display = 'none'; return; }
    state.heroRows = h;
    var card = function (x, eager) {
      // 轮播封面同样要过 coverUrl(): 否则会用源图床原图(单张最大 1.2MB), 首屏等十几秒
      // eager 只给"首屏能看见的头几张", 其余交给浏览器按需解码
      return '<div class="hc-card" data-hid="' + esc(x.id) + '" data-hkind="' + x.kind + '" title="点开看提示词">' +
        '<img decoding="async"' + (eager ? ' fetchpriority="high"' : ' loading="lazy"') +
        ' src="' + esc(coverUrl(x.cover)) + '" data-orig="' + esc(coverUrl(x.cover)) + '"' +
        ' referrerpolicy="no-referrer" alt=""' +
        ' onerror="window.__imgFail&&window.__imgFail(this)" />' +
        '<div class="hc-meta"><b>' + esc(x.title) + '</b>' +
        '<i>' + (x.kind === 'video' ? '▶ 视频' : '🖼 图片') + '</i></div></div>';
    };
    // 列表复制一份做无缝循环; 卡片用 margin-right 而不是 gap, 保证两份宽度精确 = 200%
    // 1440 宽视口首屏只看得见 ~7 张, 前 10 张给高优先级, 其余走懒加载
    var EAGER = 10;
    var row = h.map(function (x, i) { return card(x, i < EAGER); })
      .concat(h.map(function (x) { return card(x, false); })).join('');
    // 轮播在最上面, 比网格更该先到手: 给首屏可见的头几张发 preload, 抢在网格之前排队
    var head = document.querySelector('head');
    h.slice(0, EAGER).forEach(function (x) {
      var u = coverUrl(x.cover);
      if (!u || !/^https?:\/\//.test(u)) return;
      var l = document.createElement('link');
      l.rel = 'preload'; l.as = 'image'; l.href = u;
      head.appendChild(l);
    });
    box.innerHTML = '<div class="hc-head"><span class="hc-t">✦ 最新收录 · 每日上新</span>' +
      '<span class="hc-tip">自动滑动 · 悬停暂停 · 点击看提示词</span></div>' +
      '<div class="hc-viewport"><div class="hc-track">' + row + '</div></div>';
    box.onclick = function (e) {
      var c = e.target.closest('.hc-card');
      if (c) openHero(c.dataset.hid, c.dataset.hkind);
    };
  }
  /* 轮播条目自带字段就够开弹窗：最新收录的图片可能还在后面的分片里，
     不必为了点一张图去等整库加载完。 */
  function heroToItem(x) {
    var body = x.body || x.desc || x.title || '';
    var cm = (state.manifest && state.manifest.galCats) || {};
    return {
      id: x.id, kind: x.kind || 'image', title: x.title || '', body: body,
      cat: x.cat || '', catLabel: (cm[x.cat] && cm[x.cat][0]) || '最新收录',
      catIcon: (cm[x.cat] && cm[x.cat][1]) || '✨',
      desc: x.desc || '', cover: x.cover || '', refs: [], time: x.time || '',
      author: '', lang: 'zh', type: 'IMAGE', dev: false, chars: body.length,
      isJson: false, license: '', url: '', source: 'gal', fb: 'assets/img/cat-others.jpg'
    };
  }
  function openHero(id, kind) {
    var pools = ['gal', 'video', 'vibe'];
    function find() {
      for (var t = 0; t < pools.length; t++) {
        var arr = state[pools[t]] || [];
        for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
      }
      return null;
    }
    var it = find();
    if (it) { openModal(it); return; }
    var hx = (state.heroRows || []).filter(function (x) { return x.id === id; })[0];
    if (hx) { openModal(heroToItem(hx)); return; }
    // 轮播条目理论上在最前分片里; 万一还没加载(不在起始页), 把几个池都拉齐再找
    Promise.all(pools.map(function (t) { return ensureAll(t); })).then(function () {
      var it2 = find();
      if (it2) openModal(it2);
    });
  }

  // 后台预热分类首屏包: 触发 CDN 边缘缓存, 用户点分类时命中缓存零等待。
  // 关键1 并发限量 2 —— 37 个包各 5~22s(冷), 一次拉太猛立刻占满 6 连接,
  //   用户正点的小分类包(17KB)被饿死在队尾 → "点分类 0 条"(本文件反复出现的病根)。
  // 关键2 全程可被"点分类"瞬间掐断(pauseWarmup) —— 用户一点分类就 abort 掉在飞的预热,
  //   把 6 个连接让给"被点的分类包 + 补分片", 冷启动也能尽快拿到首屏; 拉完再 resume 续预热。
  // 关键3 只有成功拿到 rows 才写 catPackCache(resolved promise); 被掐/失败/空包一律不写,
  //   让点击方自己去拉 —— 绝不遗留一个永远 null 的 promise 把该分类卡死在 0 条。
  var warmCtl = null, warmResumeT = null, warmGen = 0;
  function pauseWarmup() {
    if (warmCtl) { try { warmCtl.abort(); } catch (e) {} warmCtl = null; }
    if (warmResumeT) { clearTimeout(warmResumeT); warmResumeT = null; }
  }
  function resumeWarmupSoon(ms) {
    if (warmResumeT) clearTimeout(warmResumeT);
    warmResumeT = setTimeout(function () { warmResumeT = null; if (state.manifest) warmupCatPacks(state.manifest); }, ms || 5000);
  }
  function warmupCatPacks(m) {
    var cp = (m && m.galCatPack) || {};
    var keys = Object.keys(cp).filter(function (k) { return cp[k] && !catPackCache[cp[k]]; });
    if (!keys.length) return;
    pauseWarmup();
    var i = 0, active = 0, MAX = 2, gen = ++warmGen;
    var ctl = (window.AbortController) ? new AbortController() : null;
    warmCtl = ctl;
    var sig = ctl ? ctl.signal : undefined;
    function next() {
      if (gen !== warmGen) return;   // 已被更新的预热/暂停顶替: 停手
      while (active < MAX && i < keys.length) {
        var nm = cp[keys[i++]];
        active++;
        (function (nm2) {
          fetch(dataUrl(nm2 + '.json'), sig ? { signal: sig } : undefined)
            .then(function (r) { return r.ok ? r.json() : null; })
            .catch(function (e) { if (e && e.name === 'AbortError') return undefined; return null; })
            .then(function (rows) {
              // AbortError -> undefined: 不写缓存, 让点击方自己拉
              if (Array.isArray(rows) && rows.length && !catPackCache[nm2]) catPackCache[nm2] = Promise.resolve(rows);
              active--;
              if (gen === warmGen) next();
            });
        })(nm);
      }
    }
    next();
  }

  function boot(retried) {
    // 一进页就给加载态: 数据在路上时用户看到转圈, 而不是一片空白以为站坏了
    busy(true, '正在加载首屏数据…');
    var mctl = (window.AbortController) ? new AbortController() : null;
    /* manifest 已内联在 index.html 里(23KB), 首屏不必再等它一个往返 ——
       国内直连 github.io 这次往返实测 1~7 秒, 是"打开很久"的主因。
       内存里这份立即用于渲染; 同时后台再拉一次做校正(数据刚更新时用得上)。 */
    var inline = window.__MANIFEST_INLINE;
    if (inline && inline.galCats) {
      start(inline);
      // 后台校正: 拿到新 manifest 后只更新计数/分类元信息, 不重绘首屏
      timedFetch(dataUrl('manifest.json'), mctl).then(function (m2) {
        if (!m2 || !m2.galCats) return;
        if (m2.packsSig && inline.packsSig && m2.packsSig !== inline.packsSig) {
          state.manifest = m2;      // 数据换了一批(例如每日刷新刚跑完): 后续请求用新的分片号
          stats(); buildCategories();
        }
      }).catch(function () {});
      return;
    }
    timedFetch(dataUrl('manifest.json'), mctl).then(start).catch(function (e) {
      $('#grid').innerHTML = '<div class="empty"><strong>数据加载失败</strong>' +
        '请刷新页面重试。</div>';
      console.error(e);
    });

    function start(m) {
      state.manifest = m;
      var start = tabFromUrl() || 'gal';
      state.tab = start;
      $('#langGroup').style.display = (start === 'gal' || start === 'vibe' || start === 'h3' || start === 'fav') ? 'none' : '';
      if ($('#refGroup')) $('#refGroup').style.display = start === 'fav' ? 'none' : '';
      if ($('#autoplayGroup')) $('#autoplayGroup').style.display = (start === 'video' || start === 'vibe' || start === 'h3' || start === 'fav') ? '' : 'none';
      document.querySelectorAll('.tab').forEach(function (b) {
        b.classList.toggle('active', b.dataset.tab === start);
      });
      bind();
      autoplayOn = wantAutoplay();     // 读用户的偏好（默认开）
      setAutoplay(autoplayOn);
      stats();                       // 计数全部来自 manifest，瞬间渲染
      renderHero();                  // 黑金轮播（开放精选）
      // 分类栏只依赖 manifest, manifest 一到立刻渲染 —— 不再等 cp_all/首片, 消除首屏白屏(用户以为页面坏了)
      buildCategories();
      var afterTab = function () { apply(); };
      if (start === 'gal' && m.galAllPack) {
        // 首屏: 拉 cp_all(即时首屏) + gal_0 首片(兜底数据, 点分类时即使分类包未到也有图)。
        // gal_0 仅占 1 个 CDN 连接(不会饿死分类包); gal 页签不再后台预取后续大分片。
        loadPack('gal', m.galAllPack, 'gal', null, function () {
          loadTab(start, afterTab);   // 拉 gal_0 首片作兜底
          setTimeout(function () { warmupCatPacks(m); }, 1200);   // 首屏后再预热(并发3, 不抢交互)
        });
      } else {
        loadTab(start, afterTab);    // 其他页签分片少, 仍取第 0 片 + 后台渐进拉取
        setTimeout(function () { warmupCatPacks(m); }, 1200);
      }
    }
  }

  /* 面板只有一个全局实例：点空白、滚动页面、改窗口大小时统一收起。
     面板自身的滚动不能收起，否则 ninety 多个模型没法慢慢挑。 */
  document.addEventListener('click', function () { closeZZMenu(); });
  window.addEventListener('scroll', function (e) {
    if (e.target && e.target.id === 'zzModelMenu') return;
    closeZZMenu();
  }, true);
  window.addEventListener('resize', function () { closeZZMenu(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeZZMenu();
  });

  boot();
})();
