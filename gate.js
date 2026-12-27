// The page and the installer sit here encrypted. The password makes the key; it never leaves this tab.
const PARTS = {"salt":"XRG2/4Nw8eluupUhJ9mGVQ==","rounds":600000}
const $ = (s, el = document) => el.querySelector(s), un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const clean = (s) => s.toLowerCase().replace(/[\s-]/g, '')
let key

async function open(name, i = 0) {
  const r = await fetch(`data/${name}.bin`)
  if (!r.ok) throw new Error('missing')
  const b = new Uint8Array(await r.arrayBuffer())
  // The name is checked too, so files can't be swapped around.
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: new TextEncoder().encode(name) }, key, b.subarray(12))
}
async function unlock(raw) {
  key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
  const page = JSON.parse(new TextDecoder().decode(await open('page')))
  sessionStorage.setItem('k', btoa(String.fromCharCode(...new Uint8Array(raw))))
  document.title = 'Flikk beta: aim training for RIVALS players'
  document.body.innerHTML = page.html
  landing(page)
}
async function derive(pw) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clean(pw)), 'PBKDF2', false, ['deriveBits'])
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: un64(PARTS.salt), iterations: PARTS.rounds }, base, 256)
}

const form = $('form'), msg = $('#msg')
form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const b = $('button', form); b.disabled = true; msg.className = ''; msg.textContent = 'Checking...'
  try { await unlock(await derive($('#pw').value)) } catch (err) {
    msg.className = 'bad'
    msg.textContent = err.name === 'OperationError' ? "That's not it. Check for a missing letter." : "Couldn't reach the page. Check your connection and try again."
    b.disabled = false; $('#pw').select()
  }
})
const saved = sessionStorage.getItem('k')
if (saved) unlock(un64(saved)).catch(() => sessionStorage.removeItem('k'))

function landing(page) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, urls = new Map()
  let playing = !still
  const media = (id) => { if (!urls.has(id)) urls.set(id, open(id).then((b) => URL.createObjectURL(new Blob([b], { type: id === 'report' ? 'image/png' : 'video/webm' }))).catch((e) => { urls.delete(id); throw e })); return urls.get(id) }
  const play = (v) => { if (playing) v.play().catch(() => {}); else v.pause() }
  const load = async (el, id) => { el.dataset.want = id; const u = await media(id); if (el.dataset.want !== id) return; el.src = u; if (el.tagName === 'VIDEO') { if (el.dataset.seen === '1') play(el); else el.load() } }
  const seen = new IntersectionObserver((es) => { for (const { target: v, isIntersecting: on } of es) { v.dataset.seen = on ? '1' : '0'; if (on && !v.src && !v.dataset.want) load(v, v.dataset.media).catch(() => {}); else if (v.tagName === 'VIDEO') { if (on) play(v); else v.pause() } } }, { rootMargin: '30%' })
  for (const el of document.querySelectorAll('[data-media]')) seen.observe(el)

  const pause = $('.pause'), paint = () => { pause.textContent = playing ? 'Pause video' : 'Play video'; pause.setAttribute('aria-pressed', String(!playing)) }
  pause.addEventListener('click', () => { playing = !playing; paint(); for (const v of document.querySelectorAll('video')) if (v.dataset.seen === '1') play(v) }); paint()

  const clip = $('#clip'), rows = [...document.querySelectorAll('.list button')]
  const pick = (b) => { if (b.getAttribute('aria-pressed') === 'true') return; for (const r of rows) r.setAttribute('aria-pressed', String(r === b)); clip.setAttribute('aria-label', `${b.firstElementChild.textContent} gameplay`); clip.parentElement.classList.toggle('scoped', b.dataset.id === 'sniper-peek'); load(clip, b.dataset.id).catch(() => {}) }
  for (const b of rows) { let t; b.addEventListener('click', () => pick(b)); b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') t = setTimeout(() => pick(b), 120) }); b.addEventListener('pointerleave', () => clearTimeout(t)) }

  const btns = [...document.querySelectorAll('[data-download]')], note = $('.progress')
  const say = (t) => { note.hidden = false; note.textContent = t }
  let file
  const get = async () => {
    for (const b of btns) b.disabled = true
    try {
      if (!file) {
        const parts = []
        for (let i = 0; i < page.parts; i++) {
          const pc = `Downloading, ${Math.round((100 * i) / page.parts)}%`; say(`${pc}. Keep this tab open.`); for (const b of btns) b.textContent = pc
          let b; for (let n = 0; !b; n++) try { b = await open(`app-${i}`) } catch (e) { if (n === 2) throw e; await new Promise((r) => setTimeout(r, 1500)) }
          parts.push(new Blob([b]))
        }
        file = new Blob(parts, { type: 'application/octet-stream' })
        if (file.size !== page.size) throw new Error('size')
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = page.file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      say(`Saved to your Downloads folder as ${page.file}.`)
    } catch { say('The download stopped. Check your connection and press Download again.') }
    for (const b of btns) { b.disabled = false; b.textContent = 'Download for Windows' }
  }
  for (const b of btns) b.addEventListener('click', get)
}
