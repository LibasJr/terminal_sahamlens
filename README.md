# SahamLens 0.19

## Riwayat Job, Audit Jurnal, dan Radar Harian

**Admin & Monitoring → Riwayat Job** menampilkan putaran aktual sinkron harga dan fundamental serta pembaruan jurnal dan radar yang menghasilkan perubahan. Riwayat disimpan di SQLite sejak fitur diaktifkan. Putaran jurnal tanpa perubahan tidak menambah baris. Penghitung untuk harga dan fundamental memakai simbol yang diproses. Penghitung jurnal memakai hasil horizon yang diperbarui.

**Audit Jurnal Sinyal** memakai rencana asli dari Riset Harian. Filter tersedia per sesi acuan, kode, status dan H+1/H+3/H+5. Neto memakai biaya yang tersimpan saat rencana diterbitkan. Rencana kas dan hasil yang menunggu data tetap tampil.

**Radar Harian** memakai aturan Pullback, Breakout dan Mean Reversion yang sudah ada. Radar membekukan daftar dari arsip penutupan berdasarkan sesi IHSG, dan mendukung tampilan dengan filter pasar atau riset tanpa filter. Scanner tersedia melalui pintasan Admin dan Radar.

## Rencana Sesi dan jurnal validasi

Buka **Riset Harian** untuk melihat rencana otomatis dari penutupan Yahoo di SQLite. Server memeriksa arsip setiap dua menit dengan Node.js 24. Setelah minimal 70% master emiten selaras dengan sesi IHSG, terminal menyimpan satu rencana per penutupan. Rencana memakai daftar Mean reversion + filter yang sama dengan evaluasi terminal. Pasar bearish atau kandidat kurang dari lima tercatat sebagai kas. Daftar rencana menampilkan 30 penutupan terakhir dan mempertahankan versi formula, biaya, waktu terbit, serta kandidat asli.

H+1 adalah sesi IHSG pertama setelah tanggal acuan. Jurnal memakai harga buka H+1 untuk masuk dan harga tutup H+1, H+3, atau H+5 untuk keluar. Fee beli 0,15%, jual 0,25%, dan slippage 0,10% per sisi. Batas risiko 2 ATR di rencana adalah referensi, sedangkan jurnal memakai horizon tetap. Jika rencana terbit setelah sesi masuk dimulai atau harga acuan berubah akibat koreksi arsip, hasil ditahan. Candle yang belum tersedia atau bervolume nol dapat diperiksa kembali pada sinkronisasi berikutnya. Return berbasis harga dan biaya simulasi.

## Sinkronisasi fundamental otomatis

Server lokal mengambil laporan tahunan dari Yahoo Finance dalam batch maksimal 16 emiten setiap 20 menit. Emiten yang berhasil diperiksa masuk antrean lagi setelah 24 jam. Cakupan penuh bergantung pada jumlah emiten dan respons Yahoo. Saat Yahoo membatasi permintaan, batch berikutnya menunggu 2 jam. Snapshot terakhir yang berhasil tetap tersedia saat sumber gagal. Waktu pengambilan Yahoo dicatat sebagai waktu observasi.

Letakkan ekspor laporan bertanggal publikasi di `.local/fundamental-inbox` dalam format CSV dari **Arsip Fundamental → Unduh template**. Atur `LENS_FUNDAMENTAL_INBOX` untuk folder lain atau `LENS_LEGACY_FUNDAMENTAL_CSV` untuk satu ekspor tetap dari SahamLens lama. Sinkronisasi membaca berkas sumber dan menambahkan versi valid tanpa mengubah berkas. Data Yahoo terkini dan rasio historis lama tidak otomatis menjadi bukti tanggal publikasi. Angka induk dan tautan bukti tetap diperlukan untuk kalibrasi historis.

### Cron di VPS Linux

Jalankan server dan cron dari checkout Terminal SahamLens yang sama dengan akun layanan yang sama. Interpreter dari `.venv/bin/python` memakai dependensi pada `requirements.txt`. Folder `.local` pada checkout itu menyimpan SQLite, master emiten dan laporan privat. Pastikan master tersedia sebelum pemeriksaan pertama.

```sh
sh deploy/install-fundamental-cron.sh --print
sh deploy/install-fundamental-cron.sh
crontab -l
```

Installer menambahkan atau memperbarui satu baris milik Terminal SahamLens pada crontab akun saat ini. Entri lain dipertahankan. Cron memeriksa antrean tiap menit. SQLite mengizinkan satu batch setiap 20 menit atau sesuai jeda Yahoo. Job yang berjalan mencatat keluaran ke `.local/fundamental-sync.log`. Periksa log dan status sinkronisasi setelah putaran perdana. Untuk VPS dengan pengaturan server privat, set `LENS_FUNDAMENTAL_SCHEDULER=cron` pada proses server agar pemicu internal berhenti. Mode publik sudah memakai pemicu eksternal untuk job fundamental. Server lokal memakai pemicu internal secara default.

Jika ekspor lama berada di luar inbox default, isi `.local/fundamental-cron.env` dengan penetapan variabel shell, misalnya `LENS_LEGACY_FUNDAMENTAL_CSV='/srv/exports/fundamental-published.csv'`. Simpan pengaturan itu di VPS. Cron membaca laporan yang memenuhi format arsip dan memakai mekanisme SQLite yang sama untuk jeda Yahoo serta penguncian batch.

