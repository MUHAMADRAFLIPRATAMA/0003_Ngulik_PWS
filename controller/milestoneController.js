const db = require("../models");
const { ApiError } = require("../middleware/errorHandler");
const {
    Op,
    parseId,
    requiredText,
    dateField,
    getPagination,
    paginationMetadata,
    getOrderWithService,
    assertOrderAccess,
    getOrderIdsForUser
} = require("./helpers");

const Milestone = db.Milestone;

const MILESTONE_STATUSES = ["belum", "diajukan", "revisi", "disetujui"];

function milestoneResponse(milestone) {
    return {
        id: milestone.id,
        order_id: milestone.order_id,
        judul: milestone.judul,
        deskripsi: milestone.deskripsi,
        tenggat: milestone.tenggat,
        status: milestone.status
    };
}

function validateContent(body) {
    const { judul, deskripsi, tenggat } = body || {};

    return {
        judul: requiredText(judul, "Judul", 255),
        deskripsi: requiredText(deskripsi, "Deskripsi", 5000),
        tenggat: dateField(tenggat, "Tenggat")
    };
}

function validateStatus(status) {
    if (typeof status !== "string" || !MILESTONE_STATUSES.includes(status)) {
        throw new ApiError(400, "Status milestone tidak valid.");
    }

    return status;
}

async function create(req, res) {
    const { order_id } = req.body || {};
    const orderId = parseId(order_id, "ID order");
    const values = validateContent(req.body);
    const order = await getOrderWithService(orderId);

    if (Number(order.service.penyedia_id) !== Number(req.user.id)) {
        throw new ApiError(403, "Anda bukan penyedia untuk order ini.");
    }

    if (["selesai", "dibatalkan"].includes(order.status)) {
        throw new ApiError(409, "Milestone tidak dapat ditambahkan pada order ini.");
    }

    const milestone = await Milestone.create({
        ...values,
        order_id: order.id,
        status: "belum"
    });

    return res.status(201).json({
        message: "Milestone berhasil ditambahkan.",
        data: milestoneResponse(milestone)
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
    const status = req.query.status === undefined
        ? ""
        : String(req.query.status).trim();

    if (search) {
        where.judul = { [Op.iLike]: `%${search}%` };
    }

    if (status) {
        where.status = validateStatus(status);
    }

    const { rows, count } = await Milestone.findAndCountAll({
        where,
        limit,
        offset,
        order: [["id", "DESC"]]
    });

    return res.status(200).json({
        data: rows.map(milestoneResponse),
        pagination: paginationMetadata(page, limit, count)
    });
}

async function detail(req, res) {
    const id = parseId(req.params.id, "ID milestone");
    const milestone = await Milestone.findByPk(id);

    if (!milestone) {
        throw new ApiError(404, "Milestone tidak ditemukan.");
    }

    const order = await getOrderWithService(milestone.order_id);
    assertOrderAccess(req.user, order);

    return res.status(200).json({
        data: milestoneResponse(milestone)
    });
}

async function update(req, res) {
    const id = parseId(req.params.id, "ID milestone");
    const milestone = await Milestone.findByPk(id);

    if (!milestone) {
        throw new ApiError(404, "Milestone tidak ditemukan.");
    }

    const order = await getOrderWithService(milestone.order_id);
    assertOrderAccess(req.user, order);

    const isProvider = req.user.role === "penyedia"
        && Number(order.service.penyedia_id) === Number(req.user.id);
    const isClient = req.user.role === "klien"
        && Number(order.klien_id) === Number(req.user.id);

    if (!isProvider && !isClient) {
        throw new ApiError(403, "Anda tidak diizinkan mengubah milestone ini.");
    }

    const body = req.body || {};
    const contentKeys = ["judul", "deskripsi", "tenggat"];
    const hasContent = contentKeys.some((key) => body[key] !== undefined);
    let hasChanges = false;

    if (isProvider) {
        if (hasContent) {
            if (!["belum", "revisi"].includes(milestone.status)) {
                throw new ApiError(409, "Konten milestone hanya dapat diubah saat belum atau revisi.");
            }

            Object.assign(milestone, validateContent(body));
            hasChanges = true;
        }

        if (body.status !== undefined) {
            const nextStatus = validateStatus(body.status);

            if (nextStatus === "diajukan" && ["belum", "revisi"].includes(milestone.status)) {
                milestone.status = nextStatus;
                hasChanges = true;
            } else if (nextStatus !== milestone.status) {
                throw new ApiError(409, "Transisi status milestone tidak valid.");
            }
        }
    } else {
        if (hasContent) {
            throw new ApiError(403, "Klien hanya dapat menyetujui atau meminta revisi milestone.");
        }

        if (body.status !== undefined) {
            const nextStatus = validateStatus(body.status);

            if (milestone.status === "diajukan" && ["disetujui", "revisi"].includes(nextStatus)) {
                milestone.status = nextStatus;
                hasChanges = true;
            } else if (nextStatus !== milestone.status) {
                throw new ApiError(409, "Transisi status milestone tidak valid.");
            }
        }
    }

    if (!hasChanges) {
        throw new ApiError(400, "Tidak ada perubahan yang dikirim.");
    }

    await milestone.save();

    return res.status(200).json({
        message: "Milestone berhasil diperbarui.",
        data: milestoneResponse(milestone)
    });
}

async function remove(req, res) {
    const id = parseId(req.params.id, "ID milestone");
    const milestone = await Milestone.findByPk(id);

    if (!milestone) {
        throw new ApiError(404, "Milestone tidak ditemukan.");
    }

    const order = await getOrderWithService(milestone.order_id);

    if (
        req.user.role !== "penyedia"
        || Number(order.service.penyedia_id) !== Number(req.user.id)
    ) {
        throw new ApiError(403, "Hanya penyedia pemilik order yang dapat menghapus milestone.");
    }

    if (order.status === "selesai") {
        throw new ApiError(409, "Milestone tidak dapat dihapus setelah order selesai.");
    }

    await milestone.destroy();

    return res.status(200).json({
        message: "Milestone berhasil dihapus."
    });
}

module.exports = {
    create,
    list,
    detail,
    update,
    remove
};
