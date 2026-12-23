const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");

const { Op } = db.Sequelize;

function parseId(value, label = "ID") {
    if (!["string", "number"].includes(typeof value)) {
        throw new ApiError(400, `${label} tidak valid.`);
    }

    const id = Number(value);

    if (!Number.isInteger(id) || id <= 0) {
        throw new ApiError(400, `${label} tidak valid.`);
    }

    return id;
}

function requiredText(value, field, max = 255) {
    if (typeof value !== "string" || !value.trim()) {
        throw new ApiError(400, `${field} wajib diisi.`);
    }

    const text = value.trim();

    if (text.length > max) {
        throw new ApiError(400, `${field} maksimal ${max} karakter.`);
    }

    return text;
}

function optionalText(value, field, max = 2000) {
    if (value === undefined || value === null) {
        return "";
    }

    if (typeof value !== "string") {
        throw new ApiError(400, `${field} tidak valid.`);
    }

    const text = value.trim();

    if (text.length > max) {
        throw new ApiError(400, `${field} maksimal ${max} karakter.`);
    }

    return text;
}

function numericField(value, field, options = {}) {
    const { min = 0, max = Number.MAX_SAFE_INTEGER, integer = false } = options;

    if (value === undefined || value === null || value === "") {
        throw new ApiError(400, `${field} wajib diisi.`);
    }

    if (!["string", "number"].includes(typeof value)) {
        throw new ApiError(400, `${field} harus berupa angka.`);
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
        throw new ApiError(400, `${field} harus berupa angka.`);
    }

    if (integer && !Number.isInteger(number)) {
        throw new ApiError(400, `${field} harus berupa bilangan bulat.`);
    }

    if (number < min || number > max) {
        throw new ApiError(400, `${field} harus antara ${min} dan ${max}.`);
    }

    return number;
}

function dateField(value, field) {
    if (value === undefined || value === null || value === "") {
        throw new ApiError(400, `${field} wajib diisi.`);
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new ApiError(400, `${field} tidak valid.`);
    }

    return date;
}

function getPagination(query = {}) {
    const page = query.page === undefined ? 1 : Number(query.page);
    const limit = query.limit === undefined ? 10 : Number(query.limit);

    if (!Number.isInteger(page) || page < 1) {
        throw new ApiError(400, "Halaman tidak valid.");
    }

    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new ApiError(400, "Limit harus antara 1 dan 100.");
    }

    return {
        page,
        limit,
        offset: (page - 1) * limit
    };
}

function paginationMetadata(page, limit, total) {
    return {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
    };
}

function getOrderInclude() {
    return [
        {
            model: db.Service,
            as: "service"
        }
    ];
}

async function getOrderWithService(id) {
    const order = await db.Order.findByPk(id, {
        include: getOrderInclude()
    });

    if (!order) {
        throw new ApiError(404, "Order tidak ditemukan.");
    }

    return order;
}

function canAccessOrder(user, order) {
    const isClient = Number(order.klien_id) === Number(user.id);
    const isProvider = order.service
        && Number(order.service.penyedia_id) === Number(user.id);

    return isClient || isProvider;
}

function assertOrderAccess(user, order) {
    if (!canAccessOrder(user, order)) {
        throw new ApiError(403, "Anda tidak memiliki akses ke order ini.");
    }
}

async function getOrderListWhere(user) {
    if (user.role === "klien") {
        return { klien_id: user.id };
    }

    if (user.role === "penyedia") {
        const services = await db.Service.findAll({
            where: { penyedia_id: user.id },
            attributes: ["id"]
        });
        const serviceIds = services.map((service) => service.id);

        if (serviceIds.length === 0) {
            return { id: -1 };
        }

        return { service_id: { [Op.in]: serviceIds } };
    }

    return { id: -1 };
}

async function getOrderIdsForUser(user) {
    const where = await getOrderListWhere(user);

    if (where.id === -1) {
        return [];
    }

    const orders = await db.Order.findAll({
        where,
        attributes: ["id"]
    });

    return orders.map((order) => order.id);
}

async function canCompleteOrder(orderId) {
    const [total, approved] = await Promise.all([
        db.Milestone.count({ where: { order_id: orderId } }),
        db.Milestone.count({
            where: { order_id: orderId, status: "disetujui" }
        })
    ]);

    return total > 0 && total === approved;
}

function orderResponse(order, service = order.service) {
    const response = {
        id: order.id,
        klien_id: order.klien_id,
        service_id: order.service_id,
        penyedia_id: service ? service.penyedia_id : null,
        catatan: order.catatan || "",
        harga_disepakati: Number(order.harga_disepakati),
        status: order.status
    };

    if (service) {
        response.service = {
            id: service.id,
            penyedia_id: service.penyedia_id,
            judul: service.judul,
            kategori: service.kategori,
            harga: Number(service.harga),
            lama_hari: service.lama_hari
        };
    }

    return response;
}

module.exports = {
    Op,
    parseId,
    requiredText,
    optionalText,
    numericField,
    dateField,
    getPagination,
    paginationMetadata,
    getOrderInclude,
    getOrderWithService,
    canAccessOrder,
    assertOrderAccess,
    getOrderListWhere,
    getOrderIdsForUser,
    canCompleteOrder,
    orderResponse
};
