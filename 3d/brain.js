'use strict';
const BRAIN_VERSION='brain 1.3 (Nov 24 2026: obs.runs + call.runPlay pass-through, STEERCAP, RUNS off, EDGEPEN, preset real; lab dodges; 1.2 = obs.field.oob, HOLE_GAIN, mid preset; 1.1 = obs.field, obs.run, gameStats, lab preset)';
/* brain.js (BOTS chat A, Nov 23 2026). Pixel Pigskin offense brain: plain JavaScript, no jsdom, no window, no game code.
   Observation in, action out. Extracted from bot10.js (the decisions only); everything the bot did through the game's internals
   (reading G, calling pp.snap / pp.throwAt / pp.doKick ...) now happens in an ADAPTER that builds `obs` and applies the returned action.
   Interface: claude/pixel-pigskin-brain-interface.md (units: yards, seconds; the offense moves toward +x; x = yards from the offense's own goal line (0..100), y = 0..40 across).

     const brain = makeBrain({skill, seed, params})   // skill: casual | default | strong | bomber | tester | mid | lab | real ; seed: number (its OWN mulberry32 stream) or pass rng: () => [0,1)
     brain.offense(obs)  -> {type, play, go4?}         // before the snap. type: pass | run | fg | punt | xp | two ; play: a concept name from obs.playbook or null (the game picks)
     brain.tick(obs)     -> {throw:{x,y,bullet}} | {steer, juke} | {kick:{aim,power}} | null      // after the snap, once per frame the adapter chooses (the bot used every game step of 0.033 s)
     brain.defense(obs)  -> null   // defense belongs to BOTS chat B (def-*.js): not here
     brain.reseed(n)               // restart the brain's own random stream (adapters do it at the start of a game and after each opponent drive, to replay a game)
     brain.stats()                 // counters the harness prints (throws, throw-aways, 4th-down tries ...): not decisions
     brain.gameStats()             // the same counters for THIS game only (since newGame()); stats() / T1 / CNT / CALLS stay live totals
   v1.1 (Nov 23 2026) adds OPTIONAL inputs, all off unless the observation carries them (no field = exactly the phone brain of v1.0, proved game for game):
     obs.field = {h, y0?, w?}   sidelines at y0 and y0+h (default 0 and 40; the phone's own {h:40} counts as no field). Moves the sideline steering edge, the out-of-bounds guard, the throw-away targets and the route clamp; clamps aimed throws into the field
     obs.run = {hole:{x,y}}     phase 'run' only: steer to the play's hole while it is ahead and the nearest defender is not in the way, else the old rule (any skill; the phone never sends it)
     skill 'lab'                a preset for the PC lab (holds the ball to about 1.4 s); the other presets are unchanged

   v1.2 (Nov 24 2026) adds, again OPTIONAL (no new input = exactly brain 1.1, proved game for game):
     obs.field.oob = yards          width of the strip along each sideline that the LAB counts as out of bounds (the lab: 1.0). The route clamp, the OBPEN guard and the aimed-throw clamp move in by that much (+ param OOBPAD, default 0; `lab` and `mid` set .5, because the sim scatters every throw about +-.5 yd). The throw-away still aims .3 yd from the sideline, so it still lands out.
     param HOLE_GAIN (default 1)    scales the hole-following steer (measured: lower is not better, see the lab report 2); RUNS:'steer' (dodging) is the run gain: strong and mid have it, lab and tester do not
     skill 'mid'                    preset between tester and lab (first release about 1.0 s, depth weight +.06, dodging runner); the other presets are unchanged
   v1.3 (Nov 24 2026) adds, again OPTIONAL (no new input and a phone preset = exactly brain 1.2, proved game for game):
     obs.runs = [{id, hole:{x,y}}]  presnap only: the run plays the game offers, each with its hole. Answer: call.runPlay = id (param RUNPLAY names the one to ask for; '' = never ask). Without obs.runs the answer is exactly as before.
     param RUNPLAY (default '')     the run play to ask for ('outside' in lab, mid, real: measured the best fixed play on 200 games a cell, no situation rule beat it)
     param STEERCAP (default 1)     largest steer magnitude of the hole-follow and of the dodge (lab, mid, real: .7; with it the adapter's brake flag is not needed)
     param RUNS 'off'               switches dodging off even when the preset has it
     params EDGEPEN, EDGEW (0, 3)   receiver score loses EDGEPEN per yard inside EDGEW yards of a sideline (needs obs.field; real: 2 and 5)
     skill 'lab' now dodges (RUNS steer, STEERCAP .7); skill 'mid' STEERCAP .7; skill 'real' is new; casual, default, strong, bomber and tester are unchanged
   The brain never sees the defensive scheme id, the rush assignments, the sack clock or who is in man or zone: those are `truth`, kept by the adapter for logs.
   Decisions use only what the offense could see: positions and velocities, its own routes as drawn, down, distance, clock, score, its own ratings. */
