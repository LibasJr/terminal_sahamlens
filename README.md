# SahamLens 0.7

Terminal desktop pribadi berbasis React, TypeScript, Lightweight Charts dan FastAPI. Data bawaan sintetis. Tidak mengirim order.

## Menjalankan di Windows

Gunakan Node.js 24 dan Python 3.14. Jalankan dari folder proyek di PowerShell.

```powershell
npm ci
npm run build
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

Buka http://127.0.0.1:8000 untuk impor. Untuk simulasi tanpa server cukup buka dist/SahamLens.html setelah build. npm run dev hanya untuk UI simulasi. Ctrl+K mencari kode saham. Watchlist dan rencana disimpan per origin browser, sehingga data dari file lokal dan server terpisah.

## Penyimpanan dan uji lintas hari

SQLite berada di .local/market.sqlite3 dan tidak disertakan dalam Git. Candle disimpan berdasarkan sumber, kode dan menit WIB. Impor ulang memperbarui menit yang sama. Sumber tidak dicampur. Data CSV dan hasil unduhan historis tetap ada setelah muat ulang, termasuk data yang tidak lagi ditampilkan di halaman. Waktu internal adalah angka detik jam dinding WIB, bukan instant UTC.

Di Sumber data, pilih 1–12 kode. Unduh 5 sesi Yahoo menyimpan data yang tersedia. Pilih sumber dan jumlah sesi lalu Buka Backtest. Grafik dan scanner historis memakai hari terakhir per kode, sedangkan Backtest memakai semua sesi yang dipilih. Pilih Semua saham dimuat untuk membandingkan keempat variasi. Tanggal antar kode bisa berbeda. EMA dimulai dari close pertama hari tersebut. RSI memakai 14 perubahan awal lalu pemulusan Wilder. Filter EMA dan RSI hanya eksperimen backtest. Hasil per variasi dapat memiliki jumlah transaksi berbeda.

Stockbit dipakai untuk eksekusi manual melalui halaman saham. Tidak ada API akun atau pengiriman order. Preset menggunakan 100 × (keluar × 0,9975 / (masuk × 1,0015) − 1) dikurangi biaya tambahan bps / 100. Default tambahan 0 bps, tanpa meterai dan biaya data. [Biaya Stockbit](https://help.stockbit.com/id/article/transaksi-saham-berapa-biaya-trading-di-stockbit-sekuritas-1lbkyq9/).

## Konektor Invezgo opsional

Gunakan hanya dengan akses Developer Elite dan izin penyimpanan data. [Dokumentasi WebSocket](https://docs.invezgo.com/api-usage/websocket/) dan [Running Trade](https://docs.invezgo.com/api-usage/websocket/running-trade). Koneksi memakai kuota selama backend aktif, termasuk ketika tab ditutup. Jangan mengaktifkan jika belum ingin memakai kuota.

Setel INVEZGO_API_KEY lewat environment privat proses server, INVEZGO_ENABLE=1 dan INVEZGO_CODES=BBCA,BBRI,BMRI,TLKM,ASII sebelum memulai uvicorn dengan satu worker. Jangan memasukkan key ke repo atau frontend. Untuk menonaktifkan, matikan server dan hapus flag sebelum menjalankan kembali. Setelah tersambung pilih Sumber data lalu Pantau Invezgo. Jika terputus, mulai ulang server. Tidak ada fallback Yahoo.

Server menerima transaksi RG saja. Menit awal parsial dibuang, menit berikutnya ditutup setelah toleransi 3 detik menurut jam lokal. Transaksi terlambat yang melewati batas itu dilewati. Antarmuka membaca snapshot server per 2 detik. Tidak ada backfill saat putus. Hanya pesan uji lokal yang sudah divalidasi. Koneksi akun dan latensi bursa belum diuji.

Jalankan python -m unittest test_feed test_data dan npm test untuk menguji penyimpanan, agregasi transaksi, adapter dan strategi.

## Pantau IDX

Buka http://127.0.0.1:8000/?idx=1 setelah menjalankan server atau pilih Sumber data → Pantau IDX. Masukkan hingga 12 kode empat huruf, misalnya BBCA,BBRI,BMRI. IHSG disertakan otomatis. Mode ini mengirim kode ke Yahoo Finance melalui FastAPI lokal. Daftar pilihan berlaku selama sesi halaman.

Endpoint GET /api/market?symbols=BBCA,BBRI mengambil chart Yahoo 1 menit untuk sesi terakhir, menyaring menit yang masih berjalan menurut jam server dan menampilkan waktu awal candle WIB. Browser meminta pembaruan setiap 60 detik selama halaman terbuka. Cache 45 detik untuk data baru, 300 detik untuk candle berumur lebih dari satu jam, dan 120 detik untuk arsip atau kegagalan. Sumber dapat tertunda, direvisi atau dibatasi dan tidak menjamin data real-time. Jam komputer perlu akurat. Tidak ada penyesuaian kalender bursa.

Sinyal per saham dijeda jika umur sejak akhir candle melebihi 120 detik, ada waktu masa depan, atau pembaruan gagal. Butuh 21 menit berurutan termasuk candle terakhir. Ringkasan online hanya mencakup simbol yang berhasil dimuat. Periksa tanggal tiap simbol karena sesi terakhir bisa berbeda. Heatmap menunjukkan saham pantauan, bukan indeks sektoral. Net asing, antrean dan running trade hanya tersedia dalam simulasi.

Uji adapter tanpa koneksi dengan python -m unittest test_feed.

## CSV historis

Pengaturan menerima CSV UTF-8 maksimum 2 MB berisi candle 1 menit yang sudah selesai dalam satu atau beberapa tanggal WIB. Minimal 21 baris per kode, waktu naik tanpa duplikasi, volume dalam saham. Contoh header dan satu baris berikut perlu dilengkapi.

```csv
code,time,open,high,low,close,volume
BBCA,2027-01-04 09:00,9100,9150,9075,9125,100000
```

API lokal memvalidasi data di memori. Muat ulang untuk kembali ke simulasi. Salinan lokal tetap tersimpan. Gunakan data dengan waktu akhir seragam tanpa celah. Aplikasi tidak memeriksa jadwal bursa atau mengisi candle hilang. Jam ditampilkan sesuai teks WIB tanpa konversi zona.

## Pemindaian pasar

Buka http://127.0.0.1:8000/?scanner=1 dan klik **Pindai semua emiten**. Aplikasi membaca kode, nama dan papan dari C:\xampp\htdocs\SahamLens\sahamlens\all.csv. Di komputer lain setel $env:IDX_LIST ke lokasi CSV UTF-8 dengan kolom code,name,listing_board sebelum menjalankan server. File tidak disertakan di repo. Perbarui daftar sendiri bila ada perubahan emiten. Hanya kode empat huruf yang diproses.

Scanner meminta maksimum 24 kode per kelompok dan memakai ulang koneksi HTTP. Mode Pantau tetap membatasi input ke 12 kode. Pemindaian satu putaran berlangsung selama tab terbuka. Jeda membatalkan kelompok yang sedang diproses, Lanjut mengulang kelompok tersebut. Bila ada HTTP 429, tunggu setidaknya dua menit sebelum melanjutkan. Klik jumlah gagal untuk melihat kode yang tidak mengembalikan candle. Data hilang tidak diganti simulasi. Muat ulang halaman menghapus hasil. Gunakan Pantau IDX untuk pembaruan berkala pada daftar kecil.

Snapshot tidak serentak. Waktu tiap kode bisa berbeda dan data awal dapat kedaluwarsa sebelum putaran selesai. Papan Pemantauan Khusus dikecualikan dari sinyal mode pemindaian. Mode Pantau IDX manual dan CSV tidak memiliki metadata papan ini. Ringkasan dan urutan berdasarkan data yang berhasil dimuat, bukan keseluruhan pasar.

## Cakupan data dan backtest

Jika riwayat satu menit kosong, server mencoba harga harian terakhir dari rentang satu bulan, kemudian metadata harga terakhir bertanggal bila ada. Harga referensi ditampilkan terpisah dan tidak mengisi candle intraday. Klik jumlah gagal untuk melihat kode dan alasan. HTTP 404 hanya menyatakan harga tidak tersedia pada penyedia tersebut. Durasi API di layar adalah akumulasi waktu permintaan, di luar jeda dan render.

Di Backtest pilih satu saham atau semua yang dimuat, strategi, durasi dan total biaya pulang-pergi dalam basis poin. Sesi dipisahkan berdasarkan tanggal WIB. Indikator dan posisi direset setiap hari. Gunakan CSV untuk data dari penyedia lain. Yahoo tetap berupa polling. Streaming Invezgo opsional dan memerlukan akun terpisah.

Setiap keputusan memakai candle hingga menit pemicu. Masuk pada open menit berikutnya dan keluar pada close menit terakhir durasi tahan. Tidak ada posisi bersamaan pada kode yang sama. Data berlubang atau volume nol pada masuk/keluar menyebabkan transaksi dilewati. Papan khusus yang teridentifikasi pada mode penuh dan seri terlalu pendek dikecualikan. Sinyal historis tidak menggunakan pemeriksaan usia data live. Volume Spike ikut sebagai hipotesis beli saat memilih Semua, walau pemicunya tidak menentukan arah.

Tanpa preset Stockbit, hasil bersih persen = 100 × (harga keluar / harga masuk − 1) − biaya bps / 100. Profit factor adalah jumlah return positif dibagi nilai absolut jumlah return negatif. Semua transaksi berbobot sama, tanpa alokasi modal, batas likuiditas atau simulasi antrean. Angka tidak mewakili return portofolio. Jangan menganggap satu sesi sebagai validasi strategi.

## Mesin sinyal terminal

engine.ts menghitung satu label per saham dari candle satu menit terakhir, terpisah dari backend sumber. Perlu 21 menit berurutan dan rata-rata volume 20 menit sebelumnya positif. RVOL = volume terakhir dibagi rata-rata tersebut. Urutan prioritas:

1. ORB — candle sebelumnya di atau bawah high 09.00–09.14 WIB, penutupan sekarang di atasnya sebelum pukul 11.00 dan RVOL ≥ 1,5. Rentang harus lengkap. Pemicu paling awal 09.20.
2. Breakout — penutupan melampaui high 20 candle sebelumnya dan RVOL ≥ 1,5.
3. VWAP Reclaim — harga kembali ke atas VWAP setelah sebelumnya di atau bawah VWAP saat itu dan RVOL ≥ 1,2.
4. Volume Spike — RVOL ≥ 2 tanpa syarat arah.
5. Momentum — harga naik dari candle sebelumnya, di atas VWAP dan RVOL ≥ 1,5.

Level batal hanya referensi kondisi, tanpa pelacakan order. Nilai dan VWAP menggunakan estimasi harga penutupan dikali volume. Persentase sejak pembukaan data. Interval grafik tidak mengubah evaluasi. Aturan eksperimental belum diuji profitabilitasnya. Jalankan npm test untuk tes aturan dan python -m unittest test_feed untuk adapter.
Kalkulator posisi beli memakai 100 saham per lot, biaya total dan selisih eksekusi per saham yang diisi pengguna. Jurnal menyimpan rencana saja. Strategi belum diuji untuk transaksi riil.

[Lightweight Charts™ © TradingView, Inc.](https://www.tradingview.com/)




