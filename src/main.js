const $=s=>document.querySelector(s), reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp=(v,a,b)=>Math.min(Math.max(v,a),b);
$('#yr').textContent=new Date().getFullYear();
/* WebGL available? otherwise show the static jar + plain process list */
(()=>{let ok=false;try{const c=document.createElement('canvas');ok=!!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){}if(!ok){document.documentElement.classList.add('nogl');window.__heroReady=true}})();

/* ---------- liquid wipe (intro + section transitions) ---------- */
const WP=$('#wipe'),wx=WP.getContext('2d');
let lvl=-.15,logoA=1,showLogo=false,raf=0,T0=performance.now();
function wsize(){const d=Math.min(devicePixelRatio||1,2);WP.width=innerWidth*d;WP.height=innerHeight*d;wx.setTransform(d,0,0,d,0,0)}
wsize();addEventListener('resize',wsize);
function wdraw(){
  const W=innerWidth,H=innerHeight,t=(performance.now()-T0)/1000;
  wx.clearRect(0,0,W,H);
  if(lvl>=1.14){WP.classList.remove('on');return}
  const y=lvl*H,amp=34*Math.sin(clamp((lvl+.15)/1.3,0,1)*Math.PI)+6;
  const edge=x=>y+Math.sin(x*.005+t*3)*amp+Math.sin(x*.012-t*2.1)*amp*.5;
  wx.beginPath();wx.moveTo(0,H+4);wx.lineTo(0,edge(0));
  for(let x=0;x<=W+14;x+=14)wx.lineTo(x,edge(x));
  wx.lineTo(W,H+4);wx.closePath();
  const g=wx.createLinearGradient(0,Math.max(y-amp,0),0,H);g.addColorStop(0,'#0a4a8f');g.addColorStop(.25,'#06274f');g.addColorStop(1,'#031225');
  wx.fillStyle=g;wx.fill();
  wx.beginPath();for(let x=0;x<=W+14;x+=14)x?wx.lineTo(x,edge(x)):wx.moveTo(x,edge(x));
  wx.strokeStyle='rgba(120,230,255,.75)';wx.lineWidth=2;wx.stroke();
  if(showLogo){
    wx.save();wx.globalAlpha=logoA;wx.translate(W/2,H/2);
    wx.fillStyle='#fff';wx.textAlign='center';wx.font='600 22px Manrope, sans-serif';try{wx.letterSpacing='12px'}catch(e){}
    wx.fillText('WASSER',6,52);
    wx.scale(1.5,1.5);const gr=wx.createLinearGradient(0,-26,0,4);gr.addColorStop(0,'#7fe8ff');gr.addColorStop(1,'#1b86d6');wx.fillStyle=gr;wx.translate(-16,-26);wx.fill(new Path2D('M16 1C16 1 3 16 3 26a13 13 0 0 0 26 0C29 16 16 1 16 1z'));
    wx.restore();
  }
}
function wloop(){wdraw();raf=requestAnimationFrame(wloop)}
function tween(to,ms,ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2){
  return new Promise(res=>{const from=lvl,s=performance.now();WP.classList.add('on');
    (function k(){const p=clamp((performance.now()-s)/ms,0,1);lvl=from+(to-from)*ease(p);if(p<1)requestAnimationFrame(k);else res()})()})
}
async function intro(){
  document.documentElement.style.overflow='hidden';
  if(reduce){lvl=1.2;WP.classList.remove('on');document.body.classList.add('go');document.documentElement.style.overflow='';return}
  showLogo=true;WP.classList.add('on');wloop();
  const t0=performance.now();
  await new Promise(r=>{(function k(){if((window.__heroReady&&performance.now()-t0>1300)||performance.now()-t0>3600)r();else requestAnimationFrame(k)})()});
  document.body.classList.add('go');
  const fade=performance.now();(function k(){const p=clamp((performance.now()-fade)/500,0,1);logoA=1-p;if(p<1)requestAnimationFrame(k);else showLogo=false})();
  await tween(1.18,1700);
  cancelAnimationFrame(raf);wx.clearRect(0,0,innerWidth,innerHeight);
  document.documentElement.style.overflow='';
}
let busy=false;
async function goTo(sel){
  const el=document.querySelector(sel);if(!el)return;
  const y=sel==='#top'?0:el.getBoundingClientRect().top+scrollY-(sel==='#process'||sel==='#product'?0:0);
  if(reduce){scrollTo(0,y);return}
  if(busy)return;busy=true;showLogo=false;lvl=1.18;wloop();
  await tween(-.15,650,t=>1-Math.pow(1-t,3));
  scrollTo({top:y,behavior:'instant'});
  await new Promise(r=>setTimeout(r,120));
  await tween(1.18,950);
  cancelAnimationFrame(raf);wx.clearRect(0,0,innerWidth,innerHeight);busy=false;
}
document.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener('click',e=>{const h=a.getAttribute('href');if(h.length>1||h==='#top'){e.preventDefault();goTo(h)}}));
intro();

