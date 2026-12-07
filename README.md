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

`db:setup` membuat database dan user aplikasi. `db:migrate` menjalankan migrasi lalu memberi user aplikasi hak tabel: tabel `audit_events` hanya boleh dibaca dan ditambah. `bootstrap:superadmin` hanya berjalan bila belum ada superadmin aktif. Perintah ini menampilkan password sementara sekali saja, dan password itu wajib diganti saat login pertama. Produsen, admin, dan staf dibuat dari aplikasi oleh pengelolanya.

## Menjalankan

```sh
npm run dev
```

`APP_ORIGIN` harus sama persis dengan alamat yang dibuka di browser, karena setiap permintaan yang mengubah data dicek header `Origin`-nya.

Untuk dipakai di jaringan gudang, jalankan aplikasi di belakang reverse proxy HTTPS (misalnya nginx atau Caddy) dan isi `APP_ORIGIN` dengan alamat `https://`. Proxy wajib menimpa header `X-Forwarded-For` dengan IP asli klien. Tanpa proxy, klien bisa mengisi header itu sendiri, sehingga batas percobaan login per IP bisa diakali dan IP di log audit tidak bisa dipercaya. Batas per username tetap berlaku. Proxy juga harus menerima body sampai 80 MB, karena impor data memakai file sampai 80 MB dan validasi surat jalan mengirim sampai 51 MB. Bawaan nginx hanya 1 MB, jadi isi `client_max_body_size 80m;`. Tanpa itu unggahan gagal dengan galat jaringan umum.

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
- **BARCODE KARDUS 14 digit:** prefiks produsen dari nomor manufacturer, lalu tahun, nomor seri PO, posisi batch, dan nomor kardus yang diacak, ditutup check digit mod-10. Nomor manufacturer unik dan terkunci begitu produsen punya kardus tercetak. Scan dicocokkan dengan nilai yang tersimpan di `carton_prints.barcode`.
- **Cetak:** server mencatat cetak lebih dulu, dan data stiker diambil dari jawaban server. Tidak ada pertanyaan "Label sudah tercetak?".
- **Cetak ulang** label kardus atau label batch diajukan Admin dengan alasan, lalu diputuskan Superadmin di beranda ("Penting: n pengajuan dari Admin"), di `/po`, atau di detail PO. Label kardus hanya bisa diajukan selama kardus Siap packing atau Dipacking. Pengajuan yang disetujui berlaku untuk satu kali cetak, juga bila kardusnya sudah dipacking atau terkirim. Admin mencetaknya dari tombol "Cetak ulang" di tabel kardus, atau dari "Cetak sekarang" di daftar pengajuan (label batch: panel label batch dibuka). `/po?buka={id}` membuka detail PO.
- **Batalkan packing:** Admin mengembalikan kardus Selesai packing menjadi Siap packing dengan alasan dan konfirmasi password Admin. Pembatalan dicatat di baris kardus ("Dibatalkan …").
- **Kunci:** setelah label tercetak, hanya deadline dan rencana terbit yang bisa diubah. Hapus ditolak. Di impor Master PO, Ganti untuk PO itu dikunci bila mengubah produk, qty, tahun terbit, atau isi kardus. Pulihkan versi dan impor sumber lain yang mengubah hal itu masuk "Belum bisa disimpan.".
- **Kode kardus ganda:** impor, pulihkan versi, atau Buat/Ubah PO yang membuat dua PO satu produsen menghasilkan kode kardus yang sama (angka nomor dan tahun terbit sama) masuk "Belum bisa disimpan.".
- **Pulihkan versi:** sebelum password diminta, layar Pulihkan memuat pratinjau dari `GET /data-sources/{source}/versions/{n}/restore`: perbedaan dengan versi yang dipakai, masalah, dan peringatan. Baris berubah menampilkan nilai sebelum dan sesudah. Daftar dipotong 500 baris per kelompok, dan jumlah sebenarnya tetap tampil.
- **Nomor PO:** nomor yang hanya beda huruf besar-kecil dianggap sama, seperti di database.
- **Gambar "BAGIAN ATAS"** di `public/label/bagian-atas.png` diambil dari prototipe.

## Packing

Staf memacking di **`/packing`** di stasiun akunnya. Admin memacking di **`/station`** sebagai STASIUN ADMIN. Superadmin hanya melihat hasilnya di `/po`.

