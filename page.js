'use strict';
const $ = (sel, node = document) => node.querySelector(sel);
const all = sel => [...document.querySelectorAll(sel)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const phone = Math.min(screen.width, screen.height) < 600 || !!navigator.connection?.saveData;
const apple = /^Apple/.test(navigator.vendor || '');
const stage = $('#film'), room = $('#opening'), cover = $('.cover'), transport = $('.transport');
const trouble = $('.trouble'), primary = $('.full-choice'), brief = $('.five-choice');
const full = { video: $('#whole'), name: 'Full film', hash: '#full-film', marks: $('#full-marks'), end: 1015.625, hit: 998.025 };
const five = { video: $('#cut'), name: 'Five-minute cut', hash: '#five', marks: $('#five-marks'), end: 296.791667, hit: 279.191667 };
const spots = all('a[data-at]').map(a => ({a, hash:a.hash, t:Number(a.dataset.at), film:a.hash.startsWith('#t=') ? five : full}));
let current = full, queued = null, generation = 0;
// Online the page stands behind a password. open.js leaves the opened files here, under the names they have on this page.
const opened = window.opened || null, file = name => opened?.[name] || name;
function choose(film) {
  current = film;
  for(const other of [full, five]) {
    if(other !== film) other.video.pause();
    other.marks.hidden = other !== film;
  }
  stage.classList.toggle('short-first', film === five);
  const bar = $('.go');
  if(bar.firstElementChild !== (film===full ? primary : brief)) bar.prepend(film===full ? primary : brief);
}
// The original simulation clock is stored in five-minute time. After arrival
// the two endings are identical, including the timing of the final swell.
function rockTime(film,t) {
  return t < film.hit ? t / film.hit * five.hit : five.hit + t - film.hit;
}
function resolve(hash) {
  if(hash===five.hash || hash===full.hash) return {film:hash===five.hash?five:full,t:0};
  const spot=spots.find(s=>s.hash===hash);
  if(spot)return spot;
  const m=/^#(t|film)=(\d+(?:\.\d+)?)$/.exec(hash);
  if(m){const film=m[1]==='t'?five:full;return {film,t:Math.min(film.end-1,Number(m[2]))}}
  return null;
}
function mark(film,time=film.video.currentTime) {
  const links = all('#'+film.marks.id+' a');
  const now = links.filter(a=> +a.dataset.at<=time+.05).at(-1);
  for (const link of links) if (link===now)link.setAttribute('aria-current','true');else link.removeAttribute('aria-current');
}
function showCover(film, spot = null, ended = false) {
  ++generation;
  for(const f of [five,full]){f.video.pause();f.video.hidden=true}
  choose(film);
  room.classList.remove('watching');
  stage.classList.remove('on');
  stage.classList.toggle('moment',!!spot);
  cover.hidden=false;transport.hidden=true;trouble.hidden=true;
  const small=$('source',cover), image=$('img',cover);
  const picture=spot?.a?.dataset.picture;
  small.srcset=picture||'pictures/poster-small.webp';image.src=picture||'pictures/poster.webp';
  $('.go',cover).hidden=!!spot;$('.direct').hidden=!spot;
  $('span',primary).textContent=ended&&full.video.ended?'Replay full film':'Watch the full film';
  $('span',brief).textContent=ended&&five.video.ended?'Replay this cut':'Five-minute cut';
  $('.term').textContent=ended && five.video.ended && !full.video.ended ? 'That was the short version. Here’s the whole story.' : 'How fluid physics led me to AI agents';
  mark(film, spot?.t || 0);
  queued=spot;
  if(spot) $('.direct .play span').textContent=film.name+' from '+clock(spot.t);
  rock.go(rockTime(film,spot?.t||0));
  if(ended){$('.go .play').focus({preventScroll:true});stage.scrollIntoView({block:'center'})}
}
function fail(film) {
  film.failed=true;
  if(current===film&&!film.video.hidden){
    trouble.hidden=false;
    $('button',trouble).textContent=film.resume>0?'Try again at '+clock(film.resume):'Try again';
  }
}
function prepare(film,t) {
  const v=film.video;
  if(film.ready&&!film.failed)return;
  if(film.hls){film.hls.destroy();film.hls=null}
  film.ready=true;film.failed=false;
  v.preload='auto';
  if(film===five&&!opened) {
    v.src='video/breakthrough-'+(phone?'720':'1080')+'.mp4';v.load();return;
  }
  const list=file(film===five?'video/five/film.m3u8':'video/full/film.m3u8');
  // On iOS use native HLS. On desktop Safari use the same seek path as Chrome.
  // Encrypted pieces go through hls.js on iOS too, wherever it can run (iOS 17.1 and later).
  if((apple&&navigator.maxTouchPoints>1&&!opened)||!window.Hls?.isSupported()) {
    if(!v.canPlayType('application/vnd.apple.mpegurl')){fail(film);return}
    v.src=list;v.load();return;
  }
  // WebKit can report 'playing' on a single still when its first
  // buffered media begins at the requested scene. Let it decode the
  // preceding fragment first. land() still starts the viewer at the scene.
  const startPosition=apple?Math.max(0,t-1):t;
  const h=film.hls=new Hls({capLevelToPlayerSize:phone,maxBufferLength:40,abrEwmaDefaultEstimate:4e6,startPosition,...(film===five&&!phone?{startLevel:1}:{})});
  let recovered=false;
  h.on(Hls.Events.ERROR,(_,err)=>{
    if(!err.fatal||film.hls!==h)return;
    if(err.type===Hls.ErrorTypes.MEDIA_ERROR&&!recovered){recovered=true;h.recoverMediaError()}
    else {fail(film);h.destroy();film.hls=null}
  });
  h.loadSource(list);h.attachMedia(v);
}
// With Media Source, WebKit sometimes fires "playing" while the clock
// is still parked on the first frame of an already buffered chapter.
// Check the clock once after a landing, never while a user is paused,
// the connection is buffering, or a later selection has taken over.
function checkStart(film) {
  if(!apple||current!==film||!film.hls||!film.landed)return;
  const v=film.video,token=generation,position=v.currentTime;
  clearTimeout(film.check);
  film.check=setTimeout(()=>{
    if(generation!==token||current!==film||v.hidden||film.failed||v.paused||v.ended||
       v.error||v.seeking||v.playbackRate<=0||v.readyState<3||Math.abs(v.currentTime-position)>.005)return;
    const ranges=v.buffered;
    for(let i=0;i<ranges.length;i++){
      if(ranges.start(i)>position||ranges.end(i)<position+.25)continue;
      if(film.retries>=2){v.pause();fail(film);return}
      // Ask for a new decoded sample two pictures farther into this
      // buffered range. That seek leaves the soundtrack synchronized.
      ++film.retries;
      v.currentTime=position+2/24;
      break;
    }
  },525);
}
function play(film,t=0) {
  const token=++generation;
  choose(film);queued=null;
  // During an initial failure there is no decoded currentTime yet. Retain
  // the chosen chapter until the video actually reaches it.
  film.resume=t;film.landed=false;film.retries=0;
  const v=film.video, other=film===five?full:five;
  other.video.hidden=true;v.hidden=false;
  cover.hidden=true;trouble.hidden=true;
  stage.classList.remove('moment');stage.classList.add('on');
  room.classList.add('watching');transport.hidden=false;
  $('.transport p').textContent=film.name+' · '+clock(Math.round(film.end));
  const swap=$('.swap');swap.href=other.hash;
  swap.textContent=(other===full?'Watch the full film':'Five-minute cut')+' · '+clock(Math.round(other.end));
  stage.scrollIntoView({block:'center',behavior:calm.matches?'instant':'smooth'});
  // On a cold HLS jump, the first usable presentation timestamp can
  // follow the nominal fragment boundary by 64 ms. Stay three frames
  // inside it to avoid a second automatic seek over the leading gap.
  const target=t>0 && (film===full||opened) ? t+3/24 : t;
  prepare(film,target);
  if(film.failed)return;
  function land(){
    if(generation!==token)return;
    if(Math.abs(v.currentTime-target)>.01)v.currentTime=target;
    film.landed=true;mark(film,target);
  }
  if(v.readyState>=1)land();else v.addEventListener('loadedmetadata',land,{once:true});
  // Request playback in the user gesture. The native controls remain usable
  // when the browser elects to wait for a second tap.
  v.play()?.catch(e=>{
    if(token!==generation||e.name==='NotAllowedError'||e.name==='AbortError')return;
    fail(film);
  });
  v.focus({preventScroll:true});
  rock.go(rockTime(film,t));
}
function follow(spot,hash){
  if(hash)history.replaceState(null,'',hash);
  play(spot.film,spot.t)
}
for(const film of [full,five]){
  const v=film.video;
  v.addEventListener('timeupdate',()=>{
    if(current!==film||v.hidden)return;
    if(film.landed&&!film.failed&&!v.seeking&&v.readyState>=2)film.resume=v.currentTime;
    mark(film);
  });
  for(const e of ['playing','seeking','seeked','pause'])
    v.addEventListener(e,()=>{if(current===film&&!v.hidden)rock.go(rockTime(film,v.currentTime))});
  v.addEventListener('seeked',()=>checkStart(film));
  v.addEventListener('playing',()=>{
    if(film!==current||v.hidden){v.pause();return}
    trouble.hidden=true;film.failed=false;checkStart(film);
  });
  v.addEventListener('ended',()=>{
    if(current!==film)return;
    history.replaceState(null,'',full.hash);showCover(full,null,true);
  });
  v.addEventListener('error',()=>{if(v.error)fail(film)});
  if(apple)v.addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();v.paused?v.play():v.pause()}});
}
$('.trouble button').addEventListener('click',()=>play(current,current.resume||0));
$('.direct .play').addEventListener('click',()=>{if(queued)play(queued.film,queued.t)});
$('.again').addEventListener('click',()=>follow({film:current,t:0},current.hash));
cover.addEventListener('click',e=>{
  if(e.target.closest('a,button'))return;
  if(queued)play(queued.film,queued.t);else follow({film:current,t:0},current.hash);
});
function guide(){
  $('#guide').open=true;$('#guide summary').focus({preventScroll:true});
  $('#guide').scrollIntoView({block:'start'})
}
document.addEventListener('click',e=>{
  const a=e.target.closest?.('a[href^="#"]');
  if(!a||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  if(a.hash==='#guide'){e.preventDefault();history.replaceState(null,'','#guide');guide();return}
  const spot=resolve(a.hash);
  if(spot){e.preventDefault();follow(spot,a.hash)}
});
function arrive(){
  if(location.hash==='#guide'){guide();return}
  const s=resolve(location.hash);if(!s)return;
  showCover(s.film,s.t>0?s:null);
  if(s.t>0)stage.scrollIntoView({block:'center'})
}

/* ---------------------------------------------------------------- the rock
   front.png holds, for every point of the rock, the second of the film at which the water gets there. It comes from the saved states
   of the simulated waterflood that ends the film. The high and low byte of each value are the red and green of a pixel. */
const rock = {
  el: $('.rock'), can: $('.rock canvas'), well: $('.well'), HIT: 279.191667, SPAN: 296.791667 * 1.25, FIRST: 12, t: 12, to: 12,
  async load() {
    const get = src => { const i = new Image(); i.src = src; return i.decode().then(() => i); };
    const [front, flood] = await Promise.all([get(file('pictures/front.png')), get(file('pictures/flood.webp'))]);
    const c = document.createElement('canvas'), W = c.width = front.naturalWidth, H = c.height = front.naturalHeight, g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    g.drawImage(front, 0, 0); const d = g.getImageData(0, 0, W, H).data, map = new Float32Array(W * H);
    for (let i = 0; i < map.length; i++) map[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 65535 * this.SPAN;
    this.map = { map, W, H }; this.flood = flood; this.size();
    const resize=new ResizeObserver(()=>this.size());
    resize.observe(this.el);resize.observe(stage);
    this.el.dataset.ready='yes';
    new IntersectionObserver(e => { this.seen = e.at(-1).isIntersecting; if (this.seen) this.draw(); }).observe(this.el);
    this.el.addEventListener('click', e => { const f = (e.clientX - this.left - this.el.getBoundingClientRect().left) / this.wide; const t=Math.max(0,Math.min(1,f))*current.hit;follow({film:current,t},(current===five?'#t=':'#film=')+t.toFixed(2)); });
  },
  /* the arrival times at the strip's own size, so the front stays sharp */
  size() {
    const box = this.el.getBoundingClientRect(), frame = stage.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1), { map, W, H } = this.map;
    if (box.width * k < 1 || box.height * k < 1 || frame.width * k < 1) return;      // no room yet, or the page is closing; the observer calls again when there is
    this.left = frame.left - box.left; this.wide = frame.width; this.well.style.left = this.left + this.wide + 'px';
    const h = this.can.height = Math.round(box.height * k), w = Math.round(this.wide * k); this.can.width = Math.round(box.width * k); this.k = k;
    const T = this.T = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const v = Math.min(H - 1, Math.max(0, (y + .5) / h * H - .5)), y0 = Math.floor(v), y1 = Math.min(H - 1, y0 + 1), b = v - y0;
      for (let x = 0; x < w; x++) {
        const u = Math.min(W - 1, Math.max(0, (x + .5) / w * W - .5)), x0 = Math.floor(u), x1 = Math.min(W - 1, x0 + 1), a = u - x0;
        T[y * w + x] = (map[y0 * W + x0] * (1 - a) + map[y0 * W + x1] * a) * (1 - b) + (map[y1 * W + x0] * (1 - a) + map[y1 * W + x1] * a) * b;
      }
    }
    this.w = w; this.h = h; this.mask = document.createElement('canvas'); this.mask.width = w; this.mask.height = h; this.ink = this.mask.getContext('2d'); this.img = this.ink.createImageData(w, h);
    this.draw();
  },
  draw() {
    if (!this.T || !this.w || !this.h) return;
    const { T, img, w, h, k, can, flood, t } = this, d = img.data, g = can.getContext('2d'), S = Math.max(can.width, 1500 * k) / flood.naturalWidth, x0 = (can.width - flood.naturalWidth * S) / 2, L = Math.round(this.left * k);
    for (let i = 0, j = 3; i < T.length; i++, j += 4) { const a = (t - T[i]) / .7 + .5; d[j] = a <= 0 ? 0 : a >= 1 ? 255 : a * 255; }
    this.ink.putImageData(img, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, can.width, can.height); g.fillStyle = '#000'; g.fillRect(0, 0, L, h); g.drawImage(this.mask, L, 0);
    g.globalCompositeOperation = 'source-in'; g.drawImage(flood, x0, 0, flood.naturalWidth * S, flood.naturalHeight * S);
  },
  /* follow the film; after a jump, flow there */
  go(t) {
    this.to = Math.max(this.FIRST, t); if (this.moving) return; this.moving = true; let last = performance.now(), drawn = 0;
    const step = now => {
      const dt = Math.min(.1, (now - last) / 1000), gap = this.to - this.t; last = now;
      this.t = calm.matches || Math.abs(gap) < .3 ? this.to : this.t + gap * (1 - Math.exp(-dt * 4.2));
      const flowing = Math.abs(this.to - this.t) > .3;
      if (this.seen !== false && (now - drawn > (flowing ? 15 : 90))) { drawn = now; this.draw(); }
      if (flowing || !current.video.paused) { if (!current.video.paused && !current.video.seeking) this.to = Math.max(this.FIRST, rockTime(current,current.video.currentTime)); requestAnimationFrame(step); } else { this.moving = false; this.draw(); }
    };
    requestAnimationFrame(step);
  }
};

rock.load().catch(error=>{rock.el.dataset.ready='no';rock.el.style.cursor='default';console.warn('Film timeline unavailable',error)});
arrive();
addEventListener('hashchange',arrive);