Untuk penggantian SahamLens lama, verifikasi Terminal SahamLens dan impor sumber lebih dulu. Pada saat alih layanan, nonaktifkan entri fundamental lama yang memang digantikan. Pertahankan job pembuat ekspor selama Terminal SahamLens masih membutuhkannya. Installer hanya mengelola baris cron fundamental Terminal SahamLens.

## Arsip publikasi fundamental

Menu **Admin & Monitoring → Arsip fundamental** menyimpan versi laporan tahunan per kode, akhir tahun buku, dan tanggal publikasi di SQLite. Gunakan angka laba dan ekuitas yang diatribusikan kepada pemilik entitas induk dalam unit penuh. Sertakan URL laporan dan bukti tanggal publikasi. Kolom template memakai tanggal ISO YYYY-MM-DD dan nominal tanpa pemisah ribuan.

Impor melalui menu dengan sesi masuk lokal, atau jalankan `python fundamental_archive.py path/ke/berkas.csv` dengan lingkungan Python server. Untuk dataset awal ASII dan BBCA dari publikasi emiten, jalankan `python fundamental_archive.py --seed` setelah master emiten tersedia. Impor ulang versi identik aman. Isi berbeda pada kunci versi yang sama membatalkan batch. Versi revisi dengan tanggal publikasi baru disimpan terpisah.

Di **Kalibrasi skor**, pilih **Gabungan**. Formula terminal menggunakan 65% teknikal dan 35% fundamental. Versi laporan baru digunakan setelah tanggal publikasinya karena jam rilis tidak tercatat. Angka pembanding mengambil tanggal publikasi dokumen tempat angka tersebut muncul. Pilihan **Teknikal · sampel gabungan yang sama** memakai emiten, tanggal, dan hasil H+5 yang sama untuk perbandingan. Cakupan dataset awal hanya dua emiten.

## Mulai Demo Trade

Buka **Demo Trade** → **Aktifkan email lama** atau **Daftar akun baru**. Keduanya memverifikasi kepemilikan email melalui OTP. Kirim ulang terkunci 60 detik setelah permintaan diterima; pengguna aktif pilih **Masuk**. Kirim OTP ke email, isi 6 digit dan kata sandi baru (minimal 10 karakter), simpan kode pemulihan. OTP berlaku 5 menit, maksimal 5 percobaan, jeda 60 detik. Pengguna terminal lokal lama tetap masuk dengan nama pengguna. Akun email terpisah mulai Rp100 juta virtual.

Konfigurasi server saja: LENS_OTP_KEY acak minimal 32 byte serta LENS_SMTP_HOST, LENS_SMTP_FROM, LENS_SMTP_USER, LENS_SMTP_PASSWORD (LENS_SMTP_PORT: 465 TLS implisit atau 587 STARTTLS wajib). Jangan simpan rahasia dalam repo. Akses tetap loopback; sebelum produksi wajib uji pengiriman nyata, HTTPS, cookie Secure, pembatasan trafik dan kontrol akses seluruh API.

Impor email setelah inisialisasi server: dari lingkungan aman, satu alamat per baris tanpa header via stdin ke `python3 enrollment.py` untuk pratinjau. Rekonsiliasi jumlah, duplikasi, status akun nonaktif dan alamat tidak valid dengan sumber sebelum persetujuan migrasi dan backup. `--apply` hanya menambahkan email menunggu aktivasi atau diblokir; tidak menimpa akun atau menyalin sandi, hak akses, saldo maupun sesi. Jangan masukkan daftar ke Git.

Akun lama perlu membuat kode melalui **Akun → Buat kode pemulihan** saat masih bisa masuk. Jika lupa, pilih **Lupa kata sandi?**, isi nama pengguna, kode dan kata sandi baru. Setelah berhasil, semua sesi lama berakhir. Simpan kode pengganti. Pemulihan hanya tersedia jika Anda memiliki kode yang masih berlaku. Tidak ada email atau akun sekuritas yang terhubung.

## Pesanan dan grafik

- Pilih **Tunggu harga pilihan (limit)** untuk membeli di harga pilihan atau lebih rendah, atau menjual di harga pilihan atau lebih tinggi. Kas untuk membeli dan lot untuk menjual disisihkan. Lihat atau batalkan di **Pesanan**. Harga tutup langsung tetap tersedia.
- Di **Posisi terbuka → Atur**, isi batas rugi, target atau trailing stop. Simpan untuk mulai memantau seluruh posisi. Kosongkan semua dan simpan untuk mematikan. Posisi v0.18 tetap manual sampai Anda mengaktifkan aturan. Pembelian dengan aturan baru memperbarui perlindungan seluruh posisi saat terisi.
- Sebelum pukul 09.00 WIB pesanan bisa mulai hari itu. Setelahnya pesanan berlaku mulai sesi berikutnya. Server mengecek sinkronisasi Yahoo setelah pukul 17.00 WIB pada hari kerja. Jika server mati, sinkronkan riwayat ketika kembali. Setelah pembelian limit, batas otomatis aktif paling cepat sesi berikutnya. Harga menyentuh batas dianggap cukup untuk mengisi seluruh order. Jika melewati batas saat buka, pakai harga buka. Tidak ada simulasi antrean. Hari tanpa candle valid dilewati.
- Trailing stop dihitung dari harga acuan awal dan penutupan tertinggi berikutnya. Batas hanya naik, efektif sesi berikutnya. Bila batas rugi dan target tersentuh dan urutannya tidak diketahui, batas rugi didahulukan. Jual otomatis menutup seluruh posisi dan membatalkan pesanan lain pada kode itu. Riwayat memuat alasan eksekusi.
- Grafik menghitung kas dan nilai pasar saham mulai saat fitur aktif. Satu titik terakhir per sesi, dibandingkan dengan modal awal. Tidak ada rekonstruksi transaksi lama. Grafik Teknikal kini memakai satu chart untuk semua rentang waktu dan ringkasan sesi di bawahnya.

