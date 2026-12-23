const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");
const {
    Op,
    parseId,
    requiredText,
    numericField,
    getPagination,
    paginationMetadata
} = require("./helpers");

const Service = db.Service;
const Order = db.Order;

function serviceResponse(service) {
    return {
        id: service.id,
        penyedia_id: service.penyedia_id,
        judul: service.judul,
        kategori: service.kategori,
        deskripsi: service.deskripsi,
        harga: Number(service.harga),
        lama_hari: service.lama_hari
    };
}

function validateService(body) {
    const { judul, kategori, deskripsi, harga, lama_hari } = body || {};

    return {
        judul: requiredText(judul, "Judul", 255),
        kategori: requiredText(kategori, "Kategori", 100),
        deskripsi: requiredText(deskripsi, "Deskripsi", 5000),
        harga: numericField(harga, "Harga", { min: 0, max: 1000000000000 }),
        lama_hari: numericField(lama_hari, "Lama hari", {
            min: 1,
            max: 3650,
            integer: true
        })
    };
}

async function create(req, res) {
    const values = validateService(req.body);

    const service = await Service.create({
        ...values,
        penyedia_id: req.user.id
    });

    return res.status(201).json({
        message: "Jasa berhasil ditambahkan.",
        data: serviceResponse(service)
    });
}

async function list(req, res) {
    const { page, limit, offset } = getPagination(req.query);
    const where = {};
    const search = req.query.search === undefined
        ? ""
        : String(req.query.search).trim();
    const kategori = req.query.kategori === undefined
        ? ""
        : String(req.query.kategori).trim();

    if (search) {
        where.judul = { [Op.iLike]: `%${search}%` };
    }

    if (kategori) {
        where.kategori = kategori;
    }

    let minPrice;
    let maxPrice;

    if (req.query.harga_min !== undefined && req.query.harga_min !== "") {
        minPrice = numericField(req.query.harga_min, "Harga minimum", {
            min: 0,
            max: 1000000000000
        });
    }

    if (req.query.harga_max !== undefined && req.query.harga_max !== "") {
        maxPrice = numericField(req.query.harga_max, "Harga maksimum", {
            min: 0,
            max: 1000000000000
        });
    }

    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
        throw new ApiError(400, "Harga minimum tidak boleh lebih besar dari harga maksimum.");
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
        where.harga = {};

        if (minPrice !== undefined) {
            where.harga[Op.gte] = minPrice;
        }

        if (maxPrice !== undefined) {
            where.harga[Op.lte] = maxPrice;
        }
    }

    const { rows, count } = await Service.findAndCountAll({
        where,
        limit,
        offset,
        order: [["id", "DESC"]]
    });

    return res.status(200).json({
        data: rows.map(serviceResponse),
        pagination: paginationMetadata(page, limit, count)
    });
}

async function detail(req, res) {
    const id = parseId(req.params.id, "ID jasa");
    const service = await Service.findByPk(id);

    if (!service) {
        throw new ApiError(404, "Jasa tidak ditemukan.");
    }

    return res.status(200).json({
        data: serviceResponse(service)
    });
}

async function update(req, res) {
    const id = parseId(req.params.id, "ID jasa");
    const service = await Service.findByPk(id);

    if (!service) {
        throw new ApiError(404, "Jasa tidak ditemukan.");
    }

    if (Number(service.penyedia_id) !== Number(req.user.id)) {
        throw new ApiError(403, "Anda bukan pemilik jasa ini.");
    }

    const values = validateService(req.body);
    Object.assign(service, values);
    await service.save();

    return res.status(200).json({
        message: "Jasa berhasil diperbarui.",
        data: serviceResponse(service)
    });
}

async function remove(req, res) {
    const id = parseId(req.params.id, "ID jasa");
    const service = await Service.findByPk(id);

    if (!service) {
        throw new ApiError(404, "Jasa tidak ditemukan.");
    }

    if (Number(service.penyedia_id) !== Number(req.user.id)) {
        throw new ApiError(403, "Anda bukan pemilik jasa ini.");
    }

    const orderCount = await Order.count({
        where: { service_id: service.id }
    });

    if (orderCount > 0) {
        throw new ApiError(409, "Jasa tidak dapat dihapus karena sudah memiliki order.");
    }

    await service.destroy();

    return res.status(200).json({
        message: "Jasa berhasil dihapus."
    });
}

module.exports = {
    create,
    list,
    detail,
    update,
    remove
};
