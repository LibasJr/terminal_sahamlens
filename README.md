# SahamLens 0.5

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

## Pantau IDX

Buka http://127.0.0.1:8000/?idx=1 setelah menjalankan server atau pilih Sumber data → Pantau IDX. Masukkan hingga 12 kode empat huruf, misalnya BBCA,BBRI,BMRI. IHSG disertakan otomatis. Mode ini mengirim kode ke Yahoo Finance melalui FastAPI lokal. Daftar pilihan berlaku selama sesi halaman.

Endpoint GET /api/market?symbols=BBCA,BBRI mengambil chart Yahoo 1 menit untuk sesi terakhir, menyaring menit yang masih berjalan menurut jam server dan menampilkan waktu awal candle WIB. Browser meminta pembaruan setiap 60 detik selama halaman terbuka. Cache per simbol 45 detik atau 120 detik setelah gagal. Sumber dapat tertunda, direvisi atau dibatasi dan tidak menjamin data real-time. Jam komputer perlu akurat. Tidak ada penyesuaian kalender bursa.

Sinyal per saham dijeda jika umur sejak akhir candle melebihi 120 detik, ada waktu masa depan, atau pembaruan gagal. Butuh 21 menit berurutan termasuk candle terakhir. Ringkasan online hanya mencakup simbol yang berhasil dimuat. Periksa tanggal tiap simbol karena sesi terakhir bisa berbeda. Heatmap menunjukkan saham pantauan, bukan indeks sektoral. Net asing, antrean dan running trade hanya tersedia dalam simulasi.

Uji adapter tanpa koneksi dengan python -m unittest test_feed.

## CSV historis

Pengaturan menerima CSV UTF-8 maksimum 2 MB berisi candle 1 menit yang sudah selesai dalam satu tanggal WIB. Minimal 21 baris per kode, waktu naik tanpa duplikasi, volume dalam saham. Contoh header dan satu baris berikut perlu dilengkapi.

```csv
code,time,open,high,low,close,volume
BBCA,2027-01-04 09:00,9100,9150,9075,9125,100000
```

API lokal memvalidasi data di memori. Muat ulang untuk menghapus impor. Gunakan data dengan waktu akhir seragam tanpa celah. Aplikasi tidak memeriksa jadwal bursa atau mengisi candle hilang. Jam ditampilkan sesuai teks WIB tanpa konversi zona.

## Pemindaian pasar

Buka http://127.0.0.1:8000/?scanner=1 dan klik **Pindai semua emiten**. Aplikasi membaca kode, nama dan papan dari C:\xampp\htdocs\SahamLens\sahamlens\all.csv. Di komputer lain setel $env:IDX_LIST ke lokasi CSV UTF-8 dengan kolom code,name,listing_board sebelum menjalankan server. File tidak disertakan di repo. Perbarui daftar sendiri bila ada perubahan emiten. Hanya kode empat huruf yang diproses.

Browser meminta maksimum 12 kode per kelompok. Pemindaian satu putaran berlangsung selama tab terbuka. Jeda membatalkan kelompok yang sedang diproses, Lanjut mengulang kelompok tersebut. Bila ada HTTP 429, tunggu setidaknya dua menit sebelum melanjutkan. Klik jumlah gagal untuk melihat kode yang tidak mengembalikan candle. Data hilang tidak diganti simulasi. Muat ulang halaman menghapus hasil. Gunakan Pantau IDX untuk pembaruan berkala pada daftar kecil.

Snapshot tidak serentak. Waktu tiap kode bisa berbeda dan data awal dapat kedaluwarsa sebelum putaran selesai. Papan Pemantauan Khusus dikecualikan dari sinyal mode pemindaian. Mode Pantau IDX manual dan CSV tidak memiliki metadata papan ini. Ringkasan dan urutan berdasarkan data yang berhasil dimuat, bukan keseluruhan pasar.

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


