# Bluecore Warehouse Web

Aplikasi web Next.js 16.4.6 untuk Bluecore. Spesifikasi tahap 1 ada di `../docs/prd-tahap-1-rbac.md`. Aturan kode, git, dan tes ada di `../AGENTS.md`.

## Kebutuhan

- Node.js 22 atau lebih baru (kode memakai `Map.groupBy`)
- MySQL 8 (MySQL bawaan Laragon cukup)

## Menyiapkan

1. Salin `.env.example` menjadi `.env.local`. Isi password acak minimal 16 karakter untuk user `bluecore_app` di `DATABASE_URL`.
2. Salin `.env.local` menjadi `.env.test`, ganti nama database menjadi `bluecore_warehouse_test` di kedua URL, lalu tambahkan baris `NODE_ENV=test`.
3. Jalankan:

```sh
npm ci
npm run db:setup
npm run db:migrate
npm run bootstrap:superadmin -- --name "Nama Superadmin" --username superadmin
```

`db:setup` membuat database dan user aplikasi. User itu hanya boleh masuk dari host di `DATABASE_APP_HOSTS` (dipisah koma); bila kosong, `localhost,127.0.0.1`. Isi bila aplikasi berjalan di host atau kontainer lain, misalnya `10.88.0.%` di compose VPS. `db:migrate` menjalankan migrasi lalu memberi user aplikasi hak tabel: tabel `audit_events` hanya boleh dibaca dan ditambah. `bootstrap:superadmin` hanya berjalan bila belum ada superadmin aktif. Perintah ini menampilkan password sementara sekali saja, dan password itu wajib diganti saat login pertama. Produsen, admin, dan staf dibuat dari aplikasi oleh pengelolanya.

## Menjalankan

```sh
npm run dev
```

`APP_ORIGIN` harus sama persis dengan alamat yang dibuka di browser, karena setiap permintaan yang mengubah data dicek header `Origin`-nya.

Untuk dipakai di jaringan gudang, jalankan aplikasi di belakang reverse proxy HTTPS (misalnya nginx atau Caddy) dan isi `APP_ORIGIN` dengan alamat `https://`. Proxy wajib menimpa header `X-Forwarded-For` dengan IP asli klien. Tanpa proxy, klien bisa mengisi header itu sendiri, sehingga batas percobaan login per IP bisa diakali dan IP di log audit tidak bisa dipercaya. Batas per username tetap berlaku. Proxy juga harus menerima body sampai 80 MB, karena impor data memakai file sampai 80 MB dan validasi surat jalan mengirim sampai 51 MB. Bawaan nginx hanya 1 MB, jadi isi `client_max_body_size 80m;`. Tanpa itu unggahan gagal dengan galat jaringan umum.

Deploy ke VPS dengan Docker (Caddy dengan HTTPS untuk domain, alamat IP dialihkan ke domain, MySQL, Garage, cadangan harian): lihat `deploy/vps/README.md`.

## Tes

```sh
npm run typecheck
npm test
npm run test:integration
```

Tes integrasi memakai database dari `.env.test`, menolak berjalan bila nama database tidak berakhiran `_test`, dan mengosongkan tabel sebelum setiap tes.

## Kontrak API

```sh
npm run openapi
```

Menulis ulang `../docs/api-v1.yaml` dari route dan skema zod. Jalankan setiap kali endpoint, isi permintaan, atau bentuk respons berubah. Tes unit gagal bila file itu tidak sama dengan kode, dan tes integrasi memeriksa respons sungguhan terhadap skema yang sama.

## Halaman baru dan tema

Halaman yang dibungkus `WorkspaceShell` (`src/components/workspace/`) langsung mendapat sidebar, bilah atas, toast, dan tombol "Ganti tema". Tombol itu berputar Terang, Gelap, Kontras, sama seperti prototipe.

- Tema tersimpan di cookie `bluecore-theme` per browser. Root layout menulisnya ke `<html data-theme>`, jadi halaman dirender dengan tema yang benar tanpa kedip.
- Warna yang ikut tema adalah variabel `--background`, `--foreground`, `--card`, `--primary`, `--muted`, `--subtle`, dan `--border` di `src/app/globals.css`, atau kelas Tailwind yang memetakannya (`bg-card`, `text-muted-foreground`, `border-border`). Varian `dark:` aktif saat tema Gelap.
- Kelas bersama (`op-panel`, `op-data-table`, `op-modal`, `op-form`, `op-pill`, dan lainnya) ada di `src/components/workspace/components.css` dan sudah ikut tema.
- Warna tetap seperti `#1d3852` tidak ikut tema. Bila memakainya demi kecocokan dengan prototipe, tambahkan aturan `:is([data-theme="dark"], [data-theme="contrast"]) .kelas { ... }` seperti di `src/app/home.css`.

