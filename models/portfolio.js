module.exports = (sequelize, DataTypes) => {
    const Portfolio = sequelize.define("Portfolio", {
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
        deskripsi: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        tautan: {
            type: DataTypes.TEXT,
            allowNull: false
        }
    }, {
        tableName: "portfolios",
        timestamps: true
    });

    Portfolio.associate = (models) => {
        Portfolio.belongsTo(models.User, {
            foreignKey: "penyedia_id",
            as: "penyedia"
        });
    };

    return Portfolio;
};
