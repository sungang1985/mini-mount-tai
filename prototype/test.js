'use strict';
// 用脚本机器人驱动规则层，验证策划案里的几条立论。运行：node prototype/test.js
const G = require('./core.js');
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? '通过' : '失败'}  ${name}${extra ? '  ' + extra : ''}`); if (!cond) failed++; };

// 手势：关键帧 + 余弦缓动
function keys(list) { return t => { if (t <= list[0][0]) return list[0][1]; for (let i = 1; i < list.length; i++) if (t <= list[i][0]) { const [t0, h0] = list[i - 1], [t1, h1] = list[i]; return h0 + (h1 - h0) * 0.5 * (1 - Math.cos(Math.PI * (t - t0) / (t1 - t0))); } return list[list.length - 1][1]; }; }
const flick = t0 => [[t0, 0], [t0 + 0.09, 0.5], [t0 + 0.18, 0]];
// 以 60Hz 的“指针采样”喂给游戏；hand 可以是 t 的函数，也可以读取游戏状态（返回位置）
function run(g, hand, tEnd, onFrame) {
  const ev = [];
  for (let k = Math.round(g.t * 60) + 1; k <= Math.round(tEnd * 60); k++) {
    const t = k / 60; G.pushPointer(g, t, hand(t, g)); G.advance(g);
    for (const e of G.drain(g)) ev.push(e);
    if (onFrame) onFrame(g, t);
  }
  return ev;
}
const game = (stage, vine) => G.createGame(stage, { init: false, direct: false, vine });
const put = (g, type, x, o) => G.spawn(g, type, x, Object.assign({ speed: 0 }, o));
const has = (ev, type, what) => ev.some(e => e.type === type && (!what || e.what === what));

// 1. 小抖甩得动蛇，甩不动豹；大甩甩得动豹
{ const g = game('snakes'); put(g, 'snake', 0.3); put(g, 'leopard', 0.5);
  const ev = run(g, keys(flick(0.5)), 3);
  ok('小抖甩飞 30% 处的蛇', has(ev, 'fling', 'snake')); ok('小抖甩不动豹', !has(ev, 'fling', 'leopard'));
  const ev2 = run(g, keys([[3, 0], [4, -0.5], [4.4, -0.5], [4.49, 0.5], [4.58, -0.5]]), 7);
  ok('先沉到底再大甩，甩飞豹', has(ev2, 'fling', 'leopard')); }

// 2. 大猩猩：任何一下都甩不动；白蛾到它脚下时再甩一下才飞；藤下的小猿没事
{ const g = game('gorilla'); const go = put(g, 'gorilla', 0.5); put(g, 'monkey', 0.62); g.assist = false;
  const sink = [[0.2, 0], [1.2, -0.5], [1.6, -0.5]];
  let ev = run(g, keys([...sink, [1.69, 0.5], [1.78, -0.5]]), 5.5), maxReact = 0;
  ok('一下大甩甩不动大猩猩', !has(ev, 'fling', 'gorilla'));
  // 第二轮：第一下之后，等白蛾飘到它脚下再甩
  let t2 = null; const first = keys([[5.5, -0.5], [6.0, -0.5], [6.09, 0.5], [6.18, -0.5]]);
  ev = run(g, (t, gg) => { if (t2 === null) { const m = G.moth(gg); if (t > 6.2 && m && m.x <= go.x) t2 = t; return first(t); } return keys([[t2, -0.5], [t2 + 0.09, 0.5], [t2 + 0.18, -0.5]])(t); }, 9.5);
  const f = ev.find(e => e.type === 'fling' && e.what === 'gorilla');
  ok('白蛾到位时再甩一下，大猩猩飞', !!f, f ? `（记为叠浪：${f.stack}，第二下在第一下之后 ${(t2 - 6.09).toFixed(2)} 秒）` : '');
  ok('这次甩飞被认作叠浪', !!f && f.stack);
  ok('藤下的小猿没有被甩落，也没有单手吊住', !has(ev, 'lost') && !has(ev, 'hang')); }

// 3. 白蛾的位置：出手后 2(1-x) 秒到达 x
{ const g = game('gorilla'); run(g, keys([[0.2, 0], [1.2, -0.5], [1.6, -0.5], [1.69, 0.5], [1.78, -0.5]]), 1.69 + 2 * (1 - 0.4));
  const m = G.moth(g); ok('白蛾比相遇点提前 0.15 秒：出手后 1.2 秒在 32.5% 处', !!m && Math.abs(m.x - (0.4 - G.MOTH_LEAD / 2)) < 0.02, m ? `x=${m.x.toFixed(3)} 侧=${m.side}` : '没有白蛾'); }
{ const g = game('gorilla', 'oak'); run(g, keys([[0.2, 0], [1.2, -0.5], [1.6, -0.5], [1.69, 0.5], [1.78, -0.5]]), 2.4);
  const m = G.moth(g); ok('固定端的藤上，朝上甩之后白蛾飞在藤下', !!m && m.side === -1); }

// 4. 同一个配方搬到固定端就不灵
{ const g = game('gorilla', 'oak'); const go = put(g, 'gorilla', 0.5); g.assist = false;
  let t2 = null; const first = keys([[0.2, 0], [1.2, -0.5], [1.6, -0.5], [1.69, 0.5], [1.78, -0.5]]);
  const ev = run(g, (t, gg) => { if (t2 === null) { const m = G.moth(gg); if (t > 1.8 && m && m.x <= go.x) t2 = t; return first(t); } return keys([[t2, -0.5], [t2 + 0.09, 0.5], [t2 + 0.18, -0.5]])(t); }, 6);
  ok('固定端：朝上 + 朝上不叠，大猩猩不飞', !has(ev, 'fling', 'gorilla')); }

// 5. 摇：两段正中的豹被甩飞，正中的幼崽没醒
{ const g = game('rock'); put(g, 'baby', 0.5); put(g, 'leopard', 0.25); put(g, 'leopard', 0.75);
  const ev = run(g, t => Math.min(1, 0.4 + 0.2 * Math.floor(t)) * 0.35 * Math.sin(2 * Math.PI * t), 7);
  ok('摇 ±0.35：两只豹都被甩飞', ev.filter(e => e.type === 'fling' && e.what === 'leopard').length === 2);
  ok('摇的时候正中的幼崽没醒', !has(ev, 'woke')); }
{ const g = game('rock'); put(g, 'baby', 0.5);
  const ev = run(g, keys([[0.2, 0], [1.2, -0.5], [1.6, -0.5], [1.69, 0.5], [1.78, -0.5]]), 5);
  ok('一下大甩会吵醒幼崽', has(ev, 'woke')); }

// 6. 手机上滑后抬指（甩到顶停住，再用 1.5 秒缓回中）：蛇飞，小猿没事
{ const g = game('gorilla'); put(g, 'snake', 0.3); put(g, 'monkey', 0.5);
  const ev = run(g, keys([[0.5, 0], [0.59, 0.5], [0.9, 0.5], [2.4, 0]]), 5);
  ok('上滑抬指：蛇飞', has(ev, 'fling', 'snake')); ok('上滑抬指：藤下的小猿没事', !has(ev, 'lost') && !has(ev, 'hang')); }

// 7. 甩到顶停一下再砸回底：藤下的小猿先单手吊住
{ const g = game('gorilla'); put(g, 'monkey', 0.3);
  const ev = run(g, keys([[0.2, 0], [1.2, -0.5], [1.6, -0.5], [1.69, 0.5], [2.2, 0.5], [2.29, -0.5]]), 5);
  ok('大甩后砸回底：小猿单手吊住（第一次不掉）', has(ev, 'hang') && !has(ev, 'lost')); }

// 7b. 先快速沉到底、紧接着甩到顶：记成一道朝上的浪，白蛾飞在藤上
{ const g = game('gorilla'); run(g, keys([[0.5, 0], [0.62, -0.5], [0.72, 0.5]]), 1.0);
  const m = G.moth(g); ok('蓄力一甩记成朝上的浪', !!m && m.side === 1 && g.markers.length === 1, `标记数 ${g.markers.length}`); }
// 7c. 连续两次“上去马上回来”是两道浪，不会被并成一道
{ const g = game('gorilla'); run(g, keys([...flick(0.5), ...flick(1.2)]), 1.6); ok('两下独立的小抖是两个标记', g.markers.length === 2, `标记数 ${g.markers.length}`); }
// 7d. 断藤带走的小猿单独计数，藤上的大猩猩记成漏掉
{ const g = G.createGame('escort', { init: false, direct: false }); put(g, 'monkey', 0.9, { grip: 9 }); put(g, 'gorilla', 0.6, { grip: 9 });
  run(g, t => 0.5 * Math.sin(2 * Math.PI * 2.5 * t), 12);
  ok('断藤带走的小猿不算“甩落”，大猩猩算漏掉', g.stats.lost === 0 && g.stats.lostSnap === 1 && g.stats.leaked === 1, `甩落 ${g.stats.lost}，断藤带走 ${g.stats.lostSnap}，漏 ${g.stats.leaked}`); }

// 8. 狂抖：藤断
{ const g = G.createGame('full', { init: false, direct: false });
  const ev = run(g, t => 0.5 * Math.sin(2 * Math.PI * 2.5 * t), 12); const s = ev.find(e => e.type === 'snap');
  ok('2.5 Hz 满幅狂抖把藤抖断', !!s, s ? `（第 ${s.t.toFixed(1)} 秒）` : ''); ok('断藤扣一个族人', g.tribe === 2); }

// 9. 到站与生命
{ const g = G.createGame('full', { init: false, direct: false }); G.spawn(g, 'snake', 0.05, { speed: 0.05 }); G.spawn(g, 'snake', 0.08, { speed: 0.05 }); G.spawn(g, 'monkey', 0.1, { speed: 0.07 });
  const ev = run(g, () => 0, 4); const leaks = ev.filter(e => e.type === 'leak');
  ok('第一只摸到手边的由猎刀兜底', leaks.length === 2 && leaks[0].knife && !leaks[1].knife);
  ok('第二只扣一个族人，小猿到站加一个', g.tribe === 3 && has(ev, 'saved')); }

// 10. 整场冒烟：什么都不做会输；乱动两分钟不出错
{ const g = G.createGame('full', { seed: 7 }); const ev = run(g, () => 0, 120); ok('什么都不做：族人归零，本局结束', g.over, `（第 ${g.t.toFixed(0)} 秒）`); }
for (const stage of Object.keys(G.STAGES)) {
  const g = G.createGame(stage, { seed: 3 }); let r = 99;
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  let target = 0, cur = 0;
  try { run(g, t => { if (rnd() < 0.04) target = rnd() - 0.5; cur += (target - cur) * 0.5; return cur; }, 120);
    const bad = Array.from(g.vine.u).some(x => !Number.isFinite(x));
    ok(`场景「${G.STAGES[stage].title}」乱动两分钟不出错`, !bad, `（甩飞 ${g.stats.kills}，漏 ${g.stats.leaked}，护送 ${g.stats.saved}，甩落 ${g.stats.lost}，断藤 ${g.stats.snaps}）`); }
  catch (e) { ok(`场景「${G.STAGES[stage].title}」乱动两分钟不出错`, false, e.stack); }
}
console.log(failed ? `\n${failed} 项失败` : '\n全部通过'); process.exit(failed ? 1 : 0);