## Sumber data

Halaman **Impor Data** (`/data`, khusus Superadmin) mengimpor empat sumber tabel: Master PO, Master EAN-13, Kode Produk dan Manufacturer, dan Standar Kardus 03B. Tabel yang sama memuat sembilan dokumen acuan (lima SOP, layout, template label, template PO, dan SOP Pengiriman); tujuh di antaranya punya tautan "Lihat dokumen". Tautannya ditulis di `src/domain/sop/documents.ts`, bukan diimpor.

- **Alur impor:** unggah file (.xlsx, .xlsm, atau .csv, maksimal 80 MB), periksa ringkasan "baru, berubah, hilang", lalu simpan dengan password Superadmin. Hasil periksa berlaku 30 menit.
- **Urutan impor bebas.** Kode produk, padanan 03B, dan pencocokan PO dihitung ulang setiap kali sumber mana pun berganti versi. Urutan yang paling mudah dibaca: Kode Produk, Master EAN-13, Standar Kardus 03B, lalu Master PO.
- **Impor Master PO menggabung, tidak menimpa** (`src/domain/sources/po-merge.ts`, spesifikasi `../docs/superpowers/specs/2026-12-03-impor-master-po-design.md`):
  - semua tab dibaca. Tab berjudul kolom No. Purchase Order, Produk, dan Qty dibaca sebagai PO, tab lain dilewati, dan keduanya dilaporkan;
  - PO baru ditambahkan di akhir dengan `no` terbesar produsen + 1. PO sama persis dilewati. PO yang tidak ada di file tetap dipakai, dan dihapus dengan "Hapus PO" bila memang batal;
  - PO yang sudah ada dengan data berbeda ditampilkan per kolom (tanggal rencana, terbit, deadline, produk, varian, Kode SKU, qty) dan dipilih **Ganti** atau **Abaikan**. Bawaannya Abaikan. Sel kosong di file tidak menimpa. Ganti mempertahankan `no` dan asal PO, dan mengosongkan EAN-13 pilihan aplikasi bila produk, varian, atau Kode SKU ikut diganti;
  - PO berlabel tercetak yang Ganti-nya mengubah produk, qty, tahun terbit, atau isi kardus dikunci tetap Abaikan, dengan alasannya;
  - pilihan dikirim saat simpan (`replace`). Server menghitung ulang rencana dan kunci, dan menolak bila Master PO berubah sejak diperiksa ("Sumber ini baru diubah. Tutup, lalu periksa lagi."). Tanpa PO baru dan tanpa Ganti: "Tidak ada PO baru atau perubahan yang dipilih.";
  - sha256 versi hasil impor dihitung dari isi JSON hasil gabungan, bukan dari byte file.
- **Kolom harga Master PO tidak pernah dibaca.** Isi file mentah tidak disimpan, hanya hasil baca dan sha256-nya.
- **Berat kardus 03B:** kolom "Berat kardus …" dibaca lebih dulu, lalu "Gross (kg)". Nilainya disimpan dalam gram bulat (0,05–60 kg). Sel di luar batas dianggap kosong dan diberi peringatan, begitu juga baris tanpa berat ("{n} baris belum punya Gross (kg) …"). Kolom "Total berat isi per dus" tidak dipakai. File atau versi lama tanpa kolom berat memakai berat dari versi aktif ("Kolom Gross (kg) tidak ditemukan di berkas; nilai lama dipakai."). File yang sama boleh diimpor ulang bila hasil bacanya berbeda.
- **File contoh asli** di `../contoh-sumber-data/` berisi harga. Jangan disalin ke repo, tes, seed, atau dokumen. Tes memakai workbook buatan dari `tests/support/xlsx.ts` dan `tests/support/source-files.ts`.

## PO dan label

