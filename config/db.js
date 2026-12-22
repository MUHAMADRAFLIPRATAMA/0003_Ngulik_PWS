const db = require('../models');

async function connectDatabase() {
    try {
        await db.sequelize.authenticate();
        console.log('Database connected successfully');

        // Di production jangan gunakan alter:true agar struktur tabel
        // tidak berubah otomatis. Gunakan migrasi untuk perubahan skema.
        if (process.env.NODE_ENV === 'production') {
            await db.sequelize.sync();
            console.log('Database synchronized (production: sync tanpa alter)');
        } else {
            await db.sequelize.sync({ alter: true });
            console.log('Database synchronized (development: alter diizinkan)');
        }

    } catch (err) {
        console.error('Database connection failed:', err.message);
        throw err;
    }
}

module.exports = connectDatabase;
