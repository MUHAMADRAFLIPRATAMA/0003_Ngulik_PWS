const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('crypto');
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
process.env.JWT_REFRESH_EXPIRES = '7d';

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
const RefreshToken = db.RefreshToken;
const authMiddleware = require('../middleware/authMiddleware');
const roleMiddleware = require('../middleware/roleMiddleware');

function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

test('Root, OpenAPI, auth, rotasi refresh token, logout, dan role bekerja tanpa database', async () => {
    const originals = {
        userFindOne: User.findOne,
        userFindByPk: User.findByPk,
        userCreate: User.create,
        refreshFindOne: RefreshToken.findOne,
        refreshCreate: RefreshToken.create,
        refreshDestroy: RefreshToken.destroy,
        transaction: db.sequelize.transaction
    };

    let refreshRecords = [];
    let nextRefreshId = 1;

    // Mock transaction dan model refresh token dengan penyimpanan dalam memori.
    db.sequelize.transaction = async (callback) => callback({
        LOCK: { UPDATE: 'UPDATE' }
    });

    RefreshToken.create = async (values) => {
        const record = { id: nextRefreshId++, ...values };
        record.destroy = async () => {
            refreshRecords = refreshRecords.filter((item) => item.id !== record.id);
        };
        refreshRecords.push(record);
        return record;
    };

    RefreshToken.findOne = async ({ where }) => (
        refreshRecords.find((record) => record.hash === where.hash) || null
    );

    RefreshToken.destroy = async ({ where }) => {
        const before = refreshRecords.length;
        refreshRecords = refreshRecords.filter((record) => record.hash !== where.hash);
        return before - refreshRecords.length;
    };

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
        assert.deepEqual(
            Object.keys(spec.paths).sort(),
            [
                '/', '/login', '/logout', '/register', '/refresh',
                '/services', '/services/{id}',
                '/portfolios', '/portfolios/{id}',
                '/orders', '/orders/{id}',
                '/milestones', '/milestones/{id}',
                '/reviews', '/reviews/{id}'
            ].sort()
        );
        // Root harus tetap menggunakan server root, bukan /api/.
        assert.equal(spec.paths['/'].get.servers[0].url, '/');
        assert.equal(databaseCalls, 0);

        const apiRouter = require('../routes/api');
        const actualOperations = apiRouter.stack
            .filter((layer) => layer.route)
            .flatMap((layer) => Object.keys(layer.route.methods).map((method) => (
                `${method.toUpperCase()} ${layer.route.path.replace(/:(\w+)/g, '{$1}')}`
            )));
        const documentedOperations = Object.entries(spec.paths)
            .filter(([path]) => path !== '/')
            .flatMap(([path, operations]) => Object.keys(operations).map((method) => (
                `${method.toUpperCase()} ${path}`
            )));
        assert.deepEqual(documentedOperations.sort(), actualOperations.sort());

        const verifyRefs = (value) => {
            if (!value || typeof value !== 'object') return;
            if (value.$ref) {
                assert.ok(spec.components.schemas[value.$ref.split('/').pop()], value.$ref);
            }
            for (const child of Object.values(value)) verifyRefs(child);
        };
        verifyRefs(spec);

        // authMiddleware membaca identitas dari JWT, bukan body.
        const middlewareToken = jwt.sign(
            { id: 7, role: 'klien' },
            process.env.JWT_SECRET
        );
        const authRequest = {
            headers: { authorization: `Bearer ${middlewareToken}` }
        };
        let authError;
        authMiddleware(authRequest, {}, (error) => {
            authError = error;
        });
        assert.equal(authError, undefined);
        assert.deepEqual(authRequest.user, { id: 7, role: 'klien' });

        let missingAuthError;
        authMiddleware({ headers: {} }, {}, (error) => {
            missingAuthError = error;
        });
        assert.equal(missingAuthError.status, 401);

        let invalidAuthError;
        authMiddleware(
            { headers: { authorization: 'Bearer token-salah' } },
            {},
            (error) => {
                invalidAuthError = error;
            }
        );
        assert.equal(invalidAuthError.status, 401);

        // roleMiddleware mengizinkan role yang cocok dan menolak role lain.
        let forbiddenError;
        roleMiddleware('klien')(
            { user: { role: 'penyedia' } },
            {},
            (error) => {
                forbiddenError = error;
            }
        );
        assert.equal(forbiddenError.status, 403);

        let allowedError = new Error('next belum dipanggil');
        roleMiddleware('klien')(
            { user: { role: 'klien' } },
            {},
            (error) => {
                allowedError = error;
            }
        );
        assert.equal(allowedError, undefined);

        let unauthenticatedError;
        roleMiddleware('klien')({}, {}, (error) => {
            unauthenticatedError = error;
        });
        assert.equal(unauthenticatedError.status, 401);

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

        // Login berhasil mengembalikan access token dan refresh token.
        const passwordHash = await bcrypt.hash('Rahasia123!', 10);
        const loginUser = {
            id: 7,
            nama: 'Budi Santoso',
            email: 'budi@example.com',
            role: 'penyedia',
            password: passwordHash
        };
        User.findOne = async () => loginUser;
        User.findByPk = async (id) => (id === loginUser.id ? loginUser : null);
        refreshRecords = [];

        response = await postJson('/api/login', {
            email: 'BUDI@example.com',
            password: 'Rahasia123!'
        });
        assert.equal(response.status, 200);
        const loginBody = await response.json();
        assert.ok(loginBody.accessToken);
        assert.ok(loginBody.refreshToken);
        assert.equal(loginBody.token, undefined);

        const loginPayload = jwt.verify(loginBody.accessToken, process.env.JWT_SECRET);
        assert.equal(loginPayload.id, 7);
        assert.equal(loginPayload.role, 'penyedia');
        assert.equal('password' in loginBody.user, false);
        assert.equal(JSON.stringify(loginBody).includes(passwordHash), false);

        assert.equal(refreshRecords.length, 1);
        const firstRefreshRecord = refreshRecords[0];
        assert.equal(firstRefreshRecord.user_id, 7);
        assert.notEqual(firstRefreshRecord.hash, loginBody.refreshToken);
        assert.match(firstRefreshRecord.hash, /^[a-f0-9]{64}$/);
        assert.ok(firstRefreshRecord.expires_at instanceof Date);
        assert.equal(JSON.stringify(loginBody).includes(firstRefreshRecord.hash), false);

        // Refresh berhasil: token lama dihapus dan token baru diterbitkan.
        const oldRefreshToken = loginBody.refreshToken;
        const oldRefreshHash = firstRefreshRecord.hash;
        response = await postJson('/api/refresh', {
            refreshToken: oldRefreshToken
        });
        assert.equal(response.status, 200);
        const refreshed = await response.json();
        assert.ok(refreshed.accessToken);
        assert.ok(refreshed.refreshToken);
        assert.notEqual(refreshed.refreshToken, oldRefreshToken);
        assert.equal(refreshRecords.length, 1);
        assert.notEqual(refreshRecords[0].hash, oldRefreshHash);

        const refreshedPayload = jwt.verify(refreshed.accessToken, process.env.JWT_SECRET);
        assert.equal(refreshedPayload.id, 7);
        assert.equal(refreshedPayload.role, 'penyedia');
        assert.equal('password' in refreshed.user, false);

        // Token lama tidak bisa dipakai lagi setelah rotasi.
        response = await postJson('/api/refresh', {
            refreshToken: oldRefreshToken
        });
        assert.equal(response.status, 401);
        assert.equal(
            (await response.json()).message,
            'Refresh token tidak valid atau telah kedaluwarsa.'
        );

        response = await postJson('/api/refresh', {});
        assert.equal(response.status, 400);
        assert.equal((await response.json()).message, 'Refresh token wajib diisi.');

        // Refresh token yang sudah kedaluwarsa ditolak.
        const expiredRawToken = 'expired-refresh-token';
        const expiredRecord = {
            id: nextRefreshId++,
            user_id: 7,
            hash: hashToken(expiredRawToken),
            expires_at: new Date(Date.now() - 1000)
        };
        expiredRecord.destroy = async () => {
            refreshRecords = refreshRecords.filter((record) => record.id !== expiredRecord.id);
        };
        refreshRecords.push(expiredRecord);

        response = await postJson('/api/refresh', {
            refreshToken: expiredRawToken
        });
        assert.equal(response.status, 401);

        // Logout menghapus hash refresh token dan membuat token tersebut tidak bisa dipakai.
        const currentRefreshToken = refreshed.refreshToken;
        response = await postJson('/api/logout', {
            refreshToken: currentRefreshToken
        });
        assert.equal(response.status, 200);
        assert.equal((await response.json()).message, 'Logout berhasil.');
        assert.equal(
            refreshRecords.some((record) => record.hash === hashToken(currentRefreshToken)),
            false
        );

        response = await postJson('/api/refresh', {
            refreshToken: currentRefreshToken
        });
        assert.equal(response.status, 401);

        response = await postJson('/api/logout', {});
        assert.equal(response.status, 400);

        // Logout idempotent untuk token yang sudah dicabut.
        response = await postJson('/api/logout', {
            refreshToken: currentRefreshToken
        });
        assert.equal(response.status, 200);
    } finally {
        User.findOne = originals.userFindOne;
        User.findByPk = originals.userFindByPk;
        User.create = originals.userCreate;
        RefreshToken.findOne = originals.refreshFindOne;
        RefreshToken.create = originals.refreshCreate;
        RefreshToken.destroy = originals.refreshDestroy;
        db.sequelize.transaction = originals.transaction;
        await new Promise((resolve) => server.close(resolve));
    }
});
