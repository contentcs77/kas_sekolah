let data = { siswa: [], riwayat: [], keluar: [], dokumentasi: [], log: [] };
let keranjang = [], editId = null, fotoNota = '', lokasi = {}, fotoHasil = '';
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2);
const b64 = (canvas, type = 'image/jpeg') => canvas.toDataURL(type, .85).split(',')[1];
const kosong = n => `<tr><td colspan="${n}" class="muted">Belum ada data</td></tr>`;

/* ---------- popup umum ---------- */
function popup(title, html, okText = 'Simpan', onOk) {
  const d = $('#dlg'), form = $('#dlgForm');
  $('#dlgTitle').textContent = title; $('#dlgBody').innerHTML = html; $('#dlgOk').textContent = okText;
  $('#dlgNo').onclick = () => d.close();
  form.onsubmit = async e => {
    e.preventDefault();
    $('#dlgOk').disabled = true;
    try { if (await onOk(new FormData(form)) !== false) d.close(); } catch (x) { gagal(x); }
    $('#dlgOk').disabled = false;
  };
  d.showModal();
}
const yakin = (title, text, ya, fn) => popup(title, `<p>${esc(text)}</p>`, ya, fn);

/* ---------- server ---------- */
function gagal(e) { if (e.status === 401) tampil(false); toast(e.message, true); }
// requestId tetap sama bila tombol diulang, sehingga server tidak mencatat dua kali
const pending = new Map();
async function aksi(action, payload, pesan) {
  const sig = action + JSON.stringify(payload);
  if (!pending.has(sig)) pending.set(sig, uid());
  const r = await api('action', { action, payload, requestId: pending.get(sig) });
  pending.delete(sig);
  if (pesan) toast(pesan);
  await muat();
  return r;
}
async function muat() {
  try {
    data = (await api('data')).data;
    tampil(true);
    $('#update').textContent = 'Diperbarui ' + waktu(new Date());
    render();
  } catch (e) { if (e.status === 401) tampil(false); else { tampil(true); toast(e.message, true); } }
}
function tampil(masuk) {
  $('#app').hidden = $('#logout').hidden = !masuk;
  $('#login').hidden = masuk;
  if (!masuk) { tutupKamera(); if ($('#dlg').open) $('#dlg').close(); }
}

/* ---------- tampilan ---------- */
const jumlahBayar = nis => data.riwayat.filter(r => r.nis === nis).length;
function render() { renderSiswa(); renderRiwayat(); renderKeluar(); renderLain(); renderRingkas(); }

