module.exports = (sequelize, DataTypes) => {
    const User = sequelize.define("User", {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true
        },
        nama: {
            type: DataTypes.STRING,
            allowNull: false
        },
        email: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: true,
            validate: {
                isEmail: true
            }
        },
        password: {
            type: DataTypes.STRING,
            allowNull: false
        },
        role: {
            type: DataTypes.STRING,
            allowNull: false,
            validate: {
                isIn: [["klien", "penyedia"]]
            }
        }
    }, {
        tableName: "users",
        timestamps: true
    });

    // Password (beserta hash-nya) tidak boleh muncul di response mana pun,
    // bahkan jika seluruh instance user dikirim langsung ke client.
    User.prototype.toJSON = function () {
        const values = { ...this.get() };
        delete values.password;
        return values;
    };

    User.associate = (models) => {
        User.hasMany(models.RefreshToken, {
            foreignKey: "user_id",
            as: "refreshTokens",
            onDelete: "CASCADE"
        });
        User.hasMany(models.Service, {
            foreignKey: "penyedia_id",
            as: "services"
        });
        User.hasMany(models.Portfolio, {
            foreignKey: "penyedia_id",
            as: "portfolios"
        });
        User.hasMany(models.Order, {
            foreignKey: "klien_id",
            as: "clientOrders"
        });
    };

    return User;
};
