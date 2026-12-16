// Satu modul kamera untuk foto dan pemindai barcode/QR. Berjalan di Safari iOS dan Chrome Android (wajib HTTPS).
const CAM_KEY = 'kamera';
const camDefault = { facing: 'environment', res: '1920', bright: 100, contrast: 100, sharp: 30 };
const camSet = () => { try { return { ...camDefault, ...JSON.parse(localStorage.getItem(CAM_KEY)) }; } catch { return { ...camDefault }; } };

let stream = null, timer = null, camDone = null, camMode = 'foto';

async function bukaKamera(mode, judul) {
  camMode = mode;
  const dlg = $('#cam'), video = $('#video'), s = camSet();
  $('#camTitle').textContent = judul;
  $('#shoot').hidden = mode === 'scan';
  const hasil = new Promise(ok => { camDone = ok; });
  dlg.showModal();
  try {
    if (mode === 'scan') await script('/vendor/zxing.js');
    const w = Number(s.res);
    const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: s.facing }, width: { ideal: w }, height: { ideal: Math.round(w * 9 / 16) } } });
    if (!dlg.open) { media.getTracks().forEach(t => t.stop()); return hasil; }
    stream = media; video.srcObject = stream; await video.play();
    video.style.filter = `brightness(${s.bright}%) contrast(${s.contrast}%)`;
    aturPerangkat(stream.getVideoTracks()[0]);
    if (mode === 'scan') pindai();
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? 'Izin kamera ditolak. Aktifkan di pengaturan browser, atau pilih dari galeri.' : 'Kamera tidak bisa dibuka. Pilih gambar dari galeri.', true);
  }
  return hasil;
}

// Zoom, lampu, dan fokus otomatis hanya muncul bila perangkat mendukung
function aturPerangkat(track) {
  const cap = track.getCapabilities ? track.getCapabilities() : {};
  if (cap.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  $('#zoomWrap').hidden = !cap.zoom;
  if (cap.zoom) Object.assign($('#zoom'), { min: cap.zoom.min, max: cap.zoom.max, step: cap.zoom.step || .1, value: cap.zoom.min, oninput: e => track.applyConstraints({ advanced: [{ zoom: Number(e.target.value) }] }) });
  $('#torch').hidden = !cap.torch;
  let on = false;
  $('#torch').onclick = () => { on = !on; track.applyConstraints({ advanced: [{ torch: on }] }); };
}

function tutupKamera(result = null) {
  clearTimeout(timer);
  stream?.getTracks().forEach(t => t.stop()); stream = null;
  if ($('#cam').open) $('#cam').close();
  const done = camDone; camDone = null; done?.(result);
}

function baca(canvas) {
  const reader = new ZXing.MultiFormatReader();
  const hints = new Map([[ZXing.DecodeHintType.TRY_HARDER, true]]);
  try {
    const src = new ZXing.HTMLCanvasElementLuminanceSource(canvas);
    return reader.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(src)), hints).getText();
  } catch { return null; }
}
function gambarKe(source, sw, sh, maxW) {
  const k = Math.min(1, maxW / sw), c = document.createElement('canvas');
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, c.width, c.height);
  return c;
}
function pindai() {
  const v = $('#video');
  if (!stream) return;
  if (v.videoWidth) {
    const code = baca(gambarKe(v, v.videoWidth, v.videoHeight, 1280));
    if (code) { navigator.vibrate?.(80); return tutupKamera(code); }
  }
  timer = setTimeout(pindai, 180);
}

// Kecerahan/kontras/ketajaman diterapkan per piksel karena ctx.filter tidak didukung Safari
function olah(c) {
  const s = camSet(), ctx = c.getContext('2d'), img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
  const b = s.bright / 100, k = s.contrast / 100;
  for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) d[i + j] = (d[i + j] * b - 128) * k + 128;
  const a = s.sharp / 200;
  if (a) {
    const o = new Uint8ClampedArray(d), row = c.width * 4;
    for (let y = 1; y < c.height - 1; y++) for (let x = 1; x < c.width - 1; x++) {
      const i = y * row + x * 4;
      for (let j = 0; j < 3; j++) d[i + j] = o[i + j] * (1 + 4 * a) - a * (o[i + j - 4] + o[i + j + 4] + o[i + j - row] + o[i + j + row]);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

$('#shoot').onclick = () => {
  const v = $('#video');
  if (!v.videoWidth) return toast('Kamera belum siap', true);
  tutupKamera(olah(gambarKe(v, v.videoWidth, v.videoHeight, 1600)));
};
$('#camClose').onclick = () => tutupKamera();
$('#cam').addEventListener('cancel', e => { e.preventDefault(); tutupKamera(); });
$('#galeri').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const img = new Image(); img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { return toast('Gambar tidak bisa dibaca', true); }
  const c = gambarKe(img, img.naturalWidth, img.naturalHeight, 1600);
  URL.revokeObjectURL(img.src);
  if (camMode === 'foto') return tutupKamera(c);
  const code = baca(c);
  code ? tutupKamera(code) : toast('Kode tidak terbaca pada gambar', true);
};
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) tutupKamera(); });

/* ---------- watermark ---------- */
function watermark(c, baris) {
  const ctx = c.getContext('2d'), f = Math.max(14, Math.round(Math.min(c.width, c.height) / 34)), pad = f;
  ctx.font = `600 ${f}px sans-serif`;
  const lines = [];
  for (const t of baris) {
    let line = '';
    for (const word of t.split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > c.width - pad * 2) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  const h = lines.length * f * 1.35 + pad;
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, c.height - h, c.width, h);
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, pad, c.height - h + pad / 2 + i * f * 1.35, c.width - pad * 2));
  return c;
}
