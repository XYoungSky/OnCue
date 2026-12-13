/*
 * OnCue 核心逻辑：纯函数，不依赖 DOM。
 * 浏览器中挂在 window.OnCue 上；Node 中通过 module.exports 导出（用于测试）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OnCue = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');

  // ---------------------------------------------------------------------------
  // 时间格式
  // ---------------------------------------------------------------------------

  /**
   * 把用户输入的视频位置解析成秒数。
   * 支持：90 / 90.5 / 12:30 / 1:02:03 / 1h2m3s / 2m30s / 1小时2分3秒 / 全角冒号。
   * 空字符串视为 0；无法识别时返回 NaN。
   */
  function parseTimecode(input) {
    if (input == null) return 0;
    const s = String(input).trim().replace(/：/g, ':').replace(/\s+/g, '').toLowerCase();
    if (s === '') return 0;

    if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);

    if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(s)) {
      const parts = s.split(':').map(parseFloat);
      for (let i = 1; i < parts.length; i++) if (parts[i] >= 60) return NaN;
      return parts.reduce((acc, v) => acc * 60 + v, 0);
    }

    const m = s.match(
      /^(?:(\d+(?:\.\d+)?)(?:h|小时|时))?(?:(\d+(?:\.\d+)?)(?:min|m|分钟|分))?(?:(\d+(?:\.\d+)?)(?:sec|s|秒钟|秒))?$/
    );
    if (m && (m[1] || m[2] || m[3])) {
      return (parseFloat(m[1]) || 0) * 3600 + (parseFloat(m[2]) || 0) * 60 + (parseFloat(m[3]) || 0);
    }
    return NaN;
  }

  /** 秒数 → "1:02:03" 或 "2:03"（向下取整到秒）。 */
  function formatTimecode(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  /** 倒计时显示：一小时以上 "1:02:03"，否则 "02:03.4"（十分之一秒向上取整，到点才显示 0）。 */
  function formatCountdown(ms) {
    const tenths = Math.ceil(Math.max(0, ms) / 100);
    const total = Math.floor(tenths / 10);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
    return `${pad(m)}:${pad(s)}.${tenths % 10}`;
  }

  /** 毫秒 → "1 小时 2 分 3 秒" 这样的口语化时长。 */
  function humanDuration(ms) {
    let sec = Math.max(0, Math.round(ms / 1000));
    const d = Math.floor(sec / 86400); sec -= d * 86400;
    const h = Math.floor(sec / 3600); sec -= h * 3600;
    const m = Math.floor(sec / 60); sec -= m * 60;
    const parts = [];
    if (d) parts.push(`${d} 天`);
    if (h) parts.push(`${h} 小时`);
    if (m) parts.push(`${m} 分`);
    if (sec || parts.length === 0) parts.push(`${sec} 秒`);
    return parts.join(' ');
  }

  /** datetime-local 的值（本地时间，无时区）→ 毫秒时间戳。无效时返回 NaN。 */
  function parseLocalDateTime(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(String(value || '').trim());
    if (!m) return NaN;
    const ms = m[7] ? parseInt(m[7].padEnd(3, '0'), 10) : 0;
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0), ms).getTime();
  }

  /** 毫秒时间戳 → datetime-local 可用的值 "YYYY-MM-DDTHH:mm:ss"（本地时间）。 */
  function toLocalDateTimeValue(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
      `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  // ---------------------------------------------------------------------------
  // 链接处理
  // ---------------------------------------------------------------------------

  const STOP_CHARS = '\\s"\'<>，。！？、；：“”‘’（）【】《》「」';
  const URL_RE = new RegExp(`https?:\\/\\/[^${STOP_CHARS}]+`, 'i');
  const BARE_RE = new RegExp(`(?:^|[\\s${STOP_CHARS.slice(2)}(])((?:[a-z0-9-]+\\.)+[a-z]{2,}(?:\\/[^${STOP_CHARS}]*)?)`, 'i');

  /**
   * 从一段文字中提取第一个链接。可以直接粘贴 App 的“分享”文字，
   * 例如 "【某视频】 https://b23.tv/xxxx"。没有协议头的 "www.xx.com/..." 会补上 https://。
   */
  function extractUrl(text) {
    if (!text) return '';
    const s = String(text).trim();
    let found = '';
    const m = s.match(URL_RE);
    if (m) found = m[0];
    else {
      const b = s.match(BARE_RE);
      if (b) found = 'https://' + b[1];
    }
    return found.replace(/[.,!?;:)\]}]+$/, '');
  }

  /** 解析为 URL 对象，只允许 http / https。 */
  function toUrl(raw) {
    let u;
    try {
      u = new URL(String(raw).trim());
    } catch (e) {
      throw new Error('链接格式不正确');
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      throw new Error('只支持 http:// 或 https:// 开头的链接');
    }
    return u;
  }

  const MEDIA_EXT_RE = /\.(mp4|m4v|webm|ogv|ogg|mov|mp3|m4a|aac|wav|flac|opus)$/i;

  /** 根据域名识别网站。 */
  function detectSite(u) {
    const host = u.hostname.toLowerCase();
    const is = (domain) => host === domain || host.endsWith('.' + domain);
    if (is('youtube.com') || is('youtube-nocookie.com')) return { id: 'youtube', name: 'YouTube' };
    if (host === 'youtu.be') return { id: 'youtu.be', name: 'YouTube' };
    if (is('bilibili.com')) return { id: 'bilibili', name: '哔哩哔哩' };
    if (host === 'b23.tv') return { id: 'b23', name: '哔哩哔哩（短链接）' };
    if (is('vimeo.com')) return { id: 'vimeo', name: 'Vimeo' };
    if (is('twitch.tv')) return { id: 'twitch', name: 'Twitch' };
    if (is('nicovideo.jp') || host === 'nico.ms') return { id: 'niconico', name: 'niconico' };
    if (is('dailymotion.com')) return { id: 'dailymotion', name: 'Dailymotion' };
    if (MEDIA_EXT_RE.test(u.pathname)) return { id: 'media', name: '视频/音频文件' };
    return { id: 'other', name: u.hostname };
  }

  function twitchTime(s) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}h${m}m${s % 60}s`;
  }

  /**
   * 生成“跳到第 seconds 秒”的链接，按网站选择对应的时间参数。
   * 返回 { url, site, siteId, supported, note }。
   * 只用 URL / searchParams 修改，原有参数（如 B 站分 P 的 ?p=2）会被保留。
   */
  function buildJumpUrl(raw, seconds) {
    const u = toUrl(raw);
    const s = Math.max(0, Math.round(Number(seconds) || 0));
    const site = detectSite(u);
    const out = (supported, note) => ({ url: u.href, site: site.name, siteId: site.id, supported, note: note || '' });

    switch (site.id) {
      case 'youtube': {
        const shorts = u.pathname.match(/^\/(shorts|live)\/([\w-]+)/);
        if (shorts) {
          u.pathname = '/watch';
          u.searchParams.set('v', shorts[2]);
        }
        if (/^\/embed\//.test(u.pathname)) {
          u.searchParams.set('start', String(s));
          u.searchParams.delete('t');
        } else {
          u.searchParams.delete('start');
          u.searchParams.set('t', String(s));
        }
        if (/^#?t=/.test(u.hash)) u.hash = '';
        return out(true);
      }
      case 'youtu.be':
        u.searchParams.set('t', String(s));
        return out(true);
      case 'bilibili':
        u.searchParams.delete('start_progress');
        u.searchParams.set('t', String(s));
        return out(true);
      case 'b23':
        u.searchParams.set('t', String(s));
        return out(true, '短链接可能会丢失时间参数，建议使用浏览器地址栏中的完整链接。');
      case 'vimeo':
        u.hash = `t=${s}s`;
        return out(true);
      case 'twitch':
        if (/^\/videos\/\d+/.test(u.pathname)) {
          u.searchParams.set('t', twitchTime(s));
          return out(true);
        }
        return out(false, '直播无法指定开始位置，到时只会打开链接。');
      case 'niconico':
        u.searchParams.set('from', String(s));
        return out(true);
      case 'dailymotion':
        u.searchParams.set('start', String(s));
        return out(true);
      case 'media':
        u.hash = `t=${s}`;
        return out(true);
      default:
        u.searchParams.set('t', String(s));
        return out(true, '未识别的网站，将添加 ?t= 参数，可能无效。');
    }
  }

  /** 如果是 YouTube 视频链接，返回 11 位视频 ID，否则返回 null。 */
  function youtubeId(raw) {
    let u;
    try { u = toUrl(raw); } catch (e) { return null; }
    const site = detectSite(u).id;
    let id = null;
    if (site === 'youtu.be') id = u.pathname.split('/')[1];
    else if (site === 'youtube') {
      const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/);
      id = m ? m[1] : (u.pathname === '/watch' ? u.searchParams.get('v') : null);
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  }

  /**
   * 从哔哩哔哩视频链接中取出 BV 号或 av 号，以及分 P 序号（默认 1）。
   * 不是哔哩哔哩视频页时返回 null。
   */
  function bilibiliVideo(raw) {
    let u;
    try { u = toUrl(raw); } catch (e) { return null; }
    if (detectSite(u).id !== 'bilibili') return null;
    const bv = u.pathname.match(/\/video\/(BV[0-9A-Za-z]{10})(?:[/?#]|$)/);
    const av = bv ? null : u.pathname.match(/\/video\/av(\d+)(?:[/?#]|$)/i);
    if (!bv && !av) return null;
    const page = parseInt(u.searchParams.get('p'), 10);
    return { bvid: bv ? bv[1] : null, aid: av ? av[1] : null, page: page > 0 ? page : 1 };
  }

  // ---------------------------------------------------------------------------
  // 时钟校准
  //
  // 服务器返回的 HTTP Date 头只精确到秒（向下取整）。一次请求在本机时间 [sent, received]
  // 之间的某一刻生成，此时服务器时间在 [D, D+1000) 之内，所以
  //   offset = 服务器时间 − 本机时间 ∈ [D − received, D + 1000 − sent]。
  // 多次采样取交集，并且把下一次请求安排在“估计的整秒边界”附近（相当于二分查找），
  // 几次之后误差就能缩小到接近一次往返的时间。
  // ---------------------------------------------------------------------------

  function addClockSample(bounds, sample) {
    return {
      lo: Math.max(bounds.lo, sample.serverDate - sample.received),
      hi: Math.min(bounds.hi, sample.serverDate + 1000 - sample.sent),
    };
  }

  /** 下一次请求应在本机的哪个时刻发出，才能让它在服务器的整秒边界附近被处理。 */
  function nextProbeTime(bounds, now, rtt) {
    if (!Number.isFinite(bounds.lo) || !Number.isFinite(bounds.hi)) return now;
    const mid = (bounds.lo + bounds.hi) / 2;
    const half = rtt / 2;
    const k = Math.ceil((now + half + 5 + mid) / 1000);
    return k * 1000 - mid - half;
  }

  /**
   * 估算本机时钟偏差。
   * opts.probe(): Promise<{ sent, received, serverDate }>（serverDate 为毫秒，失败可返回 null）
   * opts.now(): 本机时间（毫秒）；opts.sleep(ms): Promise
   * 返回 { ok, offset, error, samples }，其中 标准时间 ≈ 本机时间 + offset，误差 ±error 毫秒。
   */
  async function estimateClockOffset(opts) {
    const now = opts.now;
    const sleep = opts.sleep;
    const maxSamples = opts.maxSamples || 12;
    const timeLimit = opts.timeLimit || 15000;
    const targetWidth = opts.targetWidth || 60;
    const start = now();
    let bounds = { lo: -Infinity, hi: Infinity };
    const rtts = [];
    let samples = 0;
    let failures = 0;

    while (samples < maxSamples && now() - start < timeLimit) {
      const rtt = rtts.length ? Math.min(...rtts) : 100;
      const wait = nextProbeTime(bounds, now(), rtt) - now();
      if (wait > 0) await sleep(wait);

      let sample = null;
      try { sample = await opts.probe(); } catch (e) { sample = null; }
      if (!sample || !Number.isFinite(sample.serverDate) || !(sample.received >= sample.sent)) {
        if (++failures >= 3) break;
        continue;
      }
      samples++;
      rtts.push(sample.received - sample.sent);
      bounds = addClockSample(bounds, sample);
      if (bounds.lo > bounds.hi) return { ok: false, reason: 'inconsistent', samples };
      if (samples >= 3 && bounds.hi - bounds.lo <= Math.max(targetWidth, Math.min(...rtts))) break;
    }

    if (!samples) return { ok: false, reason: 'no-samples', samples };
    return {
      ok: true,
      offset: Math.round((bounds.lo + bounds.hi) / 2),
      error: Math.ceil((bounds.hi - bounds.lo) / 2),
      lo: bounds.lo,
      hi: bounds.hi,
      samples,
    };
  }

  return {
    parseTimecode,
    formatTimecode,
    formatCountdown,
    humanDuration,
    parseLocalDateTime,
    toLocalDateTimeValue,
    extractUrl,
    toUrl,
    detectSite,
    buildJumpUrl,
    youtubeId,
    bilibiliVideo,
    addClockSample,
    nextProbeTime,
    estimateClockOffset,
  };
});