function renderSiswa() {
  const q = $('#cari').value.toLowerCase();
  const list = data.siswa.filter(s => (s.nama + ' ' + s.nis).toLowerCase().includes(q));
  $('#siswa').innerHTML = list.map(s => `<tr><td><b>${esc(s.nama)}</b><div class="muted">${esc(s.nis)} · ${jumlahBayar(s.nis) ? jumlahBayar(s.nis) + '× bayar' : s.nominal ? 'saldo lama' : 'belum bayar'}</div>
    <button class="btn sm" data-a="detail" data-v="${esc(s.nis)}">Detail / Edit</button></td><td>${progres(s.nominal)}</td><td class="num">${rp(s.nominal)}<br>${badge(s.nominal)}</td></tr>`).join('') || kosong(3);
}
const tombol = (edit, hapus, id) => `<button class="btn sm" data-a="${edit}" data-v="${esc(id)}">Edit</button> <button class="btn sm danger" data-a="${hapus}" data-v="${esc(id)}">Hapus</button>`;
function renderRiwayat() {
  $('#riwayat').innerHTML = data.riwayat.slice().reverse().slice(0, 50).map(r => `<tr><td>${waktu(r.waktu)}</td><td>${esc(r.nama)}<div class="muted">${esc(r.nis)}</div></td><td class="num">${rp(r.nominal)}</td><td class="num">${tombol('editSetor', 'hapusSetor', r.id)}</td></tr>`).join('') || kosong(4);
}
function renderKeluar() {
  $('#keluar').innerHTML = data.keluar.slice().reverse().map(k => `<tr><td>${waktu(k.waktu)}</td><td>${esc(k.keperluan)}<div class="muted">${k.ttdPenjual ? '✔ Ditandatangani · ' + esc(k.penjual) : 'Data lama, tanpa tanda tangan'}</div></td><td class="num">${rp(k.nominal)}</td>
    <td class="num">${k.ttdPenjual ? `<button class="btn sm" data-a="nota" data-v="${esc(k.id)}">Nota</button> ` : ''}${tombol('editKeluar', 'hapusKeluar', k.id)}</td></tr>`).join('') || kosong(4);
}
function renderLain() {
  $('#log').innerHTML = data.log.map(l => `<tr><td>${waktu(l.waktu)}<div class="muted">${esc(l.admin)}</div></td><td>${esc(l.aksi)}</td><td>${esc(l.detail)}</td></tr>`).join('') || kosong(3);
  $('#dok').innerHTML = data.dokumentasi.slice().reverse().map(d => `<tr><td>${waktu(d.waktu)}</td><td>${esc(d.kegiatan)}<div class="muted">${esc(d.tempat)}</div></td><td class="num">${/^https:\/\//.test(d.link) ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(d.link)}">Buka</a>` : ''}</td></tr>`).join('') || kosong(3);
  $('#migrasi').hidden = !localStorage.getItem('logPerubahan');
}

/* ---------- setoran ---------- */
const cariSiswa = teks => {
  const t = teks.trim().toLowerCase();
  if (!t) return null;
  const exact = data.siswa.find(s => [s.nis, s.qr, s.nama, `${s.nama} — ${s.nis}`].some(v => v && v.toLowerCase() === t));
  if (exact) return exact;
  const mirip = data.siswa.filter(s => (s.nama + ' ' + s.nis).toLowerCase().includes(t));
  return mirip.length === 1 ? mirip[0] : null;
};
function popupSetor(awal = '') {
  popup('Tambah Setoran', `
    <label for="who">Nama atau NIS</label><input id="who" name="who" list="daftar" value="${esc(awal)}" autocomplete="off" required>
    <datalist id="daftar">${data.siswa.map(s => `<option value="${esc(s.nama)} — ${esc(s.nis)}">`).join('')}</datalist>
    <button type="button" class="btn" id="scanSiswa" style="margin-top:8px">📷 Scan QR absensi</button>
    <p class="muted sep" id="infoSiswa">Pilih siswa terlebih dahulu.</p>
    <label for="nom">Nominal (kelipatan Rp10.000)</label><input id="nom" name="nominal" type="number" inputmode="numeric" min="10000" step="10000" required>
    <div class="row" style="margin-top:8px">${[1, 2, 3, 5, 12].map(n => `<button type="button" class="btn sm" data-n="${n}">${n} bln</button>`).join('')}</div>`,
    'Simpan setoran', async f => {
      const s = cariSiswa(f.get('who'));
      if (!s) { toast('Siswa tidak ditemukan, atau nama cocok dengan lebih dari satu siswa', true); return false; }
      const n = Number(f.get('nominal'));
      await aksi('addSetoran', { nis: s.nis, nominal: n }, `${s.nama}: ${rp(n)} tersimpan`);
    });
  const info = () => {
    const s = cariSiswa($('#who').value);
    $('#infoSiswa').innerHTML = s ? `<b>${esc(s.nama)}</b> (${esc(s.nis)})<br>Sudah ${jumlahBayar(s.nis)}× bayar = ${bulanDibayar(s.nominal)} bulan ${badge(s.nominal)}<br>Sisa tagihan ${rp(Math.max(0, TARGET - s.nominal))}` : 'Pilih siswa terlebih dahulu.';
    $('#nom').max = s ? Math.max(0, TARGET - s.nominal) : TARGET;
  };
  $('#who').oninput = info; info();
  document.querySelectorAll('[data-n]').forEach(b => b.onclick = () => {
    const s = cariSiswa($('#who').value);
    $('#nom').value = Math.min(b.dataset.n * TARIF, s ? Math.max(0, TARGET - s.nominal) : TARGET);
  });
  $('#scanSiswa').onclick = async () => {
    const code = await bukaKamera('scan', 'Arahkan ke QR absensi');
    if (!code) return;
    const s = cariSiswa(code);
    if (!s) return toast('Kode "' + code + '" belum terdaftar. Isi kolom QR pada data siswa.', true);
    $('#who').value = `${s.nama} — ${s.nis}`; info();
  };
}
function popupSiswa(s) {
  popup(s ? 'Edit Siswa' : 'Siswa Baru', `
    <label>NIS</label><input name="nis" value="${esc(s?.nis)}" required>
    <label>Nama</label><input name="nama" value="${esc(s?.nama)}" required>
    <label>Gender</label><select name="gender"><option value="L">Laki-laki</option><option value="P" ${s?.gender === 'P' ? 'selected' : ''}>Perempuan</option></select>
    <label>Isi kode QR absensi (kosongkan bila berisi NIS)</label><input name="qr" value="${esc(s?.qr)}">`,
    'Simpan', f => aksi(s ? 'editSiswa' : 'addSiswa', { ...Object.fromEntries(f), oldNis: s?.nis }, 'Data siswa tersimpan'));
}
function popupDetail(s) {
  const r = data.riwayat.filter(x => x.nis === s.nis);
  const lama = s.nominal - r.reduce((a, x) => a + x.nominal, 0);
  let total = lama;
  popup(s.nama, `<p>${esc(s.nis)} ${badge(s.nominal)}</p><p><b>${r.length}× pembayaran</b> · ${bulanDibayar(s.nominal)} bulan · ${rp(s.nominal)}</p>
    ${lama > 0 ? `<p class="muted">Termasuk ${rp(lama)} saldo lama tanpa rincian waktu.</p>` : ''}
    <div class="scroll sep"><table><tr><th>Ke</th><th>Waktu</th><th class="num">Bayar</th><th class="num">Total bulan</th></tr>${r.map((x, i) => `<tr><td>${i + 1}</td><td>${waktu(x.waktu)}</td><td class="num">${rp(x.nominal)}</td><td class="num">${bulanDibayar(total += x.nominal)}</td></tr>`).join('') || kosong(4)}</table></div>
    <div class="row sep"><button type="button" class="btn sm" id="dSetor">+ Setoran</button><button type="button" class="btn sm" id="dEdit">Edit siswa</button><button type="button" class="btn sm danger" id="dHapus">Hapus siswa</button></div>`,
    'Tutup', () => {});
  const ganti = fn => () => { $('#dlg').close(); fn(); };
  $('#dSetor').onclick = ganti(() => popupSetor(`${s.nama} — ${s.nis}`));
  $('#dEdit').onclick = ganti(() => popupSiswa(s));
  $('#dHapus').onclick = ganti(() => yakin('Hapus siswa?', `${s.nama} (${s.nis})`, 'Ya, hapus', () => aksi('deleteSiswa', { nis: s.nis }, 'Siswa dihapus')));
}

/* ---------- belanja ---------- */
function popupItem(item = {}, index = -1) {
  popup('Data Barang', `
    <label>Kode</label><input name="kode" value="${esc(item.kode)}" readonly placeholder="Terisi otomatis dari scan">
    <label>Nama produk</label><input name="nama" value="${esc(item.nama)}" required>
    <label>Qty</label><input name="qty" id="iQty" type="number" inputmode="numeric" min="1" step="1" value="${item.qty || 1}" required>
    <label>Nama toko</label><input name="toko" value="${esc(item.toko ?? keranjang.at(-1)?.toko)}" required>
    <label>Harga satuan (Rp)</label><input name="harga" id="iHarga" type="number" inputmode="numeric" min="1" step="1" value="${item.harga || ''}" required>
    <p class="sep">Jumlah: <b id="iTotal"></b></p>`,
    'Masukkan', f => {
      const x = Object.fromEntries(f); x.qty = Number(x.qty); x.harga = Number(x.harga);
      index < 0 ? keranjang.push(x) : keranjang[index] = x;
      renderKeranjang(true);
    });
  const hitung = () => { $('#iTotal').textContent = rp($('#iQty').value * $('#iHarga').value); };
  $('#iQty').oninput = $('#iHarga').oninput = hitung; hitung();
}
// Isi nota berubah = tanda tangan harus diulang
function renderKeranjang(berubah) {
  if (berubah) Object.values(pads).forEach(p => p.clear());
  $('#keranjang').innerHTML = keranjang.map((x, i) => `<tr><td>${esc(x.nama)}<div class="muted">${esc(x.toko)}${x.kode ? ' · ' + esc(x.kode) : ''}</div></td><td class="num">${x.qty} × ${rp(x.harga)}</td><td class="num">${rp(x.qty * x.harga)}</td>
    <td class="num">${tombol('editItem', 'hapusItem', i)}</td></tr>`).join('')
    + (keranjang.length ? `<tr><th colspan="2">Total</th><th class="num">${rp(keranjang.reduce((a, x) => a + x.qty * x.harga, 0))}</th><th></th></tr>` : kosong(4));
}
function tandaTangan(canvas) {
  let draw = false, used = false;
  const ctx = canvas.getContext('2d');
  canvas.width = 600; canvas.height = 260;
  const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
  canvas.onpointerdown = e => { e.preventDefault(); draw = true; canvas.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); };
  canvas.onpointermove = e => { if (!draw) return; used = true; ctx.lineWidth = 4; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#0f1a2f'; ctx.lineTo(...pos(e)); ctx.stroke(); };
  canvas.onpointerup = canvas.onpointercancel = () => { draw = false; };
  return { get used() { return used; }, clear() { ctx.clearRect(0, 0, 600, 260); used = false; }, data: () => b64(canvas, 'image/png') };
}
const pads = { ttd1: tandaTangan($('#ttd1')), ttd2: tandaTangan($('#ttd2')) };
function resetBelanja() {
  keranjang = []; editId = null; fotoNota = ''; $('#penjual').value = '';
  $('#notaInfo').textContent = 'Belum ada foto';
  $('#judulBelanja').textContent = 'Transaksi Pembelian Perlengkapan';
  $('#fotoNota').disabled = false;
  renderKeranjang(true);
}
function editKeluar(k) {
  editId = k.id; $('#penjual').value = k.penjual;
  keranjang = k.detail.length
    ? k.detail.map(d => ({ kode: d.kode || '', nama: d.nama || d.deskripsi, qty: d.qty || 1, toko: d.toko || '-', harga: d.harga || d.nominal || d.jumlah }))
    : [{ kode: '', nama: k.keperluan, qty: 1, toko: '-', harga: k.nominal }];
  $('#judulBelanja').textContent = 'Edit transaksi ' + tgl(k.waktu) + ' (tanda tangan ulang)';
  $('#fotoNota').disabled = true; $('#notaInfo').textContent = 'Foto lama dipertahankan';
  renderKeranjang(true); window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function simpanBelanja(e) {
  const btn = e.currentTarget;
  const penjual = $('#penjual').value.trim();
  if (!keranjang.length) return toast('Belum ada barang', true);
  if (!penjual) return toast('Isi nama penjual', true);
  if (!pads.ttd1.used || !pads.ttd2.used) return toast('Transaksi belum lengkap: kedua pihak wajib tanda tangan', true);
  btn.disabled = true;
  try {
    await aksi(editId ? 'editBelanja' : 'addBelanja', { id: editId, items: keranjang, penjual, ttdPembeli: pads.ttd1.data(), ttdPenjual: pads.ttd2.data(), foto: fotoNota }, 'Transaksi tersimpan');
    resetBelanja();
  } catch (x) { gagal(x); }
  btn.disabled = false;
}
async function nota(k) {
  toast('Menyiapkan nota…');
  const [a, b] = await Promise.all([k.ttdPembeli, k.ttdPenjual].map(id => api('action', { action: 'getFile', payload: { id } })));
  await perluPdf();
  const doc = new jspdf.jsPDF();
  doc.setFont('helvetica', 'bold').setFontSize(14).text('Bukti Pembelian Perlengkapan', 105, 18, { align: 'center' });
  doc.setFont('helvetica', 'normal').setFontSize(10).text(`${SEKOLAH} · ${waktu(k.waktu)}`, 105, 24, { align: 'center' });
  doc.autoTable({ startY: 30, theme: 'grid', head: [['Kode', 'Produk', 'Toko', 'Qty', 'Harga', 'Jumlah']], headStyles: { fillColor: [15, 26, 47] },
    body: k.detail.map(d => [d.kode || '-', d.nama, d.toko, d.qty, rp(d.harga), rp(d.jumlah)]), foot: [['', '', '', '', 'TOTAL', rp(k.nominal)]] });
  let y = doc.lastAutoTable.finalY + 12;
  if (y > 240) { doc.addPage(); y = 20; }
  [['Pembeli', k.petugas, a.data, 55], ['Penjual', k.penjual, b.data, 155]].forEach(([label, nama, img, x]) => {
    doc.text(label, x, y, { align: 'center' }); doc.addImage(img, 'PNG', x - 30, y + 2, 60, 26); doc.text(`( ${nama} )`, x, y + 34, { align: 'center' });
  });
  unduh({ name: `Nota_${hari(k.waktu)}_${k.id.slice(0, 6)}.pdf`, data: doc.output('datauristring').split(',')[1] });
}

/* ---------- dokumentasi ---------- */
function ambilLokasi() {
  if (!navigator.geolocation) return toast('GPS tidak tersedia', true);
  $('#koordinat').textContent = 'Mencari lokasi…';
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    lokasi = { lat: coords.latitude, lon: coords.longitude };
    $('#koordinat').textContent = `${lokasi.lat.toFixed(6)}, ${lokasi.lon.toFixed(6)} (±${Math.round(coords.accuracy)} m)`;
    try { $('#tempat').value = (await api(`geocode?lat=${lokasi.lat}&lon=${lokasi.lon}`)).tempat; }
    catch (e) { toast(e.message + '. Ketik nama tempat manual.', true); }
  }, () => { $('#koordinat').textContent = ''; toast('Izin lokasi ditolak / GPS gagal. Ketik nama tempat manual.', true); }, { enableHighAccuracy: true, timeout: 15000 });
}
async function ambilKegiatan() {
  const kegiatan = $('#kegiatan').value.trim(), tempat = $('#tempat').value.trim();
  if (!kegiatan || !tempat) return toast('Isi nama kegiatan dan nama tempat dulu', true);
  const c = await bukaKamera('foto', 'Foto kegiatan');
  if (!c) return;
  const baris = [`Nama kegiatan : ${kegiatan}`, `Waktu dan tanggal : ${waktu(new Date())} WIB`, `Nama tempat : ${tempat}`];
  if ($('#namaUser').value.trim()) baris.push(`Nama user : ${$('#namaUser').value.trim()}`);
  if ($('#info').value.trim()) baris.push(`Info : ${$('#info').value.trim()}`);
  watermark(c, baris);
  fotoHasil = c.toDataURL('image/jpeg', .85);
  $('#hasilImg').src = fotoHasil; $('#hasil').hidden = false; $('#simpanFoto').disabled = false;
}

/* ---------- laporan ---------- */
function pilihan() {
  const p = $('#periode').value;
  $('#dari').hidden = $('#sampai').hidden = p !== 'custom';
  return { keluar: $('#jenis').value === 'keluar', r: rekap(data, ...rentang(p, $('#dari').value, $('#sampai').value)) };
}
function renderRingkas() {
  const { r } = pilihan();
  $('#ringkas').innerHTML = `${periodeTeks(r)}<br>Saldo awal <b>${rp(r.awal)}</b> · Pengeluaran <b>${rp(r.totalKeluar)}</b> · Saldo akhir <b>${rp(r.akhir)}</b>`;
}
async function ekspor(e) {
  const btn = e.currentTarget, { keluar, r } = pilihan();
  const judul = keluar ? 'laporan Pengeluaran Kas Sekolah' : 'Berita Acara Laporan KAS';
  btn.disabled = true;
  try {
    const file = btn.dataset.ekspor === 'pdf' ? await pdfLaporan(judul, r) : await excelLaporan(judul, r, keluar);
    if ('drive' in btn.dataset) await aksi('uploadLaporan', file, 'Tersimpan di Google Drive');
    else unduh(file);
  } catch (x) { gagal(x); }
  btn.disabled = false;
}

/* ---------- event ---------- */
const byId = id => data.keluar.find(k => k.id === id);
const setoran = id => data.riwayat.find(r => r.id === id);
const klik = {
  detail: nis => popupDetail(data.siswa.find(s => s.nis === nis)),
  editSetor: id => { const r = setoran(id); popup('Edit Setoran', `<p>${esc(r.nama)} · ${waktu(r.waktu)}</p><label>Jumlah rupiah</label><input name="nominal" type="number" min="10000" step="10000" value="${r.nominal}" required>`, 'Simpan', f => aksi('editSetoran', { id, nominal: Number(f.get('nominal')) }, 'Setoran diperbarui')); },
  hapusSetor: id => { const r = setoran(id); yakin('Hapus setoran?', `${r.nama} ${rp(r.nominal)} (${waktu(r.waktu)})`, 'Ya, hapus', () => aksi('deleteSetoran', { id }, 'Setoran dihapus')); },
  editKeluar: id => editKeluar(byId(id)),
  hapusKeluar: id => { const k = byId(id); yakin('Hapus pengeluaran?', `${k.keperluan} = ${rp(k.nominal)}`, 'Ya, hapus', () => aksi('deleteBelanja', { id }, 'Pengeluaran dihapus')); },
  nota: id => nota(byId(id)).catch(gagal),
  editItem: i => popupItem(keranjang[i], Number(i)),
  hapusItem: i => { keranjang.splice(Number(i), 1); renderKeranjang(true); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) klik[b.dataset.a](b.dataset.v); });

function bukaTab(nama) {
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === nama));
  document.querySelectorAll('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== nama);
}
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => bukaTab(b.dataset.tab));
document.querySelectorAll('[data-clear]').forEach(b => b.onclick = () => pads[b.dataset.clear].clear());
document.querySelectorAll('[data-ekspor]').forEach(b => b.onclick = ekspor);
document.querySelectorAll('[data-cam]').forEach(el => {
  el.value = camSet()[el.dataset.cam];
  el.onchange = () => localStorage.setItem(CAM_KEY, JSON.stringify({ ...camSet(), [el.dataset.cam]: el.value }));
});

$('#login').onsubmit = async e => {
  e.preventDefault();
  try { await api('login', { user: $('#user').value.trim(), pass: $('#pass').value }); $('#pass').value = ''; await muat(); }
  catch (x) { toast(x.message, true); }
};
$('#logout').onclick = async () => { await api('logout', {}).catch(() => {}); location.reload(); };
$('#cari').oninput = renderSiswa;
$('#fab').onclick = () => popupSetor();
$('#siswaBaru').onclick = () => popupSiswa();
$('#scanProduk').onclick = async () => {
  const code = await bukaKamera('scan', 'Arahkan ke barcode / QR produk');
  if (!code) return;
  const sama = keranjang.findIndex(x => x.kode === code);
  if (sama >= 0) return popupItem({ ...keranjang[sama], qty: keranjang[sama].qty + 1 }, sama);
  const pernah = data.keluar.flatMap(k => k.detail).reverse().find(d => d.kode === code);
  popupItem(pernah ? { ...pernah, qty: 1 } : { kode: code });
};
$('#itemManual').onclick = () => popupItem();
$('#fotoNota').onclick = async () => {
  const c = await bukaKamera('foto', 'Foto nota / barang');
  if (c) { fotoNota = b64(c); $('#notaInfo').textContent = '✔ Foto siap disimpan'; }
};
$('#simpanBelanja').onclick = simpanBelanja;
$('#batalBelanja').onclick = resetBelanja;
$('#gps').onclick = ambilLokasi;
$('#ambilKegiatan').onclick = ambilKegiatan;
$('#simpanFoto').onclick = async e => {
  const btn = e.currentTarget; btn.disabled = true;
  try { await aksi('addDokumentasi', { foto: fotoHasil.split(',')[1], kegiatan: $('#kegiatan').value, tempat: $('#tempat').value, user: $('#namaUser').value, info: $('#info').value, ...lokasi }, 'Foto tersimpan di Drive'); }
  catch (x) { gagal(x); btn.disabled = false; }
};
$('#unduhFoto').onclick = () => { const a = document.createElement('a'); a.href = fotoHasil; a.download = `kegiatan-${hari(new Date())}.jpg`; a.click(); };
$('#periode').onchange = $('#jenis').onchange = $('#dari').onchange = $('#sampai').onchange = renderRingkas;
$('#file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    await perluExcel();
    const wb = XLSX.read(await file.arrayBuffer());
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { raw: false }).map(r => ({
      nis: r.NIS || r.nis, nama: r.Nama || r['Nama Siswa'] || r.nama, gender: String(r.Gender || r['L/P'] || 'L').trim().toUpperCase().startsWith('P') ? 'P' : 'L', qr: r.QR || r.qr || '',
    })).filter(r => r.nis && r.nama);
    if (!rows.length) return toast('Tidak ada baris valid', true);
    yakin('Import siswa?', `${rows.length} baris akan diperiksa. Siswa yang sudah ada dilewati.`, 'Import', async () => { const x = await aksi('importSiswa', { rows }); toast(`${x.added ?? 0} siswa baru ditambahkan`); });
  } catch (x) { toast('Gagal membaca file: ' + x.message, true); }
};
$('#logXls').onclick = async () => {
  await perluExcel();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.log.map(l => ({ Waktu: waktu(l.waktu), Admin: l.admin, Aksi: l.aksi, Detail: aman(l.detail) }))), 'Log');
  XLSX.writeFile(wb, `Log_Histori_${hari(new Date())}.xlsx`);
};
$('#migrasi').onclick = async () => {
  try {
    const rows = JSON.parse(localStorage.getItem('logPerubahan') || '[]');
    const r = await aksi('migrasiLog', { rows });
    toast(`${r.added ?? 0} log lama dipindahkan`);
  } catch (x) { gagal(x); }
};
// Reset hanya mengembalikan perangkat ini; data kas di server tidak disentuh
$('#reset').onclick = () => yakin('Reset perangkat ini?', 'Pengaturan kamera, draf transaksi, dan sesi login di perangkat ini dikembalikan ke awal. Data kas dan histori TIDAK dihapus.', 'Ya, reset', async () => {
  localStorage.removeItem(CAM_KEY);
  await api('logout', {}).catch(() => {});
  location.reload();
});

bukaTab('setor');
renderKeranjang();
muat();