Halaman **`/po`** (Superadmin "Master PO", Admin "PO") mengikuti prototipe R48 (2 Des 2026). Peta perubahannya ada di `../docs/prototipe-r48.md` dan `../docs/prototipe-v5-label-packing.md`.

- **Superadmin** melihat semua produsen, lalu membuat, mengubah, dan menghapus PO dengan password. Setiap simpan menjadi versi baru Master PO berasal `aplikasi`.
- **Admin** melihat PO produsennya. Satu PO memakai satu BN: Admin mengisi tanggal produksi (BN `PP/M/YYMMDD-NN`, ED +2 tahun), mencetak label batch BN/ED, lalu mencetak sepasang stiker per kardus: FULFILLMENT (barcode NOMOR PO dan EAN-13 produk) dan PRODUKSI (barcode NOMOR PO dan BARCODE KARDUS 14 digit Code 128). Label batch opsional: label kardus bisa dicetak tanpa label batch, dan label batch tetap bisa dicetak kapan saja.
- **Label batch A3 (diecut):** stiker kecil 20 × 8 mm (480 per lembar) atau besar 38 × 13 mm (156 per lembar) di kertas A3 297 × 420 mm dengan tanda registrasi di keempat sudut. Pilihan "Diecut": "Halaman terpisah" (halaman label tanpa garis, lalu satu halaman garis CutContour magenta 0,25 pt) atau "1 halaman, garis di atas label". Cetak uji posisi tetap bergaris. Lembar Tom & Jerry No.112/No.109 beserta kalibrasinya hanya muncul bila `LABEL_BATCH_TOM_JERRY=on`; server menolak T&J bila pengaturan ini mati (bawaan `off`).
- **Berat di label kardus:** sel BERAT KARDUS berisi berat 03B dalam kg ("12,55 kg") untuk kardus penuh. Kardus tidak penuh atau berat 03B kosong mendapat sel kosong berakhiran "kg" untuk ditulis tangan. Berat yang dicetak disimpan per cetak (`carton_prints.weight_grams`), dan cetak ulang memakai berat 03B terkini.
- **Daftar PO:** filter berupa tombol ikon (produsen, deadline, urutan, status, kolom) dengan chip "Produsen:", "Deadline:", "Status:" dan "Hapus semua". Admin melihat PO yang punya pengajuan cetak ulang disetujui dan belum dipakai di paling atas, berbingkai kuning, dengan tag "Pengajuan diterima".
- **BARCODE KARDUS 14 digit:** prefiks produsen dari nomor manufacturer, lalu tahun, nomor seri PO, posisi batch, dan nomor kardus yang diacak, ditutup check digit mod-10. Nomor manufacturer unik dan terkunci begitu produsen punya kardus tercetak. Scan dicocokkan dengan nilai yang tersimpan di `cartons.barcode`.
- **Cetak:** server mencatat cetak lebih dulu, dan data stiker diambil dari jawaban server. Tidak ada pertanyaan "Label sudah tercetak?".
- **Cetak ulang label kardus** diajukan Admin di Detail PO ("Ajukan cetak ulang"): semua label atau satu rentang kardus, dengan alasan. Isinya hanya kardus yang labelnya sudah dicetak dan belum Terkirim; yang dilewati disebut nomornya. Kardus yang masih ada di pengajuan aktif lain membuat seluruh pengajuan ditolak. Superadmin memutuskan sekali untuk seluruh pengajuan, di beranda, di `/po`, atau di detail PO.
- **Mencetak ulang per potongan:** "Cetak sekarang (N)" mengirim paling banyak 50 label per dialog cetak dan menyimpannya sebagai `pending_indexes`. Sesudahnya Admin menjawab "Tercetak sampai kardus berapa?"; hanya kardus yang tercetak yang memakai izin (`used_indexes`), sisanya dilanjutkan tanpa pengajuan baru. Selama belum dijawab, pengajuan itu tidak bisa mencetak lagi.
- **Cetak ulang label batch** tetap satu pengajuan untuk satu kali cetak. `/po?buka={id}` membuka detail PO.
- **Batalkan packing:** Admin mengembalikan kardus Selesai packing menjadi Siap packing dengan alasan dan konfirmasi password Admin. Pembatalan dicatat di baris kardus ("Dibatalkan …").
- **Kunci:** setelah label tercetak, hanya deadline dan rencana terbit yang bisa diubah lewat Ubah PO. Di impor Master PO, Ganti untuk PO itu dikunci bila mengubah produk, qty, tahun terbit, atau isi kardus. Pulihkan versi dan impor sumber lain yang mengubah hal itu masuk "Belum bisa disimpan.".
- **Terbitan (`issue`):** satu nomor PO bisa punya beberapa pekerjaan di `production_jobs`. `active` bernilai true untuk yang berjalan dan NULL untuk yang ditutup, dengan indeks unik (produsen, nomor, active). Terbitan ke-2 dan seterusnya bertanda "Terbitan ke-N" di layar, tidak pernah di label atau surat jalan. Penutupan dicatat di `po_closures`.
- **Hapus PO (Superadmin):** PO yang belum diproses cukup satu konfirmasi; yang sudah diproses atau pernah di-reject minta alasan dan password. Ditolak bila ada kardus sedang dipacking, sudah Terkirim, atau ada di surat jalan Siap jalan. Kardus, video, dan riwayat cetaknya tetap tersimpan. Impor, Pulihkan versi, atau Buat PO dengan nomor itu menanyakan dulu, dan pekerjaan lamanya aktif lagi bila datanya masih cocok.
- **Reject PO (Superadmin):** nomor tetap, terbitan naik satu, tanggal baru, produk dan qty boleh diganti. Kardus lama menjadi `ditarik` kecuali yang Terkirim, stiker lama ditolak di Packing dan Pengiriman, dan data dari file impor tidak lagi menimpa PO itu.
- **PO Tersimpan (`/po/tersimpan`):** PO yang semua kardusnya Terkirim dan setiap terbitan yang di-reject, dihitung saat dibaca. PO kembali ke Daftar PO bila validasi surat jalannya dibatalkan.
- **List Kardus (`/kardus`):** semua kardus yang labelnya sudah dicetak, termasuk terbitan lama, tanpa PO yang dihapus.
- **Ekspor Master PO:** `.xlsx` tanpa harga, satu lembar per produsen, bisa diimpor balik.
- **Barcode dan kode kardus tidak pernah berulang:** tahunnya diambil dari nomor PO, lalu ditetapkan sekali saat cetak pertama (`cartons.barcode`, `label_year`, `label_batch`, `label_suffix`). Bila pernah dipakai, sistem memakai urutan batch atau akhiran berikutnya tanpa menghentikan cetak, dan Beranda Superadmin menampilkannya di "Catatan sistem" selama 30 hari. Impor atau Buat PO yang membuat dua PO satu produsen berangka nomor dan tahun sama tetap ditahan.
- **Pulihkan versi:** sebelum password diminta, layar Pulihkan memuat pratinjau dari `GET /data-sources/{source}/versions/{n}/restore`: perbedaan dengan versi yang dipakai, masalah, dan peringatan. Baris berubah menampilkan nilai sebelum dan sesudah. Daftar dipotong 500 baris per kelompok, dan jumlah sebenarnya tetap tampil.
- **Nomor PO:** nomor yang hanya beda huruf besar-kecil, spasi, atau nol di depan dianggap sama.
- **Gambar "BAGIAN ATAS"** di `public/label/bagian-atas.png` diambil dari prototipe.

