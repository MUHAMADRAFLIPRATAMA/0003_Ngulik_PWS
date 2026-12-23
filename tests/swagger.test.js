const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// Konfigurasi test saja; database initializer dimock agar tidak menyentuh Supabase.
process.env.NODE_ENV = 'development';
process.env.DB_DIALECT = 'postgres';
process.env.DB_USER = 'postgres';
process.env.DB_PASS = 'test-only';
process.env.DB_DATABASE = 'test';
process.env.DB_HOST = '127.0.0.1';
process.env.DB_PORT = '5432';
process.env.JWT_SECRET = 'test-only-secret';
process.env.JWT_EXPIRES = '15m';

let databaseCalls = 0;
const dbPath = require.resolve('../config/db');
require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: async () => {
        databaseCalls++;
    }
};

const app = require('../index');
const db = require('../models');
const User = db.User;

test('Root, OpenAPI, register, dan login bekerja tanpa database sungguhan', async () => {
    const originalFindOne = User.findOne;
    const originalCreate = User.create;
    const server = app.listen(0, '127.0.0.1');

    try {
        await new Promise((resolve, reject) => {
            server.once('listening', resolve);
            server.once('error', reject);
        });

        const base = `http://127.0.0.1:${server.address().port}`;
        const postJson = (path, body) => fetch(base + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });

        // Root dan dokumentasi harus tersedia sebelum koneksi database.
        const root = await fetch(base + '/');
        assert.equal(root.status, 200);
        assert.deepEqual(await root.json(), {
            status: 'ok',
            message: 'Ngulik API aktif.',
            docs: '/api-docs'
        });
        assert.equal(databaseCalls, 0);

        const docs = await fetch(base + '/api-docs');
        assert.equal(docs.status, 200);
        assert.match(await docs.text(), /SwaggerUIBundle/);

        const openapiResponse = await fetch(base + '/openapi.json');
        assert.equal(openapiResponse.status, 200);
        const spec = await openapiResponse.json();
        assert.equal(spec.openapi, '3.0.3');
        assert.equal(spec.servers[0].url, '/api');
        assert.deepEqual(Object.keys(spec.paths).sort(), ['/', '/login', '/register'].sort());
        assert.equal(spec.paths['/'].get.servers[0].url, '/');
        assert.equal(databaseCalls, 0);

        const verifyRefs = (value) => {
            if (!value || typeof value !== 'object') return;
            if (value.$ref) {
                assert.ok(spec.components.schemas[value.$ref.split('/').pop()], value.$ref);
            }
            for (const child of Object.values(value)) verifyRefs(child);
        };
        verifyRefs(spec);

        // Validasi register dan login.
        let response = await postJson('/api/register', {});
        assert.equal(response.status, 400);
        assert.equal((await response.json()).message, 'Nama, email, password, dan role wajib diisi.');

        response = await postJson('/api/register', {
            nama: 'Budi',
            email: 'email-salah',
            password: 'Rahasia123!',
            role: 'klien'
        });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).message, 'Format email tidak valid.');

        response = await postJson('/api/register', {
            nama: 'Budi',
            email: 'budi@example.com',
            password: 'pendek',
            role: 'klien'
        });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).message, 'Password minimal 8 karakter.');

        response = await postJson('/api/register', {
            nama: 'Budi',
            email: 'budi@example.com',
            password: 'Rahasia123!',
            role: 'admin'
        });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).message, "Role harus berupa 'klien' atau 'penyedia'.");

        response = await postJson('/api/login', {});
        assert.equal(response.status, 400);
        assert.equal((await response.json()).message, 'Email dan password wajib diisi.');

        // Register berhasil: email dinormalisasi dan password tidak ikut response.
        User.findOne = async () => null;
        User.create = async (values) => ({ id: 1, ...values });
        response = await postJson('/api/register', {
            nama: '  Budi Santoso  ',
            email: 'BUDI@example.com',
            password: 'Rahasia123!',
            role: 'klien'
        });
        assert.equal(response.status, 201);
        const registered = await response.json();
        assert.equal(registered.data.nama, 'Budi Santoso');
        assert.equal(registered.data.email, 'budi@example.com');
        assert.equal(registered.data.role, 'klien');
        assert.equal('password' in registered.data, false);
        assert.equal(JSON.stringify(registered).includes('Rahasia123!'), false);

        // Email duplikat -> 409.
        User.findOne = async () => ({ id: 1, email: 'budi@example.com' });
        response = await postJson('/api/register', {
            nama: 'Budi',
            email: 'budi@example.com',
            password: 'Rahasia123!',
            role: 'klien'
        });
        assert.equal(response.status, 409);
        assert.equal((await response.json()).message, 'Email sudah terdaftar.');

        // Login berhasil: payload JWT hanya menggunakan id dan role dari database.
        const passwordHash = await bcrypt.hash('Rahasia123!', 10);
        User.findOne = async () => ({
            id: 7,
            nama: 'Budi Santoso',
            email: 'budi@example.com',
            role: 'penyedia',
            password: passwordHash
        });
        response = await postJson('/api/login', {
            email: 'BUDI@example.com',
            password: 'Rahasia123!'
        });
        assert.equal(response.status, 200);
        const loggedIn = await response.json();
        const payload = jwt.verify(loggedIn.token, process.env.JWT_SECRET);
        assert.equal(payload.id, 7);
        assert.equal(payload.role, 'penyedia');
        assert.equal('password' in loggedIn.user, false);
        assert.equal(JSON.stringify(loggedIn).includes(passwordHash), false);

        // Password salah dan email tidak terdaftar memakai pesan yang sama.
        response = await postJson('/api/login', {
            email: 'budi@example.com',
            password: 'Salah123!'
        });
        assert.equal(response.status, 401);
        const wrongPasswordMessage = (await response.json()).message;

        User.findOne = async () => null;
        response = await postJson('/api/login', {
            email: 'tidak-terdaftar@example.com',
            password: 'Rahasia123!'
        });
        assert.equal(response.status, 401);
        assert.equal((await response.json()).message, wrongPasswordMessage);
        assert.equal(wrongPasswordMessage, 'Email atau password salah.');
    } finally {
        User.findOne = originalFindOne;
        User.create = originalCreate;
        await new Promise((resolve) => server.close(resolve));
    }
});
