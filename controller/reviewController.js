const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");
const {
    Op,
    parseId,
    requiredText,
    numericField,
    getPagination,
    paginationMetadata,
    getOrderWithService,
    getOrderIdsForUser
} = require("./helpers");

const Review = db.Review;

function reviewResponse(review) {
    return {
        id: review.id,
        order_id: review.order_id,
        rating: review.rating,
        komentar: review.komentar
    };
}

function validateContent(body) {
    const { rating, komentar } = body || {};

    return {
        rating: numericField(rating, "Rating", {
            min: 1,
            max: 5,
            integer: true
        }),
        komentar: requiredText(komentar, "Komentar", 5000)
    };
}

function assertClientOwner(user, order) {
    if (user.role !== "klien" || Number(order.klien_id) !== Number(user.id)) {
        throw new ApiError(403, "Hanya klien pemilik order yang dapat mengakses ulasan ini.");
    }
}

function assertCompletedOrder(order) {
    if (order.status !== "selesai") {
        throw new ApiError(409, "Ulasan hanya dapat dipakai untuk order selesai.");
    }
}

async function create(req, res) {
    const { order_id } = req.body || {};
    const orderId = parseId(order_id, "ID order");
    const values = validateContent(req.body);
    const order = await getOrderWithService(orderId);

    assertClientOwner(req.user, order);
    assertCompletedOrder(order);

    const existingReview = await Review.findOne({
        where: { order_id: order.id }
    });

    if (existingReview) {
        throw new ApiError(409, "Order ini sudah memiliki ulasan.");
    }

    const review = await Review.create({
        ...values,
        order_id: order.id
    });

    return res.status(201).json({
        message: "Ulasan berhasil ditambahkan.",
        data: reviewResponse(review)
    });
}

async function list(req, res) {
    const { page, limit, offset } = getPagination(req.query);
    const orderIds = await getOrderIdsForUser(req.user);

    if (orderIds.length === 0) {
        return res.status(200).json({
            data: [],
            pagination: paginationMetadata(page, limit, 0)
        });
    }

    const where = { order_id: { [Op.in]: orderIds } };
    const search = req.query.search === undefined
        ? ""
        : String(req.query.search).trim();

    if (search) {
        where.komentar = { [Op.iLike]: `%${search}%` };
    }

    if (req.query.rating !== undefined && req.query.rating !== "") {
        where.rating = numericField(req.query.rating, "Rating", {
            min: 1,
            max: 5,
            integer: true
        });
    }

    const { rows, count } = await Review.findAndCountAll({
        where,
        limit,
        offset,
        order: [["id", "DESC"]]
    });

    return res.status(200).json({
        data: rows.map(reviewResponse),
        pagination: paginationMetadata(page, limit, count)
    });
}

async function detail(req, res) {
    const id = parseId(req.params.id, "ID ulasan");
    const review = await Review.findByPk(id);

    if (!review) {
        throw new ApiError(404, "Ulasan tidak ditemukan.");
    }

    const order = await getOrderWithService(review.order_id);
    assertClientOwner(req.user, order);

    return res.status(200).json({
        data: reviewResponse(review)
    });
}

async function update(req, res) {
    const id = parseId(req.params.id, "ID ulasan");
    const review = await Review.findByPk(id);

    if (!review) {
        throw new ApiError(404, "Ulasan tidak ditemukan.");
    }

    const order = await getOrderWithService(review.order_id);
    assertClientOwner(req.user, order);
    assertCompletedOrder(order);

    Object.assign(review, validateContent(req.body));
    await review.save();

    return res.status(200).json({
        message: "Ulasan berhasil diperbarui.",
        data: reviewResponse(review)
    });
}

async function remove(req, res) {
    const id = parseId(req.params.id, "ID ulasan");
    const review = await Review.findByPk(id);

    if (!review) {
        throw new ApiError(404, "Ulasan tidak ditemukan.");
    }

    const order = await getOrderWithService(review.order_id);
    assertClientOwner(req.user, order);
    assertCompletedOrder(order);

    await review.destroy();

    return res.status(200).json({
        message: "Ulasan berhasil dihapus."
    });
}

module.exports = {
    create,
    list,
    detail,
    update,
    remove
};