## Packing

Staf memacking di **`/packing`** di stasiun akunnya. Admin memacking di **`/station`** sebagai STASIUN ADMIN. Superadmin hanya melihat hasilnya di `/po`.

- **Alur (prototipe v5):** aktifkan kamera, scan barcode NOMOR PO, scan tiap pcs, timbang (gram bulat, mis. 12550), lalu scan BARCODE KARDUS di stiker PRODUKSI untuk menutup. Kardus yang ditutup langsung Selesai packing, dan jendela sukses menampilkan kardus berikutnya.
- **Kardus berikutnya** dipilih server dari NOMOR PO: kardus yang sedang dibuka akun ini, lalu kardus isi penuh, dan kardus terakhir (isi tidak penuh) paling akhir. BARCODE KARDUS dan kode kardus tetap membuka kardus itu. BARCODE KARDUS milik kardus yang sudah selesai membuka kardus berikutnya, dan stiker itu boleh dipakai untuk menutup (`cartons.packing_label`).
- **Pindah kardus fisik:** saat menutup, stiker kardus Siap packing lain dari PO yang sama memindahkan isi ke kardus itu (`POST /packing/cartons/{id}/retarget`), lalu kardus itu yang ditutup dan rekamannya memakai kodenya. Stiker PO lain, kardus yang sudah dikerjakan, dan isi yang berbeda ditolak dengan pesan prototipe.
- **Tanpa QA label.** Hold barang tetap ada.
- **Kunci:** kardus terkunci untuk akun yang membukanya. Layar mengirim tanda hidup bila ada aktivitas. Kunci habis 20 menit setelah tanda terakhir, lalu packer lain boleh mengambil alih dengan hitungan dari nol.
- **Rekaman:** kamera wajib, sedangkan mikrofon dipakai bila ada. Video ditulis ke folder PC stasiun lewat izin "pilih folder" Chrome/Edge, sebagai `<tanggal>/<NO_PO>-<NO_KARDUS>-<EAN-13>.mp4` + `.json`, misalnya `2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031.mp4`. Karakter selain huruf, angka, dan titik di nomor PO diganti `_`, dan nomor kardus ditulis 3 digit. Bila nama itu sudah ada di folder (kardus dipacking ulang di hari yang sama), kios menambah `-2`, `-3`, dan seterusnya, jadi rekaman sebelumnya tidak tertimpa. Rekaman lama tetap bernama `Packing_<kode kardus>_<id>`, dan server masih menerima nama lama dari tab kios yang belum dimuat ulang. Server mencatat data rekamannya (path, ukuran, durasi, SHA-256, nama PC), lalu kios mengunggah videonya ke server untuk Arsip Video (lihat "Penyimpanan file"). Kardus baru bisa ditutup setelah berkas tersimpan.
- **Format video:** kios merekam MP4 (H.264 + AAC) bila browser mendukung, supaya bisa diputar di semua iPhone dan Android. Browser yang belum mendukung memakai cadangan WebM (VP9 + Opus, ekstensi `.webm`), yang di iPhone baru bisa diputar mulai iOS 17.4. Bitrate yang diminta 1 Mbit/s untuk video dan 64 kbit/s untuk audio. Chrome di Windows memakai 96 kbit/s untuk AAC, jadi totalnya kira-kira 7,5 MB per menit (diukur 11 Des 2026). Setelah rekam, file disusun ulang di browser dengan Mediabunny: MP4 menjadi fast start (indeks di depan), sedangkan WebM mendapat durasi dan indeks. Pemutar jadi bisa mulai dan lompat ke penanda tanpa mengunduh seluruh file. File asli yang disimpan bila penyusunan gagal, tidak selesai dalam 20 detik, hasilnya lebih kecil dari 95% file asli (tanda ada bagian yang tidak terbaca), atau file di atas 200 MB. Rekaman lama `.webm` tetap bisa diputar.
- **Syarat stasiun:** Chrome atau Edge, kamera, dan alamat https (atau localhost). Folder rekaman dan "Nama PC" diatur sekali per PC.
- **Layar:** kios muat satu layar tanpa digulir mulai 1280×600 (laptop 1366×768 dengan bilah browser). Pada tinggi layar 820 px ke bawah, header, tahapan, strip PO, dan footer dipadatkan. Kotak "Tutup, scan BARCODE KARDUS" mengisi sisa ruang; bila tingginya kurang dari 330 px, kalimat dan gambar stiker disusun berdampingan. Layar "Scan barcode NOMOR PO" juga berdampingan bila panelnya lebih pendek dari 600 px. Selama jendela sukses tampil, keenam tahapan tercentang sampai "Rekaman tersimpan", lalu kembali ke "Mulai Packing".
- **Hitungan pcs** ada di peramban dan diperiksa server saat tutup. Kardus yang dibuka ulang dihitung dari nol.
- **Cek berat:** berat timbang (gram) dibandingkan dengan berat di label kardus. Selisih sampai 200 g langsung lanjut. Selisih lebih dari 200 g memunculkan kotak merah "BERAT TIDAK SESUAI": tunjukkan isi kardus ke kamera, lalu tekan Enter (input kosong) untuk mengonfirmasi. Label tanpa berat memakai jalur manual: kotak biru, tulis berat di label, ketik berat, lalu Enter sekali lagi di kotak kuning. Kardus tetap ditutup dan dicatat. Server menghitung ulang berat label dari rekaman cetak terakhir dan menolak tutup tanpa konfirmasi yang cocok (`weightConfirmation`). Hasilnya (`weight_check`, `weight_label_grams`, `weight_confirmed_at`) tampil di detail PO sebagai "Berat menyimpang +… g" atau "Berat ditulis manual". Pindah kardus fisik mengecek ulang berat terhadap label kardus baru.


