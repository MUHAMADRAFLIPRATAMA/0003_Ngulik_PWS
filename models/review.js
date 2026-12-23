module.exports = (sequelize, DataTypes) => {
    const Review = sequelize.define("Review", {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true
        },
        order_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            unique: true,
            references: { model: "orders", key: "id" }
        },
        rating: {
            type: DataTypes.INTEGER,
            allowNull: false,
            validate: {
                min: 1,
                max: 5
            }
        },
        komentar: {
            type: DataTypes.TEXT,
            allowNull: false
        }
    }, {
        tableName: "reviews",
        timestamps: true
    });

    Review.associate = (models) => {
        Review.belongsTo(models.Order, {
            foreignKey: "order_id",
            as: "order",
            onDelete: "RESTRICT"
        });
    };

    return Review;
};
