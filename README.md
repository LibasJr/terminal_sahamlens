# SahamLens 0.4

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

## Aturan

Signal mengevaluasi candle terakhir tiap kode. RVOL membandingkan volume dengan rata-rata 20 candle sebelumnya. Prioritas pertama Breakout jika penutupan melampaui high 20 candle sebelumnya dan RVOL minimal 1,5. Berikutnya Volume Spike jika RVOL minimal 2, lalu Momentum jika harga di atas VWAP dan RVOL minimal 1,5. Perubahan interval grafik hanya mengubah tampilan candle. Nilai transaksi dan VWAP memakai estimasi harga penutupan per menit. Persentase dihitung sejak pembukaan data. Ringkasan indeks, sektor, order book dan running trade hanya ilustrasi di mode simulasi.

Kalkulator posisi beli memakai 100 saham per lot, biaya total dan selisih eksekusi per saham yang diisi pengguna. Jurnal menyimpan rencana saja. Strategi belum diuji untuk transaksi riil.

[Lightweight Charts™ © TradingView, Inc.](https://www.tradingview.com/)