## Pengiriman

Halaman **`/pengiriman`** (Superadmin dan Admin) mengikuti prototipe v5 (1 Des 2026). Peta perubahannya ada di `../docs/prototipe-v5-pengiriman.md`, dan rancangannya di `../docs/superpowers/specs/2026-12-03-pengiriman-v5-design.md`.

- **Cetak (Admin):** pilih tanggal terbit PO (batch), centang PO yang punya kardus Selesai packing dan belum masuk surat jalan, lalu "Cetak surat". Semua kardus siap dari PO yang dicentang ikut; PO yang baru sebagian dipacking boleh dicetak, dan kardus berikutnya masuk surat jalan lain. Server memberi nomor `SJ/{kode}/{MM-YYYY}/{nnn}`, menyimpan isi lembar apa adanya (beku), dan kardusnya menjadi **Siap jalan**. Lembar A4 tegak berisi dua salinan (Asli – Penerima dan Arsip – Pengirim) dengan kop `public/surat-jalan/kop.jpg` dari prototipe; maks 12 PO per halaman, sisanya bersambung. Cetak dengan skala 100% dan matikan header/footer browser. Saat dialog cetak terbuka, judul halaman diganti nomor surat jalan (`SJ_CNTG_12-2026_005`), sehingga "Simpan sebagai PDF" langsung menamai file itu.
- **Syarat cetak:** data pengirim (alamat dan telp produsen) diisi Admin di panel "Data surat jalan", dan data penerima diatur Superadmin. Keduanya memakai konfirmasi password.
- **Validasi (Admin):** unggah 1–5 file surat jalan bertanda tangan (PDF, PNG, atau JPG; masing-masing maks 10 MB; jenis dicek dari isi file). File dibaca di browser: teks PDF digital dibaca langsung. PDF yang dicetak lewat printer "Adobe PDF" mengubah tiap huruf menjadi gambar garis (font Type3 tanpa ToUnicode); huruf itu dikenali persis dari bentuk vektornya dengan mencocokkannya ke Liberation Sans (setara metrik Arial, font lembar surat jalan) beserta lebar langkahnya, tanpa OCR, sehingga file yang sama selalu memberi hasil yang sama. PDF yang tetap tidak memuat judul SURAT JALAN (hasil scan) digambar per halaman dengan pdf.js (maks 4 halaman) lalu dibaca dengan OCR, begitu juga foto (tesseract.js, bahasa Indonesia dan Inggris). Lima cek dokumen (judul SURAT JALAN, nomor surat jalan, kotak DARI/KEPADA, tabel barang, nomor PO yang dikenal) harus lolos, nomor surat jalan harus ada di daftar Siap jalan produsen ini, dan PO-nya harus milik surat jalan itu; selain itu file ditolak dengan daftar cek. Kardus dicocokkan dari kolom Kardus ("1–3, 5/25") dan kode kardus: Cocok (dengan pcs), Tidak di surat jalan ini, Ganda di dokumen, atau Tidak dikenal. "Update" hanya aktif bila semua baris Cocok. Kardus surat jalan yang tidak tertulis masuk "Belum ikut" dan kembali Selesai packing. "Atau nomor surat jalan cetakan sistem" + Cari (juga tombol Validasi di Riwayat) memakai daftar kardus penuh surat jalan itu; file tetap wajib dan nomornya harus sama. Server menerima hasil pembacaan (`reading`: cara baca, jumlah halaman, nomor), menolak nomor yang beda, dan mencatatnya di audit. File yang diunggah diberi nama baku dari nomor surat jalan sebelum dikirim, misalnya `SJ_CNTG_12-2026_003.pdf` (garis miring menjadi `_`; bila lebih dari satu file: `-1`, `-2`, dan seterusnya; ekstensi mengikuti isi file). Nama itu yang tampil di Riwayat dan dipakai saat unduh.
- **Aset OCR:** `scripts/ocr-assets.mjs` (dijalankan `predev` dan `prebuild`) menyalin worker, core WebAssembly, dan data bahasa tesseract serta worker, font standar (termasuk Liberation Sans Regular/Bold, acuan bentuk huruf PDF printer Adobe, ±280 KB), dan decoder WebAssembly pdf.js (`public/ocr/pdf/`) dari `node_modules` ke `public/ocr/` (tidak masuk git). Browser mengunduhnya dari server sendiri saat pertama dibutuhkan (OCR ±8 MB, pdf.js ±1,5 MB), tanpa CDN; CSP memakai `worker-src 'self'`.
- **Batalkan (Admin, password):** surat jalan Siap jalan menjadi Dibatalkan dan kardusnya kembali Selesai packing. Surat jalan Terkirim kembali Siap jalan (batal validasi); file bukti tetap tersimpan dan tampil sebagai "Bukti lama".
- **Cetak ulang:** Admin mengajukan dengan alasan, Superadmin memutuskan di beranda atau di `/pengiriman`, lalu Admin mencetak sekali lembar yang sama ("Cetak ulang" di Riwayat atau "Cetak sekarang").
- **Riwayat** menampilkan 200 surat jalan terbaru dengan file bukti ("Buka file"). Superadmin hanya melihat.