- **Alur (prototipe v5):** aktifkan kamera, scan barcode NOMOR PO, scan tiap pcs, timbang (gram bulat, mis. 12550), lalu scan BARCODE KARDUS di stiker PRODUKSI untuk menutup. Kardus yang ditutup langsung Selesai packing, dan jendela sukses menampilkan kardus berikutnya.
- **Kardus berikutnya** dipilih server dari NOMOR PO: kardus yang sedang dibuka akun ini, lalu kardus isi penuh, dan kardus terakhir (isi tidak penuh) paling akhir. BARCODE KARDUS dan kode kardus tetap membuka kardus itu. BARCODE KARDUS milik kardus yang sudah selesai membuka kardus berikutnya, dan stiker itu boleh dipakai untuk menutup (`cartons.packing_label`).
- **Pindah kardus fisik:** saat menutup, stiker kardus Siap packing lain dari PO yang sama memindahkan isi ke kardus itu (`POST /packing/cartons/{id}/retarget`), lalu kardus itu yang ditutup dan rekamannya memakai kodenya. Stiker PO lain, kardus yang sudah dikerjakan, dan isi yang berbeda ditolak dengan pesan prototipe.
- **Tanpa QA label.** Hold barang tetap ada.
- **Kunci:** kardus terkunci untuk akun yang membukanya. Layar mengirim tanda hidup bila ada aktivitas. Kunci habis 20 menit setelah tanda terakhir, lalu packer lain boleh mengambil alih dengan hitungan dari nol.
- **Rekaman:** kamera wajib, sedangkan mikrofon dipakai bila ada. Video ditulis ke folder PC stasiun lewat izin "pilih folder" Chrome/Edge, sebagai `<tanggal>/Packing_<kode kardus>_<id>.webm` + `.json`. Server hanya menyimpan data rekamannya (path, ukuran, durasi, SHA-256, nama PC). Kardus baru bisa ditutup setelah berkas tersimpan.
- **Syarat stasiun:** Chrome atau Edge, kamera, dan alamat https (atau localhost). Folder rekaman dan "Nama PC" diatur sekali per PC.
- **Hitungan pcs** ada di peramban dan diperiksa server saat tutup. Kardus yang dibuka ulang dihitung dari nol.
- **Cek berat:** berat timbang (gram) dibandingkan dengan berat di label kardus. Selisih sampai 200 g langsung lanjut. Selisih lebih dari 200 g memunculkan kotak merah "BERAT TIDAK SESUAI": tunjukkan isi kardus ke kamera, lalu tekan Enter (input kosong) untuk mengonfirmasi. Label tanpa berat memakai jalur manual: kotak biru, tulis berat di label, ketik berat, lalu Enter sekali lagi di kotak kuning. Kardus tetap ditutup dan dicatat. Server menghitung ulang berat label dari rekaman cetak terakhir dan menolak tutup tanpa konfirmasi yang cocok (`weightConfirmation`). Hasilnya (`weight_check`, `weight_label_grams`, `weight_confirmed_at`) tampil di detail PO sebagai "Berat menyimpang +… g" atau "Berat ditulis manual". Pindah kardus fisik mengecek ulang berat terhadap label kardus baru.


## Pengiriman

Halaman **`/pengiriman`** (Superadmin dan Admin) mengikuti prototipe v5 (1 Des 2026). Peta perubahannya ada di `../docs/prototipe-v5-pengiriman.md`, dan rancangannya di `../docs/superpowers/specs/2026-12-03-pengiriman-v5-design.md`.

- **Cetak (Admin):** pilih tanggal terbit PO (batch), centang PO yang punya kardus Selesai packing dan belum masuk surat jalan, lalu "Cetak surat". Semua kardus siap dari PO yang dicentang ikut; PO yang baru sebagian dipacking boleh dicetak, dan kardus berikutnya masuk surat jalan lain. Server memberi nomor `SJ/{kode}/{MM-YYYY}/{nnn}`, menyimpan isi lembar apa adanya (beku), dan kardusnya menjadi **Siap jalan**. Lembar A4 tegak berisi dua salinan (Asli – Penerima dan Arsip – Pengirim) dengan kop `public/surat-jalan/kop.jpg` dari prototipe; maks 12 PO per halaman, sisanya bersambung. Cetak dengan skala 100% dan matikan header/footer browser.
- **Syarat cetak:** data pengirim (alamat dan telp produsen) diisi Admin di panel "Data surat jalan", dan data penerima diatur Superadmin. Keduanya memakai konfirmasi password.
- **Validasi (Admin):** pilih surat jalan Siap jalan, unggah 1–5 file surat jalan bertanda tangan (PDF, PNG, atau JPG; masing-masing maks 10 MB; jenis dicek dari isi file), centang kardus yang sampai, lalu "Update". Kardus yang dicentang menjadi Terkirim. Kardus yang tidak dicentang kembali Selesai packing dan bisa masuk surat jalan berikutnya.
- **Batalkan (Admin, password):** surat jalan Siap jalan menjadi Dibatalkan dan kardusnya kembali Selesai packing. Surat jalan Terkirim kembali Siap jalan (batal validasi); file bukti tetap tersimpan dan tampil sebagai "Bukti lama".
- **Cetak ulang:** Admin mengajukan dengan alasan, Superadmin memutuskan di beranda atau di `/pengiriman`, lalu Admin mencetak sekali lembar yang sama ("Cetak ulang" di Riwayat atau "Cetak sekarang").
- **Riwayat** menampilkan 200 surat jalan terbaru dengan file bukti ("Buka file"). Superadmin hanya melihat.

**Folder file surat jalan.** File bukti disimpan di disk, bukan di database, dengan nama buatan server `{kode produsen}/{YYYY-MM}/{id}.{pdf|jpg|png}`.

- `SURAT_JALAN_DIR` di `.env` berisi path absolut. Bila kosong, development memakai `web/storage/surat-jalan` dan tes memakai `web/storage/surat-jalan-test` (dibersihkan tes integrasi). Di produksi variabel ini wajib diisi; bila kosong, validasi ditolak dengan pesan "Folder file surat jalan belum diatur."
- `web/storage/` tidak masuk git.
- Validasi mengirim sampai 51 MB per permintaan. Atur batas body reverse proxy seperti di bagian "Menjalankan".
- **Folder ini wajib ikut dicadangkan bersama database.** Database hanya menyimpan nama, ukuran, dan SHA-256 file. Bila folder hilang atau tidak ikut dipulihkan, "Buka file" menjawab 404 "File surat jalan tidak ditemukan di server.".
