const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");
const {
    Op,
    parseId,
    requiredText,
    getPagination,
    paginationMetadata
} = require("./helpers");

const Portfolio = db.Portfolio;

function portfolioResponse(portfolio) {
    return {
        id: portfolio.id,
        penyedia_id: portfolio.penyedia_id,
        judul: portfolio.judul,
        deskripsi: portfolio.deskripsi,
        tautan: portfolio.tautan
    };
}

function validateLink(value) {
    const link = requiredText(value, "Tautan", 2000);
    let url;

    try {
        url = new URL(link);
    } catch (error) {
        throw new ApiError(400, "Tautan harus berupa URL yang valid.");
    }

    if (!["http:", "https:"].includes(url.protocol)) {
        throw new ApiError(400, "Tautan harus menggunakan HTTP atau HTTPS.");
    }

    return link;
}

function validatePortfolio(body) {
    const { judul, deskripsi, tautan } = body || {};

    return {
        judul: requiredText(judul, "Judul", 255),
        deskripsi: requiredText(deskripsi, "Deskripsi", 5000),
        tautan: validateLink(tautan)
    };
}

async function create(req, res) {
    const values = validatePortfolio(req.body);

    const portfolio = await Portfolio.create({
        ...values,
        penyedia_id: req.user.id
    });

    return res.status(201).json({
        message: "Portofolio berhasil ditambahkan.",
        data: portfolioResponse(portfolio)
    });
}

async function list(req, res) {
    const { page, limit, offset } = getPagination(req.query);
    const where = {};
    const search = req.query.search === undefined
        ? ""
        : String(req.query.search).trim();

    if (search) {
        where.judul = { [Op.iLike]: `%${search}%` };
    }

    const { rows, count } = await Portfolio.findAndCountAll({
        where,
        limit,
        offset,
        order: [["id", "DESC"]]
    });

    return res.status(200).json({
        data: rows.map(portfolioResponse),
        pagination: paginationMetadata(page, limit, count)
    });
}

async function detail(req, res) {
    const id = parseId(req.params.id, "ID portofolio");
    const portfolio = await Portfolio.findByPk(id);

    if (!portfolio) {
        throw new ApiError(404, "Portofolio tidak ditemukan.");
    }

    return res.status(200).json({
        data: portfolioResponse(portfolio)
    });
}

async function update(req, res) {
    const id = parseId(req.params.id, "ID portofolio");
    const portfolio = await Portfolio.findByPk(id);

    if (!portfolio) {
        throw new ApiError(404, "Portofolio tidak ditemukan.");
    }

    if (Number(portfolio.penyedia_id) !== Number(req.user.id)) {
        throw new ApiError(403, "Anda bukan pemilik portofolio ini.");
    }

    const values = validatePortfolio(req.body);
    Object.assign(portfolio, values);
    await portfolio.save();

    return res.status(200).json({
        message: "Portofolio berhasil diperbarui.",
        data: portfolioResponse(portfolio)
    });
}

async function remove(req, res) {
    const id = parseId(req.params.id, "ID portofolio");
    const portfolio = await Portfolio.findByPk(id);

    if (!portfolio) {
        throw new ApiError(404, "Portofolio tidak ditemukan.");
    }

    if (Number(portfolio.penyedia_id) !== Number(req.user.id)) {
        throw new ApiError(403, "Anda bukan pemilik portofolio ini.");
    }

    await portfolio.destroy();

    return res.status(200).json({
        message: "Portofolio berhasil dihapus."
    });
}

module.exports = {
    create,
    list,
    detail,
    update,
    remove
};