**File surat jalan.** File bukti tidak disimpan di database. Nama filenya buatan server: `{kode produsen}/{YYYY-MM}/{id}.{pdf|jpg|png}`. Lokasinya mengikuti `STORAGE_DRIVER`, yaitu folder disk atau bucket S3 (lihat "Penyimpanan file"). Ketentuan untuk folder disk:

- `SURAT_JALAN_DIR` di `.env` berisi path absolut. Bila kosong, development memakai `web/storage/surat-jalan` dan tes memakai `web/storage/surat-jalan-test` (dibersihkan tes integrasi). Di produksi variabel ini wajib diisi; bila kosong, validasi ditolak dengan pesan "Folder file surat jalan belum diatur."
- `web/storage/` tidak masuk git.
- Validasi mengirim sampai 51 MB per permintaan. Atur batas body reverse proxy seperti di bagian "Menjalankan".
- **Folder atau bucket ini wajib ikut dicadangkan bersama database.** Database hanya menyimpan nama, ukuran, dan SHA-256 file. Bila file hilang atau tidak ikut dipulihkan, "Buka file" menjawab 404 "File surat jalan tidak ditemukan di server.".

## Penyimpanan file

Video rekaman (Arsip Video) dan file surat jalan disimpan di tempat yang sama, dipilih dengan `STORAGE_DRIVER`:

