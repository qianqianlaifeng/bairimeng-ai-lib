#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""接入 OpenZhenZhen 提示词画廊（www.zzai.app/prompt-gallery）的公开接口。

接口（免登录、公开可读）：
  GET /api/prompt-gallery/v1/facets            分类 / 模型 / 标签清单
  GET /api/prompt-gallery/v1/prompts           列表（游标分页，limit 上限 50）
      ?model=模型名 &media_type=image|video &category= &tag= &sort=latest|relevance &cursor= &limit=
      返回 data.items / data.next_cursor / data.total
  GET /api/prompt-gallery/v1/prompts/{slug}    详情（正文在 prompt_zh / prompt / prompt_en）

列表里没有提示词正文，只有约 20 字的预览，所以每条都要再打一次详情接口。
全站 4.6 万条不可能全抓，这里按模型分桶取「每个模型最新 N 条」：
大模型（上万条）取 240，中等的取 120/60，冷门模型全取 —— 保证每个模型都能筛出内容。

产出：
  data/zz_0.json ...           每片 100 条，按发布时间倒序
  data/manifest.json           追加 chunks.zz / zzCats / catCounts.zz / zzCount / zzModels

行格式（12 字段，前端 expandZZ 解析）：
  [id, title, body, cat, desc, cover, refs, time, videoUrl, modelLabel, mediaType, author]
