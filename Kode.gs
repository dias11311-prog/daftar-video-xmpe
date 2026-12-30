// Penghubung website "Daftar video XMPE" dengan Google Drive.
// Skrip ini hanya membaca folder di ROOT dan menyimpan status video di properti skrip.
const WEB = 'https://dias11311-prog.github.io/daftar-video-xmpe/';
const ROOT = {
  edukasi: '1AZSw4h47iGPMXu2L1d1I-0fka8I3rlJp',
  hometour: '11nQY6BMfN-5MS7YGwX9KjEcsAlrHmBV7'
};
const SINGKATAN = 'PPJB AJB SHM HGB KPR DP LT LB ROW VA WL PWK II III IV XMPE'.split(' ');

function doGet(e) {
  if (e && e.parameter && e.parameter.a === 'data') return json({ ok: true, items: baca() });
  const id = (ScriptApp.getService().getUrl().match(/\/s\/([\w-]+)\//) || [])[1] || '';
  return HtmlService.createHtmlOutput(
    '<body style="font:18px sans-serif;text-align:center;padding:60px 20px"><h1>Skrip sudah aktif</h1>' +
    '<p>Buka tombol ini satu kali di setiap HP atau laptop yang kamu pakai.</p>' +
    '<p><a target="_top" style="display:inline-block;background:#2456b0;color:#fff;padding:16px 28px;border-radius:8px;text-decoration:none;font-weight:bold" href="' +
    WEB + '#hubung-' + id + '">Sambungkan ke website</a></p></body>'
  ).setTitle('Daftar video XMPE').addMetaTag('viewport', 'width=device-width,initial-scale=1');
}

function doPost(e) {
  const kunci = LockService.getScriptLock();
  try {
    kunci.waitLock(25000);
    const b = JSON.parse(e.postData.contents);
    if (b.a === 'awal') return json({ ok: true, items: awal(b.items) });
    if (b.a === 'status') return json({ ok: ubahStatus(b.id, b.status) });
    if (b.a === 'cek') { const h = cekDrive(); return json({ ok: true, baru: h.baru, hapus: h.hapus, items: baca() }); }
    return json({ ok: false, pesan: 'Perintah tidak dikenal' });
  } catch (err) {
    return json({ ok: false, pesan: String(err && err.message || err) });
  } finally {
    kunci.releaseLock();
  }
}

// Jalankan fungsi ini sekali untuk memberi izin membaca Drive.
function izinkan() {
  Object.keys(ROOT).forEach(k => Logger.log('Terbaca: ' + DriveApp.getFolderById(ROOT[k]).getName()));
}

const json = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const props = () => PropertiesService.getScriptProperties();
const statusSah = s => s === 'sudah' || s === 'belum' || s === '';

const baca = () => bacaSemua().filter(v => !v.hilang);

function bacaSemua() {
  const p = props().getProperties();
  return Object.keys(p).filter(k => k.indexOf('v_') === 0).map(k => JSON.parse(p[k]));
}

function awal(items) {
  if (bacaSemua().length || !Array.isArray(items)) return baca();
  const isi = {};
  items.slice(0, 500).forEach(v => {
    if (!/^[\w-]+$/.test(v.id) || !/^[\w-]+$/.test(v.driveId) || !ROOT[v.kategori] || !statusSah(v.status)) return;
    const r = { id: v.id, judul: String(v.judul).slice(0, 200), kategori: v.kategori, tanggal: String(v.tanggal).slice(0, 10), driveId: v.driveId, status: v.status };
    if (v.kosong) r.kosong = true; else r.mb = Number(v.mb) || 0;
    if (/^[\w-]+$/.test(v.folderId || '')) r.folderId = v.folderId;
    isi['v_' + v.id] = JSON.stringify(r);
  });
  props().setProperties(isi);
  return baca();
}

function ubahStatus(id, status) {
  const t = props().getProperty('v_' + id);
  if (!t || !statusSah(status)) return false;
  const v = JSON.parse(t);
  v.status = status;
  props().setProperty('v_' + id, JSON.stringify(v));
  return true;
}

function rapi(t, kat) {
  const w = String(t || '').replace(/\.(mp4|mov|m4v|avi|mkv|webm)$/i, '').replace(/[_\s]+/g, ' ')
    .replace(/\b(\d+fps|final|xmpe)\b/gi, '').replace(/^\s*edukasi\s+/i, '').replace(/\s+/g, ' ').trim().split(' ');
  return w.map((x, i) => {
    if (SINGKATAN.indexOf(x.replace(/[^\w]/g, '').toUpperCase()) >= 0) return x.toUpperCase();
    const l = x.toLowerCase();
    return l !== 'vs' && (i === 0 || kat === 'hometour') ? l.charAt(0).toUpperCase() + l.slice(1) : l;
  }).join(' ') || 'Tanpa judul';
}

const tgl = d => Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd');

function daftarVideo(folder) {
  const it = folder.searchFiles("mimeType contains 'video/' and trashed = false"), out = [];
  while (it.hasNext()) out.push(it.next());
  return out;
}

// Mencocokkan daftar dengan isi Drive. Video yang sudah tidak ada di Drive ditandai "hilang", bukan dihapus,
// supaya statusnya kembali kalau file itu dipulihkan dari Sampah.
function cekDrive() {
  const semua = bacaSemua(), kenal = {}, kosong = {}, isi = {}, baru = [], hapus = [], letak = {}, folderKosong = {};
  semua.forEach(v => { kenal[v.driveId] = true; if (v.kosong && !v.hilang) kosong[v.driveId] = v; });
  const simpan = (v, jenis) => { isi['v_' + v.id] = JSON.stringify(v); kenal[v.driveId] = true; baru.push({ jenis: jenis, judul: v.judul }); };

  const telusur = (folder, kat, dalam) => {
    const fid = folder.getId(), video = daftarVideo(folder);
    if (!video.length) folderKosong[fid] = true;
    video.forEach(f => {
      const id = f.getId();
      letak[id] = fid;
      if (kenal[id]) return;
      const data = { driveId: id, folderId: fid, tanggal: tgl(f.getDateCreated()), mb: Math.round(f.getSize() / 1e6) };
      const k = kosong[fid];
      if (k) {
        delete kosong[fid];
        simpan(Object.assign({ id: k.id, judul: k.judul, kategori: k.kategori, status: k.status }, data), 'isi');
        return;
      }
      const judul = rapi(dalam === 1 && video.length === 1 ? folder.getName() : f.getName(), kat);
      simpan(Object.assign({ id: 'd_' + id, judul: judul, kategori: kat, status: '' }, data), 'video');
    });
    let anak = 0;
    if (dalam < 3) {
      const it = folder.getFolders();
      while (it.hasNext()) { anak++; telusur(it.next(), kat, dalam + 1); }
    }
    if (dalam === 1 && !video.length && !anak && !kenal[fid]) {
      const lama = semua.find(v => v.folderId === fid);
      simpan({ id: 'd_' + fid, judul: rapi(folder.getName(), kat), kategori: kat, status: lama ? lama.status : '', driveId: fid, tanggal: tgl(folder.getDateCreated()), kosong: true }, 'folder');
    }
  };
  // Kalau Drive gagal dibaca di tengah jalan, proses berhenti di sini dan tidak ada yang diubah.
  Object.keys(ROOT).forEach(kat => telusur(DriveApp.getFolderById(ROOT[kat]), kat, 0));

  semua.forEach(v => {
    const ganti = isi['v_' + v.id], ada = v.kosong ? folderKosong[v.driveId] : letak[v.driveId];
    if (!ada && !v.hilang && !v.kosong) hapus.push({ judul: v.judul });
    if (ganti) return;
    const n = Object.assign({}, v);
    if (ada) { delete n.hilang; if (!v.kosong) n.folderId = letak[v.driveId]; }
    else n.hilang = true;
    if (v.hilang && ada) baru.push({ jenis: v.kosong ? 'folder' : 'video', judul: v.judul });
    if (JSON.stringify(n) !== JSON.stringify(v)) isi['v_' + v.id] = JSON.stringify(n);
  });
  if (Object.keys(isi).length) props().setProperties(isi);
  return { baru: baru, hapus: hapus };
}