## SahamLens 0.18

## Demo Trade

Jalankan di 127.0.0.1. Sesi berlaku delapan jam; login baru menggantikan sesi akun tersebut. Lindungi seluruh .local/ termasuk market.sqlite3 dan wallets/ saat backup; jangan publikasikan database.

Saldo awal Rp100.000.000 virtual. Beli atau jual dalam lot berisi 100 saham. Harga acuan adalah penutupan Yahoo terakhir yang tersedia untuk sesi IHSG tersebut. Lihat tanggalnya sebelum transaksi. Harga yang berubah atau tidak tersedia membuat order ditolak. Simulasi langsung mencatat transaksi tanpa mengirim order ke broker. Fee simulasi beli 0,15%, jual 0,25%, ditambah slippage 0,10% per sisi. Biaya masuk termasuk dalam harga rata-rata. Nilai posisi terbuka memakai harga penutupan sebelum biaya jual. Pada versi 0.18, SL dan TP manual hanya penanda visual. Riwayat menampilkan 100 transaksi terakhir.

## Validasi 2027

Gunakan Node.js 24 dan server Python yang tetap berjalan. Pada 2027, server mencoba sinkronisasi Yahoo sekali per hari Senin sampai Jumat mulai pukul 17.00 WIB. Setiap menit server mengecek arsip untuk sesi baru. Jika server mati, perbarui riwayat melalui Scanner saat kembali. Sesi yang diproses belakangan merupakan pemutaran ulang data historis. Periksa status di Demo Trade → Validasi 2027. Jika cakupan terlalu rendah atau candle posisi hilang, proses menunggu data lengkap. Belum ada hasil sampai tersedia sesi 2027. Arsip lama hanya dipakai untuk indikator.

Empat akun terpisah, masing-masing Rp10 juta, mengikuti parameter v0.17. Tiga memakai Dasar + filter dengan limit 0,5 ATR dan trailing stop 1 / 1,5 / 2 ATR. Satu memakai Koreksi volume rendah dengan limit 1 ATR dan stop 2 ATR. Setiap lima sesi pilih lima saham, risiko 0,5% per posisi, alokasi maksimal 20%. Limit berlaku sesi berikutnya. Low harus menembus limit. Jika pembukaan lebih rendah, pakai harga pembukaan. Stop hanya naik setelah penutupan. Gap melewati stop memakai harga pembukaan. Posisi ditutup paling lambat sesi kelima. Tidak ada simulasi antrean, meterai atau dividen.

## Membaca grafik

S/R menunjukkan harga terendah dan tertinggi dari 20 candle sebelum candle terakhir. Entry, SL dan TP mengikuti Rencana Transaksi di Workspace dan posisi atau isian di Demo Trade. Pada Dashboard dan Scanner, buka **Apa arti tinggi, rendah, dan netral?**. Tinggi berarti harga berada pada seperempat teratas rentang sesi dan di atas harga rata-rata tertimbang volume (VWAP). Rendah berarti seperempat terbawah dan di bawah VWAP. Selain itu netral. Label menggambarkan hari yang ditampilkan dan tidak memprediksi arah berikutnya.

## SahamLens 0.17

## Evaluasi → Limit & Risiko

Modal awal simulasi Rp10 juta, risiko 0,5% per posisi dan batas alokasi 20% per saham. Ubah modal dan risiko lalu pilih **Uji ulang**. Ekspor CSV tersedia untuk tabel strategi tetap dan putaran adaptif. Semua order disimulasikan secara lokal. Tidak terhubung ke akun sekuritas.

- Lima saham per grup, limit H+1 pada penutupan terakhir dikurangi 0,25 / 0,5 / 1 ATR. Order berlaku satu sesi. Low harus lebih rendah dari limit. Jika pembukaan di bawah limit, harga simulasi mengikuti pembukaan. Sisa dana tetap kas.
- Ukuran order dalam lot 100 saham, dibulatkan ke bawah menurut batas alokasi dan risiko terhadap stop awal. Fee beli 0,15% dan jual 0,25%. Slippage 0,10% per sisi dibebankan sebagai biaya tambahan. Stop awal berjarak 1 / 1,5 / 2 ATR dari harga terisi. Setelah tutup, stop hanya dapat naik mengikuti penutupan dikurangi kelipatan ATR terbaru. Stop baru aktif sesi berikutnya. Gap dapat memperbesar kerugian. Exit maksimum H+5.
- Return majemuk memakai perubahan saldo. Kolom CSV dd mengukur drawdown dari penilaian harian saat tutup, drawdown mengukur antargrup. PF dan win dihitung per grup, wins dan fills menghitung posisi. Grup berisi data hilang tidak dipakai. Antrean, likuiditas saat eksekusi, dividen, meterai dan risiko intraday tidak tercermin sepenuhnya.
- Pemilih adaptif memakai 24 periode latihan dan 4 periode uji. Syarat latihan minimal 8 grup, tanpa data hilang, positif, DD harian maksimum 15%. Skor memakai return dibagi (5 + besar DD). Kandidat hijau pada tabel tetap dipilih secara retrospektif dan tidak mengubah sinyal otomatis.

