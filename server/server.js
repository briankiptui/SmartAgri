"use strict";

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");

const app = express();

const PORT = process.env.PORT || 5000;

// =========================================================
// CORS CONFIGURATION
// =========================================================

// Allow the local frontend and the current VS Code Dev Tunnel.
// The pattern also supports a regenerated frontend tunnel URL
// using port 3001 and the uks1.devtunnels.ms domain.

const allowedOrigins = [
    "http://localhost:3001",
    "http://127.0.0.1:3001",
    "https://338rb1cq-3001.uks1.devtunnels.ms"
];

const corsOptions = {
    origin: function (origin, callback) {
        // Allow requests without an Origin header, such as
        // local server-to-server requests and command-line tests.
        if (!origin) {
            return callback(null, true);
        }

        const isAllowedOrigin = allowedOrigins.includes(origin);

        const isValidFrontendTunnel =
            /^https:\/\/[a-z0-9-]+-3001\.uks1\.devtunnels\.ms$/i.test(origin);

        if (isAllowedOrigin || isValidFrontendTunnel) {
            return callback(null, true);
        }

        console.warn("CORS blocked origin:", origin);

        return callback(new Error("Origin not allowed by CORS"));
    },

    methods: [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS"
    ],

    allowedHeaders: [
        "Content-Type",
        "Authorization"
    ],

    optionsSuccessStatus: 204
};

// Register CORS before API routes so browser preflight requests
// receive the appropriate CORS response headers.
app.use(cors(corsOptions));

// =========================================================
// REQUEST PARSING MIDDLEWARE
// =========================================================

app.use(express.json({
    limit: "1mb"
}));

app.use(express.urlencoded({
    extended: true,
    limit: "1mb"
}));

// =========================================================
// IMPORT ROUTES
// =========================================================

const authRoutes = require("./routes/authRoutes");

const farmRoutes = require("./routes/farmRoutes");

const cropRoutes = require("./routes/cropRoutes");

const dashboardRoutes = require("./routes/dashboardRoutes");

const diseaseRoutes = require("./routes/diseaseRoutes");

const cropCatalogRoutes = require("./routes/cropCatalogRoutes");

const environmentRoutes = require("./routes/environmentRoutes");

// =========================================================
// REGISTER API ROUTES
// =========================================================

app.use("/api/auth", authRoutes);

app.use("/api/farms", farmRoutes);

app.use("/api/crops", cropRoutes);

app.use("/api/dashboard", dashboardRoutes);

app.use("/api/disease", diseaseRoutes);

app.use("/api/crop-catalog", cropCatalogRoutes);

app.use("/api/environment", environmentRoutes);

// =========================================================
// API HEALTH CHECK
// =========================================================

app.get("/api", (req, res) => {
    return res.json({
        success: true,
        message: "Smart Agriculture API is running",
        server: `http://localhost:${PORT}`,

        modules: {
            authentication: true,
            farms: true,
            crops: true,
            dashboard: true,
            diseaseDetection: true,
            cropCatalog: true,
            environmentalIntelligence: true
        }
    });
});

// =========================================================
// DATABASE TEST
// =========================================================

app.get("/api/test", async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT 1 AS test"
        );

        return res.json({
            success: true,
            message: "API and MySQL connection working",
            database: rows
        });

    } catch (error) {
        console.error("Database test error:", error);

        return res.status(500).json({
            success: false,
            message: "Database connection failed"
        });
    }
});

// =========================================================
// 404 API HANDLER
// =========================================================

app.use("/api", (req, res) => {
    return res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
});

// =========================================================
// GLOBAL ERROR HANDLER
// =========================================================

app.use((error, req, res, next) => {
    console.error("SERVER ERROR:", error);

    if (res.headersSent) {
        return next(error);
    }

    return res.status(500).json({
        success: false,
        message: "Internal server error"
    });
});

// =========================================================
// START SERVER
// =========================================================

app.listen(PORT, () => {
    console.log("");
    console.log("========================================");
    console.log("       SMART AGRICULTURE API");
    console.log("========================================");

    console.log(`Backend: http://localhost:${PORT}`);
    console.log(`API: http://localhost:${PORT}/api`);
    console.log(`Test: http://localhost:${PORT}/api/test`);

    console.log(
        `Disease: http://localhost:${PORT}/api/disease/status`
    );

    console.log(
        `Environment: http://localhost:${PORT}/api/environment/status`
    );

    console.log(
        `Planting Advisor: http://localhost:${PORT}/api/environment/analyze`
    );

    console.log("----------------------------------------");
    console.log("Frontend: http://localhost:3001");
    console.log("CORS: Local frontend and approved Dev Tunnels");
    console.log("========================================");
    console.log("");
});