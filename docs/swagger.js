const express = require("express");
const swaggerDocument = require("./openapi.json");

const router = express.Router();
const swaggerCDN = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0";

// Dokumen OpenAPI dapat dibaca oleh Swagger UI, Postman, atau client lain.
router.get("/openapi.json", (req, res) => {
    res.json(swaggerDocument);
});

// Menggunakan aset Swagger UI dari CDN agar tidak bergantung pada file statis Vercel.
router.get("/api-docs", (req, res) => {
    res.type("html").send(`<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Ngulik API - Swagger UI</title>
    <link rel="stylesheet" href="${swaggerCDN}/swagger-ui.css">
</head>
<body>
    <div id="swagger-ui"></div>
    <script src="${swaggerCDN}/swagger-ui-bundle.js"></script>
    <script>
        window.onload = function () {
            SwaggerUIBundle({
                url: "/openapi.json",
                dom_id: "#swagger-ui",
                deepLinking: true,
                persistAuthorization: false,
                validatorUrl: null
            });
        };
    </script>
</body>
</html>`);
});

module.exports = router;
