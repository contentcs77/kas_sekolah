let data = { siswa: [], riwayat: [], keluar: [] };

function render() {
  const s = data.siswa, masuk = s.reduce((a, x) => a + x.nominal, 0), keluar = data.keluar.reduce((a, x) => a + x.nominal, 0);
  const bayar = s.filter(x => x.nominal > 0).length;
  $('#stats').innerHTML = [['Total siswa', s.length], ['Sudah bayar', bayar], ['Belum bayar', s.length - bayar], ['Pemasukan', rp(masuk)], ['Pengeluaran', rp(keluar)], ['Saldo kas', rp(masuk - keluar)]]
    .map(([a, b]) => `<div class="stat"><span>${a}</span><b>${b}</b></div>`).join('');
  $('#charts').innerHTML =
    donut('Siswa Pria & Wanita', [{ label: 'Laki-laki', warna: '#1e40af', value: s.filter(x => x.gender === 'L').length }, { label: 'Perempuan', warna: '#db2777', value: s.filter(x => x.gender === 'P').length }]) +
    donut('Sudah & Belum Bayar', [{ label: 'Sudah bayar', warna: '#059669', value: bayar }, { label: 'Belum bayar', warna: '#dc2626', value: s.length - bayar }]) +
    donut('Tahapan Iuran', STATUS.map(st => ({ label: st.label, warna: st.warna, value: s.filter(x => status(x.nominal) === st).length })));
  renderRekap(); renderSiswa();
}
function periodeAktif() {
  const p = $('#periode').value;
  $('#dari').hidden = $('#sampai').hidden = p !== 'custom';
  return rekap(data, ...rentang(p, $('#dari').value, $('#sampai').value));
}
function renderRekap() {
  const r = periodeAktif();
  $('#rekap').innerHTML = `<p class="muted">${periodeTeks(r)}</p><table>
    <tr><td>Saldo awal</td><td class="num">${rp(r.awal)}</td></tr>
    <tr><td>Pemasukan (${r.masuk.length} transaksi)</td><td class="num">${rp(r.totalMasuk)}</td></tr>
    <tr><td>Pengeluaran (${r.keluar.length} transaksi)</td><td class="num">${rp(r.totalKeluar)}</td></tr>
    <tr><th>Saldo akhir</th><th class="num">${rp(r.akhir)}</th></tr></table>` +
    (r.keluar.length ? `<table class="sep"><tr><th>Tanggal</th><th>Pengeluaran</th><th class="num">Jumlah</th></tr>${r.keluar.map(k => `<tr><td>${tgl(k.waktu)}</td><td>${esc(k.keperluan)}</td><td class="num">${rp(k.nominal)}</td></tr>`).join('')}</table>` : '');
}
function renderSiswa() {
  const q = $('#cari').value.toLowerCase(), f = $('#filter').value;
  const list = data.siswa.filter(s => s.nama.toLowerCase().includes(q) && (!f || status(s.nominal).id === f));
  $('#siswa').innerHTML = list.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.nama)}</td><td>${progres(s.nominal)}</td><td class="num">${rp(s.nominal)}</td><td class="num">${s.kali ? s.kali + '×' : '-'}</td><td>${badge(s.nominal)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Tidak ada data</td></tr>';
}

async function muat() {
  try {
    data = (await api('public')).data;
    $('#update').textContent = 'Diperbarui ' + waktu(new Date());
    render();
  } catch (e) { $('#update').textContent = 'Gagal memuat data'; toast(e.message, true); }
}
$('#filter').insertAdjacentHTML('beforeend', STATUS.map(s => `<option value="${s.id}">${s.label}</option>`).join(''));
$('#cari').oninput = $('#filter').onchange = renderSiswa;
$('#periode').onchange = $('#dari').onchange = $('#sampai').onchange = renderRekap;
const ekspor = fn => async e => { const b = e.currentTarget; b.disabled = true; try { unduh(await fn('Berita Acara Laporan KAS', periodeAktif())); } catch (x) { toast(x.message, true); } b.disabled = false; };
$('#xls').onclick = ekspor((j, r) => excelLaporan(j, { ...r, masuk: r.masuk.map(m => ({ ...m, nama: 'Iuran siswa' })) }));
$('#pdf').onclick = ekspor(pdfLaporan);
muat();
setInterval(muat, 5 * 60e3);
