const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");
const {
    Op,
    parseId,
    optionalText,
    getPagination,
    paginationMetadata,
    getOrderInclude,
    getOrderWithService,
    assertOrderAccess,
    getOrderListWhere,
    canCompleteOrder,
    orderResponse
} = require("./helpers");

const Order = db.Order;
const Service = db.Service;
const Milestone = db.Milestone;
const Review = db.Review;

const ORDER_STATUSES = ["menunggu", "diterima", "dikerjakan", "selesai", "dibatalkan"];

async function create(req, res) {
    const { service_id, catatan } = req.body || {};
    const serviceId = parseId(service_id, "ID jasa");
    const notes = optionalText(catatan, "Catatan", 2000);
    const service = await Service.findByPk(serviceId);

    if (!service) {
        throw new ApiError(404, "Jasa tidak ditemukan.");
    }

    // Harga dan status selalu diambil dari server, bukan dari body.
    const order = await Order.create({
        klien_id: req.user.id,
        service_id: service.id,
        catatan: notes,
        harga_disepakati: service.harga,
        status: "menunggu"
    });

    return res.status(201).json({
        message: "Order berhasil dibuat.",
        data: orderResponse(order, service)
    });
}

async function list(req, res) {
    const { page, limit, offset } = getPagination(req.query);
    const where = await getOrderListWhere(req.user);

    if (where.id === -1) {
        return res.status(200).json({
            data: [],
            pagination: paginationMetadata(page, limit, 0)
        });
    }

    const search = req.query.search === undefined
        ? ""
        : String(req.query.search).trim();
    const status = req.query.status === undefined
        ? ""
        : String(req.query.status).trim();

    if (search) {
        where.catatan = { [Op.iLike]: `%${search}%` };
    }

    if (status) {
        if (!ORDER_STATUSES.includes(status)) {
            throw new ApiError(400, "Status order tidak valid.");
        }

        where.status = status;
    }

    const { rows, count } = await Order.findAndCountAll({
        where,
        include: getOrderInclude(),
        limit,
        offset,
        distinct: true,
        order: [["id", "DESC"]]
    });

    return res.status(200).json({
        data: rows.map((order) => orderResponse(order)),
        pagination: paginationMetadata(page, limit, count)
    });
}

async function detail(req, res) {
    const id = parseId(req.params.id, "ID order");
    const order = await getOrderWithService(id);

    assertOrderAccess(req.user, order);

    return res.status(200).json({
        data: orderResponse(order)
    });
}

async function update(req, res) {
    const id = parseId(req.params.id, "ID order");
    const order = await getOrderWithService(id);

    assertOrderAccess(req.user, order);

    const isClientOwner = req.user.role === "klien"
        && Number(order.klien_id) === Number(req.user.id);
    const isProviderOwner = req.user.role === "penyedia"
        && order.service
        && Number(order.service.penyedia_id) === Number(req.user.id);

    if (!isClientOwner && !isProviderOwner) {
        throw new ApiError(403, "Anda tidak diizinkan mengubah order ini.");
    }

    const body = req.body || {};
    let hasChanges = false;
    let nextNotes = order.catatan || "";

    if (body.catatan !== undefined) {
        if (!isClientOwner) {
            throw new ApiError(403, "Hanya klien pemilik order yang dapat mengubah catatan.");
        }

        if (order.status !== "menunggu") {
            throw new ApiError(409, "Catatan hanya dapat diubah saat order menunggu.");
        }

        nextNotes = optionalText(body.catatan, "Catatan", 2000);
        hasChanges = true;
    }

    if (body.status !== undefined) {
        const nextStatus = body.status;

        if (typeof nextStatus !== "string" || !ORDER_STATUSES.includes(nextStatus)) {
            throw new ApiError(400, "Status order tidak valid.");
        }

        if (nextStatus !== order.status) {
            let transitionAllowed = false;

            if (isProviderOwner) {
                if (order.status === "menunggu" && nextStatus === "diterima") {
                    transitionAllowed = true;
                } else if (order.status === "diterima" && nextStatus === "dikerjakan") {
                    transitionAllowed = true;
                } else if (order.status === "dikerjakan" && nextStatus === "selesai") {
                    if (!await canCompleteOrder(order.id)) {
                        throw new ApiError(409, "Order hanya bisa selesai jika minimal satu milestone ada dan semuanya disetujui.");
                    }

                    transitionAllowed = true;
                }
            } else if (isClientOwner) {
                if (
                    (order.status === "menunggu" || order.status === "diterima")
                    && nextStatus === "dibatalkan"
                ) {
                    transitionAllowed = true;
                }
            }

            if (!transitionAllowed) {
                throw new ApiError(409, "Transisi status tidak valid atau tidak diizinkan.");
            }

            order.status = nextStatus;
            hasChanges = true;
        }
    }

    if (!hasChanges) {
        throw new ApiError(400, "Tidak ada perubahan yang dikirim.");
    }

    order.catatan = nextNotes;
    await order.save();

    return res.status(200).json({
        message: "Order berhasil diperbarui.",
        data: orderResponse(order)
    });
}

async function remove(req, res) {
    const id = parseId(req.params.id, "ID order");
    const order = await getOrderWithService(id);

    if (req.user.role !== "klien" || Number(order.klien_id) !== Number(req.user.id)) {
        throw new ApiError(403, "Hanya klien pemilik order yang dapat menghapus order.");
    }

    if (order.status !== "menunggu") {
        throw new ApiError(409, "Order hanya dapat dihapus saat status menunggu.");
    }

    const [milestoneCount, reviewCount] = await Promise.all([
        Milestone.count({ where: { order_id: order.id } }),
        Review.count({ where: { order_id: order.id } })
    ]);

    if (milestoneCount + reviewCount > 0) {
        throw new ApiError(409, "Order tidak dapat dihapus karena sudah memiliki turunan.");
    }

    await order.destroy();

    return res.status(200).json({
        message: "Order berhasil dihapus."
    });
}

module.exports = {
    create,
    list,
    detail,
    update,
    remove
};