const _mb=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const PRESETS={
 default:{},
 casual:{AIMERR:1.2,OPEN:1.5,MINWAIT:.55,NOADJ:1,NORP:1,RANDCALL:1,RT:'0.25,0.45',RUNSHARE:.40},
 strong:{MINWAIT:1.4,RUNS:'steer'},
 bomber:{RUNSHARE:.08,YARDW:.30,Z_YARDW:.30,M_YARDW:.30,OPEN:1.2,MAXWAIT:3.0,MINWAIT:.9,PICKTOP:4,NORP:1,DEEPCALL:1},
 /* tester: fitted Nov 20 2026 to the first real games (cp 61%, 12.3 yds/att, 27 att, ~25 points): bomber style, aim error 3.3, depth preference .12 */
 tester:{RUNSHARE:.08,YARDW:.12,Z_YARDW:.12,M_YARDW:.12,OPEN:1.2,MAXWAIT:3.0,MINWAIT:.9,PICKTOP:4,NORP:1,DEEPCALL:1,AIMERR:3.3,PAT:'chart',GO4:'short'},
 /* lab: OPTIONAL preset for the PC lab (Nov 23 2026); NOT for the phone game. Tester's style, but it holds the ball to about 1.4 s before the first release: the lab's sack clock is about 1.6 s and at 0.9 s every receiver
    is 6 to 10 yd clear, so the OPEN test alone never says wait. Depth preference .06 lower than the tester's .12 -> -.1 (a deep throw spends 1.5 s in the air; 11% of 15 to 25 yd throws were intercepted at 1 s).
    Fitted on 200 lab games a cell WITH obs.field and obs.run on (the lab adapter should send both; see claude/pixel-pigskin-bots-brain-lab-report.md). */
 lab:{RUNSHARE:.08,YARDW:-.1,Z_YARDW:-.1,M_YARDW:-.1,OPEN:1.2,MAXWAIT:3.0,MINWAIT:1.4,PICKTOP:4,NORP:1,AIMERR:3.3,PAT:'chart',GO4:'short',OOBPAD:.5,RUNS:'steer',STEERCAP:.7,RUNPLAY:'outside'},   /* 1.3: lab now dodges (RUNS steer), caps the steer at .7 and, when the adapter sends obs.runs, asks for the outside run */
 /* mid (v1.2): between tester and lab. Depth preference +.06 (flats no longer win ties), first release at about 1.0 s, with obs.field.oob the aimed throw stays .5 yd further in. See the lab report 2 for the table. */
 mid:{RUNS:'steer',RUNSHARE:.08,YARDW:.06,Z_YARDW:.06,M_YARDW:.06,OPEN:1.2,MAXWAIT:3.0,MINWAIT:1.0,PICKTOP:4,NORP:1,AIMERR:3.3,PAT:'chart',GO4:'short',OOBPAD:.5,STEERCAP:.7,RUNPLAY:'outside'},   /* 1.3: STEERCAP .7 (the brake flag is not needed), outside run when obs.runs is sent */
 /* real (v1.3): between mid and lab, fitted on 200 lab games a cell for the four realism targets (sacks .5-1.5, interceptions 1.0-1.5, completion 55-65 %, yd/att 9-12). EDGEPEN keeps throws off the sidelines. See claude/pixel-pigskin-bots-run-choice-report.md. */
 real:{RUNS:'steer',RUNSHARE:.08,YARDW:.06,Z_YARDW:.06,M_YARDW:.06,OPEN:7,PRESS:1.0,MAXWAIT:3.0,MINWAIT:1.0,PICKTOP:4,NORP:1,AIMERR:3.4,PAT:'chart',GO4:'short',OOBPAD:.5,STEERCAP:.7,RUNPLAY:'outside',EDGEPEN:2,EDGEW:5}};
