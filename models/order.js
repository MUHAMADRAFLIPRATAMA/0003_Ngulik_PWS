module.exports = (sequelize, DataTypes) => {
    const Order = sequelize.define("Order", {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true
        },
        klien_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: "users", key: "id" }
        },
        service_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: "services", key: "id" }
        },
        catatan: {
            type: DataTypes.TEXT,
            allowNull: true,
            defaultValue: ""
        },
        harga_disepakati: {
            type: DataTypes.DECIMAL(15, 2),
            allowNull: false
        },
        status: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: "menunggu",
            validate: {
                isIn: [["menunggu", "diterima", "dikerjakan", "selesai", "dibatalkan"]]
            }
        }
    }, {
        tableName: "orders",
        timestamps: true
    });

    Order.associate = (models) => {
        Order.belongsTo(models.User, {
            foreignKey: "klien_id",
            as: "klien"
        });
        Order.belongsTo(models.Service, {
            foreignKey: "service_id",
            as: "service",
            onDelete: "RESTRICT"
        });
        Order.hasMany(models.Milestone, {
            foreignKey: "order_id",
            as: "milestones"
        });
        Order.hasOne(models.Review, {
            foreignKey: "order_id",
            as: "review"
        });
    };

    return Order;
};
