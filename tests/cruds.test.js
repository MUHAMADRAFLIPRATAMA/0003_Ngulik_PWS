const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');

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

const dbPath = require.resolve('../config/db');
require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: async () => {}
};

const app = require('../index');
const db = require('../models');
const { Op } = db.Sequelize;

const MODEL_NAMES = ['Service', 'Portfolio', 'Order', 'Milestone', 'Review'];
const stores = Object.fromEntries(MODEL_NAMES.map((name) => [name, []]));
const counters = Object.fromEntries(MODEL_NAMES.map((name) => [name, 1]));
const originals = [];

function matches(record, where = {}) {
    return Object.entries(where).every(([key, condition]) => {
        const value = record[key];

        if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
            const symbols = Object.getOwnPropertySymbols(condition);

            if (symbols.length > 0) {
                return symbols.every((symbol) => {
                    const expected = condition[symbol];

                    if (symbol === Op.iLike || symbol === Op.like) {
                        const search = String(expected).replace(/%/g, '').toLowerCase();
                        return String(value ?? '').toLowerCase().includes(search);
                    }
                    if (symbol === Op.gte) return Number(value) >= Number(expected);
                    if (symbol === Op.lte) return Number(value) <= Number(expected);
                    if (symbol === Op.in) {
                        return expected.some((item) => String(item) === String(value));
                    }
                    if (symbol === Op.ne) return value !== expected;
                    return true;
                });
            }
        }

        return value === condition || String(value) === String(condition);
    });
}

function attachRelation(modelName, record) {
    if (!record) return null;

    if (modelName === 'Order') {
        const service = stores.Service.find((item) => (
            Number(item.id) === Number(record.service_id)
        ));
        if (service) record.service = service;
    }

    return record;
}

function filteredRecords(modelName, where) {
    return stores[modelName]
        .filter((record) => matches(record, where))
        .map((record) => attachRelation(modelName, record));
}

function sortRecords(records, order) {
    if (!order || order.length === 0) return records;

    const [field, direction] = order[0];
    const multiplier = direction === 'DESC' ? -1 : 1;

    return [...records].sort((a, b) => {
        if (a[field] === b[field]) return 0;
        return (a[field] > b[field] ? 1 : -1) * multiplier;
    });
}

function makeRecord(modelName, values) {
    const record = {
        ...values,
        id: values.id ?? counters[modelName]++
    };

    if (modelName === 'Order' && !record.status) record.status = 'menunggu';
    if (modelName === 'Milestone' && !record.status) record.status = 'belum';

    Object.defineProperties(record, {
        save: {
            enumerable: false,
            value: async function () {
                const index = stores[modelName].findIndex((item) => item.id === record.id);
                if (index === -1) stores[modelName].push(record);
                else stores[modelName][index] = record;
                return record;
            }
        },
        destroy: {
            enumerable: false,
            value: async function () {
                stores[modelName] = stores[modelName].filter((item) => item.id !== record.id);
                return record;
            }
        }
    });

    return record;
}

for (const modelName of MODEL_NAMES) {
    const Model = db[modelName];
    const originalMethods = {};

    for (const method of ['create', 'findByPk', 'findOne', 'findAll', 'findAndCountAll', 'count', 'destroy']) {
        originalMethods[method] = Model[method];
    }
    originals.push({ Model, originalMethods });

    Model.create = async (values) => {
        const record = makeRecord(modelName, values);
        stores[modelName].push(record);
        return record;
    };

    Model.findByPk = async (id) => attachRelation(
        modelName,
        stores[modelName].find((record) => Number(record.id) === Number(id)) || null
    );

    Model.findOne = async (options = {}) => attachRelation(
        modelName,
        filteredRecords(modelName, options.where)[0] || null
    );

    Model.findAll = async (options = {}) => {
        let records = filteredRecords(modelName, options.where);
        records = sortRecords(records, options.order);
        const offset = options.offset || 0;
        const end = options.limit === undefined ? undefined : offset + options.limit;
        return records.slice(offset, end);
    };

    Model.findAndCountAll = async (options = {}) => {
        let records = filteredRecords(modelName, options.where);
        const count = records.length;
        records = sortRecords(records, options.order);
        const offset = options.offset || 0;
        const end = options.limit === undefined ? undefined : offset + options.limit;
        return { rows: records.slice(offset, end), count };
    };

    Model.count = async (options = {}) => filteredRecords(modelName, options.where).length;

    Model.destroy = async (options = {}) => {
        const before = stores[modelName].length;
        stores[modelName] = stores[modelName].filter((record) => !matches(record, options.where));
        return before - stores[modelName].length;
    };
}