const DEFAULTS={OPEN:2.2,MINWAIT:.55,PRESS:3.0,MAXWAIT:2.6,DEAD:.8,AIMERR:.4,TICK:.05,PREDH:.5,ARMPEN:.5,YARDW:.06,OBPEN:3,TAX:4,TREAD:.45,TMAN:.8,READWAIT:1,ROTYW:.08,RUSHK:1.3,RUSHCL:.8,ZDROP:1,MANDROP:2,
 ROTMV:1.2,DEEPD:8,MLDIST:3,MLN:2,BLITZN:5,B_MINWAIT:.45,B_PRESS:1.5,B_OPEN:1.5,B_SHORT:.15,B_NEAR:.03,M_YARDW:0,Z_YARDW:.16,PICKTOP:8,SHORTYD:3,LONGYD:8,RZ:10,TWOFR:.3,
 LONG3:7,SHORT3:3,RUNSHORT:1.6,RUN3SHORT:1.8,SHARE_K:.5,NOADJ:0,NORP:0,RANDCALL:0,DEEPCALL:0,ST_LOOK:.7,ST_RANGE:14,ST_CLOSE:9,ST_JUKE:2.0,ST_SPACE:0,ST_JCD:.8,ST_EDGE:5,ST_GAIN:1,RUNSHARE:.35,OOBPAD:0,HOLE_GAIN:1,STEERCAP:1,HOLE_AHEAD:.5,HOLE_NEAR:3.5,HOLE_LAT:2.5,HOLE_K:2,EDGEPEN:0,EDGEW:3};
const CALLW0={base:{quick:.5,med:1,deep:.5},short:{quick:3,med:0,deep:-2},long:{quick:-1.5,med:1.5,deep:1.5},rz:{gl:1.2,deep:-3,quick:.5},twomin:{side:4},hi2:{deep:-.8,med:.5},hi1:{deep:.8},manlook:{quick:.4,med:.3}};
const SIDE=new Set(['out','corner','flat','comeback']);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),clampv=(x,a,b)=>Math.max(a,Math.min(b,x));
/* OPTIONAL obs.field = {h, y0?, w?, oob?}: the sidelines are at y = y0 and y = y0+h (y0 default 0; the phone is h 40, y0 0). w (length) is carried for the adapter, the brain does not use it.
   oob (yards, brain 1.2): the width of the strip along each sideline in which the GAME calls a ball out (the PC lab: 1.0). With oob > 0 the three margins that keep a ball or a receiver in play
   (aimed-throw clamp .3, receiver clamp .5, out-of-bounds guard .8) start at the edge of that strip: edge + oob + margin. The throw-away target keeps its own margin from the SIDELINE (y0+.3), because it must still land out.
   No oob (or 0): every number is what brain 1.1 used. Without a field F0 holds the phone's literal numbers (so nothing moves by even a rounding step). */
const F0={on:false,lo:0,hi:40,mid:20,clLo:.5,clHi:39.5,obLo:.8,obHi:39.2,taLo:.3,taHi:39.7,amLo:.3,amHi:39.7};
let _fKey=null,_fVal=F0;
function fieldOf(o,pad){const f=o&&o.field;if(!f||!(f.h>0)||!isFinite(f.h))return F0;const y0=isFinite(f.y0)?+f.y0:0,oob=(f.oob>0&&isFinite(f.oob))?+f.oob+(pad>0?+pad:0):0;if(f.h===40&&y0===0&&!oob)return F0;   /* the phone's own field = no field at all: nothing moves, not even the aimed-throw clamp */
 if(_fKey&&_fKey.h===f.h&&_fKey.y0===y0&&_fKey.oob===oob)return _fVal;const lo=y0,hi=y0+f.h;_fKey={h:f.h,y0,oob};
 _fVal={on:true,lo,hi,mid:(lo+hi)/2,clLo:lo+oob+.5,clHi:hi-oob-.5,obLo:lo+oob+.8,obHi:hi-oob-.8,taLo:lo+.3,taHi:hi-.3,amLo:lo+oob+.3,amHi:hi-oob-.3};return _fVal}