Arsip 915 saham sampai 30 Desember 2026. Pada pengujian 13 Agustus 2025 hingga 22 Desember 2026, 132 dari 144 kombinasi memiliki transaksi. Empat lolos uji sensitivitas. Dasar + filter, limit 0,5 ATR dan stop 1 ATR menghasilkan +4,60%, DD −5,30%, PF 1,54. Hasil 2026 +0,88% dan tanpa grup terbaik +1,71%. Walk-forward adaptif −5,17%, DD −5,63%. Hasil eksploratif ini belum terkonfirmasi pada data baru.

## Chart dan sumber data

Chart intraday menggunakan bar satu menit tersedia, termasuk opsi 5, 15, 30 menit dan satu jam. Harian, mingguan (Senin) dan bulanan memakai arsip SQLite Yahoo pada dashboard, scanner dan workspace. Periode berjalan dapat belum lengkap. Grafik khusus harian di Teknikal memakai data riset enam bulan. EMA 9/21, RSI 14 dan level tutup dikurangi 2 ATR menggunakan rumus engine dan rating pada timeframe yang dipilih. Garis Stop ATR merupakan referensi per candle. Trailing stop simulasi mengikuti aturan posisi di atas.

Tidak ada generator harga pengganti di aplikasi. Harga harian tanpa intraday hanya menjadi referensi. Data kosong atau invalid tidak diisi menjadi candle. Impor manual CSV tetap bergantung pada sumber pemilik berkas. Angka modal, risiko dan hasil simulasi bersifat hipotetis. Data buatan khusus tes tidak dikirim ke tampilan pasar.

## SahamLens 0.16

Buka **Evaluasi → Walk-forward** di server lokal. Pilih **Putaran uji** untuk mengekspor catatan per periode atau **Strategi tetap** untuk mengunduh semua pembanding. Pemilih periode di tab Aturan v0.15 hanya berlaku untuk evaluasi lama. Pilihan **Area** dan **Candlestick** di atas grafik harga disimpan di browser.

## Eksperimen walk-forward

Setiap 5 sesi, ambil lima saham berbobot sama dari kelompok likuid dan simulasi masuk di pembukaan berikutnya. Biaya mengikuti simulasi v0.15 di bawah. Aturan historis mengecualikan grup yang melintasi batas fase tahunan. Periode uji juga mengikuti syarat data lengkap H+5 untuk semua exit.

- Latih pada 24 periode terakhir yang sudah berakhir. Strategi harus memiliki minimal 8 grup aktif, tidak ada grup hilang dan return majemuk positif. Urutkan berdasarkan return majemuk dibagi (5 + nilai absolut drawdown maksimum), keduanya dalam poin persen. Angka 5 membatasi pengaruh drawdown yang sangat kecil.
- Kunci pilihan selama 4 periode berikutnya atau hingga akhir arsip. Jika tidak ada yang lolos, tetap kas. Saat grup uji tidak lengkap, tandai hilang tanpa mengganti saham. Return dan drawdown dihitung antar grup lengkap, tanpa bunga atas kas.
- Selain 40 kombinasi lama, uji RS positif terhadap IHSG dengan CMF20 positif dan jarak maksimal 1,5 ATR di atas EMA21, koreksi hingga 2 ATR dengan volume di bawah 80% rata-rata 20 sesi sebelumnya, Reversal RS (minimal 1 ATR di bawah EMA21, urut RS terendah), serta RS positif di atas rerata sektor internal dengan minimal tiga anggota likuid. Cakupan sektor terbatas. Setiap variasi diuji dengan dan tanpa filter pasar serta lima pilihan keluar.

## Hasil arsip sampai 30 Desember 2026

Rentang pengujian 13 Agustus 2025 hingga 22 Desember 2026. Dalam 17 putaran terdapat 33 grup aktif, 31 kas dan 1 hilang. Return majemuk walk-forward −32,53%, drawdown maksimum −47,85%, profit factor 0,57. Dari 80 kombinasi tetap, 75 memiliki grup lengkap. Hanya Reversal RS + filter H+5 positif secara retrospektif (+9,06%, 40 grup, 3 hilang, drawdown −46,90%). Tanpa grup terbaik hasilnya −21,26% dan pada 2026 saja −23,56%. Tidak ada strategi tetap yang positif pada 2026.

Arsip ini sudah dipelajari saat pengembangan. Walk-forward membatasi informasi pada saat memilih aturan tiap putaran, tetapi pemilihan desain eksperimen dan perbandingan banyak aturan tetap dapat menghasilkan bias. Data hilang dapat mengubah hasil. Belum ada validasi prospektif. Strategi baru tidak otomatis mengubah ranking sesi berikutnya.

## SahamLens 0.15

Buka **Evaluasi** pada server lokal setelah sinkronisasi riwayat dan pemeriksaan aksi korporasi. Pilih periode, urutkan hasil menurut biaya atau akurasi, lalu ekspor CSV untuk seluruh kombinasi. Riset Harian hanya memeringkat saham dalam cakupan laporan. Evaluasi menggunakan seluruh arsip. Skor fundamental terpisah karena data laporan historis sesuai tanggal publikasi belum tersedia untuk uji ini.

