module.exports = (sequelize, DataTypes) => {
    const Milestone = sequelize.define("Milestone", {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true
        },
        order_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: "orders", key: "id" }
        },
        judul: {
            type: DataTypes.STRING,
            allowNull: false
        },
        deskripsi: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        tenggat: {
            type: DataTypes.DATE,
            allowNull: false
        },
        status: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: "belum",
            validate: {
                isIn: [["belum", "diajukan", "revisi", "disetujui"]]
            }
        }
    }, {
        tableName: "milestones",
        timestamps: true
    });

    Milestone.associate = (models) => {
        Milestone.belongsTo(models.Order, {
            foreignKey: "order_id",
            as: "order",
            onDelete: "RESTRICT"
        });
    };

    return Milestone;
};