function makeBrain(opts){
 opts=opts||{};
 const skill=String(opts.skill||'default').toLowerCase();
 if(!PRESETS[skill])throw new Error('unknown skill '+skill);
 const PR=PRESETS[skill],OV=opts.params||{};
 const has=n=>OV[n]!=null&&OV[n]!=='';
 const K=(n,d)=>has(n)?+OV[n]:(n in PR?+PR[n]:d),KS=(n,d)=>has(n)?String(OV[n]):(n in PR?String(PR[n]):d);
 const C={};for(const n in DEFAULTS)C[n]=K(n,DEFAULTS[n]);
 const RUNSMODE=(r=>r==='off'?'':r)(KS('RUNS','')),RUNPLAYP=KS('RUNPLAY',''),PATP=KS('PAT','coin'),GO4P=KS('GO4','none');
 let RTLO=.1,RTHI=.25;{const s=KS('RT','');if(s){const a=s.split(',').map(Number);RTLO=a[0];RTHI=a.length>1?a[1]:a[0]}}
 const CALLW=JSON.parse(JSON.stringify(CALLW0));
 if(C.DEEPCALL){CALLW.base={quick:-1,med:.5,deep:2.5};CALLW.short={quick:1,med:0,deep:-.5};CALLW.hi2={deep:0,med:.5}}
 const FORCEPLAY=opts.forceCall||null;   /* a concept name every pass snap (the harness's CALL switch); 'random' = no call, the game picks */
 let FORCE=FORCEPLAY==='random'?'random':FORCEPLAY;
 if(!FORCE&&C.RANDCALL)FORCE='random';
 let rng=typeof opts.rng==='function'?opts.rng:_mb((opts.seed|0));
 const rnd=(a,b)=>a+rng()*(b-a),gauss=()=>{let u=0,v=0;while(!u)u=rng();while(!v)v=rng();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)};
 /* ---------- memory across plays ---------- */
 const mem={callcnt:{run:0,pass:0},lastJuke:-9};
 const T1={n:0,tsum:0,OPEN:0,PRESS:0,MAXWAIT:0,away:0,lost:0};
 const CNT={go4:0,two:0,pat:0,carries:0,jukes:0};
 const CALLS={};
 let P=null;          /* state of the current play */
 const snap=()=>({T1:Object.assign({},T1),CNT:Object.assign({},CNT),calls:Object.assign({},CALLS),callcnt:Object.assign({},mem.callcnt)});
 let G0={T1:{},CNT:{},calls:{},callcnt:{}};   /* totals at the start of this game (zero until newGame()) */
 let FEAT=null,PBREF=null;
 /* ---------- playbook features (obs.playbook: [{name, routes:[{t,d,end:{x,y}}]}], blockers already left out) ---------- */
 function buildFeat(pb){
  PBREF=pb;
  FEAT=pb.filter(q=>q.name!=='HAIL MARY').map(q=>{const rs=q.routes;const n=rs.length||1;const ends=rs.map(s=>s.end||{x:(s.d||0),y:s.y||20});
   return{q,n,rs,ends,quick:rs.filter(s=>(s.d||0)<=9).length/n,med:rs.filter(s=>(s.d||0)>=10&&(s.d||0)<=15).length/n,deep:rs.filter(s=>(s.d||0)>=16).length/n,side:rs.filter(s=>SIDE.has(s.t)&&(s.d||0)>=6).length/5}})}
 const glFeat=(f,gd)=>{const e=f.rs.map(s=>(s.d||0));let c=0;e.forEach(d=>{if(d>=gd-2&&d<=gd+8)c++});
  let pr=0;for(let i=0;i<f.rs.length;i++)for(let j=i+1;j<f.rs.length;j++){const a=e[i],b=e[j];if(a>=gd-2&&b>=gd-2&&a<=gd+8&&b<=gd+8&&Math.abs(f.ends[i].y-f.ends[j].y)<=5)pr++}
  return c+.25*pr};
 /* ---------- helpers on obs ---------- */
 const dist1=o=>Math.max(.5,Math.min(o.fd,100)-o.los);
 function preRead(o){const los=o.los;let deep=0,man=0;
  for(const d of o.defenders)if(d.x-los>=C.DEEPD)deep++;
  const eligible=o.receivers.filter(r=>r.route!=='block');
  for(const r of eligible){for(const d of o.defenders){if(d.k==='DL')continue;if(Math.abs(d.y-r.y)<=2.2&&d.x-los>=0&&d.x-los<=C.MLDIST){man++;break}}}
  return{deep,man,manLook:man>=C.MLN}}
 /* ---------- before the snap ---------- */
 function pickConcept(o,pre){
  const d1=dist1(o),gd=100-o.los;
  const half1End=o.clock>o.qLen*2&&o.clock<=o.qLen*2+o.qLen*C.TWOFR,gameEnd=o.clock<=o.qLen*C.TWOFR;
  const sit=['base'];if(d1<=C.SHORTYD)sit.push('short');if(d1>=C.LONGYD)sit.push('long');if(gd<=C.RZ)sit.push('rz');
  if((half1End||(gameEnd&&o.score.me<=o.score.op))&&!o.pat)sit.push('twomin');
  if(pre.deep>=2)sit.push('hi2');else sit.push('hi1');if(pre.manLook)sit.push('manlook');
  const sc=FEAT.map(f=>{let s=0;for(const k of sit){const w=CALLW[k];for(const n in w){s+=w[n]*(n==='gl'?glFeat(f,gd):f[n])}}return{f,s:s+rng()*.01}}).sort((a,b)=>b.s-a.s);
  const top=sc.slice(0,Math.max(1,C.PICKTOP)),pk=top[Math.floor(rng()*top.length)];
  return pk.f.q.name}
 function runOrPass(o,run){
  if(C.NORP)return rng()<run?'run':'pass';
  const d1=dist1(o),tot=mem.callcnt.run+mem.callcnt.pass,share=tot?mem.callcnt.run/tot:run;
  let p=Math.min(.9,Math.max(.05,run+C.SHARE_K*(run-share)));
  if(o.down===3&&d1>=C.LONG3)p=0;else if(o.down===3&&d1<=C.SHORT3)p=Math.min(.9,p*C.RUN3SHORT);else if(d1<=C.SHORTYD)p=Math.min(.9,p*C.RUNSHORT);
  return rng()<p?'run':'pass'}
 /* 4th down: none = kick or punt; short = go for it on 4th and 2 or less from the 45 on, and when trailing in the last half quarter from the 40 on */
 function goFor(o){if(GO4P!=='short')return false;const togo=dist1(o);
  if((togo<=2&&o.los>=45&&o.los<100)||(o.clock<=o.qLen*.5&&o.score.me<o.score.op&&o.los>=40)){CNT.go4++;return true}return false}
 /* extra point: coin = 50/50; kick = always kick; chart = a late-game chart (mine, not official): in the 4th quarter go for two when the lead after the touchdown is -2, -5 or +5, else kick */
 function patTwo(o){if(PATP==='kick'){CNT.pat++;return false}let t;if(PATP==='chart'){const d=o.score.me-o.score.op;t=o.clock<=o.qLen&&(d===-2||d===-5||d===5)}else t=rng()<.5;if(t)CNT.two++;CNT.pat++;return t}
 function pickRun(o){for(const r of o.runs)if(r&&r.id===RUNPLAYP)return r.id;return null}
 function offense(o){
  P=null;
  if(o.mode==='patchoice'){ /* the game is asking: extra point or two */
   return{type:patTwo(o)?'two':'xp'}}
  if(o.down===4&&!goFor(o)){return{type:o.los>=55?'fg':'punt'}}
  if(!FEAT||PBREF!==o.playbook)buildFeat(o.playbook);
  const pre=preRead(o);
  const type=runOrPass(o,C.RUNSHARE);mem.callcnt[type]++;
  if(type==='run')CNT.carries++;
  let play=null;
  if(type==='pass'){if(FORCE&&FORCE!=='random')play=FORCE;else if(!FORCE)play=pickConcept(o,pre);if(play)CALLS[play]=(CALLS[play]||0)+1}
  P={pre,next:0,pending:null,read:null,cover:null,rushSet:new Set(),blitz:false,man:false,zone:false,rot:false,rt:null,type};
  if(type==='run'&&RUNPLAYP&&Array.isArray(o.runs)){const rp=pickRun(o);if(rp)return{type,play,go4:o.down===4,runPlay:rp}}   /* 1.3: only when the adapter lists its run plays (obs.runs) and the param RUNPLAY names one */
  return{type,play,go4:o.down===4}}
 /* ---------- after the snap: predicting a receiver, scoring him ---------- */
 const airSpd=(o,x)=>{const fl=o.bullet?0:clampv((x-o.los-10)/15,0,1);return o.ballSpeed*(1-.18*fl)};
 function predictRec(r,t,F){
  F=F||F0;let x=r.x,y=r.y,i=0,left=r.spd*t;const path=r.path;
  for(let g=0;g<20&&left>0;g++){
   const pt=path[i];
   if(!pt){if(r.cont){const a=r.lastLeg[1],b=r.lastLeg[0];const ux=a.x-b.x,uy=a.y-b.y,L=Math.hypot(ux,uy)||1;x+=ux/L*left;y+=uy/L*left}break}
   const d=Math.hypot(pt.x-x,pt.y-y);
   if(d<=left){x=pt.x;y=pt.y;left-=d;i++}else{x+=(pt.x-x)/d*left;y+=(pt.y-y)/d*left;left=0}}
  return{x,y:clampv(y,F.clLo,F.clHi)}}   /* a route that leaves the field is held at the sideline band (phone: 0.5..39.5) */
 const maxThrow=o=>(28+3*o.qb.arm)*(o.bullet?.7:1);
 function lead(o,r,extra){const q=o.qb,F=fieldOf(o,C.OOBPAD);let p={x:r.x,y:r.y},tf=dist(q,r)/airSpd(o,r.x);
  for(let i=0;i<4;i++){p=predictRec(r,extra+tf,F);tf=Math.max(.3,dist(q,p)/airSpd(o,p.x))}
  return{p,tf}}
 function scoreRec(o,r,ctx){
  const F=fieldOf(o,C.OOBPAD),q=o.qb,{p,tf}=lead(o,r,ctx.rtMean),arr=ctx.rtMean+tf,h=Math.min(arr,C.PREDH);let sep=12;
  for(const d of o.defenders){const dx=d.x+d.vx*h,dy=d.y+d.vy*h;const s=Math.hypot(dx-p.x,dy-p.y);if(s<sep)sep=s}
  const over=Math.max(0,dist(q,p)-maxThrow(o));
  let s=sep-C.ARMPEN*over+ctx.yardw*(p.x-o.los)-((p.y<=F.obLo||p.y>=F.obHi)?C.OBPEN:0);
  if(C.EDGEPEN&&F.on){const ed=Math.min(p.y-F.lo,F.hi-p.y);if(ed<C.EDGEW)s-=C.EDGEPEN*(C.EDGEW-Math.max(0,ed))}   /* 1.3: sideline habit, default 0 = off */
  if(ctx.blitz)s+=C.B_NEAR*Math.max(0,12-(p.x-o.los))-C.B_SHORT*Math.max(0,p.x-o.los-6);
  return{r,s,sep,p}}
 function throwAway(o){const F=fieldOf(o,C.OOBPAD);let best=null,bd=-1;for(const y of[F.taLo,F.taHi]){const x=o.los+C.TAX;let m=99;for(const d of o.defenders)m=Math.min(m,Math.hypot(d.x-x,d.y-y));if(m>bd){bd=m;best=({x,y})}}
  return{throw:{x:best.x,y:best.y,bullet:false}}}
 /* reading the defense from how it MOVES (the observation the offense really has) */
 function readRush(o){const t=o.t,q=o.qb;let rush=0;const set=new Set();
  o.defenders.forEach((d,i)=>{const p0=o.preSnap.defenders[i],disp=Math.hypot(d.x-p0.x,d.y-p0.y),cl=dist(p0,q)-dist(d,q);
   if(disp<C.RUSHK*t&&cl>=C.RUSHCL*disp){rush++;set.add(i)}});
  return{rush,set}}
 function readCover(o){let drop=0,rot=0,cov=0;
  o.defenders.forEach((d,i)=>{if(P.rushSet.has(i))return;cov++;const p0=o.preSnap.defenders[i],dx=d.x-p0.x;
   if(p0.x-o.los>=C.DEEPD&&dx<=-C.ROTMV)rot++;
   if(dx>=C.ZDROP)drop++});
  return{mir:cov-drop,drop,rot,cov,man:drop<=C.MANDROP}}
 function fire(o){
  const why=P.pending.why;let r=o.receivers.find(x=>x.id===P.pending.rid),away=false;   /* the receiver as he is NOW (the game's object moves between the decision and the release) */
  if(why!=='OPEN'){
   const ctx={rtMean:0,blitz:!!P.blitz,yardw:(P.man?C.M_YARDW:P.zone?C.Z_YARDW:C.YARDW)+(P.rot?C.ROTYW:0)};let best=null;
   for(const x of o.receivers){if(x.route==='block')continue;const sr=scoreRec(o,x,ctx);if(!best||sr.s>best.s)best=sr}
   if(!best||best.sep<C.DEAD)away=true;else r=best.r}
  const t=o.t;T1.n++;T1.tsum+=t;P.why=why;P.tt=t;
  if(away){P.away=1;T1.away++;T1[why]++;return throwAway(o)}
  T1[why]++;
  const {p}=lead(o,r,0);
  const tx=p.x+gauss()*C.AIMERR;let ty=p.y+gauss()*C.AIMERR;
  const F=fieldOf(o,C.OOBPAD);if(F.on)ty=clampv(ty,F.amLo,F.amHi);   /* only when the adapter sent a field: an aimed throw never leaves it (the phone path is untouched) */
  return{throw:{x:tx,y:ty,bullet:false}}}
 function passTick(o){
  const t=o.t;
  if(!P.rt)P.rt=rnd(RTLO,RTHI);
  const STEP2=true;
  if(STEP2&&!P.read&&t>=C.TREAD){const r=readRush(o);P.read=r;P.rushSet=r.set;P.blitz=r.rush>=C.BLITZN&&!C.NOADJ;P.readInfo={rush:r.rush}}
  if(STEP2&&P.read&&!P.cover&&t>=C.TMAN){const c=readCover(o);P.cover=c;P.man=c.man&&!C.NOADJ;P.zone=!c.man&&!C.NOADJ;P.rot=c.rot>0&&!C.NOADJ;P.readInfo=Object.assign(P.readInfo||{},{man:c.man,mir:c.mir,rot:c.rot,cov:c.cov})}
  if(P.pending){if(t>=P.pending.at)return fire(o);return null}
  if(t<P.next)return null;P.next=t+C.TICK;
  const blitz=!!P.blitz,minwait=blitz?C.B_MINWAIT:(STEP2&&C.READWAIT&&!C.NOADJ?Math.max(C.MINWAIT,C.TMAN):C.MINWAIT),open=blitz?C.B_OPEN:C.OPEN,press=C.PRESS*(blitz?C.B_PRESS:1);
  if(t<minwait)return null;
  const ctx={rtMean:(RTLO+RTHI)/2,blitz,yardw:(P.man?C.M_YARDW:P.zone?C.Z_YARDW:C.YARDW)+(P.rot?C.ROTYW:0)};
  let best=null;for(const r of o.receivers){if(r.route==='block')continue;const sr=scoreRec(o,r,ctx);if(!best||sr.s>best.s)best=sr}
  if(!best)return null;
  const q=o.qb;let dq=99;for(const d of o.defenders){const s=dist(d,q);if(s<dq)dq=s}
  let why=null;if(best.s>=open)why='OPEN';else if(dq<=press)why='PRESS';else if(t>=C.MAXWAIT)why='MAXWAIT';
  if(why)P.pending={at:t+P.rt,why,rid:best.r.id};
  return null}
 /* ---------- steering the ball carrier (skill strong: RUNS=steer) ---------- */
 /* OPTIONAL obs.run = {hole:{x,y}} (the play's designed hole, same axes as the rest). Follow it while it is ahead of the carrier and the nearest defender is not in the way;
    otherwise return null and the caller falls back to today's rule. Never asks for the lab's "brake" (the action has one steer number, -1..1 across the field). */
 function holeSteer(o,F){
  const r=o.runner,h=o.run&&o.run.hole;if(!r||!h||!isFinite(h.x)||!isFinite(h.y))return null;
  if(!(h.x-r.x>C.HOLE_AHEAD))return null;
  const dy=h.y-r.y,sg=Math.sign(dy);let nd=null,nn=99;
  for(const d of o.defenders){const dx=d.x-r.x;if(dx<-1)continue;const dd=Math.hypot(dx,d.y-r.y);if(dd<nn){nn=dd;nd=d}}
  if(nd&&nn<=C.HOLE_NEAR&&sg!==0&&Math.sign(nd.y-r.y)===sg&&Math.abs(nd.y-r.y)<=Math.abs(dy)+.5&&Math.abs(nd.y-r.y)<C.HOLE_LAT)return null;   /* he stands between me and the hole */
  let sv=clampv(dy/C.HOLE_K,-1,1);
  const E=C.ST_EDGE;if(r.y<F.lo+E)sv=Math.max(sv,(F.lo+E-r.y)/E);if(r.y>F.hi-E)sv=Math.min(sv,-(r.y-(F.hi-E))/E);
  return{steer:clampv(sv*C.ST_GAIN*C.HOLE_GAIN,-C.STEERCAP,C.STEERCAP)}}
 function steerTick(o){
  const r=o.runner;if(!r)return null;
  if(RUNSMODE==='steerrun'&&o.type!=='run')return null;
  const F=fieldOf(o,C.OOBPAD);
  const th=[];
  for(const d of o.defenders){const dx=d.x-r.x,dy=d.y-r.y;if(dx<-2)continue;const dd=Math.hypot(dx,dy);if(dd>C.ST_RANGE)continue;th.push({d,dd})}
  th.sort((a,b)=>a.dd-b.dd);
  let sv=0;
  if(th.length){
   const n=th[0],t=Math.min(C.ST_LOOK,n.dd/Math.max(6,r.spd||9));
   const lat=x=>(x.d.y+x.d.vy*t)-(r.y+r.vy*t);
   const py=lat(n),s=Math.abs(py)<.4?(r.y<F.mid?1:-1):Math.sign(py);
   const same=th.length>1&&Math.sign(lat(th[1]))===s;
   const closeness=clampv(1.3-n.dd/C.ST_CLOSE,.25,1);
   if(!same)sv=-s*closeness;else if(Math.abs(py)<2.5)sv=-s*closeness*.6;else sv=0}
  const E=C.ST_EDGE;if(r.y<F.lo+E)sv=Math.max(sv,(F.lo+E-r.y)/E);if(r.y>F.hi-E)sv=Math.min(sv,-(r.y-(F.hi-E))/E);
  const act={steer:clampv(sv*C.ST_GAIN,-C.STEERCAP,C.STEERCAP)};
  const t=o.t;
  if(!(r.jcd>0)&&t-mem.lastJuke>=C.ST_JCD){
   for(const d of o.defenders){const dd=dist(d,r);if(dd<C.ST_JUKE&&((d.x-r.x)*(d.vx-r.vx)+(d.y-r.y)*(d.vy-r.vy))<0){if(C.ST_SPACE&&o.defenders.some(q=>q!==d&&dist(q,r)<C.ST_SPACE))break;/* v0.87 (PC SIM, ST_SPACE): a move needs space: no move with a second man within ST_SPACE yd (in traffic he just runs) */act.juke=true;mem.lastJuke=t;CNT.jukes++;break}}}
  return act}
 /* ---------- kicks: aim for the wind, power for the distance (obs.kick = {dist, maxR, wind}) ---------- */
 function kickTick(o){const a=o.kick;const pw=Math.min(1,a.dist/a.maxR*1.04);const ao=-a.wind*a.dist*.014;return{kick:{aim:-ao*10,power:140*pw}}}
 function tick(o){
  if(o.phase==='kickaim')return kickTick(o);
  if(!P)return null;
  if(o.phase==='back'&&o.type==='pass')return passTick(o);
  if(o.phase==='run'){
   if(o.run){const a=holeSteer(o,fieldOf(o,C.OOBPAD));if(a)return a}   /* obs.run only: any skill follows the hole while it is clear */
   if(RUNSMODE)return steerTick(o)}
  return null}
 return{
  skill,params:C,offense,tick,version:BRAIN_VERSION,
  T1,CNT,CALLS,callcnt:mem.callcnt,cur(){return P},setForce(f){FORCE=f||null;if(!FORCE&&C.RANDCALL)FORCE='random'},   /* live counters (the harness reads them), the current play's state, a switch for the matrix harness */
  defense(obs){return null},   /* BOTS chat B writes the defensive brain (def-*.js); nothing here */
  reseed(n){rng=_mb(n|0)},
  setRng(f){rng=f},
  newGame(){P=null;G0=snap()},   /* also restarts gameStats() */
  gameStats(){const n=snap(),d=(a,b)=>{const r={};for(const k in a)r[k]=typeof a[k]==='number'?a[k]-(b&&b[k]||0):a[k];return r};
   const T=d(n.T1,G0.T1),calls=d(n.calls,G0.calls),cc=d(n.callcnt,G0.callcnt);
   return{throws:T.n,releaseSum:T.tsum,releaseMean:T.n?T.tsum/T.n:0,why:{OPEN:T.OPEN,PRESS:T.PRESS,MAXWAIT:T.MAXWAIT,away:T.away},lost:T.lost,
    runCalls:cc.run,passCalls:cc.pass,concepts:calls,carries:d(n.CNT,G0.CNT).carries,jukes:d(n.CNT,G0.CNT).jukes,goForIt:d(n.CNT,G0.CNT).go4,two:d(n.CNT,G0.CNT).two,pat:d(n.CNT,G0.CNT).pat}},   /* this game only (since newGame(); a brain that never had newGame() counts from creation) */
  stats(){return{T1:Object.assign({},T1),CNT:Object.assign({},CNT),calls:Object.assign({},CALLS),callcnt:Object.assign({},mem.callcnt)}},
  lastRead(){return P&&P.readInfo?Object.assign({},P.readInfo):null},   /* what the brain thought it saw (for a log; compare with the adapter's truth) */
  runsMode:RUNSMODE,runShare:C.RUNSHARE
 }}
if(typeof module!=='undefined'&&module.exports)module.exports={makeBrain,PRESETS,_mb,BRAIN_VERSION};