## Evaluasi 30 Desember 2026

Arsip mencakup 915 dari 962 saham dan 475 sesi IHSG sejak Januari 2025. Pada 2026, 35 dari 40 kombinasi memiliki grup lengkap. Mean reversion dengan filter dan stop 1 ATR serta target 2 ATR menghasilkan rerata tertinggi. Dari 100 posisi dalam 20 grup, 44% untung setelah [fee Stockbit](https://help.stockbit.com/id/article/transaksi-saham-berapa-biaya-trading-di-stockbit-sekuritas-1lbkyq9/) beli 0,15% dan jual 0,25%. Rerata +0,193% turun menjadi −0,007% dengan asumsi slippage 0,1% per sisi. Tingkat menang neto 43%, hasil majemuk −3,10%, drawdown maksimum 17,36%. Keluar H+3 menyamai tingkat menang namun rerata netonya −0,820%. Aturan H+5 v0.14 dengan filter yang sama menghasilkan −1,217%.

Hasil tersebut eksploratif. Periode 2026 dipakai untuk memilih strategi. Uji ulang pada data baru sebelum mengandalkan peringkat. Rerata neto strategi teratas pada 2025 sekitar −0,89%. Tanpa grup yang bertepatan dengan aksi korporasi tercatat, rerata 2026 menjadi −0,335%.

Setiap lima sesi, simulasi memilih lima saham berbobot sama dan masuk pada pembukaan sesi berikutnya. Semua durasi memakai grup lengkap hingga H+5 agar dapat dibandingkan. Kas dan data hilang dilaporkan terpisah dari rerata. Keuntungan dihitung dari harga tanpa dividen, meterai, pembulatan lot atau fraksi. Keanggotaan emiten saat ini dan seri yang hilang dapat membiaskan hasil.

## Pemeriksaan data v0.14

Setelah sinkronisasi selesai, jalankan `python3 actions.py` tanpa pembaruan bersamaan. Cek penutupan terhadap Yahoo (toleransi relatif 1e-5), catat rasio split dan nominal dividen; bukan validasi independen BEI, rights issue atau jaminan kelengkapan. Tidak menyesuaikan harga dua kali. Sinkronisasi membatalkan cek seri yang ditulis ulang.

**Admin → Validasi TP/SL** membandingkan trailing 1 ATR tanpa filter risiko, aksi korporasi saja, batas ATR saja, dan keduanya. Batas ATR 15% memakai harga tutup saat sinyal. Split, ex-dividen dan HMETD yang jatuh dalam jendela ATR 14 sesi menyaring kandidat. Jadwal pada hari masuk juga berlaku jika sudah diumumkan sebelum buka. Posisi yang tersaring menjadi kas. Paper trading 2027 memakai aturan yang sama dan harga harian Yahoo.

Sinkronisasi harga mencatat split dan ex-dividen Yahoo. Arsip HMETD yang tersedia dimulai dari pengumuman bersumber di `data/corporate-actions.json`. Tambahkan pengumuman BEI atau KSEI di `.local/corporate-actions.json` dengan struktur yang sama. `exDate` mengikuti tanggal ex pasar reguler, `publishedAt` mencantumkan waktu publikasi dan zona waktu, dan `source` menautkan dokumen publik.

**Paper TP/SL 2027** membandingkan trailing 1 ATR tanpa filter risiko, aksi korporasi saja, dan aksi korporasi digabung batas ATR. Perbandingan tiga jalur dimulai saat kelompok posisi berikutnya bisa dibuka. Saldo tiap jalur pada awal periode itu menjadi dasar hasil neto dan drawdown. Modal untuk posisi baru dibatasi saldo terkecil agar jumlah lot sama.

**Makro** menampilkan IHSG dari arsip lokal, harga pasar dari Yahoo, serta BI-Rate, inflasi dan cadangan devisa dari tabel Bank Indonesia. Data pasar disimpan hingga 15 menit dan tabel BI hingga 6 jam sebelum diperiksa lagi saat menu dibuka. Rilis PDB, transaksi berjalan, dan arsip cadangan saat penyedia tidak dapat dijangkau bersumber dari `data/macro-observations.json`. Tanggal dan sumber tiap angka selalu ditampilkan. Rilis resmi tambahan dapat ditempatkan di `.local/macro-observations.json` dengan format yang sama.

Riset sinyal: tiap 5 sesi IHSG, buka H+1 → tutup H+5. Hanya grup lengkap 5 saham likuid, urutan teknikal semula. Pullback: EMA9 > EMA21, tutup naik dalam 0–1 ATR di atas EMA21. Breakout: tutup melewati high 20 sebelumnya dan volume ≥1,5× rerata sebelumnya. Mean reversion: naik namun ≥1 ATR di bawah EMA21. Filter opsional: bukan bearish dan z=(tutup−EMA21)/ATR ≤1,5. Tidak mengganti saham gagal. Kas mencakup kandidat kurang. Periode lintas batas awal 2026/2027 dilewati. 2026 sudah pernah dilihat; jangan mengoptimasi pada periode baru.

Audit JSON: satu baris per posisi per aturan, bukan order aktual. Status deskriptif, bukan kausal. CMF20 memakai lokasi tutup berbobot volume (rentang nol netral); sectorExcess = rerata selisih return 5 sesi vs IHSG dari rekan likuid di peta internal, bukan indeks resmi. Nilai kosong tidak diisi. Aksi selama H+1..5 ditandai setelah seleksi; sensitivitas tanpa aksi hanya grup terverifikasi, bukan sinyal. Harga bruto tidak termasuk dividen. Data hilang bisa membiaskan hasil.

Scanner → Strategy Lab · SQLite → Uji arsip pasar. Worker menggunakan snapshot Yahoo lokal, tanpa fundamental dan tanpa harga pengganti. Kelengkapan menghitung keberadaan bar di semua sesi IHSG, bukan likuiditas. Master dan papan saat ini bukan daftar point-in-time. Perubahan papan, delisting dan aksi korporasi dapat membiaskan hasil. Kurva adaptif dan IHSG hanya mencakup grup valid yang sama, bukan buy-and-hold.

Scanner → Riwayat harian → Perbarui riwayat (atau `python history.py` setelah master tersedia). Jalankan satu proses pembaruan pada satu waktu, satu worker server. Jalankan setelah 16.25 WIB; tidak ada cron bawaan. Pengambilan pertama meminta 730 hari kalender dari Yahoo Finance, berikutnya dari tujuh hari sebelum tanggal terakhir per kode. Deteksi split di rentang itu memicu unduhan ulang sejak awal arsip. Koreksi lebih lama di luar rentang bisa terlewat. SQLite `.local/market.sqlite3` menyimpan OHLCV tanpa interpolasi. Tanggal terakhir sama tidak menjamin sesi lengkap, likuiditas, atau finalitas data. `/api/history/BBCA` memakai waktu tengah malam WIB sesuai konvensi grafik lokal. Arsip ini terpisah dari Strategy Lab dan bukan daftar konstituen historis.

## Strategy Lab 0.11

Walk-forward terpisah dari eksperimen 0.10. Jendela bergeser 8 grup latih / hingga 3 uji, tiap grup lima sesi tanpa tumpang tindih. Pilih jarak stop/target ATR14 dari neto rata-rata grup latih, seri memilih 2:4. ATR ditetapkan saat sinyal, bukan trailing. Saham likuid memakai proksi harga tutup × volume; ukuran posisi sama tanpa pembulatan lot. Gap melewati stop memakai buka; gap positif dibatasi target. Sisa hasil exit dini disimpan tunai sampai akhir grup. Semua strategi dibandingkan pada grup lengkap yang sama, tanpa penggantian. Profit factor = jumlah hasil positif / nilai absolut jumlah negatif, kosong jika tanpa rugi. Drawdown hanya akhir grup, bukan intraday. Data hilang dan konstituen saat ini berisiko bias.

## Eksperimen 0.10

Riset Harian → Susun laporan baru untuk Fokus malam dan Strategy Lab. Arsip lama tidak dihitung ulang. Kelompok sektor internal hanya mencakup kode yang dipetakan di context.ts. Smart Entry membandingkan harga penutupan dengan EMA21 dalam satuan ATR14, bukan harga eksekusi. Pengujian memakai holdout kronologis tunggal per horizon, bukan walk-forward. Exit lintas batas dikeluarkan dan seluruh variasi dibandingkan pada tanggal sama. Data hilang dapat menyebabkan bias. Pemilihan aturan tidak mengubah skor gabungan atau mengeksekusi order.

Riset Harian → Susun laporan → Backtest teknikal. Laporan lama tetap dapat dibaca; susun ulang untuk fitur baru. Sampel berasal dari daftar pilihan saat ini (bias seleksi), bukan seluruh BEI historis. Setiap penutupan, urutkan skor teknikal, lalu keunggulan 5 sesi vs IHSG dan kode. Fundamental tidak digunakan karena tanggal publikasi historis belum terverifikasi. Jangan tafsirkan sebagai validasi skor gabungan 65/35.

Top 5/10 berbobot sama; beli buka H+1, jual tutup H+1/3/5 mengikuti tanggal IHSG. Neto = jual × 0,9975 / (beli × 1,0015) − 1. Tanpa slippage, dividen, atau simulasi antrean. Return grup dirata-ratakan, bukan dikompaun. Sampel dapat bertumpang tindih. Harga/volume masuk atau keluar hilang: lewati grup tanpa mengganti saham. Data Yahoo bisa direvisi atau tidak lengkap.

Tren IHSG bullish bila tutup > SMA20 dan perubahan 5 sesi positif; bearish bila keduanya berlawanan dengan bullish, selain itu sideways. Support/resistance adalah ekstrem 20 sesi sebelumnya. ATR memakai rata-rata sederhana true range 14 sesi termasuk gap. Batas tutup − 2 ATR hanya ilustrasi, tidak digunakan dalam backtest atau dikirim ke broker.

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

Buka http://127.0.0.1:8000 untuk impor. Gunakan server lokal; file HTML mandiri tidak menyediakan harga. Rencana lama tetap di penyimpanan browser terpisah karena bisa berasal dari demo. Ctrl+K mencari kode saham. Watchlist dan rencana disimpan per origin browser, sehingga data dari file lokal dan server terpisah.

## Riset Harian

Buka /?report=1 pada server lokal, pilih cakupan, lalu klik Susun laporan. Pilihan awal adalah saham yang dimuat. Watchlist memakai favorit browser. Setelah pemindaian pasar, pilihan 30 teraktif memakai estimasi nilai transaksi (penutupan tiap menit × volume) dari hasil yang tersedia pada tanggal acuan IHSG. Emiten papan pemantauan khusus dilewati jika teridentifikasi. Skor tinggi di kelompok ini tidak berarti peringkat tertinggi di seluruh BEI.

Laporan memakai data harian Yahoo hingga penutupan terakhir. Candle tanggal berjalan baru dipakai mulai 16.25 WIB. Cek tanggal acuan, hari libur dan pengumuman sebelum menyusun rencana. Data yang tidak sebanding dikeluarkan dengan alasan. Laporan memakai informasi tahunan terbaru yang tersedia saat dijalankan, bukan rekonstruksi informasi masa lalu.

- Teknikal: EMA 9 > 21 (25), tutup > EMA 21 (20), unggul dari IHSG selama 5 sesi (20), naik disertai volume minimal 1,2 kali rerata 20 sesi sebelumnya (20), RSI 14 di 50–70 (15).
- Fundamental: laba positif (30), ROE rata-rata ekuitas (maksimum 40), pertumbuhan laba tahunan (maksimum 30). Harus ada dua FY berurutan dengan mata uang sama, ekuitas positif, periode terbaru maksimal 548 hari. Ambang lengkap ada di menu Metode.
- Skor gabungan = 65% teknikal + 35% fundamental. Jika sama, urutkan lewat teknikal, selisih return terhadap IHSG, lalu kode. Bobot eksperimental tidak diuji profitabilitasnya. Ini daftar observasi tanpa instruksi order.

Laporan terakhir dan hingga lima kombinasi sesi/cakupan disimpan dalam localStorage browser. Cetak mengikuti tampilan aktif. Ekspor CSV memuat seluruh urutan gabungan dan alasan pengecualian. Simpan CSV untuk mengarsipkan beberapa watchlist berbeda pada sesi yang sama.

## Penyimpanan dan uji lintas hari

SQLite berada di .local/market.sqlite3 dan tidak disertakan dalam Git. Candle disimpan berdasarkan sumber, kode dan menit WIB. Impor ulang memperbarui menit yang sama. Sumber tidak dicampur. Data CSV dan hasil unduhan historis tetap ada setelah muat ulang, termasuk data yang tidak lagi ditampilkan di halaman. Waktu internal adalah angka detik jam dinding WIB, bukan instant UTC.

Di Sumber data, pilih 1–12 kode. Unduh 5 sesi Yahoo menyimpan data yang tersedia. Pilih sumber dan jumlah sesi lalu Buka Backtest. Grafik dan scanner historis memakai hari terakhir per kode, sedangkan Backtest memakai semua sesi yang dipilih. Pilih Semua saham dimuat untuk membandingkan keempat variasi. Tanggal antar kode bisa berbeda. EMA dimulai dari close pertama hari tersebut. RSI memakai 14 perubahan awal lalu pemulusan Wilder. Filter EMA dan RSI hanya eksperimen backtest. Hasil per variasi dapat memiliki jumlah transaksi berbeda.

Stockbit dipakai untuk eksekusi manual melalui halaman saham. Tidak ada API akun atau pengiriman order. Preset menggunakan 100 × (keluar × 0,9975 / (masuk × 1,0015) − 1) dikurangi biaya tambahan bps / 100. Default tambahan 0 bps, tanpa meterai dan biaya data. [Biaya Stockbit](https://help.stockbit.com/id/article/transaksi-saham-berapa-biaya-trading-di-stockbit-sekuritas-1lbkyq9/).

## Analisis berkala

Hanya sumber gratis. Server tidak menjalankan konektor berlangganan. [Yahoo Finance](https://help.yahoo.com/kb/finance/article-exchanges-data-delays-sln2310.html) mencantumkan penundaan 10 menit untuk .JK. Gunakan Stockbit untuk konfirmasi harga dan transaksi manual. Tanpa data, harga dan grafik tidak ditampilkan.

- Sebelum 09.00 WIB, gunakan tanggal sesi terakhir dan periksa kesesuaiannya dengan kalender BEI.
- [Jam reguler](https://help.stockbit.com/id/article/kapan-jam-perdagangan-bursa-9bw0j7/): analisis istirahat dimulai 12.10 Senin–Kamis atau 11.40 Jumat, sampai sesi II pukul 13.30 atau 14.00. Candle harus bertanggal hari ini dan berakhir tepat pada penutupan sesi I.
- Setelah 16.25, cek candle bertanggal hari ini hingga 16.14 WIB. Akhir pekan menggunakan referensi sebelumnya. Fase berdasarkan jam, tanpa deteksi hari libur. Waktu tersebut bukan jaminan kelengkapan.

Menu Teknikal menampilkan grafik Yahoo harian enam bulan serta intraday. Fundamental mengambil laporan tahunan Yahoo dan bukti rasio bank bila tersedia pada SAHAMLENS_DATA/financials/bank-metric-evidence-pilot-2026-08.csv. Tidak memakai aturan dari aplikasi lain. Akhir periode laporan bukan tanggal publikasi. Tidak ada skor gabungan atau pemakaian laporan saat backtest. Workspace mempertahankan kode saham dan merangkum dua sudut pandang.

## Pantau IDX

Buka http://127.0.0.1:8000/?idx=1 setelah menjalankan server atau pilih Sumber data → Muat snapshot IDX. Masukkan hingga 12 kode empat huruf, misalnya BBCA,BBRI,BMRI. IHSG disertakan otomatis. Mode ini mengirim kode ke Yahoo Finance melalui FastAPI lokal. Daftar pilihan berlaku selama sesi halaman.

Endpoint GET /api/market?symbols=BBCA,BBRI mengambil chart Yahoo 1 menit untuk sesi terakhir, menyaring menit yang masih berjalan menurut jam server dan menampilkan waktu awal candle WIB. Gunakan Perbarui data untuk meminta snapshot baru. Cache 45 detik untuk data baru, 300 detik untuk candle berumur lebih dari satu jam, dan 120 detik untuk arsip atau kegagalan. Sumber dapat tertunda, direvisi atau dibatasi dan tidak menjamin data real-time. Jam komputer perlu akurat. Tidak ada penyesuaian kalender bursa.

Kandidat Yahoo hanya untuk ditinjau. Tanggal candle saham harus cocok dengan tanggal IHSG. Minimal 21 candle, zona atas berarti harga pada 25% teratas rentang sesi dan di atas VWAP, zona bawah berarti 25% terbawah dan di bawah VWAP. Data terlambat atau tidak selaras tidak menghasilkan kandidat. Aturan historis satu menit tetap dapat diuji di Backtest.

## CSV historis

Pengaturan menerima CSV UTF-8 maksimum 2 MB berisi candle 1 menit yang sudah selesai dalam satu atau beberapa tanggal WIB. Minimal 21 baris per kode, waktu naik tanpa duplikasi, volume dalam saham. Contoh header dan satu baris berikut perlu dilengkapi.

```csv
code,time,open,high,low,close,volume
BBCA,2027-01-04 09:00,9100,9150,9075,9125,100000
```

API lokal memvalidasi data di memori. Muat ulang untuk kembali ke Yahoo. Salinan lokal tetap tersimpan. Gunakan data dengan waktu akhir seragam tanpa celah. Aplikasi tidak memeriksa jadwal bursa atau mengisi candle hilang. Jam ditampilkan sesuai teks WIB tanpa konversi zona.

## Pemindaian pasar

Buka http://127.0.0.1:8000/?scanner=1 → Scanner → **Master emiten** untuk mengimpor CSV UTF-8 dengan kolom `code,name,listing_board`. Data tersimpan di `.local/market.sqlite3`, di luar Git; **Pindai semua emiten** membaca master SQLite, bukan terminal lama.

Untuk pembaruan otomatis, taruh snapshot lengkap di `.local/all.csv` atau atur `IDX_LIST` (Windows: `$env:IDX_LIST`) ke file lokal yang diperbarui oleh pemasok. Server memeriksa file saat mulai dan setiap menit. Gunakan satu sumber yang konsisten agar file lama tidak bersaing dengan impor manual. Alternatif: `IDX_CSV_URL` ke URL HTTPS tepercaya yang mengirim format CSV sama, tanpa redirect, diperiksa saat mulai dan tiap enam jam selama server aktif. Tidak ada URL bawaan. Sumber otomatis tidak boleh menghilangkan kode lama; snapshot dengan penghapusan/delisting perlu rekonsiliasi terpisah. Snapshot yang tidak valid tidak mengganti master aktif. Waktu di panel adalah waktu penyimpanan master, bukan tanggal validasi BEI.

Scanner meminta maksimum 24 kode per kelompok dan memakai ulang koneksi HTTP. Mode Pantau tetap membatasi input ke 12 kode. Pemindaian satu putaran berlangsung selama tab terbuka. Jeda membatalkan kelompok yang sedang diproses, Lanjut mengulang kelompok tersebut. Bila ada HTTP 429, tunggu setidaknya dua menit sebelum melanjutkan. Klik jumlah gagal untuk melihat kode yang tidak mengembalikan candle. Data hilang tidak diganti simulasi. Muat ulang halaman menghapus hasil. Gunakan Muat snapshot IDX untuk daftar kecil.

Snapshot tidak serentak. Waktu tiap kode bisa berbeda dan data awal dapat kedaluwarsa sebelum putaran selesai. Papan Pemantauan Khusus dikecualikan dari sinyal mode pemindaian. Mode Pantau IDX manual dan CSV tidak memiliki metadata papan ini. Ringkasan dan urutan berdasarkan data yang berhasil dimuat, bukan keseluruhan pasar.

## Cakupan data dan backtest

Jika riwayat satu menit kosong, server mencoba harga harian terakhir dari rentang satu bulan, kemudian metadata harga terakhir bertanggal bila ada. Harga referensi ditampilkan terpisah dan tidak mengisi candle intraday. Klik jumlah gagal untuk melihat kode dan alasan. HTTP 404 hanya menyatakan harga tidak tersedia pada penyedia tersebut. Durasi API di layar adalah akumulasi waktu permintaan, di luar jeda dan render.

Di Backtest pilih satu saham atau semua yang dimuat, strategi, durasi dan total biaya pulang-pergi dalam basis poin. Sesi dipisahkan berdasarkan tanggal WIB. Indikator dan posisi direset setiap hari. Gunakan CSV untuk data dari penyedia lain. Tidak ada streaming.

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





