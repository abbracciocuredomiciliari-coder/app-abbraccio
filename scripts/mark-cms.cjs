// Marca automaticamente i contenuti gestibili dei siti statici:
//   <img>   → data-cms-img="{pagina}.img{n}"   (se non già marcato)
//   <video> → data-cms-video="{pagina}.vid{n}" (se non già marcato)
//   h1/h2, p.eyebrow, p.lead/intro → data-cms="{pagina}.txt{n}" (se non marcato)
// Genera cms-slots.json (manifest) usato dal backend per elencare i blocchi
// modificabili nell'area riservata "Siti web e Shop".
// Uso: node scripts/mark-cms.cjs <dir-sito> <siteId> [solo-manifest]
const fs = require('fs');
const path = require('path');

const [,, dirArg, siteId, mode] = process.argv;
if (!dirArg || !siteId) { console.error('Uso: node mark-cms.cjs <dir> <siteId>'); process.exit(1); }
const DIR = path.resolve(dirArg);
const SKIP = new Set(['admin.html', 'shop-admin.html', 'app.html', 'index.nginx-debian.html']);

const htmlFiles = fs.readdirSync(DIR).filter(f => f.endsWith('.html') && !SKIP.has(f));
const slots = [];
const seen = new Set();
const key = (pagina, tipo, n) => `${pagina}.${tipo}${n}`;
const addSlot = (pagina, chiave, tipo, label) => {
  if (seen.has(chiave)) return;
  seen.add(chiave);
  slots.push({ chiave, tipo, label: label || chiave, pagina });
};

const esc = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

for (const file of htmlFiles) {
  const pagina = file.replace(/\.html$/, '').replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'index';
  let html = fs.readFileSync(path.join(DIR, file), 'utf8');
  let n = { img: 0, vid: 0, txt: 0 };
  const usedKeys = new Set();
  // chiavi già presenti nel file → le contiamo per non collidere
  (html.match(/data-cms(?:-img|-video|-bg)?="[^"]+"/g) || []).forEach(m => {
    usedKeys.add(m.split('"')[1]);
    addSlot(pagina, m.split('"')[1],
      m.startsWith('data-cms-img') || m.startsWith('data-cms-bg') ? 'foto' : m.startsWith('data-cms-video') ? 'video' : 'testo');
  });
  const nextKey = tipo => { let k; do { k = key(pagina, tipo, ++n[tipo]); } while (usedKeys.has(k)); usedKeys.add(k); return k; };
  const attr = { img: 'data-cms-img', vid: 'data-cms-video', txt: 'data-cms' };
  // Inserisce l'attributo prima di ">" o "/>" finale senza rompere i self-closing
  const addAttr = (tag, a, v) => tag.replace(/\/?>$/, m => ` ${a}="${v}"${m}`);

  // <img ...> senza data-cms-img
  html = html.replace(/<img\b[^>]*>/gi, tag => {
    if (/data-cms-img=/.test(tag)) {
      const k = tag.match(/data-cms-img="([^"]+)"/)[1];
      const alt = (tag.match(/\balt="([^"]*)"/i) || [])[1];
      addSlot(pagina, k, 'foto', alt ? `${pagina}: ${esc(alt)}` : `${pagina} · immagine`);
      return tag;
    }
    const alt = (tag.match(/\balt="([^"]*)"/i) || [])[1];
    const k = nextKey('img');
    addSlot(pagina, k, 'foto', alt ? `${pagina}: ${esc(alt)}` : `${pagina} · immagine ${n.img}`);
    return addAttr(tag, attr.img, k);
  });

  // <video ...> senza data-cms-video
  html = html.replace(/<video\b[^>]*>/gi, tag => {
    if (/data-cms-video=/.test(tag)) {
      const k = tag.match(/data-cms-video="([^"]+)"/)[1];
      addSlot(pagina, k, 'video', `${pagina} · video`);
      return tag;
    }
    const k = nextKey('vid');
    addSlot(pagina, k, 'video', `${pagina} · video ${n.vid}`);
    return addAttr(tag, attr.vid, k);
  });

  // Testi principali: h1/h2, p.eyebrow, p.lead/intro (senza data-cms)
  html = html.replace(/<(h1|h2|p)\b([^>]*)>([\s\S]{0,400}?)<\/\1>/gi, (tag, el, attrs, inner) => {
    const isTextSlot = el !== 'p' || /class="[^"]*(eyebrow|lead|intro)[^"]*"/i.test(attrs);
    if (!isTextSlot || /data-cms=/.test(attrs)) return tag;
    if (!inner.trim() || /<(script|iframe|video|img)\b/i.test(inner)) return tag;
    const k = nextKey('txt');
    addSlot(pagina, k, 'testo', `${pagina}: ${esc(inner) || 'testo'}`);
    return `<${el}${attrs} ${attr.txt}="${k}">${inner}</${el}>`;
  });

  // anche blocchi già marcati con data-cms="..." non conteggiati sopra (tag aperti su più righe)
  (html.match(/data-cms="[^"]+"/g) || []).forEach(m => {
    const k = m.split('"')[1];
    if (!usedKeys.has(k)) { usedKeys.add(k); addSlot(pagina, k, 'testo', `${pagina} · testo`); }
  });

  if (mode !== 'solo-manifest') fs.writeFileSync(path.join(DIR, file), html);
}
slots.sort((a, b) => (a.pagina + a.chiave).localeCompare(b.pagina + b.chiave));
fs.writeFileSync(path.join(DIR, 'cms-slots.json'), JSON.stringify({ site: siteId, slots }, null, 2));
console.log(`${siteId}: ${htmlFiles.length} pagine, ${slots.length} blocchi (${slots.filter(s => s.tipo === 'foto').length} foto, ${slots.filter(s => s.tipo === 'video').length} video, ${slots.filter(s => s.tipo === 'testo').length} testi)`);