"""
import argparse
import glob
import json
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.environ.get("GAL_OUTDIR") or os.path.join(ROOT, "data")
API = "https://www.zzai.app/api/prompt-gallery/v1"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
SHARD = 100
PAGE = 50                      # 接口 limit 上限就是 50，传 100 会 400
ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE


# ------------------------------------------------------------------ HTTP
def api_get(path, params=None, tries=4, timeout=30):
    url = API + path
    if params:
        clean = {k: v for k, v in params.items() if v not in (None, "")}
        if clean:
            url += "?" + urllib.parse.urlencode(clean)
    last = None
    for n in range(tries):
        try:
            req = urllib.request.Request(url, headers={
                "Accept": "application/json",
                "User-Agent": UA,
                "Referer": "https://www.zzai.app/prompt-gallery",
            })
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
                return json.loads(r.read().decode("utf-8", "ignore"))
        except urllib.error.HTTPError as e:
            last = e
            # 429 是接口的速率限制：退避久一点，别把整个任务打死
            if e.code == 429:
                wait = 12 * (n + 1)
                if n == tries - 1:
                    break
                time.sleep(wait)
                continue
            if e.code == 404:
                break
        except Exception as e:
            last = e
        if n < tries - 1:
            time.sleep(0.6 * (n + 1))
    return {"_err": str(last)[:120]}


# ------------------------------------------------------------------ 工具
def quota(total):
    """每个模型取多少条。接口有速率限制(实测 4 并发 / 8 req/s 稳定)，
    所以总量控制在两千条上下，既覆盖每个模型又不至于跑太久。"""
    if total >= 1000:
        return 120
    if total >= 300:
        return 80
    if total >= 60:
        return 50
    return max(0, total)


def cat_slug(label):
    s = re.sub(r"[^a-z0-9]+", "-", str(label).lower()).strip("-")
    if not s:
        import hashlib
        s = "m" + hashlib.md5(str(label).encode("utf-8")).hexdigest()[:6]
    return "zz-" + s


def media_path(url):
    """图床地址 -> /m/z/<path>（数据里不出现源站图床域名）。"""
    if not url:
        return ""
    m = re.match(r"^https?://[^/]+(/.*)$", url)
    if not m:
        return ""
    return "/m/z" + m.group(1)


def day_of(ts):
    try:
        return time.strftime("%Y-%m-%d", time.localtime(int(ts)))
    except Exception:
        return ""


def short_title(t, body, n=26):
    s = re.sub(r"\s+", " ", str(t or "")).strip()
    if not s:
        s = re.sub(r"\s+", " ", str(body or "")).strip()
    if len(s) <= n:
        return s or "无标题"
    return s[:n] + "…"


# ------------------------------------------------------------------ 抓取
def get_facets():
    d = api_get("/facets")
    return (d.get("data") or {}) if isinstance(d, dict) else {}


def count_of(model):
    d = api_get("/prompts", {"model": model, "limit": 1}, tries=2)
    try:
        return int((d.get("data") or {}).get("total") or 0)
    except Exception:
        return 0


def list_model(model, want):
    """按发布时间倒序拉该模型前 want 条。"""
    out, cursor, guard = [], None, 0
    while len(out) < want and guard < 12:
        guard += 1
        d = api_get("/prompts", {"model": model, "limit": PAGE, "sort": "latest", "cursor": cursor})
        data = (d.get("data") or {}) if isinstance(d, dict) else {}
        items = data.get("items") or []
        if not items:
            break
        out.extend(items)
        cursor = data.get("next_cursor")
        if not cursor:
            break
    return out[:want]


def detail_body(slug):
    """详情接口取正文。"""
    d = api_get("/prompts/" + urllib.parse.quote(str(slug), safe=""), tries=2)
    data = (d.get("data") or {}) if isinstance(d, dict) else {}
    for k in ("prompt_zh", "prompt", "prompt_en", "description"):
        v = data.get(k)
        if isinstance(v, str) and v.strip():
            return v.strip()
    return ""


# ------------------------------------------------------------------ 主流程
def load_old():
    old = {}
    for p in sorted(glob.glob(os.path.join(DATA, "zz_*.json"))):
        try:
            for r in json.load(open(p, encoding="utf-8")):
                if isinstance(r, list) and len(r) >= 8:
                    old[str(r[0])] = r
        except Exception:
            pass
    return old


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--max-per-model", type=int, default=0, help="调试用：覆盖配额上限")
    ap.add_argument("--only", default="", help="只抓某个模型（调试用）")
    args = ap.parse_args()

    facets = get_facets()
    models = facets.get("models") or []
    if not models:
        print("[zz] facets 拉取失败，退出")
        return 1
    print("[zz] 模型 %d 个 | 分类 %d 个" % (len(models), len(facets.get("categories") or [])))

    # 1) 先拿每个模型的 total，决定配额
    with ThreadPoolExecutor(max_workers=4) as ex:
        totals = dict(zip(models, ex.map(count_of, models)))
    picks = []
    for m in models:
        t = totals.get(m) or 0
        if t <= 0:
            continue
        q = quota(t)
        if args.max_per_model:
            q = min(q, args.max_per_model)
        if q > 0:
            picks.append((m, q, t))
    picks.sort(key=lambda x: -x[2])
    print("[zz] 计划抓取 %d 个模型，合计约 %d 条" % (len(picks), sum(p[1] for p in picks)))

    # 2) 拉列表
    got = {}
    for m, q, t in picks:
        if args.only and args.only != m:
            continue
        items = list_model(m, q)
        for it in items:
            sid = str(it.get("id") or "")
            if sid and sid not in got:
                it["_model_label"] = m
                got[sid] = it
        print("  %-42s %d/%d" % (m[:42], len(items), q), flush=True)
        time.sleep(0.12)

    print("[zz] 列表合计 %d 条（已去重）" % len(got))

    # 3) 详情补正文（已有正文的旧行直接复用，不重复请求）
    old = load_old()
    need = []
    for sid, it in got.items():
        o = old.get("zz-" + sid)
        if o and len(str(o[2] or "")) > 32:
            continue
        need.append(it)
    print("[zz] 需要拉详情的 %d 条（其余复用旧正文）" % len(need))

    bodies = {}
    done = [0]

    def work(it):
        b = detail_body(it.get("slug"))
        if b:
            bodies[str(it.get("id"))] = b
        done[0] += 1
        if done[0] % 200 == 0:
            print("      详情进度 %d/%d" % (done[0], len(need)), flush=True)

    with ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(work, need))

    print("[zz] 详情到手 %d / %d" % (len(bodies), len(need)))

    # 4) 组装行
    rows = []
    for sid, it in got.items():
        o = old.get("zz-" + sid)
        body = bodies.get(sid) or (o[2] if o and len(str(o[2] or "")) > 32 else "")
        if not body:
            body = str(it.get("description") or "").strip()
        if not body:
            continue                      # 没正文的没意义，丢掉
        label = it.get("_model_label") or it.get("model_label") or "其他"
        media = it.get("media_type") or "image"
        cover = media_path(it.get("cover_url") or "")
        murl = it.get("media_url") or ""
        video = media_path(murl) if media == "video" else ""
        if not cover and media == "video":
            cover = ""                    # 没海报就让它用视频当封面
        author = ((it.get("author") or {}).get("display_name") or "").strip()
        w, h = it.get("media_width") or 0, it.get("media_height") or 0
        desc = "%s · %s" % (label, ("%dx%d" % (w, h)) if w and h else media)
        rows.append([
            "zz-" + sid,
            short_title(it.get("title"), body),
            body,
            cat_slug(label),
            desc,
            cover,
            [],
            day_of(it.get("published_at")),
            video,
            label,
            media,
            author,
        ])

    # 同一模型内部再按时间倒序（列表本来就是 latest，这里稳一手）
    rows.sort(key=lambda r: (r[7] or "", r[0]), reverse=True)
    print("[zz] 有效行 %d 条" % len(rows))

    if args.dry_run:
        print("[zz] 干跑结束，未写文件")
        return 0

    # 5) 写分片
    for p in glob.glob(os.path.join(DATA, "zz_*.json")):
        try:
            os.remove(p)
        except OSError:
            pass
    n_shard = max(1, (len(rows) + SHARD - 1) // SHARD)
    for i in range(n_shard):
        part = rows[i * SHARD:(i + 1) * SHARD]
        if not part:
            break
        with open(os.path.join(DATA, "zz_%d.json" % i), "w", encoding="utf-8") as f:
            json.dump(part, f, ensure_ascii=False, separators=(",", ":"))

    # 6) 更新 manifest
    mf = os.path.join(DATA, "manifest.json")
    man = json.load(open(mf, encoding="utf-8"))
    counts, cats, media_of = {}, {}, {}
    for r in rows:
        k = r[3]
        counts[k] = counts.get(k, 0) + 1
        cats[k] = [r[9], "🎬" if r[10] == "video" else "🖼️"]
        media_of.setdefault(k, set()).add(r[10])
    # 混合了图片和视频的模型用中性图标
    for k, ms in media_of.items():
        if len(ms) > 1:
            cats[k][1] = "🎨"
    man.setdefault("chunks", {})["zz"] = n_shard
    man["zzCats"] = cats
    man["zzCount"] = len(rows)
    man["zzModels"] = [{"k": k, "label": cats[k][0], "n": counts[k],
                        "icon": cats[k][1]} for k in sorted(counts, key=lambda x: -counts[x])]
    cc = man.setdefault("catCounts", {})
    cc["zz"] = counts
    with open(mf, "w", encoding="utf-8") as f:
        json.dump(man, f, ensure_ascii=False, separators=(",", ":"))
    print("[zz] 分片 %d 个 | 模型分类 %d 个 | 已更新 manifest" % (n_shard, len(counts)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
