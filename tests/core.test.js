// 运行：在项目根目录执行 node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

test('parseTimecode: 各种写法', () => {
  assert.equal(C.parseTimecode(''), 0);
  assert.equal(C.parseTimecode('  '), 0);
  assert.equal(C.parseTimecode('90'), 90);
  assert.equal(C.parseTimecode('90.5'), 90.5);
  assert.equal(C.parseTimecode('1:30'), 90);
  assert.equal(C.parseTimecode('12:30'), 750);
  assert.equal(C.parseTimecode('1:02:03'), 3723);
  assert.equal(C.parseTimecode('1：02：03'), 3723);
  assert.equal(C.parseTimecode('1h2m3s'), 3723);
  assert.equal(C.parseTimecode('2m30s'), 150);
  assert.equal(C.parseTimecode('2min'), 120);
  assert.equal(C.parseTimecode('45s'), 45);
  assert.equal(C.parseTimecode('1小时2分3秒'), 3723);
  assert.equal(C.parseTimecode('2分钟30秒'), 150);
  assert.equal(C.parseTimecode('1时'), 3600);
  assert.ok(Number.isNaN(C.parseTimecode('1:75')));
  assert.ok(Number.isNaN(C.parseTimecode('abc')));
  assert.ok(Number.isNaN(C.parseTimecode('-5')));
});

test('formatTimecode / formatCountdown / humanDuration', () => {
  assert.equal(C.formatTimecode(0), '0:00');
  assert.equal(C.formatTimecode(90.9), '1:30');
  assert.equal(C.formatTimecode(3723), '1:02:03');
  assert.equal(C.formatCountdown(0), '00:00.0');
  assert.equal(C.formatCountdown(1), '00:00.1');
  assert.equal(C.formatCountdown(65000), '01:05.0');
  assert.equal(C.formatCountdown(3600000), '1:00:00');
  assert.equal(C.formatCountdown(-500), '00:00.0');
  assert.equal(C.humanDuration(0), '0 秒');
  assert.equal(C.humanDuration(3723000), '1 小时 2 分 3 秒');
  assert.equal(C.humanDuration(120000), '2 分');
});

test('parseLocalDateTime / toLocalDateTimeValue 互逆', () => {
  const ms = new Date(2026, 11, 12, 20, 0, 5).getTime();
  assert.equal(C.toLocalDateTimeValue(ms), '2026-12-12T20:00:05');
  assert.equal(C.parseLocalDateTime('2026-12-12T20:00:05'), ms);
  assert.equal(C.parseLocalDateTime('2026-12-12T20:00'), ms - 5000);
  assert.ok(Number.isNaN(C.parseLocalDateTime('')));
  assert.ok(Number.isNaN(C.parseLocalDateTime('tomorrow')));
});

test('extractUrl: 从分享文字中提取链接', () => {
  assert.equal(
    C.extractUrl('【好看的视频-哔哩哔哩】 https://b23.tv/AbC123'),
    'https://b23.tv/AbC123'
  );
  assert.equal(
    C.extractUrl('看这个：https://www.youtube.com/watch?v=abc123XYZ_-&list=PL1。'),
    'https://www.youtube.com/watch?v=abc123XYZ_-&list=PL1'
  );
  assert.equal(C.extractUrl('www.bilibili.com/video/BV1xx411c7mD'), 'https://www.bilibili.com/video/BV1xx411c7mD');
  assert.equal(C.extractUrl('(https://vimeo.com/123).'), 'https://vimeo.com/123');
  assert.equal(C.extractUrl('hello world'), '');
  assert.equal(C.extractUrl(''), '');
});

test('toUrl: 只允许 http/https', () => {
  assert.throws(() => C.toUrl('javascript:alert(1)'));
  assert.throws(() => C.toUrl('data:text/html,hi'));
  assert.throws(() => C.toUrl('not a url'));
  assert.equal(C.toUrl('https://a.com').hostname, 'a.com');
});

