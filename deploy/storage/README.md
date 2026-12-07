# S3 internal dengan Garage

Folder ini menjalankan [Garage](https://garagehq.deuxfleurs.fr/) satu node sebagai S3 internal untuk video rekaman dan file surat jalan. Image dikunci di `dxflrs/garage:v2.6.0`. Aplikasi tidak bergantung pada Garage: penyedia S3 lain cukup diganti lewat env (lihat bagian "Penyimpanan file" di README utama).

## Isi folder

| File | Isi |
|---|---|
| `compose.yml` | Layanan `garage`, volume `garage-meta` dan `garage-data`, tanpa port ke host. |
| `compose.dev.yml` | Tambahan untuk komputer pengembang: port S3 `127.0.0.1:3900`. |
| `garage.toml` | Satu node, `replication_factor = 1`, region S3 `garage`, alamat path style. |
| `init.sh` | Membuat bucket dan kunci aplikasi dengan hak baca dan tulis saja, lalu menulis ID dan secret kunci ke `.env.storage`. Aman dijalankan ulang. |
| `.env.storage.example` | Contoh rahasia. Salin ke `.env.storage` (tidak masuk git). |

## Menyiapkan rahasia

```bash
cp .env.storage.example .env.storage
```

Isi `.env.storage`:

| Variabel | Nilai |
|---|---|
| `GARAGE_RPC_SECRET` | `openssl rand -hex 32` |
| `GARAGE_BUCKET` | nama bucket, misalnya `bluecore` |
| `GARAGE_ACCESS_KEY_ID` | biarkan kosong, diisi `init.sh` |
| `GARAGE_SECRET_ACCESS_KEY` | biarkan kosong, diisi `init.sh` |

Kunci aplikasi dibuat oleh Garage sendiri, jadi secret-nya tidak pernah dikirim sebagai argumen perintah (tidak terlihat di daftar proses host atau event Docker). Jangan menyalin nilai `.env.storage` ke repo, tiket, atau chat.

## Menyalakan

Di VPS:

```bash
docker compose -f compose.yml --env-file .env.storage up -d
bash init.sh
```

Di komputer pengembang, tambahkan port lokal:

```bash
docker compose -f compose.yml -f compose.dev.yml --env-file .env.storage up -d
bash init.sh
```

`init.sh` dijalankan dari host karena image Garage tidak berisi shell. Skrip ini menunggu Garage siap, membuat bucket bila belum ada, meminta Garage membuat kunci `bluecore-app` bila belum ada, menulis ID dan secret kunci itu ke `.env.storage` bila berbeda, lalu memastikan kunci itu hanya punya hak baca dan tulis ke bucket tersebut (tanpa hak owner dan tanpa hak membuat bucket).

## Env aplikasi

| Variabel | Aplikasi di compose yang sama | Komputer pengembang |
|---|---|---|
| `STORAGE_DRIVER` | `s3` | `s3` |
| `S3_ENDPOINT` | `http://garage:3900` | `http://127.0.0.1:3900` |
| `S3_REGION` | `garage` | `garage` |
| `S3_BUCKET` | nilai `GARAGE_BUCKET` | nilai `GARAGE_BUCKET` |
| `S3_ACCESS_KEY_ID` | nilai `GARAGE_ACCESS_KEY_ID` | nilai `GARAGE_ACCESS_KEY_ID` |
| `S3_SECRET_ACCESS_KEY` | nilai `GARAGE_SECRET_ACCESS_KEY` | nilai `GARAGE_SECRET_ACCESS_KEY` |
| `S3_FORCE_PATH_STYLE` | `true` | `true` |
| `S3_PLAYBACK` | `app` | `app` |

Garage internal memakai `S3_PLAYBACK=app`: browser memutar video lewat aplikasi, jadi Garage tidak perlu bisa dijangkau dari internet. Aplikasi ber-https menolak start bila `S3_PLAYBACK=direct` dipakai dengan endpoint `http`.

Sesudah env diisi, buktikan dengan `npm run storage:check` (tambahkan `-- --ukuran-penuh` untuk menguji satu unggahan 2 GiB).

## Uji driver dengan Garage

`npm run test:storage` menjalankan tes driver terhadap S3 sungguhan dari `.env.storage-test` di folder `web/` (contoh: `.env.storage-test.example`). Untuk Garage dev isinya endpoint `http://127.0.0.1:3900`, region `garage`, path style `true`, dan bucket serta kunci dari `.env.storage`.

## Keamanan dan cadangan

- `compose.yml` tidak membuka port ke host. Jangan menambah port `3900`, `3901`, atau `3903` ke internet.
- Satu node tanpa replikasi bukan cadangan. Cadangkan volume `garage-meta` dan `garage-data`, atau salin bucket ke penyedia lain dengan `rclone`.
- `docker compose ... down` menghentikan Garage dan menyimpan data. `down -v` menghapus volume beserta semua video dan surat jalan.
- Naik versi Garage: baca catatan rilis lebih dulu, ganti tag image, lalu jalankan `storage:check`.

Di Windows dengan Git Bash, `init.sh` sudah mengatur `MSYS_NO_PATHCONV=1` supaya path `/garage` di dalam kontainer tidak diubah menjadi path Windows.
