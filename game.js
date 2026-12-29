(function () {
  const isWechat = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';
  const platform = isWechat ? wx : null;
  const { MatchGame } = isWechat ? require('./core') : window.SlowMatchCore;
  const { RewardedAds } = isWechat ? require('./ads') : window.SlowMatchAds;
  const config = isWechat ? require('./config') : window.SlowMatchConfig;
  const canvas = isWechat ? wx.createCanvas() : document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = 390;
  const H = 780;
  const colors = ['#bd805a', '#599e92', '#9384b5', '#dca649', '#719bb7', '#d87972', '#82a45f',
    '#59677a', '#df8b53', '#398e93', '#5087ce'];
  const pale = ['#f5e4d6', '#dceee7', '#eae4f4', '#fbefcf', '#dfedf6', '#f9e0dc', '#e9efd8',
    '#e5e8ef', '#fbe7d1', '#d4efed', '#dde9fb'];
  const matchLines = ['咖啡续命成功', '工牌一摘，下班在望', '电脑已关机', '文件已归档', '未读邮件清零', '闹钟已关闭', '工位绿植已浇水',
    '键盘下班，双手放假', '外卖到了，准时开饭', '飞书消息已读完', '钉钉打卡成功'];
  const ink = '#163e54';
  const muted = '#496779';
  const ocean = '#087578';
  const foam = '#d6f2f0';
  const warning = '#b53e31';
  const white = '#ffffff';
  const game = new MatchGame(config);
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let width = W;
  let height = H;
  let dpr = 1;
  let screen = 'home';
  let paused = false;
  let hidden = false;
  let adBusy = false;
  let mockDialog = null;
  let best = 0;
  let haptics = true;
  let gentle = false;
  let storageWarning = false;
  let lastTime = Date.now();
  let lastTap = 0;
  let clock = 0;
  let flash = 0;
  let shake = 0;
  let matchPulse = 0;
  let lastMatchType = 0;
  let displayScore = 0;
  let savedResult = false;
  let toast = '';
  let toastUntil = 0;
  let particles = [];
  let floaters = [];
  let flights = [];
  let buttons = [];

  function notify(message) {
    toast = message;
    toastUntil = Date.now() + 3000;
  }

  function storageError(error) {
    console.error('Local game storage unavailable', error);
    if (!storageWarning) {
      storageWarning = true;
      notify('本地存储不可用，本次记录将无法保存');
    }
  }

  try {
    const raw = isWechat ? wx.getStorageSync('slow-match-v1') : localStorage.getItem('slow-match-v1');
    if (raw) {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (data && Number.isFinite(data.best) && data.best >= 0) best = data.best;
      if (data && typeof data.haptics === 'boolean') haptics = data.haptics;
      if (data && typeof data.gentle === 'boolean') gentle = data.gentle;
    }
  } catch (error) {
    storageError(error);
  }

  function save() {
    try {
      const data = { best, haptics, gentle };
      if (isWechat) wx.setStorageSync('slow-match-v1', data);
      else localStorage.setItem('slow-match-v1', JSON.stringify(data));
    } catch (error) {
      storageError(error);
    }
  }

  function windowInfo() {
    if (!isWechat) {
      const rect = canvas.getBoundingClientRect();
      return { windowWidth: rect.width, windowHeight: rect.height, pixelRatio: window.devicePixelRatio || 1 };
    }
    return typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
  }

  function resize() {
    const info = windowInfo();
    width = info.windowWidth;
    height = info.windowHeight;
    dpr = Math.min(info.pixelRatio || 1, 3);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const top = info.safeArea ? Math.max(0, info.safeArea.top) : 0;
    const bottom = info.safeArea ? Math.max(0, height - info.safeArea.bottom) : 0;
    scale = Math.min(width / W, (height - top - bottom) / H);
    offsetX = (width - W * scale) / 2;
    offsetY = top + (height - top - bottom - H * scale) / 2;
  }

  const system = isWechat ?
    (typeof wx.getDeviceInfo === 'function' ? wx.getDeviceInfo() : wx.getSystemInfoSync()) : null;
  const ads = new RewardedAds(platform, config, {
    isDev: !isWechat || system.platform === 'devtools',
    mock: () => new Promise(resolve => { mockDialog = resolve; })
  });

  function roundRect(x, y, w, h, r, color, stroke) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (color) { ctx.fillStyle = color; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }

  function text(value, x, y, size = 14, color = ink, align = 'left', weight = 'normal') {
    ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(String(value), x, y);
  }

  function circle(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function icon(type, x, y, size, alpha = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 32, size / 32);
    ctx.globalAlpha *= alpha;
    const color = colors[type];
    const paper = '#fffdf6';
    const line = (stroke, width, ...points) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (type === 0) {
      for (const dx of [-6, 1]) line('#976348', 1.8, dx, -8, dx + 1, -11, dx, -14);
      roundRect(5, -2, 9, 10, 5, color);
      roundRect(6, 1, 5, 4, 2, paper);
      roundRect(-12, -6, 21, 18, 6, color);
      roundRect(-12, -6, 21, 6, 3, paper);
      roundRect(-10, -5, 17, 4, 2, '#704737');
      line(paper, 2, -8, 3, -8, 6);
      line('#976348', 2, -12, 13, 10, 13);
    } else if (type === 1) {
      line('#386f69', 3, -6, -14, 0, -5, 6, -14);
      roundRect(-12, -6, 24, 20, 4, color);
      roundRect(-10, -2, 20, 13, 2, paper);
      roundRect(-3, -8, 6, 4, 1, '#386f69');
      circle(-5, 2, 2.5, color);
      roundRect(-9, 5, 8, 5, 2.5, color);
      line('#386f69', 1.8, 2, 3, 7, 3);
      line(color, 1.8, 2, 7, 5, 7);
    } else if (type === 2) {
      roundRect(-13, -11, 26, 20, 3, '#605577');
      roundRect(-11, -9, 22, 16, 2, color);
      line(paper, 2, -7, -5, -3, -1, -7, 3);
      line(paper, 2, 0, 3, 6, 3);
      roundRect(-15, 8, 30, 4, 2, '#605577');
      roundRect(-4, 8, 8, 2, 1, pale[type]);
    } else if (type === 3) {
      roundRect(-14, -11, 12, 8, 3, '#b68137');
      roundRect(-14, -8, 27, 19, 3, '#b68137');
      roundRect(-11, -6, 22, 12, 2, paper);
      roundRect(-14, -2, 29, 14, 3, color);
      line(paper, 2, -10, 3, -3, 3);
    } else if (type === 4) {
      roundRect(-14, -9, 28, 20, 4, color);
      line('#537c99', 2, -11, 8, 0, 0, 11, 8);
      line(paper, 2.4, -12, -6, 0, 3, 12, -6);
      circle(11, -9, 5, paper);
      circle(11, -9, 3.5, colors[5]);
    } else if (type === 5) {
      for (const side of [-1, 1]) {
        line('#985451', 3, side * 6, 9, side * 9, 13);
        circle(side * 9, -9, 5, color);
      }
      circle(0, 1, 12, color);
      circle(0, 1, 9, paper);
      line('#78494a', 2.4, 0, -5, 0, 1, 5, 3);
    } else if (type === 6) {
      line('#52774c', 2.5, 0, 5, 0, -8);
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 6, side === 1 ? -8 : -4);
        ctx.rotate(-side * 0.6);
        roundRect(-7, -4, 14, 8, 4, side === 1 ? color : '#52774c');
        ctx.restore();
      }
      roundRect(-8, 4, 16, 10, 3, '#c48663');
      roundRect(-10, 2, 20, 5, 2, '#e3a27c');
    } else if (type === 7) {
      line(color, 2, 0, -7, 0, -12, 6, -12);
      roundRect(-15, -8, 30, 20, 4, color);
      for (const row of [-5, 0]) {
        for (let col = -12; col <= 8; col += 5) roundRect(col, row, 4, 3, 0.8, paper);
      }
      roundRect(-8, 5, 16, 3, 1, '#b9dcd9');
    } else if (type === 8) {
      line('#965739', 2, 3, -3, 9, -14);
      line('#965739', 2, 6, -2, 14, -12);
      roundRect(-12, -5, 24, 18, 5, color);
      roundRect(-14, -7, 28, 6, 2, paper, '#bf7344');
      roundRect(-5, -6, 10, 14, 2, '#b65342');
      line(paper, 1.6, -2, 1, 0, -1, 2, 1, 0, 3, -2, 1);
    } else if (type === 9) {
      roundRect(-14, -13, 28, 26, 8, color);
      text('飞', 0, 1, 20, paper, 'center', '700');
      circle(11, -10, 4, '#ffcd79');
    } else if (type === 10) {
      circle(0, 0, 14, color);
      text('钉', 0, 1, 19, paper, 'center', '700');
      circle(10, 10, 5, '#3569a5');
      line(paper, 1.6, 7.5, 10, 9.5, 12, 12.5, 8);
    }
    ctx.restore();
  }

  function tileBox(type, x, y, size = 48, rotation = 0) {
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(rotation);
    roundRect(-size / 2, -size / 2 + 3, size, size, 12, '#bedce4');
    roundRect(-size / 2, -size / 2, size, size, 12, white, '#d4e9ee');
    circle(0, 0, size * 0.35, pale[type]);
    icon(type, 0, 0, size * 0.64);
    ctx.restore();
  }

  function button(label, x, y, w, h, action, secondary = false, disabled = false) {
    roundRect(x, y + 3, w, h, 17, secondary || disabled ? '#bbdce1' : '#085459');
    roundRect(x, y, w, h, 17, disabled ? '#d8e6ec' : secondary ? '#e9f6fa' : ocean);
    text(label, x + w / 2, y + h / 2, 15, secondary || disabled ? ink : white, 'center', '600');
    if (!disabled) buttons.push({ x, y, w, h, action });
  }

  function fish(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#ed8054';
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-18, -8);
    ctx.lineTo(-18, 8);
    ctx.fill();
    roundRect(-11, -9, 26, 18, 9, '#ff9c5e');
    roundRect(-5, -9, 4, 18, 2, '#fff2d9');
    circle(8, -2, 1.8, ink);
    circle(18, -7, 2.5, '#53baba');
    circle(22, -14, 1.6, '#53baba');
    ctx.restore();
  }

  function topBar() {
    text('O F F I C E   B R E A K', 26, 48, 10, ocean, 'left', '600');
    text('摸鱼消消乐', 26, 84, 30, ink, 'left', '700');
    fish(206, 84);
    text('消完这桌，准点下班！', 27, 119, 13, muted);
    roundRect(286, 67, 78, 31, 15, gentle ? white : '#bdeae5');
    text(gentle ? '柔和模式' : '元气模式', 325, 83, 11, ink, 'center');
    buttons.push({
      x: 280, y: 58, w: 86, h: 48, action: () => {
        gentle = !gentle; save(); notify(gentle ? '已关闭震屏、闪光与手机震动' : '元气反馈已开启');
      }
    });
  }

  function home() {
    topBar();
    roundRect(31, 177, 328, 282, 24, '#afdcd9');
    roundRect(31, 171, 328, 282, 24, foam, '#b3e4df');
    roundRect(144, 159, 102, 24, 9, ocean);
    roundRect(174, 165, 42, 6, 3, foam);
    text('今日工位清单', 56, 211, 16, ink, 'left', '600');
    text('待整理  /  42 件', 334, 211, 12, muted, 'right');
    roundRect(55, 232, 280, 1, 0, '#a9dcd8');
    colors.forEach((_, type) => {
      const x = (type < 8 ? 61 : 97) + (type % 4) * 72;
      const y = 248 + Math.floor(type / 4) * 67;
      tileBox(type, x, y + Math.sin(clock * 1.3 + type) * 3, 52, type % 2 ? 0.06 : -0.06);
    });
    text('带薪摸鱼 45 秒', 195, 508, 23, ink, 'center', '600');
    text('点选图标放入收纳槽，三个相同就消除', 195, 548, 13, muted, 'center');
    text('只有 7 个空位 · 连续消除还有连击加分', 195, 572, 12, muted, 'center');
    button('打卡开消  →', 46, 622, 298, 54, start);
    text(`个人最佳  ${best}`, 195, 713, 12, muted, 'center');
    text('老板来了？3 秒内点「假装工作」！', 195, 746, 11, muted, 'center');
  }

  function tilePosition(position) {
    return { x: 28 + (position % 6) * 57, y: 253 + Math.floor(position / 6) * 48 };
  }

  function board() {
    topBar();
    roundRect(25, 151, 340, 75, 20, foam);
    text('本局得分', 44, 170, 10, muted);
    text(Math.round(displayScore), 44, 199, 27, ink, 'left', '700');
    text('剩余时间', 324, 170, 10, muted, 'right');
    text(`${Math.ceil(game.remaining)} s`, 324, 199, 27,
      game.remaining <= 10 ? warning : ink, 'right', '600');
    roundRect(161, 181, 87, 5, 2.5, '#aedbd9');
    const progress = 87 * Math.min(1, game.remaining / config.roundSeconds);
    if (progress > 0) roundRect(161, 181, progress, 5, 2.5, game.remaining <= 10 ? warning : ocean);
    text(`${game.cleared / 3} / 14 组`, 204, 207, 10, muted, 'center');
    text('点击收纳 · 三个相同即消除', 195, 242, 11, muted, 'center');
    game.board.forEach((tile, position) => {
      const { x, y } = tilePosition(position);
      if (tile) {
        tileBox(tile.type, x, y, 48);
        buttons.push({ x, y, w: 48, h: 48, action: () => pick(tile.id) });
      } else {
        circle(x + 24, y + 24, 2, '#b8dce6');
      }
    });
    text('工位收纳槽', 27, 610, 12, ink, 'left', '600');
    const nearlyFull = game.slots.length >= 5;
    text(`${game.slots.length} / 7`, 362, 610, 11, nearlyFull ? warning : muted, 'right');
    roundRect(22, 630, 346, 66, 20, nearlyFull ? '#ffe1d3' : '#cce9f3');
    for (let i = 0; i < 7; i++) {
      const x = 30 + i * 47;
      roundRect(x, 640, 43, 45, 11, white, nearlyFull ? '#eb9d81' : '#abd6e4');
      if (game.slots[i]) icon(game.slots[i].type, x + 21.5, 662.5, 28);
    }
    if (matchPulse > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, matchPulse * 2);
      text(`${game.combo > 1 ? `连击 ×${game.combo}  ·  ` : ''}${matchLines[lastMatchType]}`, 195, 716, 13, ocean, 'center', '600');
      ctx.restore();
    } else {
      text(nearlyFull ? '快满啦，优先凑齐槽内的图标' : '每消一组，离下班又近一步', 195, 715, 11, nearlyFull ? warning : muted, 'center');
    }
    text(haptics ? '轻震：开' : '轻震：关', 55, 755, 11, muted, 'center');
    buttons.push({
      x: 20, y: 732, w: 80, h: 43, action: () => {
        haptics = !haptics; save(); notify(haptics ? '轻震已开启（真机支持）' : '轻震已关闭');
      }
    });
    text('暂停', 338, 755, 11, muted, 'center');
    buttons.push({ x: 300, y: 732, w: 70, h: 43, action: () => { paused = true; } });
  }

  function modalBase(title, subtitle) {
    ctx.fillStyle = 'rgba(16, 54, 79, 0.4)';
    ctx.fillRect(0, 0, W, H);
    roundRect(30, 238, 330, 330, 28, white);
    circle(195, 282, 26, foam);
    fish(195, 282);
    text(title, 195, 329, 24, ink, 'center', '600');
    text(subtitle, 195, 367, 12, muted, 'center');
    buttons = [];
  }

  function bossAlert() {
    modalBase('老板来了！', '快切到远程编辑器，超时扣 5 秒');
    circle(195, 282, 27, '#ffe1d3');
    text('!', 195, 284, 34, warning, 'center', '700');
    text(`${(Math.ceil(game.bossTime * 10) / 10).toFixed(1)} 秒`, 195, 410, 32, warning, 'center', '700');
    roundRect(65, 440, 260, 7, 3, '#ffe1d3');
    roundRect(65, 440, 260 * game.bossTime / 3, 7, 3, warning);
    button('假装工作', 60, 472, 270, 56, () => game.pretendWork());
  }

  const editorLines = [
    ['import', " { tasks } from './store'"],
    [],
    ['type', ' Task = {'],
    ['  id', ': string'],
    ['  done', ': boolean'],
    ['}'],
    [],
    ['export function', ' summary(list: Task[]) {'],
    ['  const', ' total = list.length'],
    ['  const', ' done = list.filter('],
    ['    task', ' => task.done'],
    ['  ).length'],
    [],
    ['  return', ' { total, done }'],
    ['}'],
    [],
    ['const', ' stats = summary(tasks)'],
    ['console.log', '(stats)']
  ];
  const terminalLines = [
    '$ npm run build', '> tsc && vite build', 'transforming modules...',
    '128 modules transformed', 'dist/app.js    42.6 kB', 'Build completed successfully'
  ];

  function remoteEditor() {
    buttons = [];
    const green = '#70e6b2';
    const grey = '#98acc4';
    const panel = '#1c293d';
    ctx.fillStyle = '#101927';
    ctx.fillRect(-offsetX / scale, -offsetY / scale, width / scale, height / scale);
    ctx.fillStyle = panel;
    ctx.fillRect(0, 0, W, 86);
    circle(21, 26, 4, green);
    text('SSH: dev-01', 34, 26, 13, green, 'left', '600');
    text('远程开发  /  模拟环境', 370, 26, 12, grey, 'right');
    roundRect(12, 51, 145, 35, 5, '#101927');
    text('TS', 24, 69, 12, '#69baff', 'left', '700');
    text('summary.ts', 51, 69, 13, white);
    text('store.ts', 176, 69, 13, grey);
    text('dashboard   /   src   /   summary.ts', 19, 105, 12, grey);
    ctx.fillStyle = panel;
    ctx.fillRect(0, 494, W, 22);
    ctx.font = '13px monospace';
    ctx.textAlign = 'left';
    editorLines.forEach(([prefix, rest], i) => {
      const y = 131 + i * 22;
      ctx.fillStyle = grey;
      ctx.fillText(String(i + 1).padStart(2), 12, y);
      if (!prefix) return;
      ctx.fillStyle = prefix.trim().includes(' ') || ['import', 'const', 'type', 'return'].includes(prefix.trim()) ?
        '#d8a2ff' : '#76d6f5';
      ctx.fillText(prefix, 43, y);
      if (rest) {
        ctx.fillStyle = '#d8e4f4';
        ctx.fillText(rest, 43 + ctx.measureText(prefix).width, y);
      }
    });
    if (Math.floor(game.bossTime * 4) % 2) {
      ctx.fillStyle = white;
      ctx.fillRect(44 + ctx.measureText('console.log(stats)').width, 497, 2, 16);
    }
    roundRect(0, 534, W, 1, 0, '#40516a');
    text('终端', 20, 556, 13, white, 'left', '600');
    text('输出       问题', 78, 556, 12, grey);
    text('bash  /  dev-01', 370, 556, 12, grey, 'right');
    roundRect(19, 571, 29, 2, 1, green);
    ctx.font = '13px monospace';
    ctx.textAlign = 'left';
    terminalLines.forEach((line, i) => {
      if (1.8 - game.bossTime < i * 0.26) return;
      ctx.fillStyle = i === 0 || i === terminalLines.length - 1 ? green : '#d8e4f4';
      ctx.fillText(line, 20, 596 + i * 24);
    });
    roundRect(0, 746, W, 34, 0, '#176461');
    text('main   /   已同步', 16, 763, 12, white);
    text('Ln 18, Col 19     UTF-8     TypeScript', 374, 763, 11, white, 'right');
  }

  function overlays() {
    if (game.bossPhase === 'alert') bossAlert();
    if (game.bossPhase === 'report') remoteEditor();
    if (game.state === 'full') {
      modalBase('收纳槽有点满啦', '复活将图标放回原位，并增加 15 秒');
      text('每局仅一次 · 完整观看广告后生效', 195, 393, 11, muted, 'center');
      button(adBusy ? '正在等待广告…' : ads.isMock ? '模拟广告复活（开发预览）' : '看广告复活',
        60, 430, 270, 49, revive, false, adBusy);
      button('这局先到这里', 60, 496, 270, 43, () => { game.giveUp(); finishRound(); }, true, adBusy);
    } else if (['won', 'lost', 'timeout'].includes(game.state)) {
      const title = game.state === 'won' ? '准点下班！' : game.state === 'timeout' ? '摸鱼时间到！' : '工位堆满啦';
      const subtitle = game.state === 'won' ? '工位已清空，今晚不加班' : `已整理 ${game.cleared / 3} 组，喝口咖啡歇一歇`;
      modalBase(title, subtitle);
      text(`${game.score} 分`, 195, 411, 33, ocean, 'center', '700');
      text(`个人最佳  ${best}`, 195, 449, 11, muted, 'center');
      button('再摸一局', 60, 480, 270, 46, start);
      text('回到首页', 195, 548, 12, muted, 'center');
      buttons.push({ x: 115, y: 531, w: 160, h: 35, action: () => { screen = 'home'; paused = false; } });
    }
    if (paused && screen === 'game' && game.state === 'playing') {
      modalBase('茶水间小憩', '计时已暂停，准备好了再出发');
      button('回到工位', 60, 425, 270, 49, () => { paused = false; lastTime = Date.now(); });
      button('回到首页', 60, 493, 270, 43, () => { screen = 'home'; paused = false; }, true);
    }
    if (mockDialog) {
      modalBase('开发预览 · 模拟广告', '这里没有播放真实广告，也不会产生收益');
      text('正式发布前请配置自己的激励视频广告位', 195, 394, 11, warning, 'center');
      button('模拟完整观看', 60, 430, 270, 49, () => resolveMock(true));
      button('模拟中途关闭（不复活）', 60, 496, 270, 43, () => resolveMock(false), true);
    }
  }

  function resolveMock(completed) {
    const resolve = mockDialog;
    mockDialog = null;
    if (resolve) resolve(completed);
  }

  function vibrate() {
    if (!isWechat || !haptics || gentle || typeof wx.vibrateShort !== 'function') return;
    wx.vibrateShort({ type: 'light', fail: error => console.warn('Haptic feedback unavailable', error) });
  }

  function burst(x, y, type, combo) {
    const count = gentle ? 10 : 24 + Math.min(combo, 5) * 3;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * (gentle ? 90 : 175);
      const life = 0.45 + Math.random() * 0.4;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 35,
        life, maxLife: life, color: i % 3 ? colors[type] : '#ff9c5e', r: 2 + Math.random() * 4 });
    }
    particles = particles.slice(-160);
  }

  function pick(id) {
    if (paused || adBusy || hidden) return;
    const event = game.pick(id);
    if (!event) return;
    const point = tilePosition(event.tile.position);
    flights.push({ type: event.tile.type, x: point.x + 24, y: point.y + 24,
      targetX: 51 + Math.max(0, game.slots.length - 1) * 47, life: 0.22 });
    if (event.matched) {
      lastMatchType = event.tile.type;
      burst(point.x + 24, point.y + 24, event.tile.type, event.combo);
      burst(195, 662, event.tile.type, event.combo);
      matchPulse = 1.6;
      floaters.push({ x: point.x + 24, y: point.y, label: `+${event.points}`, life: 0.9 });
      if (!gentle) {
        flash = 0.12;
        if (event.combo > 1) shake = 0.2;
      }
      vibrate();
    }
    finishRound();
  }

  function finishRound() {
    if (!['won', 'lost', 'timeout'].includes(game.state) || savedResult) return;
    savedResult = true;
    best = Math.max(best, game.score);
    save();
  }

  function start() {
    game.start();
    screen = 'game';
    paused = false;
    savedResult = false;
    displayScore = 0;
    particles = [];
    floaters = [];
    flights = [];
    matchPulse = 0;
    shake = 0;
    flash = 0;
    lastTime = Date.now();
  }

  async function revive() {
    if (adBusy || game.state !== 'full') return;
    adBusy = true;
    try {
      const completed = await ads.show();
      if (completed) {
        if (game.revive()) notify('收纳槽已腾空，额外获得 15 秒');
      } else {
        notify('未完整观看，尚未复活；可以再试一次');
      }
    } catch (error) {
      console.error('Revive failed', error);
      notify(error.message || '广告暂不可用，请稍后重试');
    } finally {
      adBusy = false;
      lastTime = Date.now();
    }
  }

  function effects(dt) {
    particles = particles.filter(p => p.life > 0);
    particles.forEach(p => {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 210 * dt;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      circle(p.x, p.y, p.r, p.color);
    });
    ctx.globalAlpha = 1;
    floaters = floaters.filter(p => p.life > 0);
    floaters.forEach(p => {
      p.life -= dt; p.y -= 27 * dt;
      ctx.globalAlpha = Math.max(0, p.life / 0.9);
      text(p.label, p.x, p.y, 20, ocean, 'center', '700');
    });
    ctx.globalAlpha = 1;
    flights = flights.filter(p => p.life > 0);
    flights.forEach(p => {
      p.life -= dt;
      const t = Math.min(1, 1 - p.life / 0.22);
      const eased = 1 - (1 - t) * (1 - t);
      icon(p.type, p.x + (p.targetX - p.x) * eased, p.y + (662 - p.y) * eased, 24, 1 - t);
    });
    if (flash > 0 && !gentle) {
      ctx.fillStyle = `rgba(255,253,235,${flash})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function advance(seconds) {
    const phase = game.bossPhase;
    const outcome = game.tick(seconds);
    if (phase !== game.bossPhase && game.bossPhase === 'alert') {
      toast = '';
      vibrate();
    }
    if (outcome === 'caught') notify('被老板发现了！扣除 5 秒');
    if (outcome === 'escaped') notify('老板走了，继续摸鱼！');
    finishRound();
    return phase !== game.bossPhase || !!outcome;
  }

  function frame() {
    const now = Date.now();
    const delta = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;
    const dt = Math.min(delta, 0.05);
    clock += dt;
    if (!hidden && !paused && !adBusy && screen === 'game') {
      advance(delta);
    }
    matchPulse = Math.max(0, matchPulse - dt);
    flash = Math.max(0, flash - dt * 0.65);
    shake = Math.max(0, shake - dt);
    displayScore += (game.score - displayScore) * Math.min(1, dt * 12);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#eff9ff';
    ctx.fillRect(0, 0, width, height);
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
    ctx.save();
    if (shake > 0 && !gentle) ctx.translate(Math.sin(clock * 110) * shake * 14, Math.cos(clock * 95) * shake * 10);
    buttons = [];
    circle(380, 0, 147, '#dbf3fa');
    circle(-12, 757, 99, '#def5ef');
    if (screen === 'home') home();
    else board();
    effects(dt);
    if (screen === 'game') overlays();
    ctx.restore();
    if (toast && now < toastUntil) {
      roundRect(20, 17, 350, 28, 12, ink);
      text(toast, 195, 31, 11, white, 'center');
    }
    requestAnimationFrame(frame);
  }

  function touch(clientX, clientY) {
    const now = Date.now();
    if (hidden || (now - lastTap < 85 && !game.bossPhase)) return;
    // Account for time elapsed since the previous frame before accepting a move.
    if (screen === 'game' && !paused && !adBusy && game.state === 'playing') {
      const changed = advance(Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      if (changed || game.state !== 'playing') return;
    }
    lastTap = now;
    const x = (clientX - offsetX) / scale;
    const y = (clientY - offsetY) / scale;
    const target = buttons.slice().reverse().find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (target) target.action();
  }

  function hide() {
    hidden = true;
    if (screen === 'game' && game.state === 'playing' && !adBusy) paused = true;
  }

  function show() {
    hidden = false;
    lastTime = Date.now();
  }

  if (isWechat) {
    wx.onTouchStart(event => {
      if (event.touches && event.touches[0]) touch(event.touches[0].clientX, event.touches[0].clientY);
    });
    wx.onHide(hide);
    wx.onShow(show);
    wx.onWindowResize(resize);
  } else {
    canvas.addEventListener('pointerdown', event => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      touch(event.clientX - rect.left, event.clientY - rect.top);
    });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); else show(); });
  }
  resize();
  requestAnimationFrame(frame);
})();