const jump = (url, s) => C.buildJumpUrl(url, s).url;

test('buildJumpUrl: YouTube', () => {
  assert.equal(jump('https://www.youtube.com/watch?v=abc', 90), 'https://www.youtube.com/watch?v=abc&t=90');
  // 替换已有的 t，保留其他参数
  assert.equal(
    jump('https://www.youtube.com/watch?v=abc&list=PL1&t=1m5s', 3723),
    'https://www.youtube.com/watch?v=abc&list=PL1&t=3723'
  );
  assert.equal(jump('https://youtu.be/abc?si=xyz', 10), 'https://youtu.be/abc?si=xyz&t=10');
  assert.equal(jump('https://www.youtube.com/shorts/abc_123', 5), 'https://www.youtube.com/watch?v=abc_123&t=5');
  assert.equal(jump('https://m.youtube.com/watch?v=abc#t=30', 7), 'https://m.youtube.com/watch?v=abc&t=7');
  assert.equal(jump('https://www.youtube.com/embed/abc', 7), 'https://www.youtube.com/embed/abc?start=7');
});

test('buildJumpUrl: 哔哩哔哩保留分 P 参数 p', () => {
  assert.equal(
    jump('https://www.bilibili.com/video/BV1xx411c7mD?p=2', 90),
    'https://www.bilibili.com/video/BV1xx411c7mD?p=2&t=90'
  );
  assert.equal(
    jump('https://www.bilibili.com/video/BV1xx411c7mD/?p=3&t=10&vd_source=x', 125),
    'https://www.bilibili.com/video/BV1xx411c7mD/?p=3&t=125&vd_source=x'
  );
  assert.equal(
    jump('https://m.bilibili.com/video/BV1xx?start_progress=5000', 6),
    'https://m.bilibili.com/video/BV1xx?t=6'
  );
  assert.equal(
    jump('https://www.bilibili.com/bangumi/play/ep12345', 60),
    'https://www.bilibili.com/bangumi/play/ep12345?t=60'
  );
  const b23 = C.buildJumpUrl('https://b23.tv/AbC123', 60);
  assert.equal(b23.url, 'https://b23.tv/AbC123?t=60');
  assert.match(b23.note, /短链接/);
});

test('buildJumpUrl: 其他网站', () => {
  assert.equal(jump('https://vimeo.com/123456', 90), 'https://vimeo.com/123456#t=90s');
  assert.equal(jump('https://www.twitch.tv/videos/987654', 3723), 'https://www.twitch.tv/videos/987654?t=1h2m3s');
  const live = C.buildJumpUrl('https://www.twitch.tv/somechannel', 30);
  assert.equal(live.url, 'https://www.twitch.tv/somechannel');
  assert.equal(live.supported, false);
  assert.equal(jump('https://www.nicovideo.jp/watch/sm9', 42), 'https://www.nicovideo.jp/watch/sm9?from=42');
  assert.equal(jump('https://www.dailymotion.com/video/x8abc', 42), 'https://www.dailymotion.com/video/x8abc?start=42');
  assert.equal(jump('https://example.com/movie.mp4', 42), 'https://example.com/movie.mp4#t=42');
  const other = C.buildJumpUrl('https://example.com/watch/1?a=b', 42);
  assert.equal(other.url, 'https://example.com/watch/1?a=b&t=42');
  assert.equal(other.siteId, 'other');
});

test('buildJumpUrl: 取整与非法链接', () => {
  assert.equal(jump('https://youtu.be/abc', 90.4), 'https://youtu.be/abc?t=90');
  assert.equal(jump('https://youtu.be/abc', 90.6), 'https://youtu.be/abc?t=91');
  assert.equal(jump('https://youtu.be/abc', -3), 'https://youtu.be/abc?t=0');
  assert.throws(() => C.buildJumpUrl('javascript:alert(1)', 1));
});