/* ---------- nav state ---------- */
const nav=$('#nav');const ns=()=>nav.classList.toggle('s',scrollY>40);addEventListener('scroll',ns,{passive:true});ns();

/* ---------- reveal ---------- */
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.15});
document.querySelectorAll('.rv').forEach(el=>io.observe(el));

/* ---------- liquid drop cursor ---------- */
if(matchMedia('(pointer:fine)').matches&&!reduce){
  document.documentElement.classList.add('hascur');
  const cur=$('#cur'),ring=$('#ring');let x=innerWidth/2,y=innerHeight/2,rx=x,ry=y,cx=x,cy=y,vx=0,vy=0;
  addEventListener('pointermove',e=>{x=e.clientX;y=e.clientY});
  (function k(){
    cx+=(x-cx)*.4;cy+=(y-cy)*.4;rx+=(x-rx)*.14;ry+=(y-ry)*.14;
    const dx=x-cx,dy=y-cy,sp=Math.min(Math.hypot(dx,dy),22),ang=Math.atan2(dy,dx);
    cur.style.transform=`translate(${cx}px,${cy}px) rotate(${ang}rad) scale(${1+sp*.03},${1-sp*.008})`;
    ring.style.transform=`translate(${rx}px,${ry}px)`;requestAnimationFrame(k)})();
  document.querySelectorAll('a,button,input,select,textarea,.rail i').forEach(el=>{
    el.addEventListener('pointerenter',()=>ring.classList.add('big'));el.addEventListener('pointerleave',()=>ring.classList.remove('big'))});
}

/* ---------- delivery route (scroll-drawn) ---------- */
(()=>{
  const path=$('#routeP'),truck=$('#truck'),card=$('.mapcard');if(!path)return;
  const L=path.getTotalLength();path.style.strokeDasharray=L;path.style.strokeDashoffset=L;
  function upd(){
    const r=card.getBoundingClientRect(),p=clamp((innerHeight*.9-r.top)/(innerHeight*.9+r.height*.1),0,1);
    const e=p*p*(3-2*p);path.style.strokeDashoffset=L*(1-e);
    const pt=path.getPointAtLength(L*e),pt2=path.getPointAtLength(Math.min(L*e+2,L));
    const a=Math.atan2(pt2.y-pt.y,pt2.x-pt.x)*180/Math.PI;
    truck.setAttribute('transform',`translate(${pt.x} ${pt.y}) rotate(${a>90||a<-90?a+180:a})`);
    const flip=(a>90||a<-90);truck.firstElementChild.setAttribute('transform',flip?'translate(17 -11) scale(-1 1)':'translate(-17 -11)');
  }
  addEventListener('scroll',upd,{passive:true});addEventListener('resize',upd);upd();
})();

/* ---------- quantity sync ---------- */
const q=$('#qty'),fq=$('#fq');
function setQ(v){v=Math.max(1,Math.floor(+v||1));q.value=fq.value=v;$('#lt').textContent=(v*20).toLocaleString();
  document.querySelectorAll('#presets button').forEach(b=>b.classList.toggle('on',+b.textContent===v))}
$('#minus').onclick=()=>setQ(+q.value-5);$('#plus').onclick=()=>setQ(+q.value+5);
q.oninput=()=>setQ(q.value);fq.oninput=()=>setQ(fq.value);
document.querySelectorAll('#presets button').forEach(b=>b.onclick=()=>setQ(b.textContent));
setQ(25);
/* product stage: reveal callouts once the jar is assembled */
addEventListener('scroll',()=>{const r=$('#story').getBoundingClientRect();$('#stage').classList.toggle('done',innerHeight*.62-r.top>r.height*.92*.985)},{passive:true});

/* ---------- order form (stored locally; connect to backend / admin dashboard later) ---------- */
const d=new Date();d.setDate(d.getDate()+1);$('#date').min=d.toISOString().slice(0,10);
$('#orderForm').addEventListener('submit',e=>{
  e.preventDefault();const f=e.target;
  if(!f.checkValidity()){f.reportValidity();return}
  const ref='WS-'+Date.now().toString(36).toUpperCase().slice(-6);
  const order={ref,name:$('#name').value,mobile:$('#mobile').value,type:$('#type').value,jars:+fq.value,address:$('#addr').value,date:$('#date').value,note:$('#note').value,at:new Date().toISOString()};
  const all=JSON.parse(localStorage.getItem('wasser_orders')||'[]');all.push(order);localStorage.setItem('wasser_orders',JSON.stringify(all));
  $('#dName').textContent=order.name;$('#dRef').textContent='REF '+ref;$('#done').classList.add('show');
});
$('#again').onclick=()=>{$('#done').classList.remove('show');$('#orderForm').reset();setQ(25)};
