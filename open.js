'use strict';
// The page behind this cover is encrypted, and it is opened here, in the visitor's own browser, with a key made from the password.
// A link can carry the password behind the #, and a place in the film: https://aminamooie.github.io/#the-password&building-agents.
// A browser never sends that part of an address to a server. When the page is open, only the place stays in the address bar.
// Capitals, spaces and hyphens make no difference. The password is kept until the tab is closed, so a reload opens by itself.
(() => {
  const $ = sel => document.querySelector(sel);
  const wall = $('.wall'), field = $('.wall input'), wait = $('.wait'), where = $('#where'), older = $('.older');
  const lock = JSON.parse($('#lock').textContent), KEEP = 'breakthrough';
  const tidy = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  const raw = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  const store = { word: '', get() { try { return sessionStorage.getItem(KEEP) || this.word; } catch { return this.word; } }, set(v) { this.word = v; try { v ? sessionStorage.setItem(KEEP, v) : sessionStorage.removeItem(KEEP); } catch {} } };
  const address = () => { let text = location.hash.slice(1); try { text = decodeURIComponent(text); } catch {} return text.split(/[&?]/).filter(Boolean); }, PLACE = /^(five|full-film|guide|(film|t)=[\d.]+)$/;
  // A lock can have a last day. The one for résumés sent before the password was printed on them has, and only their link, #five, brings up its hint.
  const valid = ([, , until]) => !until || Date.now() < Date.parse(until);
  if (older) { if (location.hash === '#five' && lock.keys.some(k => k[2] && valid(k))) older.hidden = false; else older.remove(); }
  const told = where.textContent;
  // page.bin is what the first screen needs. The pictures further down come after it, in pictures.bin.
  const coming = {};
  const sealed = name => coming[name] ||= fetch('film/' + name).then(r => r.ok ? r.arrayBuffer() : Promise.reject(Error(name + ' ' + r.status))).catch(e => { delete coming[name]; throw e; });
  const program = src => new Promise((yes, no) => { const s = document.createElement('script'); s.src = src; s.async = false; s.onload = yes; s.onerror = () => { s.remove(); no(Error(src)); }; document.head.append(s); });

  /* the key to the page, or null if the password is wrong. More than one password can open it: each has its own lock around the same key. */
  async function unlock(password) {
    const words = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    const made = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: raw(lock.salt), iterations: lock.turns }, words, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    for (const [iv, key] of lock.keys.filter(valid))
      try { return await crypto.subtle.importKey('raw', await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(iv) }, made, raw(key)), 'AES-GCM', false, ['decrypt']); }
      catch (e) { if (e.name !== 'OperationError') throw e; }
    return null;
  }
  /* 12 bytes, then encrypted: the length of a list, the list, and the files it names one after the other */
  async function unpack(key, name) {
    const box = await sealed(name), plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(box, 0, 12) }, key, new Uint8Array(box, 12));
    const size = new DataView(plain).getUint32(0), list = JSON.parse(new TextDecoder().decode(new Uint8Array(plain, 4, size)));
    const files = {}; let at = 4 + size;
    for (const [name, type, length] of list.files) { files[name] = URL.createObjectURL(new Blob([new Uint8Array(plain, at, length)], { type })); at += length; }
    return { files, list };
  }
  /* the page's text, its captions and the lists of both films */
  async function first(key) {
    const { files, list } = await unpack(key, 'page.bin');
    // Each film is a list of pieces in two sizes. The pieces stay encrypted on the way; the player opens them with the key in the list.
    // Without Media Source (an iPhone before iOS 17.1) Safari's own player reads the lists, and it needs them inside the address.
    const own = !window.Hls?.isSupported(), site = new URL('.', location.href.split(/[?#]/)[0]).href;
    const put = (text, type) => own ? 'data:' + type + ';base64,' + btoa(text) : URL.createObjectURL(new Blob([text], { type }));
    const HLS = 'application/vnd.apple.mpegurl';
    for (const [name, film] of Object.entries(list.films)) {
      let top = film.top;
      for (const [size, { pieces, key }] of Object.entries(film.sizes)) {
        const secret = own ? 'data:application/octet-stream;base64,' + key : URL.createObjectURL(new Blob([raw(key)]));
        top = top.replace('{' + size + '}', put(pieces.replaceAll('{site}', site).replace('{key}', secret), HLS));
      }
      files[name] = put(top, HLS);
    }
    return { files, list };
  }
  /* Takes the password out of the address bar. A link that names no place in the film starts with the five-minute cut. */
  function clean(page) {
    const parts = address(), place = part => PLACE.test(part) || [...page.querySelectorAll('a[href^="#"]')].some(a => a.getAttribute('href') === '#' + part);
    if (!parts.every(place)) history.replaceState(null, '', location.pathname + location.search + '#' + (parts.find(place) || 'five'));
  }
  /* the page itself, with the opened files in the places of their names */
  async function show({ files, list }, key) {
    const parts = document.createElement('template'); parts.innerHTML = list.html;
    const all = parts.content.querySelectorAll('[src],[srcset],[data-picture]'), waiting = [];
    all.forEach((node, n) => { for (const name of ['src', 'srcset', 'data-picture']) {
      const file = node.getAttribute(name);
      if (files[file]) node.setAttribute(name, files[file]);
      else if (list.later.includes(file)) { node.removeAttribute(name); node.dataset.waits = n; waiting.push([n, name, file]); }
    } });
    const fresh = document.importNode(parts.content, true); clean(fresh);
    const nodes = Object.fromEntries([...fresh.querySelectorAll('[data-waits]')].map(node => [node.dataset.waits, node]));
    const pictures = async (tries = 4) => {
      try { Object.assign(files, (await unpack(key, 'pictures.bin')).files); for (const [n, name, file] of waiting) nodes[n].setAttribute(name, files[file]); }
      catch (e) { if (tries < 2) return console.warn('Some pictures couldn’t load', e); await new Promise(r => setTimeout(r, 3000)); return pictures(tries - 1); }
    };
    const rest = pictures(), scene = [...fresh.querySelectorAll('a[data-waits]')].some(a => a.getAttribute('href') === location.hash);
    if (scene) await rest;                                                 // a link into a scene shows that scene's own picture
    await fresh.querySelector('.cover img').decode().catch(() => {});      // the same picture as on this cover, so the change can't be seen
    window.opened = files;
    document.body.replaceChildren(fresh);
    document.body.classList.remove('closed');
    await program('page.js');
  }
  const say = (text, no) => { where.textContent = text; where.classList.toggle('no', !!no); };
  let busy = false;
  async function open(words, typed) {
    if (busy) return; busy = true;
    wall.setAttribute('aria-busy', 'true');
    if (!typed) { wall.hidden = true; wait.hidden = false; }
    try {
      if (!globalThis.crypto?.subtle) throw Error('no crypto');
      sealed('page.bin').catch(() => {});                                  // on its way while the key is being made
      const programs = Promise.all([program('hls/hls.light.min.js'), fetch('page.js').then(r => r.ok || Promise.reject(Error('page.js')))]); programs.catch(() => {});
      let key = null;
      for (const word of words) { key = await unlock(word); if (key) { store.set(word); break; } if (word === store.get()) store.set(''); }
      if (!key) { if (typed) say('That isn’t the password. ' + told, true); throw null; }
      await programs;
      await show(await first(key), key);
      if (typed) $('.go:not([hidden]) .play, .direct:not([hidden]) .play')?.focus({ preventScroll: true });
      return;
    } catch (e) {
      if (e) { console.warn(e); say(globalThis.crypto?.subtle ? 'The film couldn’t load. Check your connection and try again.' : 'This browser can’t open the film. A current Chrome, Edge, Firefox or Safari can.', true); }
      wall.hidden = false; wait.hidden = true; wall.removeAttribute('aria-busy');
      if (typed) field.select(); else ready();
    }
    busy = false;
  }
  // With a mouse, the field has the cursor at once. A phone would cover half the page with its keyboard.
  const ready = () => { if (matchMedia('(hover: hover) and (pointer: fine)').matches) field.focus({ preventScroll: true }); };
  // The password kept for this visit comes first, then what the address holds. That may also be the name of a scene, so a miss is no reason for a message.
  function begin() {
    const words = [store.get(), ...address().filter(part => !PLACE.test(part) && !part.includes('=')).slice(0, 2).map(tidy)].filter(Boolean);
    if (words.length) open([...new Set(words)]); else ready();
  }
  wall.addEventListener('submit', e => { e.preventDefault(); const word = tidy(field.value) || store.get(); if (word) open([word], true); else field.focus(); });
  field.addEventListener('focus', () => sealed('page.bin').catch(() => {}), { once: true });
  field.addEventListener('input', () => { if (where.classList.contains('no')) say(told); });
  addEventListener('hashchange', () => document.body.classList.contains('closed') ? begin() : clean(document));      // before the page's own listener
  begin();
})();
