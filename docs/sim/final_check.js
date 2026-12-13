'use strict';
const { Vine, hann, flicks, run, probe, peakIn, maxAbsIn, f } = require('./vine');
const BASE = { M: 96, c: 1.0, gamma: 0.2, eta: 5e-4, handB: 0.4, tauS: 0.25, tauLP: 0.8, dt: 1/240 };
const A = 0.08, D = 0.18, T = 2 / BASE.c;
const mk = (o={}) => new Vine({ ...BASE, ...o });
console.log('Courant =', (BASE.c*BASE.dt*BASE.M).toFixed(3), ' T =', T, 's  gamma*T =', (BASE.gamma*T).toFixed(2));

// follower stretch (signed) at position x for a given hand function
function follower(vn, hand, tEnd, xs, tau=0.25) {
  const y = xs.map(()=>0), pos = xs.map(()=>0), neg = xs.map(()=>0), umax = xs.map(()=>0);
  run(vn, hand, tEnd, v => { xs.forEach((x,j)=>{ const u=v.at(x); y[j]+=(u-y[j])*(1-Math.exp(-v.dt/tau)); const s=u-y[j]; if(s>pos[j])pos[j]=s; if(-s>neg[j])neg[j]=-s; if(Math.abs(u)>umax[j])umax[j]=Math.abs(u); }); });
  return { pos, neg, umax };
}
// 1. single flick amplitudes
for (const far of ['fixed','free']) {
  const vn = mk({far});
  const rec = probe(vn, flicks([{t0:0,D,A}]), 6, [0.1,0.5,0.9]);
  const out5 = peakIn(rec[1].t, rec[1].u, D/2+0.5/BASE.c-0.2, D/2+0.5/BASE.c+0.2);
  const back5 = peakIn(rec[1].t, rec[1].u, D/2+1.5/BASE.c-0.2, D/2+1.5/BASE.c+0.2);
  const out1 = peakIn(rec[0].t, rec[0].u, 0, 0.5);
  const back1 = peakIn(rec[0].t, rec[0].u, D/2+1.9/BASE.c-0.2, D/2+1.9/BASE.c+0.2);
  const re5 = peakIn(rec[1].t, rec[1].u, D/2+2.5/BASE.c-0.2, D/2+2.5/BASE.c+0.2);
  console.log(`[1] far=${far}: out@0.1=${f(out1.y/A)} out@0.5=${f(out5.y/A)} echo@0.5=${f(back5.y/A)} echo@0.1=${f(back1.y/A)} second-out@0.5=${f(re5.y/A)}`);
}
// settle time single flick & after random flicking
{
  const vn = mk(); let last10=0,last5=0; run(vn, flicks([{t0:0,D,A}]), 20, v=>{const m=v.maxAbs(); if(m>0.10*A) last10=v.t; if(m>0.05*A) last5=v.t;});
  console.log(`[1b] single flick settle: <10% at ${last10.toFixed(2)}s (${(last10/T).toFixed(1)} trips), <5% at ${last5.toFixed(2)}s`);
}
// 2+3. meeting gain and timing tolerance; fixed end: first +A, echo is -, second flick -A meets in phase at x*
function meet(xstar, delta, far='fixed', D2=D) {
  const t2 = (2 - 2*xstar)/BASE.c + delta; // second flick start so peaks meet at xstar
  const sign = far==='fixed' ? -1 : 1;
  const vn = mk({far});
  let env = new Float64Array(vn.M+1);
  const t0w = D/2 + (2-xstar)/BASE.c - 0.35, t1w = D/2 + (2-xstar)/BASE.c + 0.35;
  run(vn, flicks([{t0:0,D,A},{t0:t2,D:D2,A:sign*A}]), t1w+0.05, v=>{ if(v.t>=t0w&&v.t<=t1w) for(let i=0;i<=v.M;i++){const a=Math.abs(v.u[i]); if(a>env[i])env[i]=a;} });
  let bi=0; for(let i=1;i<vn.M-2;i++) if(env[i]>env[bi]) bi=i;
  const it = Math.round(xstar*vn.M);
  return { peak: env[bi]/A, at: bi/vn.M, atTarget: env[it]/A };
}
for (const far of ['fixed','free']) for (const xs of [0.3,0.5,0.7]) {
  const row=[]; for (const d of [-0.08,-0.05,0,0.05,0.08]) { const m=meet(xs,d,far); row.push(`${(d*1000).toFixed(0)}ms: hot@${(m.at*100).toFixed(1)}% peak${m.peak.toFixed(2)} tgt${m.atTarget.toFixed(2)}`); }
  console.log(`[2] far=${far} x*=${xs}: ` + row.join(' | '));
}
// 4. signed follower stretch tau=0.25 for single up flick, at x=0.5, various D (fixed end: includes inverted echo)
for (const D2 of [0.12,0.18,0.25,0.35]) {
  // outgoing only (stop before echo arrives at x=0.5): tEnd = D2 + 0.5/c + 0.6
  let r = follower(mk(), flicks([{t0:0,D:D2,A}]), D2+0.5/BASE.c+0.75, [0.25,0.5,0.75]);
  let r2 = follower(mk(), flicks([{t0:0,D:D2,A}]), 6, [0.25,0.5,0.75]);
  console.log(`[4] D=${D2}: outgoing-only stretch +side/A @.25,.5,.75 = ${r.pos.map(x=>f(x/A,2)).join(',')}  -side/A = ${r.neg.map(x=>f(x/A,2)).join(',')}  | whole life (with echoes, fixed end): +${r2.pos.map(x=>f(x/A,2)).join(',')}  -${r2.neg.map(x=>f(x/A,2)).join(',')}`);
}
// 4b. big flick 2A? linear => x2. meeting stretch at target (in-phase meet at 0.5, fixed end => trough: -side)
{
  const t2=(2-2*0.5)/BASE.c; const r = follower(mk(), flicks([{t0:0,D,A},{t0:t2,D,A:-A}]), 6, [0.3,0.5,0.7]);
  console.log(`[4b] fixed end, up-flick then down-flick meeting at 0.5: stretch -side/A @.3,.5,.7 = ${r.neg.map(x=>f(x/A,2)).join(',')}  +side/A = ${r.pos.map(x=>f(x/A,2)).join(',')}`);
  const r3 = follower(mk({far:'free'}), flicks([{t0:0,D,A},{t0:t2,D,A:A}]), 6, [0.3,0.5,0.7]);
  console.log(`[4b] free end, up then up meeting at 0.5: +side/A @.3,.5,.7 = ${r3.pos.map(x=>f(x/A,2)).join(',')}  -side/A = ${r3.neg.map(x=>f(x/A,2)).join(',')}`);
  // cancel: fixed end, up then up meeting at 0.5 (anti-phase)
  const r4 = follower(mk(), flicks([{t0:0,D,A},{t0:t2,D,A:0.75*A}]), t2+D+0.5/BASE.c+0.3, [0.4,0.5,0.6]);
  console.log(`[4c] fixed end cancel (2nd flick 0.75A up) around meeting: -side/A @.4,.5,.6 = ${r4.neg.map(x=>f(x/A,2)).join(',')} +side/A = ${r4.pos.map(x=>f(x/A,2)).join(',')}`);
}
// 5. boost ("顶浪"): flick again exactly when echo peak reaches hand. fixed end: echo is inverted; hand reflects inverted again => +; so flick +A at echo arrival
for (const far of ['fixed','free']) {
  for (const sgn of [1,-1]) {
    const tEcho = 2/BASE.c; // echo peak at hand at D/2 + 2/c ; second flick start = 2/c
    const vn = mk({far});
    const rec = probe(vn, flicks([{t0:0,D,A},{t0:tEcho,D,A:sgn*A}]), tEcho+1.2, [0.3]);
    const p = peakIn(rec[0].t, rec[0].u, tEcho+D/2+0.3/BASE.c-0.2, tEcho+D/2+0.3/BASE.c+0.2);
    console.log(`[5] far=${far} second flick ${sgn>0?'+':'-'}A at echo arrival: outgoing peak@0.3 = ${f(p.y/A)}`);
  }
}
// 6. standing wave N=2 by wide strokes (continuous sine at 1/ (T/2) Hz), ramp-in; nodes at 0.5 (fixed end). measure follower stretch at node vs antinodes
for (const hb of [0.4, 0]) {
  const N=2, per=T/N; const amp=t=> Math.min(1, 0.4+0.2*Math.floor(t/per)); // ramp 0.4,0.6,0.8,1.0
  const hand=t=> t<8*per ? amp(t)*A*Math.sin(2*Math.PI*t/per) : 0;
  const r = follower(mk({handB:hb}), hand, 8*per, [0.25,0.5,0.75]);
  console.log(`[6] N=2 sine rocking (period ${per}s, hand ±A ramped) handB=${hb}: stretch max(+/-)/A at antinode .25: ${f(Math.max(r.pos[0],r.neg[0])/A,2)}  node .5: ${f(Math.max(r.pos[1],r.neg[1])/A,2)}  antinode .75: ${f(Math.max(r.pos[2],r.neg[2])/A,2)} | umax/A: ${r.umax.map(x=>f(x/A,2)).join(',')}`);
  const N3=3, per3=T/N3; const hand3=t=> t<12*per3 ? Math.min(1,0.4+0.15*Math.floor(t/per3))*A*Math.sin(2*Math.PI*t/per3) : 0;
  const r3 = follower(mk({handB:hb}), hand3, 12*per3, [1/6,1/3,0.5,2/3,5/6]);
  console.log(`[6] N=3 sine rocking (period ${per3.toFixed(3)}s) handB=${hb}: stretch/A at 1/6,1/3(node),1/2,2/3(node),5/6 = ${r3.pos.map((x,j)=>f(Math.max(x,r3.neg[j])/A,2)).join(', ')}`);
}
