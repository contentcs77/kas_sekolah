// Dipakai halaman utama dan admin: format, status warna, rekap kas, dan laporan Excel/PDF
const TARIF = 10000, BULAN = 12, TARGET = TARIF * BULAN, SEKOLAH = 'SMP Pasundan 3';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = n => (n < 0 ? '-' : '') + 'Rp' + Math.abs(Number(n) || 0).toLocaleString('id-ID');
const TZ = 'Asia/Jakarta';
const hari = d => d ? new Date(d).toLocaleDateString('en-CA', { timeZone: TZ }) : ''; // YYYY-MM-DD WIB
const tgl = d => d ? new Date(d).toLocaleDateString('id-ID', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }) : '-';
const waktu = d => d ? new Date(d).toLocaleString('id-ID', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
const bulanDibayar = n => Math.min(BULAN, Math.floor(n / TARIF));

const STATUS = [
  { id: 'belum', label: 'Belum Bayar', warna: '#dc2626' },
  { id: 'sudah', label: 'Sudah Bayar (1–5 bln)', warna: '#2563eb' },
  { id: 'separuh', label: '50% ke atas (6–11 bln)', warna: '#d97706' },
  { id: 'lunas', label: 'Lunas (12 bln)', warna: '#059669' },
];
const status = n => STATUS[n <= 0 ? 0 : n >= TARGET ? 3 : n >= TARGET / 2 ? 2 : 1];
const badge = n => `<span class="badge ${status(n).id}">${['Belum Bayar', 'Sudah Bayar', '≥ 50%', 'Lunas'][STATUS.indexOf(status(n))]}</span>`;
const progres = n => `<div>${bulanDibayar(n)}/${BULAN} bln</div><div class="bar"><i style="width:${bulanDibayar(n) / BULAN * 100}%;background:${status(n).warna}"></i></div>`;

function toast(msg, error) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('popover', 'manual'); el.setAttribute('role', 'status'); }
  // Dipindah ke dialog yang terbuka agar pesan tidak tertutup popup
  (document.querySelector('dialog[open]') || document.body).appendChild(el);
  el.textContent = msg; el.className = error ? 'error' : ''; el.hidden = false;
  try { el.showPopover(); } catch {}
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { try { el.hidePopover(); } catch {} el.hidden = true; }, 3800);
}

async function api(path, body) {
  const res = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const data = await res.json().catch(() => ({ success: false, error: 'Server tidak membalas' }));
  if (!data.success) { const e = new Error(data.error || 'Gagal'); e.status = res.status; throw e; }
  return data;
}

function donut(title, parts) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  let at = 0;
  const stops = parts.map(p => { const from = at; at += total ? p.value / total * 100 : 0; return `${p.warna} ${from}% ${at}%`; });
  return `<section class="card"><h2>${esc(title)}</h2><div class="donut-box">
    <div class="donut" style="background:${total ? `conic-gradient(${stops})` : '#e8edf3'}" role="img" aria-label="${esc(title)}"></div>
    <ul class="legend">${parts.map(p => `<li><i style="background:${p.warna}"></i>${esc(p.label)}<b>${total ? Math.round(p.value / total * 100) : 0}% (${p.value})</b></li>`).join('')}</ul>
  </div></section>`;
}

/* ---------- rekap periode ---------- */
// Uang lama yang tercatat di data siswa tanpa rincian waktu dihitung sebagai saldo awal
function rekap(data, dari, sampai) {
  const totalSiswa = data.siswa.reduce((a, s) => a + s.nominal, 0);
  const totalRiwayat = data.riwayat.reduce((a, r) => a + r.nominal, 0);
  const lama = totalSiswa - totalRiwayat;
  const masukSemua = data.riwayat.map(r => ({ ...r, h: hari(r.waktu) }));
  const keluarSemua = data.keluar.map(k => ({ ...k, h: hari(k.waktu) }));
  const dalam = x => (!dari || x.h >= dari) && (!sampai || x.h <= sampai);
  const sebelum = x => dari && x.h < dari;
  const sum = a => a.reduce((t, x) => t + x.nominal, 0);
  const masuk = masukSemua.filter(dalam), keluar = keluarSemua.filter(dalam).sort((a, b) => a.h.localeCompare(b.h));
  const awal = lama + sum(masukSemua.filter(sebelum)) - sum(keluarSemua.filter(sebelum));
  return { dari, sampai, masuk, keluar, awal, totalMasuk: sum(masuk), totalKeluar: sum(keluar), akhir: awal + sum(masuk) - sum(keluar) };
}
function rentang(pilih, a, b) {
  const now = new Date(hari(new Date()) + 'T12:00:00Z'), iso = d => d.toISOString().slice(0, 10);
  if (pilih === 'semua') return ['', ''];
  if (pilih === 'minggu') {
    const s = new Date(now); s.setUTCDate(now.getUTCDate() - (now.getUTCDay() + 6) % 7);
    const e = new Date(s); e.setUTCDate(s.getUTCDate() + 6);
    return [iso(s), iso(e)];
  }
  if (pilih === 'bulan') return [iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 12))), iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 12)))];
  return [a, b];
}
const periodeTeks = r => r.dari || r.sampai ? `${r.dari ? tgl(r.dari) : 'awal'} s/d ${r.sampai ? tgl(r.sampai) : 'sekarang'}` : 'Seluruh transaksi';

