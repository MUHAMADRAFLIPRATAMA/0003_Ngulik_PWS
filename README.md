# Ngulik - Marketplace Jasa IT Mahasiswa

REST API marketplace jasa IT yang dikerjakan oleh mahasiswa, dibangun untuk tugas akhir Pengembangan Web Service.

## Tech Stack

- **Backend**: Node.js, Express 5, Sequelize 6, PostgreSQL
- **Autentikasi**: JWT access token + refresh token rotation
- **Password**: bcrypt
- **Dokumentasi**: Swagger UI / OpenAPI 3.0.3
- **Deployment**: Vercel + Supabase PostgreSQL
- **Frontend**: React + Vite + React Router + Tailwind CSS (repo terpisah `0003_Ngulik_Web`)

## Struktur Proyek

```
config/       config.js, db.js
controller/   satu file per fitur
docs/         openapi.json, swagger.js
middleware/   authMiddleware.js, roleMiddleware.js, errorHandler.js
models/       index.js dan satu file per model
routes/       api.js
tests/        swagger.test.js
index.js, .sequelizerc, .env.example, .gitignore, vercel.json, README.md
```

## Menjalankan di Lokal

1. Clone repo dan buka folder project di VS Code.
2. Jalankan `npm install`.
3. Salin `.env.example` menjadi `.env`, lalu isi konfigurasi PostgreSQL dan JWT sendiri. Pastikan database sudah dibuat.
4. Jalankan `npm start` (atau `node index.js`).
5. Buka http://localhost:3000/api-docs. JSON OpenAPI tersedia di http://localhost:3000/openapi.json.
6. Jalankan `npm test` untuk smoke test tanpa database sungguhan.

## Aturan Bisnis Penting

- **Joki tugas akademik dilarang.** Ngulik adalah marketplace jasa IT mahasiswa untuk pembelajaran, bukan untuk mengerjakan tugas akademik orang lain.
- Transisi status order dan milestone divalidasi sesuai alur bisnis.
- Order hanya bisa `selesai` jika memiliki minimal satu milestone dan semuanya sudah `disetujui`.
- Data yang sudah memiliki turunan (misal order punya milestone) tidak boleh dihapus sembarangan — API akan mengembalikan `409 Conflict`.

## Catatan Progres

### Tahap 1 — Setup proyek dan koneksi database ✅

- Inisialisasi project Express 5 + Sequelize 6 dengan dependensi: `bcrypt`, `cors`, `dotenv`, `jsonwebtoken`, `pg`, `sequelize`.
- Konfigurasi database untuk development (`DB_*` variables) dan production (`POSTGRES_URL` dengan SSL untuk Supabase).
- `models/index.js` auto-load semua model dari folder `models/` dan menjalankan relasi `associate`.
- `config/db.js` menggunakan `sync({ alter: true })` hanya di development; di production hanya `sync()` tanpa alter.
- `index.js` memasang Swagger UI sebelum middleware koneksi database, hanya `listen` saat lokal, dan mengekspor `app` untuk Vercel.
- `GET /` tersedia sebagai status publik yang mengembalikan status API dan tautan `/api-docs`, tanpa koneksi database.
- Swagger UI tersedia di `/api-docs` (aset dari CDN), spesifikasi di `/openapi.json`, server relatif `/api`.
- File konfigurasi: `.env.example` (tanpa credential asli), `.gitignore`, `.sequelizerc`, `vercel.json`.

### Tahap 2 — Model User, register, dan login ✅

- Model `User` (nama, email unik, password, role `klien`/`penyedia`) dengan `toJSON` yang menghapus password agar hash tidak pernah muncul di response.
- `POST /api/register`: validasi input (field wajib, format email, password minimal 8 karakter, whitelist role), hash password dengan bcrypt, email duplikat → `409`.
- `POST /api/login`: verifikasi bcrypt dan mengembalikan access token serta refresh token.
- `middleware/errorHandler.js`: error handler terpusat — error operasional (`ApiError`) menghasilkan status code yang tepat, error 500 tidak membocorkan `err.message` mentah, constraint unik → `409`.
- OpenAPI memuat endpoint autentikasi dan smoke test menggunakan database mock.

### Tahap 3 — Refresh token dan role ✅

- Model `RefreshToken` menyimpan `user_id`, SHA-256 `hash`, dan `expires_at`; token acak hanya diberikan ke client, sedangkan hash tidak pernah dikembalikan.
- `POST /api/login` mengembalikan `accessToken` dan `refreshToken`.
- `POST /api/refresh` memvalidasi masa berlaku, menghapus token lama, dan menerbitkan pasangan token baru dalam transaction. Token lama yang dipakai ulang mendapat `401`.
- `POST /api/logout` menghapus hash refresh token; logout bersifat idempotent.
- `authMiddleware` memverifikasi access token, sedangkan `roleMiddleware("klien")` atau `roleMiddleware("penyedia")` membatasi akses berdasarkan role dari token.
- OpenAPI memuat `/refresh` dan `/logout`; operasi `GET /` tetap menggunakan override `servers` ke `/` agar tidak memanggil `/api/`.
- Smoke test mencakup login, rotasi, replay token lama, token kedaluwarsa, logout, JWT, dan role middleware. Jalankan dengan `npm test`.

### Tahap 4–8 — Lima fitur CRUDS lengkap ✅

- **Service**: model `penyedia_id`, `judul`, `kategori`, `deskripsi`, `harga`, dan `lama_hari`; GET publik dengan search judul, filter kategori/harga, dan pagination; POST/PUT/DELETE hanya untuk penyedia pemilik. Jasa yang sudah memiliki order tidak dapat dihapus (`409`).
- **Portfolio**: CRUDS lengkap dengan search judul dan pagination; GET publik, sedangkan perubahan hanya untuk penyedia pemilik.
- **Order**: klien membuat order dan harga disalin dari Service, bukan dari body; hanya klien dan penyedia terkait yang dapat melihat; search catatan, filter status, dan pagination tersedia. Transisi status divalidasi dan delete hanya saat `menunggu`.
- **Milestone**: penyedia pemilik order mengelola dan mengajukan milestone; klien menyetujui atau meminta revisi. Order hanya dapat `selesai` jika memiliki minimal satu milestone dan semuanya `disetujui`.
- **Review**: satu ulasan per order, rating 1–5, hanya klien pemilik order `selesai` yang dapat mengakses dan mengelola ulasan; search komentar dan filter rating tersedia.
- OpenAPI memuat 29 operasi API dan smoke test mencakup kelima fitur CRUDS serta aturan otorisasi/status. Jalankan `npm test`.

> Tahap berikutnya: Pemeriksaan dan dokumentasi (Tahap 9).
