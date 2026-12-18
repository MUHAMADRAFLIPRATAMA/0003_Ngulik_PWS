# Ngulik - Marketplace Jasa IT Mahasiswa

REST API marketplace jasa IT yang dikerjakan oleh mahasiswa, dibangun untuk tugas akhir Pengembangan Web Service.

## Tech Stack

- **Backend**: Node.js, Express 5, Sequelize 6, PostgreSQL
- **Autentikasi**: JWT (access token + refresh token rotation)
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

## Aturan Bisnis Penting

- **Joki tugas akademik dilarang.** Ngulik adalah marketplace jasa IT mahasiswa untuk pembelajaran, bukan untuk mengerjakan tugas akademik orang lain.
- Transisi status order dan milestone divalidasi sesuai alur bisnis.
- Order hanya bisa `selesai` jika memiliki minimal satu milestone dan semuanya sudah `disetujui`.
- Data yang sudah memiliki turunan (misal order punya milestone) tidak boleh dihapus sembarangan — API akan mengembalikan `409 Conflict`.