- **`disk` (bawaan):** video di `RECORDING_DIR`, surat jalan di `SURAT_JALAN_DIR`. Bila kosong, development memakai `web/storage/rekaman` dan `web/storage/surat-jalan`. Di produksi keduanya wajib diisi.
- **`s3`:** satu bucket S3-compatible mana pun. Video disimpan di `rekaman/{kunci}` dan surat jalan di `surat-jalan/{nama file}`. Kunci di database tidak berubah, jadi data bisa dipindah tanpa migrasi database.

| Variabel | Isi |
|---|---|
| `STORAGE_DRIVER` | `disk` atau `s3` |
| `S3_ENDPOINT` | URL lengkap penyedia, misalnya `https://s3.ap-southeast-3.amazonaws.com` |
| `S3_REGION` | region penyedia |
| `S3_BUCKET` | nama bucket |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | kunci akses khusus bucket ini |
| `S3_FORCE_PATH_STYLE` | `true` untuk alamat `endpoint/bucket/kunci`, `false` (bawaan) untuk `bucket.endpoint/kunci` |
| `S3_PLAYBACK` | `app` (bawaan): video diputar lewat aplikasi. `direct`: browser mengambil video langsung dari penyedia dengan tautan bertanda tangan 15 menit. |

Nama lama `RECORDING_STORAGE` dan `RECORDING_S3_*` ditolak saat start dengan pesan yang menyebut nama barunya. `STORAGE_DRIVER=s3` dengan isian `S3_*` yang belum lengkap juga ditolak.

`S3_PLAYBACK=direct` mengurangi beban aplikasi, tetapi penyedianya harus bisa dijangkau browser lewat https. Aplikasi https menolak start bila `direct` dipakai dengan endpoint `http`. S3 internal (Garage) selalu memakai `app`.

**Penyedia.** Perbedaan antarpenyedia hanya nilai env. Garage diuji langsung di proyek ini. Penyedia lain belum diuji: buktikan dulu dengan `npm run storage:check` memakai kunci Anda sendiri.

