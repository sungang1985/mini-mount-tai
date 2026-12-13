'use strict';
const { Vine, hann, flicks, run, probe, peakIn, f } = require('./vine');
const BASE = { M: 96, c: 1.0, gamma: 0.2, eta: 5e-4, handB: 0.4, tauS: 0.25, tauLP: 0.8, dt: 1/240 };
const A = 0.08, D = 0.18, T = 2;
function fol(vn, hand, tEnd, xs, tau=0.25, t0=0){ const y=xs.map(()=>0),pos=xs.map(()=>0),neg=xs.map(()=>0);
  run(vn, hand, tEnd, v=>{ xs.forEach((x,j)=>{const u=v.at(x); y[j]+=(u-y[j])*(1-Math.exp(-v.dt/tau)); const s=u-y[j]; if(v.t>=t0){ if(s>pos[j])pos[j]=s; if(-s>neg[j])neg[j]=-s; }});}); return {pos,neg}; }
// (a) pumping: fixed end, same-direction flicks every T; free end, alternating every T
for (const [far, alt] of [['fixed',false],['free',true]]) for (const hb of [0.4, 0]) {
  const list=[]; for(let k=0;k<6;k++) list.push({t0:k*T, D, A: (alt && k%2? -A: A)});
  const vn=new Vine({...BASE, far, handB:hb}); const rec=probe(vn, flicks(list), 6*T, [0.3]);
  const row=[]; for(let k=0;k<6;k++){ const tc=k*T+D/2+0.3; const p=peakIn(rec[0].t, rec[0].u, tc-0.15, tc+0.15); row.push(f(Math.abs(p.y)/A,2)); }
  console.log(`[pump] far=${far} handB=${hb} ${alt?'alternating':'same-dir'} every T: outgoing peak@0.3 per flick = ${row.join(' ')}`);
}
// (b) rocking at half amplitude: N=2 fixed
for (const amp of [0.35, 0.5, 0.7]) { const per=T/2; const hand=t=> t<8*per ? Math.min(1,0.5+0.25*Math.floor(t/per))*amp*A*Math.sin(2*Math.PI*t/per):0;
  const r=fol(new Vine({...BASE}), hand, 8*per, [0.25,0.5,0.75]);
  console.log(`[rock N=2] hand ±${amp}A: antinode stretch ${f(Math.max(r.pos[0],r.neg[0])/A,2)} / node ${f(Math.max(r.pos[1],r.neg[1])/A,2)} / antinode ${f(Math.max(r.pos[2],r.neg[2])/A,2)}`); }
// (b2) free end rocking: fundamental quarter-wave: period 2T; nodes? none inside; 3rd mode period 2T/3: node at 2/3
for (const [per,label,xs] of [[2*T,'free mode1 (period 2T)',[0.5,1.0]],[2*T/3,'free mode2 (period 2T/3), node at 2/3',[1/3,2/3,1.0]]]) {
  const hand=t=> t<10*per? Math.min(1,0.4+0.2*Math.floor(t/per))*0.5*A*Math.sin(2*Math.PI*t/per):0;
  const r=fol(new Vine({...BASE, far:'free'}), hand, 10*per, xs);
  console.log(`[rock free] ${label} hand ±0.5A: stretch at ${xs.map(x=>x.toFixed(2)).join(',')} = ${r.pos.map((x,j)=>f(Math.max(x,r.neg[j])/A,2)).join(', ')}`);
}
// (c) friend hanging below (neg side) on fixed vine: echo of flick with amplitude a
for (const a of [0.6,0.8,1.0]) { const r=fol(new Vine({...BASE}), flicks([{t0:0,D,A:a*A}]), 6, [0.2,0.4,0.6,0.8]); console.log(`[friend below, fixed] up-flick ${a}A: -side stretch/A at .2,.4,.6,.8 = ${r.neg.map(x=>f(x/A,2)).join(', ')}  (+side: ${r.pos.map(x=>f(x/A,2)).join(', ')})`); }
for (const a of [1.0]) { const r=fol(new Vine({...BASE, far:'free'}), flicks([{t0:0,D,A:a*A}]), 6, [0.2,0.4,0.6,0.8,0.95]); console.log(`[friend below, free] up-flick ${a}A: -side stretch/A at .2,.4,.6,.8,.95 = ${r.neg.map(x=>f(x/A,2)).join(', ')}  (+side: ${r.pos.map(x=>f(x/A,2)).join(', ')})`); }
// (d) jitter spam: 8Hz 0.2A continuous for 3 s: stretch anywhere
{ const hand=t=> t<3? 0.2*A*Math.sin(2*Math.PI*8*t):0; const r=fol(new Vine({...BASE}), hand, 3, [0.1,0.3,0.5,0.7,0.9]); console.log(`[spam 8Hz ±0.2A] stretch/A = ${r.pos.map(x=>f(x/A,2)).join(', ')}`); }
{ const hand=t=> t<3? 1.0*A*Math.sin(2*Math.PI*5*t):0; const r=fol(new Vine({...BASE}), hand, 3, [0.1,0.3,0.5,0.7,0.9]); console.log(`[spam 5Hz ±1.0A full-range frantic] stretch/A = ${r.pos.map(x=>f(x/A,2)).join(', ')}`); }
{ const hand=t=> t<3? 1.0*A*Math.sin(2*Math.PI*2.5*t):0; const r=fol(new Vine({...BASE}), hand, 3, [0.1,0.3,0.5,0.7,0.9]); console.log(`[spam 2.5Hz ±1.0A (5th harmonic resonance)] stretch/A = ${r.pos.map(x=>f(x/A,2)).join(', ')}`); }
{ const hand=t=> t<3? 1.0*A*Math.sin(2*Math.PI*2.2*t):0; const r=fol(new Vine({...BASE}), hand, 3, [0.1,0.3,0.5,0.7,0.9]); console.log(`[spam 2.2Hz ±1.0A (off resonance)] stretch/A = ${r.pos.map(x=>f(x/A,2)).join(', ')}`); }