const providerToken = jwt.sign({ id: 10, role: 'penyedia' }, process.env.JWT_SECRET);
const otherProviderToken = jwt.sign({ id: 11, role: 'penyedia' }, process.env.JWT_SECRET);
const clientToken = jwt.sign({ id: 20, role: 'klien' }, process.env.JWT_SECRET);
const otherClientToken = jwt.sign({ id: 21, role: 'klien' }, process.env.JWT_SECRET);

test('Lima fitur CRUDS lengkap bekerja dengan otorisasi dan aturan bisnis', async () => {
    const server = app.listen(0, '127.0.0.1');

    try {
        await new Promise((resolve, reject) => {
            server.once('listening', resolve);
            server.once('error', reject);
        });

        const base = `http://127.0.0.1:${server.address().port}`;
        const api = async (method, path, options = {}) => {
            const headers = {};
            if (options.token) headers.Authorization = `Bearer ${options.token}`;
            if (options.body !== undefined) headers['Content-Type'] = 'application/json';

            const response = await fetch(base + path, {
                method,
                headers,
                body: options.body === undefined ? undefined : JSON.stringify(options.body)
            });
            const text = await response.text();
            let body = null;
            if (text) {
                try { body = JSON.parse(text); } catch { body = text; }
            }
            return { status: response.status, body };
        };

        const serviceInput = {
            judul: 'Website company',
            kategori: 'Web',
            deskripsi: 'Pembuatan website perusahaan.',
            harga: 1000000,
            lama_hari: 7
        };

        // Service: autentikasi, role, validasi, CRUDS, search/filter/pagination.
        let response = await api('POST', '/api/services', { body: serviceInput });
        assert.equal(response.status, 401);
        response = await api('POST', '/api/services', { token: clientToken, body: serviceInput });
        assert.equal(response.status, 403);
        response = await api('POST', '/api/services', {
            token: providerToken,
            body: { ...serviceInput, harga: -1 }
        });
        assert.equal(response.status, 400);

        response = await api('POST', '/api/services', {
            token: providerToken,
            body: { ...serviceInput, penyedia_id: 999 }
        });
        assert.equal(response.status, 201);
        const service1 = response.body.data;
        assert.equal(service1.penyedia_id, 10);
        assert.equal(service1.harga, 1000000);

        response = await api('POST', '/api/services', {
            token: providerToken,
            body: {
                judul: 'Aplikasi mobile', kategori: 'Mobile',
                deskripsi: 'Aplikasi Android.', harga: 3000000, lama_hari: 14
            }
        });
        assert.equal(response.status, 201);
        const service2 = response.body.data;

        response = await api('POST', '/api/services', {
            token: otherProviderToken,
            body: {
                judul: 'Website lain', kategori: 'Web',
                deskripsi: 'Website lain.', harga: 500000, lama_hari: 3
            }
        });
        assert.equal(response.status, 201);
        const service3 = response.body.data;

        response = await api('GET', '/api/services?search=Website&kategori=Web&harga_min=400000&harga_max=1200000&page=1&limit=1');
        assert.equal(response.status, 200);
        assert.equal(response.body.data.length, 1);
        assert.equal(response.body.pagination.total, 2);
        assert.equal(response.body.pagination.totalPages, 2);

        response = await api('GET', '/api/services?page=0');
        assert.equal(response.status, 400);
        response = await api('GET', '/api/services/999');
        assert.equal(response.status, 404);
        response = await api('GET', `/api/services/${service1.id}`);
        assert.equal(response.status, 200);

        response = await api('PUT', `/api/services/${service1.id}`, {
            token: otherProviderToken, body: serviceInput
        });
        assert.equal(response.status, 403);
        response = await api('PUT', `/api/services/${service1.id}`, {
            token: providerToken,
            body: { ...serviceInput, harga: -5 }
        });
        assert.equal(response.status, 400);
        response = await api('PUT', `/api/services/${service1.id}`, {
            token: providerToken,
            body: { ...serviceInput, harga: 1100000, judul: 'Website company updated' }
        });
        assert.equal(response.status, 200);
        assert.equal(response.body.data.harga, 1100000);

        response = await api('DELETE', `/api/services/${service3.id}`, {
            token: otherProviderToken
        });
        assert.equal(response.status, 200);
        response = await api('GET', `/api/services/${service3.id}`);
        assert.equal(response.status, 404);

        // Portfolio: CRUDS, validasi URL, search, dan kepemilikan.
        const portfolioInput = {
            judul: 'Aplikasi inventaris',
            deskripsi: 'Aplikasi manajemen barang.',
            tautan: 'https://github.com/contoh/inventaris'
        };
        response = await api('POST', '/api/portfolios', {
            token: providerToken,
            body: { ...portfolioInput, tautan: 'bukan-url' }
        });
        assert.equal(response.status, 400);
        response = await api('POST', '/api/portfolios', {
            token: providerToken,
            body: { ...portfolioInput, penyedia_id: 999 }
        });
        assert.equal(response.status, 201);
        const portfolio1 = response.body.data;
        assert.equal(portfolio1.penyedia_id, 10);

        response = await api('POST', '/api/portfolios', {
            token: otherProviderToken,
            body: {
                judul: 'Website portofolio', deskripsi: 'Portfolio web.',
                tautan: 'https://example.com/portfolio'
            }
        });
        assert.equal(response.status, 201);
        const portfolio2 = response.body.data;

        response = await api('GET', '/api/portfolios?search=Aplikasi&page=1&limit=1');
        assert.equal(response.status, 200);
        assert.equal(response.body.pagination.total, 1);
        response = await api('GET', `/api/portfolios/${portfolio1.id}`);
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/portfolios/${portfolio1.id}`, {
            token: otherProviderToken, body: portfolioInput
        });
        assert.equal(response.status, 403);
        response = await api('PUT', `/api/portfolios/${portfolio1.id}`, {
            token: providerToken,
            body: { ...portfolioInput, judul: 'Aplikasi inventaris updated' }
        });
        assert.equal(response.status, 200);
        response = await api('DELETE', `/api/portfolios/${portfolio2.id}`, {
            token: otherProviderToken
        });
        assert.equal(response.status, 200);
        response = await api('GET', `/api/portfolios/${portfolio2.id}`);
        assert.equal(response.status, 404);

        // Order: harga dari Service, visibility, catatan, dan transisi status.
        response = await api('POST', '/api/orders', {
            token: clientToken,
            body: { service_id: 999, catatan: 'Tidak ada jasa.' }
        });
        assert.equal(response.status, 404);
        response = await api('POST', '/api/orders', {
            token: providerToken,
            body: { service_id: service1.id }
        });
        assert.equal(response.status, 403);
        response = await api('POST', '/api/orders', {
            token: clientToken,
            body: {
                service_id: service1.id,
                catatan: 'Website toko online',
                klien_id: 999,
                harga_disepakati: 1,
                status: 'selesai'
            }
        });
        assert.equal(response.status, 201);
        const order1 = response.body.data;
        assert.equal(order1.klien_id, 20);
        assert.equal(order1.harga_disepakati, 1100000);
        assert.equal(order1.status, 'menunggu');

        response = await api('POST', '/api/orders', {
            token: clientToken,
            body: { service_id: service2.id, catatan: 'Aplikasi mobile' }
        });
        assert.equal(response.status, 201);
        const order2 = response.body.data;

        response = await api('GET', '/api/orders?status=menunggu&page=1&limit=1', {
            token: clientToken
        });
        assert.equal(response.status, 200);
        assert.equal(response.body.pagination.total, 2);
        assert.equal(response.body.data.length, 1);
        response = await api('GET', '/api/orders', { token: providerToken });
        assert.equal(response.body.pagination.total, 2);
        response = await api('GET', '/api/orders', { token: otherClientToken });
        assert.equal(response.body.pagination.total, 0);
        response = await api('GET', '/api/orders', { token: otherProviderToken });
        assert.equal(response.body.pagination.total, 0);

        response = await api('GET', `/api/orders/${order1.id}`, { token: otherClientToken });
        assert.equal(response.status, 403);
        response = await api('GET', `/api/orders/${order1.id}`, { token: providerToken });
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/orders/${order1.id}`, {
            token: clientToken, body: { catatan: 'Website toko updated' }
        });
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/orders/${order1.id}`, {
            token: providerToken, body: { catatan: 'Ubah oleh penyedia' }
        });
        assert.equal(response.status, 403);
        response = await api('PUT', `/api/orders/${order1.id}`, {
            token: providerToken, body: { status: 'diterima' }
        });
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/orders/${order1.id}`, {
            token: clientToken, body: { status: 'dikerjakan' }
        });
        assert.equal(response.status, 409);
        response = await api('PUT', `/api/orders/${order1.id}`, {
            token: providerToken, body: { status: 'dikerjakan' }
        });
        assert.equal(response.status, 200);

        response = await api('POST', '/api/reviews', {
            token: clientToken,
            body: { order_id: order1.id, rating: 5, komentar: 'Belum boleh.' }
        });
        assert.equal(response.status, 409);
        response = await api('PUT', `/api/orders/${order1.id}`, {
            token: providerToken, body: { status: 'selesai' }
        });
        assert.equal(response.status, 409);
        response = await api('DELETE', `/api/orders/${order1.id}`, { token: clientToken });
        assert.equal(response.status, 409);

        // Milestone: penyedia mengelola, klien menyetujui/revisi, aturan selesai.
        const milestoneInput = {
            order_id: order1.id,
            judul: 'Desain halaman utama',
            deskripsi: 'Buat desain responsif.',
            tenggat: '2026-12-30T23:59:59.000Z'
        };
        response = await api('POST', '/api/milestones', {
            token: otherProviderToken, body: milestoneInput
        });
        assert.equal(response.status, 403);
        response = await api('POST', '/api/milestones', {
            token: clientToken, body: milestoneInput
        });
        assert.equal(response.status, 403);
        response = await api('POST', '/api/milestones', {
            token: providerToken, body: milestoneInput
        });
        assert.equal(response.status, 201);
        const milestone1 = response.body.data;
        assert.equal(milestone1.status, 'belum');

        response = await api('POST', '/api/milestones', {
            token: providerToken,
            body: { ...milestoneInput, judul: 'Desain komponen' }
        });
        assert.equal(response.status, 201);
        const milestone2 = response.body.data;

        response = await api('GET', '/api/milestones?search=Desain&status=belum&page=1&limit=1', {
            token: clientToken
        });
        assert.equal(response.status, 200);
        assert.equal(response.body.pagination.total, 2);
        response = await api('GET', `/api/milestones/${milestone1.id}`, {
            token: otherClientToken
        });
        assert.equal(response.status, 403);
        response = await api('PUT', `/api/milestones/${milestone1.id}`, {
            token: clientToken, body: { status: 'disetujui' }
        });
        assert.equal(response.status, 409);

        response = await api('PUT', `/api/milestones/${milestone1.id}`, {
            token: providerToken, body: { status: 'diajukan' }
        });
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/milestones/${milestone1.id}`, {
            token: clientToken, body: { status: 'revisi' }
        });
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/milestones/${milestone1.id}`, {
            token: providerToken,
            body: { ...milestoneInput, status: 'diajukan' }
        });
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/milestones/${milestone1.id}`, {
            token: clientToken, body: { status: 'disetujui' }
        });
        assert.equal(response.status, 200);

        response = await api('PUT', `/api/orders/${order1.id}`, {
            token: providerToken, body: { status: 'selesai' }
        });
        assert.equal(response.status, 409);

        response = await api('PUT', `/api/milestones/${milestone2.id}`, {
            token: providerToken, body: { status: 'diajukan' }
        });
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/milestones/${milestone2.id}`, {
            token: clientToken, body: { status: 'disetujui' }
        });
        assert.equal(response.status, 200);
        response = await api('PUT', `/api/orders/${order1.id}`, {
            token: providerToken, body: { status: 'selesai' }
        });
        assert.equal(response.status, 200);
        assert.equal(response.body.data.status, 'selesai');
        response = await api('DELETE', `/api/milestones/${milestone1.id}`, {
            token: providerToken
        });
        assert.equal(response.status, 409);

        // Penghapusan order dengan turunan dan penghapusan order menunggu.
        response = await api('POST', '/api/milestones', {
            token: providerToken,
            body: { ...milestoneInput, order_id: order2.id, judul: 'Milestone order kedua' }
        });
        assert.equal(response.status, 201);
        const milestone3 = response.body.data;
        response = await api('DELETE', `/api/orders/${order2.id}`, { token: clientToken });
        assert.equal(response.status, 409);
        response = await api('DELETE', `/api/milestones/${milestone3.id}`, {
            token: providerToken
        });
        assert.equal(response.status, 200);
        response = await api('DELETE', `/api/orders/${order2.id}`, { token: clientToken });
        assert.equal(response.status, 200);

        // Review: hanya klien pemilik order selesai, unik per order, CRUDS dan filter.
        const reviewInput = {
            order_id: order1.id,
            rating: 5,
            komentar: 'Pengerjaan rapi dan tepat waktu.'
        };
        response = await api('POST', '/api/reviews', {
            token: clientToken, body: { ...reviewInput, rating: 6 }
        });
        assert.equal(response.status, 400);
        response = await api('POST', '/api/reviews', {
            token: otherClientToken, body: reviewInput
        });
        assert.equal(response.status, 403);
        response = await api('POST', '/api/reviews', {
            token: providerToken, body: reviewInput
        });
        assert.equal(response.status, 403);
        response = await api('POST', '/api/reviews', {
            token: clientToken, body: reviewInput
        });
        assert.equal(response.status, 201);
        const review1 = response.body.data;
        response = await api('POST', '/api/reviews', {
            token: clientToken, body: reviewInput
        });
        assert.equal(response.status, 409);

        response = await api('GET', '/api/reviews?search=rapi&rating=5&page=1&limit=1', {
            token: clientToken
        });
        assert.equal(response.status, 200);
        assert.equal(response.body.pagination.total, 1);
        response = await api('GET', '/api/reviews', { token: providerToken });
        assert.equal(response.status, 403);
        response = await api('GET', '/api/reviews', { token: otherClientToken });
        assert.equal(response.body.pagination.total, 0);
        response = await api('GET', `/api/reviews/${review1.id}`, {
            token: otherClientToken
        });
        assert.equal(response.status, 403);
        response = await api('GET', `/api/reviews/${review1.id}`, { token: clientToken });
        assert.equal(response.status, 200);

        response = await api('PUT', `/api/reviews/${review1.id}`, {
            token: otherClientToken,
            body: { rating: 4, komentar: 'Ubah oleh orang lain.' }
        });
        assert.equal(response.status, 403);
        response = await api('PUT', `/api/reviews/${review1.id}`, {
            token: clientToken,
            body: { rating: 4, komentar: 'Pengerjaan sangat rapi.' }
        });
        assert.equal(response.status, 200);
        assert.equal(response.body.data.rating, 4);
        response = await api('PUT', `/api/reviews/${review1.id}`, {
            token: clientToken,
            body: { rating: 0, komentar: 'Rating tidak valid.' }
        });
        assert.equal(response.status, 400);
        response = await api('DELETE', `/api/reviews/${review1.id}`, {
            token: otherClientToken
        });
        assert.equal(response.status, 403);
        response = await api('DELETE', `/api/reviews/${review1.id}`, { token: clientToken });
        assert.equal(response.status, 200);
        response = await api('GET', `/api/reviews/${review1.id}`, { token: clientToken });
        assert.equal(response.status, 404);

        // Service dengan order tidak boleh dihapus.
        response = await api('DELETE', `/api/services/${service1.id}`, {
            token: providerToken
        });
        assert.equal(response.status, 409);

        // OpenAPI memuat seluruh path CRUDS.
        const specResponse = await api('GET', '/openapi.json');
        assert.equal(specResponse.status, 200);
        for (const resource of ['services', 'portfolios', 'orders', 'milestones', 'reviews']) {
            assert.ok(specResponse.body.paths[`/${resource}`]);
            assert.ok(specResponse.body.paths[`/${resource}/{id}`]);
        }
    } finally {
        for (const { Model, originalMethods } of originals) {
            Object.assign(Model, originalMethods);
        }
        await new Promise((resolve) => server.close(resolve));
    }
});