| Penyedia | `S3_ENDPOINT` | `S3_REGION` | `S3_FORCE_PATH_STYLE` | Catatan |
|---|---|---|---|---|
| Garage internal | `http://garage:3900` | `garage` | `true` | Diuji. Lihat `deploy/storage/README.md`. |
| AWS Jakarta | `https://s3.ap-southeast-3.amazonaws.com` | `ap-southeast-3` | `false` | Region opt-in, aktifkan dulu di akun. Buktikan dengan `storage:check`. |
| Alibaba OSS Jakarta | `https://s3.oss-ap-southeast-5.aliyuncs.com` | `oss-ap-southeast-5` | `false` | Hanya virtual-hosted. Endpoint `-internal` hanya bisa dari ECS Alibaba. Buktikan dengan `storage:check`. |
| Tencent COS Jakarta | `https://cos.ap-jakarta.myqcloud.com` | `ap-jakarta` | `false` | Nama bucket berbentuk `nama-APPID`. Buktikan dengan `storage:check`. |
| IDCloudHost | dari panel IDCloudHost | dari panel | coba `true` | Dokumentasi belum ditemukan. Buktikan dengan `npm run storage:check -- --ukuran-penuh`. |

`storage:check` tanpa opsi menguji simpan, ukuran, baca sebagian, baca utuh, tautan bertanda tangan, bucket privat, dan hapus dengan objek uji 4 MiB yang selalu dihapus. Batas video 2 GiB baru terbukti dengan `npm run storage:check -- --ukuran-penuh`, yang mengunggah satu objek 2 GiB buatan lalu menghapusnya (butuh waktu dan kuota lalu lintas). Pilih penyedia di region yang sama dengan VPS.

**Bucket dan kunci.**

- Bucket harus privat. `storage:check` gagal bila objek bisa dibaca tanpa tanda tangan.
- Kunci akses hanya untuk bucket ini, dengan hak baca, tulis, hapus, dan daftar isi bucket. Tanpa hak daftar, AWS menjawab 403 (bukan 404) untuk objek yang belum ada, sehingga `storage:copy-to-s3` berhenti dan "Buka file" menjawab galat server. Contoh kebijakan IAM untuk AWS (ganti `nama-bucket`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": "arn:aws:s3:::nama-bucket" },
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::nama-bucket/*" }
  ]
}
```

- CORS tidak perlu, karena `<video>` diputar tanpa atribut `crossorigin`.

**Pindah dari disk ke S3.**

1. Isi `S3_*` (biarkan `STORAGE_DRIVER=disk`), lalu jalankan `npm run storage:check`.
2. Jalankan `npm run storage:copy-to-s3`. Perintah ini menyalin video dan surat jalan, mencocokkan ukuran dan SHA-256 dengan database, melewati yang sudah ada dengan ukuran sama, dan melaporkan file yang tidak cocok atau hilang di disk. Aman diulang.
3. Ganti `STORAGE_DRIVER=s3`, lalu restart aplikasi.
4. Jalankan `npm run storage:copy-to-s3` sekali lagi untuk file yang masuk di antara langkah 2 dan 3.

**Pindah antarpenyedia S3** (misalnya Garage ke Alibaba) tidak memakai kode aplikasi, karena kunci objeknya sama persis:

1. `rclone copy lama:bucket baru:bucket --checksum` (atau `--size-only` bila kedua penyedia tidak berbagi jenis checksum).
2. `npm run storage:check` dengan env penyedia baru.
3. Ganti `S3_*` ke penyedia baru, lalu restart aplikasi.
4. Jalankan `rclone copy` yang sama sekali lagi.

**Catatan deploy.**

- Garage satu node bukan cadangan. Volume Garage atau bucket penyedia wajib ikut dicadangkan bersama database.
- Kios mengunggah video sampai 2 GiB lewat aplikasi. Reverse proxy harus menerima body sebesar itu untuk `PUT /api/v1/recordings/{id}/file`, misalnya `client_max_body_size 2g;` di location tersebut.

**Tes.** `npm test` dan `npm run test:integration` memakai S3 tiruan. `npm run test:storage` menguji driver terhadap S3 sungguhan dari `.env.storage-test` (contoh: `.env.storage-test.example`).
