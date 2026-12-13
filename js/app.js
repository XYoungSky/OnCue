/* OnCue 页面逻辑 */
(() => {
  'use strict';

  const C = window.OnCue;
  const $ = (id) => document.getElementById(id);
  const BASE_TITLE = document.title;

  const el = {
    setup: $('setup'),
    form: $('form'),
    url: $('url'),
    urlHint: $('url-hint'),
    pos: $('pos'),
    posHint: $('pos-hint'),
    when: $('when'),
    whenBox: $('when-box'),
    whenHint: $('when-hint'),
    dateText: $('date-text'),
    dateInput: $('date-input'),
    dayPrev: $('day-prev'),
    dayNext: $('day-next'),
    top: document.querySelector('.top'),
    foot: document.querySelector('.foot'),
    stepLink: $('step-link'),
    stepPos: $('step-pos'),
    stepWhen: $('step-when'),
    actions: $('actions'),
    posNext: $('pos-next'),
    card: $('video-card'),
    cardCover: $('card-cover'),
    cardImg: $('card-img'),
    cardPos: $('card-pos'),
    cardDur: $('card-dur'),
    cardSite: $('card-site'),
    cardTitle: $('card-title'),
    cardSub: $('card-sub'),
    cardJumpLabel: $('card-jump-label'),
    cardJumpUrl: $('card-jump-url'),
    countdown: $('countdown'),
    cdLamp: $('cd-lamp'),
    cdLabel: $('cd-label'),
    cdMain: $('cd-main'),
    cdTenths: $('cd-tenths'),
    cdWhen: $('cd-when'),
    cdPos: $('cd-pos'),
    cdUrl: $('cd-url'),
    cdManual: $('cd-manual'),
    cdLink: $('cd-link'),
    cdNote: $('cd-note'),
    stage: $('stage'),
    playerBox: $('player-box'),
    backBtn: $('back-btn'),
    clockStatus: $('clock-status'),
    resyncBtn: $('resync-btn'),
  };
  const segs = { h: $('when-h'), m: $('when-m'), s: $('when-s') };
  const SEG_MAX = { h: 23, m: 59, s: 59 };
  const SEG_ORDER = ['h', 'm', 's'];

  const setText = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };
  const setHint = (node, text, kind) => {
    setText(node, text || '');
    node.className = 'hint' + (kind ? ' ' + kind : '');
  };
  // 重新播放一次 CSS 动画（先移除类名，强制重排，再加回去）
  const replay = (node, cls) => {
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  };
  const pad2 = (n) => String(n).padStart(2, '0');

  // ---------------------------------------------------------------------------
  // 时钟：标准时间 = 本机时间 + clockOffset
  // ---------------------------------------------------------------------------

  let clockOffset = 0;
  const now = () => Date.now() + clockOffset;

  const fullFmt = new Intl.DateTimeFormat('zh-CN', {
    month: 'long', day: 'numeric', weekday: 'short',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
  const dayFmt = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' });

  function timeZoneLabel() {
    let name = '';
    try { name = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* ignore */ }
    const mins = -new Date().getTimezoneOffset();
    const sign = mins >= 0 ? '+' : '-';
    const h = Math.floor(Math.abs(mins) / 60);
    const m = Math.abs(mins) % 60;
    const utc = `UTC${sign}${h}${m ? ':' + pad2(m) : ''}`;
    return name ? `${name}（${utc}）` : utc;
  }

  // ---------------------------------------------------------------------------
  // 状态
  // ---------------------------------------------------------------------------

  let plan = null;       // { url, p, at, info }
  let showErrors = false; // 提交失败后，空白字段也显示为错误
  let phase = 'setup';   // setup | armed | fired

  // ---------------------------------------------------------------------------
  // 开始时间选择器：#when（隐藏）保存 datetime-local 格式的值，界面由它渲染
  // ---------------------------------------------------------------------------

  let whenMs = NaN;
  let whenTouched = false; // 用户改过开始时间后，不再自动更新默认值
  const defaultWhen = () => Math.ceil((now() + 180000) / 60000) * 60000; // 3 分钟后的整分

  function relativeDay(ms) {
    const a = new Date(ms); a.setHours(0, 0, 0, 0);
    const b = new Date(now()); b.setHours(0, 0, 0, 0);
    const diff = Math.round((a - b) / 86400000);
    return { '-1': '昨天', 0: '今天', 1: '明天', 2: '后天' }[diff] || '';
  }

  function renderWhen(opts) {
    const o = opts || {};
    if (!Number.isFinite(whenMs)) return;
    const d = new Date(whenMs);
    const rel = relativeDay(whenMs);
    const dateLabel = (rel ? rel + ' ' : '') + dayFmt.format(d);
    if (el.dateText.textContent !== dateLabel) {
      el.dateText.textContent = dateLabel;
      if (o.animateDate) replay(el.dateText, 'swap');
    }
    el.dateInput.value = C.toLocalDateTimeValue(whenMs).slice(0, 10);
    const vals = { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds() };
    for (const k of SEG_ORDER) {
      if (k !== o.skip) segs[k].value = pad2(vals[k]);
      segs[k].setAttribute('aria-valuenow', String(vals[k]));
    }
    if (o.roll) replay(segs[o.roll.seg], o.roll.dir > 0 ? 'roll-up' : 'roll-down');
  }

  function setWhen(ms, opts) {
    if (!Number.isFinite(ms)) return;
    whenMs = ms;
    el.when.value = C.toLocalDateTimeValue(ms);
    renderWhen(opts);
    updateForm();
  }

  function withPart(seg, value) {
    const d = new Date(whenMs);
    if (seg === 'h') d.setHours(value);
    else if (seg === 'm') d.setMinutes(value);
    else d.setSeconds(value);
    return d.getTime();
  }

  function stepSeg(seg, dir) {
    whenTouched = true;
    const max = SEG_MAX[seg] + 1;
    const cur = { h: new Date(whenMs).getHours(), m: new Date(whenMs).getMinutes(), s: new Date(whenMs).getSeconds() }[seg];
    setWhen(withPart(seg, (cur + dir + max) % max), { roll: { seg, dir } });
  }

  function shiftDay(dir) {
    whenTouched = true;
    const d = new Date(whenMs);
    d.setDate(d.getDate() + dir);
    setWhen(d.getTime(), { animateDate: true });
  }

  // 按住箭头连续调整
  function holdToRepeat(btn, fn) {
    let delay = null;
    let repeat = null;
    const stop = () => { clearTimeout(delay); clearInterval(repeat); };
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); // 不抢走输入框的焦点
      stop();
      fn();
      delay = setTimeout(() => { repeat = setInterval(fn, 70); }, 420);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => btn.addEventListener(t, stop));
    btn.addEventListener('contextmenu', (e) => e.preventDefault()); // 手机长按不弹出菜单
    btn.addEventListener('click', (e) => { if (e.detail === 0) fn(); }); // 键盘触发
  }

  document.querySelectorAll('.step').forEach((btn) => {
    holdToRepeat(btn, () => stepSeg(btn.dataset.seg, Number(btn.dataset.step)));
  });
  holdToRepeat(el.dayPrev, () => shiftDay(-1));
  holdToRepeat(el.dayNext, () => shiftDay(1));

  el.dateInput.addEventListener('click', () => {
    try { el.dateInput.showPicker(); } catch (e) { /* 不支持时由浏览器默认行为处理 */ }
  });
  el.dateInput.addEventListener('change', () => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(el.dateInput.value);
    if (!m) return;
    whenTouched = true;
    const d = new Date(whenMs);
    d.setFullYear(+m[1], +m[2] - 1, +m[3]);
    setWhen(d.getTime(), { animateDate: true });
  });

  SEG_ORDER.forEach((k, i) => {
    const input = segs[k];
    const next = segs[SEG_ORDER[i + 1]];
    const prev = segs[SEG_ORDER[i - 1]];

    input.addEventListener('focus', () => setTimeout(() => input.select(), 0));
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '').slice(0, 2);
      input.value = digits;
      if (!digits) return;
      whenTouched = true;
      const v = Math.min(parseInt(digits, 10), SEG_MAX[k]);
      const done = digits.length === 2 || parseInt(digits, 10) * 10 > SEG_MAX[k];
      setWhen(withPart(k, v), { skip: done ? null : k });
      if (done && next) next.focus();
    });
    input.addEventListener('blur', () => renderWhen());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        stepSeg(k, e.key === 'ArrowUp' ? 1 : -1);
        input.select();
      } else if (e.key === 'ArrowRight' && next && input.selectionStart === input.value.length) {
        e.preventDefault(); next.focus();
      } else if (e.key === 'ArrowLeft' && prev && input.selectionEnd === 0) {
        e.preventDefault(); prev.focus();
      } else if (e.key === 'Backspace' && !input.value && prev) {
        e.preventDefault(); prev.focus();
      }
    });
    // 输入框获得焦点时，滚轮可以调整数值
    let acc = 0;
    input.addEventListener('wheel', (e) => {
      if (document.activeElement !== input) return;
      e.preventDefault();
      acc += e.deltaY;
      if (Math.abs(acc) >= 40) {
        stepSeg(k, acc < 0 ? 1 : -1);
        acc = 0;
        input.select();
      }
    }, { passive: false });
  });

  // 外部直接设置 #when 的值时（如测试脚本），同步界面
  el.when.addEventListener('input', () => {
    whenTouched = true;
    whenMs = C.parseLocalDateTime(el.when.value);
    renderWhen();
  });

  // ---------------------------------------------------------------------------
  // 表单
  // ---------------------------------------------------------------------------

  function readForm() {
    const errors = {};
    const rawUrl = el.url.value.trim();
    const url = C.extractUrl(rawUrl);
    const p = C.parseTimecode(el.pos.value);
    const at = C.parseLocalDateTime(el.when.value);
    let build = null;

    if (!rawUrl) errors.url = '请填写视频链接';
    else if (!url) errors.url = '未找到有效链接，请填写以 http:// 或 https:// 开头的地址';
    if (!Number.isFinite(p) || p < 0) errors.pos = '格式不正确，请填写如 90、12:30 或 1:02:03';
    if (!errors.url) {
      try {
        build = C.buildJumpUrl(url, errors.pos ? 0 : p);
      } catch (e) {
        errors.url = e.message;
      }
    }
    if (!Number.isFinite(at)) errors.when = '请填写开始时间';

    return { url, p: errors.pos ? 0 : p, at, errors, build };
  }

  function updateForm() {
    const draft = readForm();
    const { errors, build } = draft;

    // 链接
    if (!el.url.value.trim() && !showErrors) {
      setHint(el.urlHint, '支持 YouTube、哔哩哔哩、Vimeo、Twitch、niconico 等网站，也可以直接粘贴分享文字。');
    } else if (errors.url) {
      setHint(el.urlHint, errors.url, 'bad');
    } else if (build && build.note) {
      setHint(el.urlHint, build.note, 'warn');
    } else {
      setHint(el.urlHint, ''); // 网站和视频信息显示在右侧卡片里
    }
    el.url.classList.toggle('invalid', Boolean((el.url.value.trim() || showErrors) && errors.url));

    // 位置
    if (errors.pos) setHint(el.posHint, errors.pos, 'bad');
    else setHint(el.posHint, `从 ${C.formatTimecode(draft.p)} 开始播放`);
    el.pos.classList.toggle('invalid', Boolean(errors.pos));

    // 时间
    let past = false;
    if (errors.when) {
      setHint(el.whenHint, `时区：${timeZoneLabel()}`);
    } else {
      const diff = draft.at - now();
      past = diff < 2000;
      if (diff <= 0) setHint(el.whenHint, '该时间已过，请重新选择', 'bad');
      else if (past) setHint(el.whenHint, '距离现在太近，请重新选择', 'bad');
      else setHint(el.whenHint, `${C.humanDuration(diff)}后开始（时区：${timeZoneLabel()}）`);
    }
    el.whenBox.classList.toggle('invalid', past);

    updateCard(draft);
    return { errors, past };
  }

  // ---------------------------------------------------------------------------
  // 倒计时显示：只有变化的数字位会滚入
  // ---------------------------------------------------------------------------

  let clockText = '';

  function renderClock(text, animate) {
    const m = /^(.*?)(\.\d)?$/.exec(text);
    const main = m[1];
    setText(el.cdTenths, m[2] || '');
    if (main === clockText) return;
    const chars = [...main];
    if (chars.length !== el.cdMain.children.length) {
      el.cdMain.textContent = '';
      for (const ch of chars) {
        const span = document.createElement('span');
        span.className = /\d/.test(ch) ? 'ch' : 'ch sep';
        span.textContent = ch;
        el.cdMain.appendChild(span);
      }
    } else {
      chars.forEach((ch, i) => {
        const span = el.cdMain.children[i];
        if (span.textContent !== ch) {
          span.textContent = ch;
          if (animate) replay(span, 'roll');
        }
      });
    }
    clockText = main;
  }

  // ---------------------------------------------------------------------------
  // 计时：Worker 心跳（后台节流较轻）+ setInterval 兜底 + 动画帧刷新画面，
  // 每次都和目标时间比较，而不是依赖一个很长的 setTimeout。
  // ---------------------------------------------------------------------------

  let worker = null;
  let workerUrl = null;
  let intervalId = null;
  let rafId = null;
  let preciseTimer = null;

  function startTicker() {
    stopTicker();
    try {
      workerUrl = URL.createObjectURL(
        new Blob(['setInterval(function(){postMessage(0)},100);'], { type: 'text/javascript' })
      );
      worker = new Worker(workerUrl);
      worker.onmessage = tick;
    } catch (e) {
      worker = null;
    }
    intervalId = setInterval(tick, 250);
    const loop = () => {
      tick();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  function stopTicker() {
    if (worker) { worker.terminate(); worker = null; }
    if (workerUrl) { URL.revokeObjectURL(workerUrl); workerUrl = null; }
    if (intervalId) { clearInterval(intervalId); intervalId = null; }
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (preciseTimer) { clearTimeout(preciseTimer); preciseTimer = null; }
  }

  let lastSecond = null;
  let lastTitle = '';
  function setTitle(t) {
    if (t !== lastTitle) { document.title = t; lastTitle = t; }
  }

  function tick() {
    if (!plan || phase !== 'armed') return;
    const remaining = plan.at - now();
    if (remaining <= 0) {
      go();
      return;
    }
    if (remaining < 1500 && !preciseTimer) {
      preciseTimer = setTimeout(() => { preciseTimer = null; tick(); }, remaining);
    }
    const text = C.formatCountdown(remaining);
    renderClock(text, !document.hidden);
    const second = Math.ceil(remaining / 1000);
    if (second !== lastSecond) {
      if (lastSecond !== null && remaining <= 10000) replay(el.cdLamp, 'flash');
      lastSecond = second;
    }
    setTitle(`${text.replace(/\.\d$/, '')} - OnCue`);
  }

  // ---------------------------------------------------------------------------
  // 页面切换
  // ---------------------------------------------------------------------------

  function showSetup() {
    const topBefore = canAnimate() ? el.top.getBoundingClientRect() : null;
    phase = 'setup';
    stopTicker();
    keepAwake(false);
    destroyYouTube();
    setNote('');
    el.setup.hidden = false;
    el.countdown.hidden = true;
    applyStage();
    replay(el.setup, 'enter');
    lastTitle = '';
    document.title = BASE_TITLE;
    if (Number.isFinite(whenMs)) renderWhen();
    updateForm();
    if (topBefore) glide(el.top, topBefore);
  }

  function arm() {
    const topBefore = canAnimate() ? el.top.getBoundingClientRect() : null;
    phase = 'armed';
    applyStage();
    el.setup.hidden = true;
    el.countdown.hidden = false;
    replay(el.countdown, 'enter');
    el.cdManual.hidden = true;
    el.cdLamp.classList.remove('go', 'flash');
    setText(el.cdLabel, '距离开始');
    setText(el.cdWhen, fullFmt.format(plan.at));
    setText(el.cdPos, C.formatTimecode(plan.p));
    setText(el.cdUrl, plan.info.url);
    el.cdUrl.title = plan.info.url;
    clockText = '';
    el.cdMain.textContent = '';
    lastSecond = null;
    setText(el.backBtn, '取消');
    setNote('');
    destroyYouTube();
    yt.failed = false;
    if (plan.ytId) startYouTube(plan.ytId);
    keepAwake(true);
    startTicker();
    tick();
    if (topBefore) glide(el.top, topBefore);
  }

  function go() {
    if (!plan || phase === 'fired') return;
    phase = 'fired';
    stopTicker();
    keepAwake(false);
    renderClock('00:00.0', true);
    el.cdLamp.classList.remove('flash');
    el.cdLamp.classList.add('go');

    if (yt.state !== 'off' && !yt.failed) {
      setText(el.cdLabel, '时间到');
      el.stage.classList.add('playing');
      setText(el.backBtn, '返回');
      setTitle('正在播放 - OnCue');
      if (yt.state === 'warming' || yt.state === 'ready') playYouTube();
      else setNote('视频仍在加载，加载完成后立即播放');
      return;
    }
    redirect();
  }

  function redirect() {
    const target = plan.info.url; // 已确认是 http/https
    setText(el.cdLabel, '时间到，正在打开视频…');
    el.cdLink.href = target;
    el.cdManual.hidden = false;
    setTitle('正在打开 - OnCue');
    location.assign(target);
  }

  // ---------------------------------------------------------------------------
  // YouTube 内嵌播放：倒计时开始时就加载，先静音缓冲，再暂停在开始位置，到点播放。
  // 视频不允许嵌入或播放器加载失败时，改为到点跳转。
  // ---------------------------------------------------------------------------

  const yt = { player: null, state: 'off', failed: false, token: null, warmTimer: null };
  // state: off | loading | warming | ready | started
  let ytApi = null;

  function loadYouTubeApi() {
    if (ytApi) return ytApi;
    ytApi = new Promise((resolve, reject) => {
      if (window.YT && window.YT.Player) { resolve(window.YT); return; }
      const timer = setTimeout(() => reject(new Error('timeout')), 15000);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timer);
        if (typeof prev === 'function') prev();
        resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => { clearTimeout(timer); reject(new Error('network')); };
      document.head.appendChild(script);
    });
    ytApi.catch(() => { ytApi = null; });
    return ytApi;
  }

  function setNote(text, kind) {
    el.cdNote.hidden = !text;
    setText(el.cdNote, text || '');
    el.cdNote.className = 'note' + (kind ? ' ' + kind : '');
  }

  function videoMode(on) {
    el.stage.classList.toggle('video', on);
    el.playerBox.hidden = !on;
    document.body.classList.toggle('wide', on);
    if (!on) el.stage.classList.remove('playing');
  }

  function destroyYouTube() {
    clearTimeout(yt.warmTimer);
    if (yt.player) { try { yt.player.destroy(); } catch (e) { /* ignore */ } }
    yt.player = null;
    yt.state = 'off';
    yt.token = null;
    el.playerBox.textContent = '';
    videoMode(false);
  }

  function youtubeFailed(msg) {
    destroyYouTube();
    yt.failed = true;
    setNote(msg, 'warn');
    if (phase === 'fired') redirect(); // 已经到点：直接跳转
  }

  function startYouTube(id) {
    yt.state = 'loading';
    const token = (yt.token = {}); // 用来忽略旧播放器的回调
    videoMode(true);
    setNote('正在加载视频…');

    const src = new URL(`https://www.youtube.com/embed/${id}`);
    src.searchParams.set('enablejsapi', '1');
    src.searchParams.set('playsinline', '1');
    src.searchParams.set('rel', '0');
    src.searchParams.set('start', String(Math.floor(plan.p)));
    if (/^https?:$/.test(location.protocol)) src.searchParams.set('origin', location.origin);
    const iframe = document.createElement('iframe');
    iframe.src = src.href;
    iframe.title = 'YouTube 视频';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.allowFullscreen = true;
    el.playerBox.appendChild(iframe);

    loadYouTubeApi().then((YT) => {
      if (yt.token !== token) return;
      yt.player = new YT.Player(iframe, {
        events: {
          onReady: () => { if (yt.token === token) onYouTubeReady(); },
          onStateChange: (e) => { if (yt.token === token) onYouTubeState(e.data); },
          onError: (e) => { if (yt.token === token) onYouTubeError(e.data); },
        },
      });
    }, () => {
      if (yt.token === token) youtubeFailed('无法加载 YouTube 播放器，到时将跳转到 YouTube 播放。');
    });
  }

  function markReady() {
    clearTimeout(yt.warmTimer);
    try {
      yt.player.pauseVideo();
      yt.player.seekTo(plan.p, true);
      yt.player.unMute();
    } catch (e) { /* ignore */ }
    yt.state = 'ready';
    setNote('视频已加载，到时自动播放', 'ok');
  }

  function onYouTubeReady() {
    if (phase === 'fired') { playYouTube(); return; }
    yt.state = 'warming';
    try {
      yt.player.mute();
      yt.player.seekTo(plan.p, true);
      yt.player.playVideo();
    } catch (e) { /* ignore */ }
    // 浏览器连静音播放也不允许时，不再等待缓冲
    yt.warmTimer = setTimeout(() => { if (yt.state === 'warming') markReady(); }, 8000);
  }

  function onYouTubeState(s) {
    const S = window.YT.PlayerState;
    if (yt.state === 'warming' && s === S.PLAYING) markReady();
    else if (yt.state === 'started' && s === S.PLAYING) checkYouTubePlayback();
  }

  function onYouTubeError(code) {
    const msg = code === 101 || code === 150
      ? '这个视频不允许在其他网站播放，到时将跳转到 YouTube。'
      : '无法在本页面播放这个视频，到时将跳转到 YouTube。';
    youtubeFailed(msg);
  }

  function playYouTube() {
    yt.state = 'started';
    clearTimeout(yt.warmTimer);
    setNote('');
    try {
      yt.player.unMute();
      if (Math.abs(yt.player.getCurrentTime() - plan.p) > 0.5) yt.player.seekTo(plan.p, true);
      yt.player.playVideo();
    } catch (e) { /* ignore */ }
    setTimeout(checkYouTubePlayback, 2500);
  }

  function checkYouTubePlayback() {
    if (!yt.player || yt.state !== 'started') return;
    let st;
    let muted;
    try {
      st = yt.player.getPlayerState();
      muted = yt.player.isMuted();
    } catch (e) {
      return;
    }
    const S = window.YT.PlayerState;
    if (st !== S.PLAYING && st !== S.BUFFERING) setNote('浏览器阻止了自动播放，请点击视频开始播放。', 'warn');
    else if (muted) setNote('视频正在静音播放，请在播放器中打开声音。', 'warn');
    else setNote('');
  }

  // ---------------------------------------------------------------------------
  // 屏幕常亮（支持的浏览器）
  // ---------------------------------------------------------------------------

  let wakeLock = null;
  let wantAwake = false;
  async function keepAwake(on) {
    wantAwake = on;
    try {
      if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
        const lock = await navigator.wakeLock.request('screen');
        if (!wantAwake) { lock.release(); return; }
        wakeLock = lock;
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) {
        const lock = wakeLock;
        wakeLock = null;
        await lock.release();
      }
    } catch (e) {
      /* 不支持或被拒绝时忽略 */
    }
  }

  // ---------------------------------------------------------------------------
  // 时钟校准：读取本站服务器（GitHub Pages）响应头里的 Date
  // ---------------------------------------------------------------------------

  let syncing = false;

  // state: 'syncing' | 'ok' | ''（使用本机时间）
  function setClockStatus(text, state) {
    setText(el.clockStatus, text);
    el.clockStatus.className = state || '';
  }

  async function probe() {
    const u = new URL(location.href);
    u.hash = '';
    u.searchParams.set('oncue_clock', Math.random().toString(36).slice(2));
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
    try {
      const sent = Date.now();
      const res = await fetch(u.href, { method: 'HEAD', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      const received = Date.now();
      const date = res.headers.get('date');
      return { sent, received, serverDate: date ? Date.parse(date) : NaN };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function syncClock() {
    if (syncing) return;
    if (!/^https?:$/.test(location.protocol)) {
      setClockStatus('使用本机时间（本地文件无法校准）');
      el.resyncBtn.hidden = true;
      return;
    }
    syncing = true;
    el.resyncBtn.hidden = true;
    setClockStatus('正在校准时间…', 'syncing');
    try {
      const res = await C.estimateClockOffset({
        probe,
        now: () => Date.now(),
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      });
      if (!res.ok) {
        clockOffset = 0;
        setClockStatus('校准失败，使用本机时间');
      } else if (res.error > 300) {
        clockOffset = 0;
        setClockStatus('网络延迟较大，使用本机时间');
      } else if (res.lo <= 0 && res.hi >= 0) {
        clockOffset = 0;
        setClockStatus(`时间已校准（误差约 ${res.error} 毫秒）`, 'ok');
      } else {
        clockOffset = res.offset;
        const sec = (Math.abs(res.offset) / 1000).toFixed(2);
        setClockStatus(`时间已校准：本机${res.offset > 0 ? '慢' : '快'} ${sec} 秒，已修正（误差约 ${res.error} 毫秒）`, 'ok');
      }
    } catch (e) {
      clockOffset = 0;
      setClockStatus('校准失败，使用本机时间');
    } finally {
      syncing = false;
      el.resyncBtn.hidden = false;
      tick();
      if (phase === 'setup') updateForm();
    }
  }

  // ---------------------------------------------------------------------------
  // 分步显示：1 视频链接 → 2 开始位置（同时显示视频信息卡片）→ 3 开始时间
  // ---------------------------------------------------------------------------

  let stage = 1;
  let reached = 1; // 到达过的最后一步：清空链接后再填回，直接恢复到这一步
  let flips = [];
  const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const media = (q) => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const reduceMotion = media('(prefers-reduced-motion: reduce)');
  const wideScreen = media('(min-width: 880px)');

  function applyStage() {
    el.card.hidden = stage < 2;
    el.stepPos.hidden = stage < 2;
    el.stepWhen.hidden = stage < 3;
    el.actions.hidden = stage < 3;
    el.posNext.hidden = reached >= 3;
    document.body.classList.toggle('split', phase === 'setup' && stage >= 2);
  }

  // 切换步骤：先记下各块的位置，改完布局后让它们从旧位置滑到新位置（FLIP），
  // 新出现的块依次淡入。
  const canAnimate = () => !reduceMotion.matches && typeof el.form.animate === 'function';

  // 从记录的位置 a 平滑移到当前位置
  function glide(node, a) {
    const b = node.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    flips.push(node.animate([
      { transform: `translate(${dx}px, ${dy}px)` },
      { transform: 'none' },
    ], { duration: 680, easing: EASE }));
  }

  function setStage(n) {
    if (n === stage) return;
    const animate = phase === 'setup' && canAnimate();
    const nodes = [el.top, el.stepLink, el.card, el.stepPos, el.stepWhen, el.actions, el.foot];
    const before = animate ? nodes.map((node) => (node.hidden ? null : node.getBoundingClientRect())) : [];
    flips.forEach((a) => a.cancel());
    flips = [];

    stage = n;
    reached = Math.max(reached, n);
    if (n >= 3 && !whenTouched) setWhen(defaultWhen()); // 开始时间第一次出现时重新取默认值，避免已经过时
    applyStage();
    updateForm();
    if (!animate) return;

    // 新出现的块依次淡入：先是视频卡片，卡片基本到位后再出现下一项
    let delay = 160;
    nodes.forEach((node, i) => {
      if (node.hidden) return;
      if (before[i]) { glide(node, before[i]); return; }
      const fromSide = node === el.card && wideScreen.matches;
      flips.push(node.animate([
        { opacity: 0, transform: fromSide ? 'translateX(32px)' : 'translateY(12px)' },
        { opacity: 1, transform: 'none' },
      ], { duration: 620, delay, easing: EASE, fill: 'backwards' }));
      delay += node === el.card ? 380 : 120;
    });
  }

  let linkTimer = null;
  const linkReady = () => !readForm().errors.url;

  // 粘贴分享文字时，只保留其中的链接
  function normalizeUrl() {
    const u = C.extractUrl(el.url.value);
    if (u && u !== el.url.value.trim()) el.url.value = u;
  }

  // 链接有效时进入下一步；链接被清空或无效时退回第一步（已填的内容保留）
  function syncLinkStage() {
    clearTimeout(linkTimer);
    if (phase !== 'setup') return;
    if (linkReady()) {
      if (stage === 1) setStage(Math.max(2, reached));
    } else if (stage > 1) {
      setStage(1);
    }
  }

  // 按回车、点「下一步」时调用
  function advanceFrom(field) {
    if (field === 'url') {
      normalizeUrl();
      if (!linkReady()) {
        showErrors = true;
        updateForm();
        replay(el.urlHint, 'show');
        return;
      }
      clearTimeout(linkTimer);
      if (stage === 1) setStage(Math.max(2, reached));
      el.pos.focus();
      el.pos.select();
      return;
    }
    if (readForm().errors.pos) {
      replay(el.posHint, 'show');
      return;
    }
    if (stage < 3) setStage(3);
    segs.h.focus();
  }

  // ---------------------------------------------------------------------------
  // 视频信息卡片：封面、标题、作者、时长。只是展示用，拿不到时显示网站名和链接，
  // 不影响后续步骤。
  // ---------------------------------------------------------------------------

  const metaCache = new Map();
  let cardKey = '';
  let cardToken = 0;
  let cardMeta = null;
  let cardState = 'none'; // none | loading | ok | failed
  let cardSiteName = '';
  let cardUrl = '';
  let jsonpSeq = 0;

  const cleanText = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 200) : '');
  const cleanNum = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  function httpsImage(v, suffix) {
    if (typeof v !== 'string' || !v) return '';
    try {
      const u = new URL(v.replace(/^http:\/\//i, 'https://'));
      return u.protocol === 'https:' ? u.href + (suffix || '') : '';
    } catch (e) {
      return '';
    }
  }

  function fetchJson(url) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    return fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl ? ctrl.signal : undefined })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .finally(() => { if (timer) clearTimeout(timer); });
  }

  // 哔哩哔哩的接口不允许跨域请求，只能用 JSONP 读取
  function jsonp(url) {
    return new Promise((resolve, reject) => {
      const name = `__oncueJsonp${++jsonpSeq}`;
      const script = document.createElement('script');
      let timer = null;
      let done = false;
      const finish = (err, data) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window[name] = () => {}; // 超时之后才返回的结果直接丢弃
        script.remove();
        if (err) reject(err);
        else resolve(data);
      };
      timer = setTimeout(() => finish(new Error('timeout')), 8000);
      window[name] = (data) => finish(null, data);
      script.onerror = () => finish(new Error('network'));
      script.onload = () => setTimeout(() => finish(new Error('no data')), 0);
      script.referrerPolicy = 'no-referrer';
      script.src = `${url}&callback=${name}`;
      document.head.appendChild(script);
    });
  }

  function metaSource(url) {
    const ytId = C.youtubeId(url);
    if (ytId) return { key: 'youtube:' + ytId, kind: 'youtube', id: ytId };
    const bili = C.bilibiliVideo(url);
    if (bili) return { key: 'bilibili:' + (bili.bvid || 'av' + bili.aid), kind: 'bilibili', video: bili };
    let u;
    try { u = C.toUrl(url); } catch (e) { return null; }
    if (C.detectSite(u).id === 'vimeo' && /^\/(?:.*\/)?\d+\/?$/.test(u.pathname)) {
      return { key: 'vimeo:' + u.origin + u.pathname, kind: 'vimeo', url: u.origin + u.pathname };
    }
    return null;
  }

  async function loadMeta(src) {
    if (src.kind === 'youtube') {
      const watch = `https://www.youtube.com/watch?v=${src.id}`;
      const d = await fetchJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`);
      return { title: cleanText(d.title), author: cleanText(d.author_name) };
    }
    if (src.kind === 'bilibili') {
      const v = src.video;
      const query = v.bvid ? `bvid=${v.bvid}` : `aid=${v.aid}`;
      const r = await jsonp(`https://api.bilibili.com/x/web-interface/view?${query}&jsonp=jsonp`);
      if (!r || r.code !== 0 || !r.data) throw new Error('bilibili');
      const d = r.data;
      return {
        title: cleanText(d.title),
        author: cleanText(d.owner && d.owner.name),
        image: httpsImage(d.pic, '@640w_360h_1c.webp'),
        duration: cleanNum(d.duration),
        pages: Array.isArray(d.pages) ? d.pages.map((pg) => ({ part: cleanText(pg && pg.part), duration: cleanNum(pg && pg.duration) })) : [],
      };
    }
    const d = await fetchJson(`https://vimeo.com/api/oembed.json?width=640&url=${encodeURIComponent(src.url)}`);
    return { title: cleanText(d.title), author: cleanText(d.author_name), image: httpsImage(d.thumbnail_url), duration: cleanNum(d.duration) };
  }

  function setCover(src) {
    if (!src) {
      el.cardImg.removeAttribute('src');
      el.cardCover.classList.remove('has-img');
      return;
    }
    if (el.cardImg.getAttribute('src') === src) return;
    el.cardCover.classList.remove('has-img');
    el.cardImg.src = src;
  }
  el.cardImg.addEventListener('load', () => {
    if (el.cardImg.naturalWidth > 0) el.cardCover.classList.add('has-img');
  });
  el.cardImg.addEventListener('error', () => el.cardCover.classList.remove('has-img'));

  function updateCard(draft) {
    const b = draft.build;
    if (stage < 2 || !b) return;
    cardSiteName = b.site;
    cardUrl = draft.url;
    setText(el.cardPos, `从 ${C.formatTimecode(draft.p)} 开始`);
    if (C.youtubeId(draft.url)) {
      setText(el.cardJumpLabel, '到时在本页面内播放');
      setText(el.cardJumpUrl, '');
    } else {
      setText(el.cardJumpLabel, '到时打开');
      setText(el.cardJumpUrl, b.url);
    }

    const src = metaSource(draft.url);
    const key = src ? src.key : 'site:' + b.site;
    if (key !== cardKey) {
      cardKey = key;
      const token = ++cardToken;
      cardMeta = null;
      setCover(src && src.kind === 'youtube' ? `https://i.ytimg.com/vi/${src.id}/hqdefault.jpg` : '');
      if (!src) {
        cardState = 'none';
      } else if (metaCache.has(src.key)) {
        cardMeta = metaCache.get(src.key);
        cardState = 'ok';
      } else {
        cardState = 'loading';
        loadMeta(src).then((d) => {
          metaCache.set(src.key, d);
          if (token !== cardToken) return;
          cardMeta = d;
          cardState = 'ok';
          renderCard(true);
        }, () => {
          if (token !== cardToken) return;
          cardState = 'failed';
          renderCard(true);
        });
      }
      renderCard(true);
      return;
    }
    renderCard(false);
  }

  function renderCard(fresh) {
    const m = cardMeta;
    let title = '';
    let sub = '';
    let dur = 0;
    if (cardState === 'loading') title = '正在获取视频信息…';
    else if (cardState === 'failed') title = '未能获取视频信息';
    else if (m) {
      title = m.title;
      dur = m.duration || 0;
      if (m.pages && m.pages.length > 1) {
        const bili = C.bilibiliVideo(cardUrl);
        const pg = bili && m.pages[bili.page - 1];
        if (pg) {
          sub = `P${bili.page}${pg.part ? ' · ' + pg.part : ''}`;
          dur = pg.duration || dur;
        }
      }
      if (m.image) setCover(m.image);
    }
    setText(el.cardSite, cardSiteName + (m && m.author ? ` · ${m.author}` : ''));
    setText(el.cardTitle, title || '');
    el.cardTitle.classList.toggle('muted', cardState !== 'ok');
    setText(el.cardSub, sub);
    el.cardDur.hidden = !dur;
    setText(el.cardDur, dur ? C.formatTimecode(dur) : '');
    el.cardCover.classList.toggle('loading', cardState === 'loading');
    if (fresh) replay(el.cardTitle, 'swap');
  }

  // ---------------------------------------------------------------------------
  // 事件
  // ---------------------------------------------------------------------------

  ['pos', 'when'].forEach((k) => el[k].addEventListener('input', updateForm));

  // 链接：粘贴后立即进入下一步，手动输入时停顿一下再判断
  let pasted = false;
  el.url.addEventListener('paste', () => { pasted = true; });
  el.url.addEventListener('input', () => {
    clearTimeout(linkTimer);
    if (pasted) {
      pasted = false;
      normalizeUrl();
      if (stage === 1 && linkReady()) { setStage(Math.max(2, reached)); return; }
      updateForm();
      return;
    }
    updateForm();
    if (!el.url.value.trim()) {
      if (stage > 1) linkTimer = setTimeout(syncLinkStage, 900);
    } else if (stage === 1 && linkReady() && metaSource(readForm().url)) {
      linkTimer = setTimeout(syncLinkStage, 700);
    }
  });
  el.url.addEventListener('change', () => {
    normalizeUrl();
    updateForm();
    syncLinkStage();
  });

  // 回车进入下一步（输入法候选时的回车除外）
  const isEnter = (e) => e.key === 'Enter' && !e.isComposing && e.keyCode !== 229;
  el.url.addEventListener('keydown', (e) => {
    if (isEnter(e)) { e.preventDefault(); advanceFrom('url'); }
  });
  el.pos.addEventListener('keydown', (e) => {
    if (isEnter(e)) { e.preventDefault(); advanceFrom('pos'); }
  });
  el.pos.addEventListener('change', () => {
    if (stage === 2 && !readForm().errors.pos) setStage(3);
  });
  el.posNext.addEventListener('click', () => advanceFrom('pos'));

  el.form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (stage < 3) {
      advanceFrom(stage === 1 ? 'url' : 'pos');
      return;
    }
    showErrors = true;
    const state = updateForm();
    const fields = {
      url: [el.url, el.urlHint],
      pos: [el.pos, el.posHint],
      when: [segs.h, el.whenHint],
    };
    const bad = ['url', 'pos', 'when'].find((k) => state.errors[k] || (k === 'when' && state.past));
    if (bad) {
      fields[bad][0].focus();
      replay(fields[bad][1], 'show');
      return;
    }
    const r = readForm();
    plan = { url: r.url, p: r.p, at: r.at, info: r.build, ytId: C.youtubeId(r.url) };
    arm();
  });

  el.backBtn.addEventListener('click', () => {
    plan = null;
    showErrors = false;
    showSetup();
  });

  el.resyncBtn.addEventListener('click', syncClock);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tick();
      if (phase === 'armed') keepAwake(true);
    }
  });

  // 从视频页按“返回”回到这里（往返缓存）时，回到设置页
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && phase === 'fired') {
      plan = null;
      showSetup();
    }
  });

  // 设置页里每秒刷新“多久后开始”和“今天 / 明天”
  setInterval(() => {
    if (phase === 'setup' && !document.hidden) {
      renderWhen({ skip: SEG_ORDER.find((k) => document.activeElement === segs[k]) });
      updateForm();
    }
  }, 1000);

  setWhen(defaultWhen());
  showSetup();
  syncClock();
})();
