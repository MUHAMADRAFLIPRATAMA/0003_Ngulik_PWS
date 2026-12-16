'use strict';

const fs = require('fs');
const path = require('path');
const Sequelize = require('sequelize');
const process = require('process');
const basename = path.basename(__filename);
const env = process.env.NODE_ENV || 'development';
const config = require(__dirname + '/../config/config.js')[env];
const db = {};
const pg = require("pg");
let sequelize;
if (config.use_env_variable) {
  const connectionUrl = process.env[config.use_env_variable];

  const url = new URL(connectionUrl);

  url.searchParams.delete("sslmode");

  sequelize = new Sequelize(url.toString(), {
    ...config,
    dialect: "postgres",
    dialectModule: pg,
    dialectOptions: {
      ssl: {
        require: true,
        rejectUnauthorized: false
      }
    }
  });
} else {
  sequelize = new Sequelize(
