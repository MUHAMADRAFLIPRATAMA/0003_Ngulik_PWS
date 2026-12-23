module.exports = (sequelize, DataTypes) => {
    const Service = sequelize.define("Service", {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true
        },
        penyedia_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: "users", key: "id" }
        },
        judul: {
            type: DataTypes.STRING,
            allowNull: false
        },
        kategori: {
            type: DataTypes.STRING,
            allowNull: false
        },
        deskripsi: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        harga: {
            type: DataTypes.DECIMAL(15, 2),
            allowNull: false,
            validate: { min: 0 }
        },
        lama_hari: {
            type: DataTypes.INTEGER,
            allowNull: false,
            validate: { min: 1 }
        }
    }, {
        tableName: "services",
        timestamps: true
    });

    Service.associate = (models) => {
        Service.belongsTo(models.User, {
            foreignKey: "penyedia_id",
            as: "penyedia"
        });
        Service.hasMany(models.Order, {
            foreignKey: "service_id",
            as: "orders"
        });
    };

    return Service;
};