/* ---------- ekspor ---------- */
// Library dimuat saat dibutuhkan agar halaman cepat terbuka
const loaded = {};
const script = src => loaded[src] ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = src; s.onload = ok;
  s.onerror = () => { delete loaded[src]; no(new Error('Gagal memuat ' + src)); };
  document.head.appendChild(s);
});
const perluExcel = () => script('/vendor/xlsx.js');
const perluPdf = async () => { await script('/vendor/jspdf.js'); await script('/vendor/autotable.js'); };
const aman = t => /^[=+\-@]/.test(t) ? "'" + t : t;
const namaFile = (judul, r, ext) => `${judul.replace(/ /g, '_')}_${r.dari || 'semua'}_${r.sampai || hari(new Date())}.${ext}`;

async function excelLaporan(judul, r, hanyaKeluar) {
  await perluExcel();
  const wb = XLSX.utils.book_new();
  const sheet = (nama, rows, lebar) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = lebar.map(wch => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, nama); };
  sheet('Ringkasan', [[judul], [SEKOLAH], ['Periode', periodeTeks(r)], [], ['Saldo Awal', r.awal], ['Total Pemasukan', r.totalMasuk], ['Total Pengeluaran', r.totalKeluar], ['Saldo Akhir', r.akhir]], [22, 36]);
  sheet('Pengeluaran', [[judul], [], ['No', 'Tanggal', 'Keperluan', 'Jumlah (Rp)'], ...r.keluar.map((k, i) => [i + 1, k.h, aman(k.keperluan), k.nominal]), ['', '', 'TOTAL', r.totalKeluar]], [5, 13, 60, 16]);
  if (!hanyaKeluar) sheet('Pemasukan', [['Tanggal', 'NIS', 'Nama', 'Jumlah (Rp)'], ...r.masuk.map(m => [m.h, m.nis || '-', aman(m.nama || 'Iuran siswa'), m.nominal]), ['', '', 'TOTAL', r.totalMasuk]], [13, 14, 34, 16]);
  return { name: namaFile(judul, r, 'xlsx'), data: XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }) };
}

// Selalu 1 halaman A4: baris berlebih diringkas, rincian penuh ada di Excel
async function pdfLaporan(judul, r, ttd) {
  await perluPdf();
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold').setFontSize(15).text(judul, 105, 16, { align: 'center' });
  doc.setFontSize(11).text(SEKOLAH, 105, 22, { align: 'center' });
  doc.setFont('helvetica', 'normal').setFontSize(9).text(`Periode: ${periodeTeks(r)}   |   Dicetak: ${waktu(new Date())}`, 105, 28, { align: 'center' });
  doc.setLineWidth(.6).line(14, 31, 196, 31);
  doc.autoTable({
    startY: 35, theme: 'grid', styles: { fontSize: 9, cellPadding: 1.8 }, headStyles: { fillColor: [15, 26, 47] },
    head: [['Saldo Awal', 'Pemasukan', 'Total Pengeluaran', 'Saldo Akhir']],
    body: [[rp(r.awal), rp(r.totalMasuk), rp(r.totalKeluar), rp(r.akhir)]],
  });
  const max = 26;
  let rows = r.keluar.map((k, i) => [i + 1, tgl(k.waktu), k.keperluan.length > 75 ? k.keperluan.slice(0, 72) + '...' : k.keperluan, rp(k.nominal)]);
  if (rows.length > max) {
    const sisa = r.keluar.slice(max - 1);
    rows = [...rows.slice(0, max - 1), ['', '', `${sisa.length} transaksi lainnya (rincian di file Excel)`, rp(sisa.reduce((a, k) => a + k.nominal, 0))]];
  }
  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 5, theme: 'grid', styles: { fontSize: 8, cellPadding: 1.4, overflow: 'ellipsize' }, headStyles: { fillColor: [15, 26, 47] },
    columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 24 }, 3: { cellWidth: 30, halign: 'right' } },
    head: [['No', 'Tanggal', 'Rincian Pengeluaran', 'Jumlah']],
    body: rows.length ? rows : [['', '', 'Tidak ada pengeluaran pada periode ini', '']],
    foot: [['', '', 'TOTAL PENGELUARAN', rp(r.totalKeluar)]], footStyles: { fillColor: [232, 237, 243], textColor: 20 },
  });
  const y = Math.min(doc.lastAutoTable.finalY + 10, 250);
  doc.setFontSize(9);
  [['Mengetahui,', 'Kepala Sekolah', 50], ['Dibuat oleh,', 'Bendahara / Petugas', 160]].forEach(([a, b, x]) => {
    doc.text(a, x, y, { align: 'center' }); doc.text(b, x, y + 5, { align: 'center' });
    doc.text('( ............................ )', x, y + 30, { align: 'center' });
  });
  return { name: namaFile(judul, r, 'pdf'), data: doc.output('datauristring').split(',')[1] };
}

function unduh({ name, data }) {
  const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
  const type = name.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
