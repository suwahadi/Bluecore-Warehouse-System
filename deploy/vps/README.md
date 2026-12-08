# Deploy VPS dengan Docker

Aplikasi, database, HTTPS, dan penyimpanan file berjalan di satu VPS Debian dengan Docker Compose. Alamatnya `https://<IP-publik>` tanpa domain: Caddy meminta sertifikat Let's Encrypt untuk alamat IP (profil `shortlived`, berlaku sekitar 6 hari, diperpanjang otomatis).

## Isi folder

| File | Isi |
|---|---|
| `compose.yml` | Proyek `bluecore`: `caddy` (port 80 dan 443), `app` (Next.js), `db` (MySQL 8.4), `tools` (migrasi, purge, pemeriksa S3; hanya lewat `run`). Database dan aplikasi tanpa port ke host. |
| `Caddyfile` | Situs `{$PUBLIC_IP}`, sertifikat IP Let's Encrypt, `reverse_proxy app:3000`. `default_sni` wajib karena browser tidak mengirim SNI untuk alamat IP. Kontainer `caddy` dibuat ulang otomatis saat file ini berubah (label sidik file dari `compose.sh`). |
| `.env.example` | Nama variabel `deploy/vps/.env`. File aslinya dibuat `setup.sh`. |
| `setup.sh <ip-publik>` | Persiapan VPS sekali: firewall, zona waktu, rahasia acak, timer. Aman diulang; rahasia yang sudah ada tidak diganti. |
| `deploy.sh` | Pasang atau update: tarik `main`, Garage + `init.sh`, build image bertanda commit, migrasi, nyalakan. |
| `activate.sh <tag>` | Menyalakan image dengan tag tertentu. Bila tidak sehat dalam 180 detik, kembali ke tag sebelumnya. |
| `compose.sh` | `docker compose` untuk proyek ini dengan file env yang benar. Contoh: `compose.sh ps`, `compose.sh logs -f app`. |
| `db-root.sh` | Menjalankan `mysql` atau `mysqldump` sebagai root di kontainer `db` tanpa password di argumen perintah. |
| `backup.sh`, `purge.sh`, `systemd/` | Cadangan database 02.00 WIB dan purge rekaman 03.00 WIB setiap hari. |

Garage berjalan sebagai proyek terpisah `bluecore-storage` dari `deploy/storage/` (lihat README di sana). Aplikasi menjangkaunya lewat jaringan `bluecore-storage_default` di `http://garage:3900`.

## Menyalakan dari nol

Kebutuhan: Debian 13, Docker Engine dengan plugin compose, `git`, akses root. Port 80/tcp, 443/tcp, dan 443/udp harus terbuka juga di firewall panel penyedia VPS, karena Let's Encrypt memeriksa port 80 dari internet.

```bash
git clone https://github.com/suwahadi/Bluecore-Warehouse-System.git /opt/bluecore
bash /opt/bluecore/deploy/vps/setup.sh <ip-publik>
bash /opt/bluecore/deploy/vps/deploy.sh
```

Unit systemd memakai path `/opt/bluecore`, jadi clone harus di sana.

Database baru masih kosong. Buat superadmin pertama:

```bash
/opt/bluecore/deploy/vps/compose.sh run --rm tools tsx scripts/bootstrap-superadmin.ts --name "Nama Superadmin" --username superadmin
```

## Update

```bash
bash /opt/bluecore/deploy/vps/deploy.sh
```

Bila build atau migrasi gagal, versi yang berjalan tidak disentuh. Bila versi baru tidak sehat, `activate.sh` menyalakan lagi versi sebelumnya dan perintah keluar dengan galat. Database tidak ikut dikembalikan, jadi migrasi harus tetap cocok dengan kode versi sebelumnya (hanya menambah). Tag yang sedang jalan ada di `deploy/vps/.deployed`. Kembali manual ke tag lain: `bash deploy/vps/activate.sh <tag>` (lihat tag dengan `docker image ls bluecore-app`).

## Keadaan dan log

```bash
cd /opt/bluecore/deploy/vps
./compose.sh ps
./compose.sh logs -f app
./compose.sh logs caddy
systemctl list-timers 'bluecore-*'
```

## Cadangan dan pemulihan

Cadangan harian ada di `/var/backups/bluecore/db-<tanggal>.sql.gz` (14 file terbaru). Folder ini ada di disk VPS yang sama, jadi bukan pengganti cadangan di luar VPS: aktifkan snapshot atau backup mingguan di panel penyedia VPS, karena isi Garage (video dan surat jalan) juga hanya ada di disk ini.

Cadangan manual: `bash /opt/bluecore/deploy/vps/backup.sh`.

Pemulihan (aplikasi dihentikan dulu):

```bash
cd /opt/bluecore/deploy/vps
./compose.sh stop app
gunzip -c /var/backups/bluecore/db-<tanggal>.sql.gz | ./db-root.sh mysql bluecore_warehouse
./compose.sh run --rm tools tsx scripts/migrate.ts
bash activate.sh "$(cat .deployed)"
```

## Akun

Bila database diisi dari salinan dev, akun demo ikut dengan password yang mudah ditebak. Ganti password semua akun demo lewat aplikasi segera setelah deploy, karena alamat IP bisa dibuka dari internet.