test('youtubeId: 识别各种 YouTube 链接', () => {
  assert.equal(C.youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'), 'dQw4w9WgXcQ');
  assert.equal(C.youtubeId('https://m.youtube.com/watch?list=PL1&v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(C.youtubeId('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
  assert.equal(C.youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(C.youtubeId('https://www.youtube.com/live/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(C.youtubeId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(C.youtubeId('https://www.youtube.com/@channel'), null);
  assert.equal(C.youtubeId('https://www.youtube.com/watch?v=short'), null);
  assert.equal(C.youtubeId('https://www.bilibili.com/video/BV1GJ411x7h7'), null);
  assert.equal(C.youtubeId('not a url'), null);
});

test('bilibiliVideo: 取出 BV 号、av 号和分 P', () => {
  assert.deepEqual(C.bilibiliVideo('https://www.bilibili.com/video/BV1GJ411x7h7'), { bvid: 'BV1GJ411x7h7', aid: null, page: 1 });
  assert.deepEqual(C.bilibiliVideo('https://www.bilibili.com/video/BV1GJ411x7h7/?p=3&t=20'), { bvid: 'BV1GJ411x7h7', aid: null, page: 3 });
  assert.deepEqual(C.bilibiliVideo('https://m.bilibili.com/video/av80433022'), { bvid: null, aid: '80433022', page: 1 });
  assert.deepEqual(C.bilibiliVideo('https://www.bilibili.com/video/BV1GJ411x7h7?p=0'), { bvid: 'BV1GJ411x7h7', aid: null, page: 1 });
  assert.equal(C.bilibiliVideo('https://www.bilibili.com/bangumi/play/ep123'), null);
  assert.equal(C.bilibiliVideo('https://b23.tv/abcdef'), null);
  assert.equal(C.bilibiliVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
});

// 用模拟时钟和模拟服务器测试校准算法
function simulate({ trueOffset, rttMin, rttJitter, seed }) {
  let t = 1_797_132_000_123; // 本机“当前时间”
  let r = seed;
  const rand = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
  return C.estimateClockOffset({
    now: () => t,
    sleep: async (ms) => { t += ms; },
    probe: async () => {
      const sent = t;
      const up = rttMin / 2 + rand() * rttJitter;
      const down = rttMin / 2 + rand() * rttJitter;
      const serverNow = sent + up + trueOffset;
      t = sent + up + down;
      return { sent, received: t, serverDate: Math.floor(serverNow / 1000) * 1000 };
    },
  });
}

test('estimateClockOffset: 结果区间包含真实偏差，且足够精确', async () => {
  const cases = [];
  for (let i = 0; i < 200; i++) {
    cases.push({
      trueOffset: Math.round((((i * 7919) % 20000) - 10000) * 1.3), // 约 ±13 秒
      rttMin: 20 + (i % 7) * 30,
      rttJitter: (i % 5) * 40,
      seed: i + 1,
    });
  }
  for (const c of cases) {
    const res = await simulate(c);
    assert.ok(res.ok, JSON.stringify(c));
    assert.ok(res.lo <= c.trueOffset && c.trueOffset <= res.hi, `真实偏差不在区间内 ${JSON.stringify({ c, res })}`);
    assert.ok(Math.abs(res.offset - c.trueOffset) <= res.error + 1);
    // 误差应接近一次往返时间，远小于 Date 头的 1 秒精度
    assert.ok(res.error <= c.rttMin + 2 * c.rttJitter + 60, `误差过大 ${JSON.stringify({ c, res })}`);
  }
});

test('estimateClockOffset: 请求全部失败时返回 ok=false', async () => {
  let t = 0;
  const res = await C.estimateClockOffset({
    now: () => t,
    sleep: async (ms) => { t += ms; },
    probe: async () => { t += 10; return null; },
  });
  assert.equal(res.ok, false);
});
