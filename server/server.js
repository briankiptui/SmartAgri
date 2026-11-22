
"use strict";

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");
const { startEmailReminderService } = require("./services/emailReminderService");
const { startPushReminderService } = require("./services/pushReminderService");

const app = express();

const PORT = process.env.PORT || 5000;

// =========================================================
// CORS CONFIGURATION
// =========================================================

const allowedOrigins = [
    "http://localhost:3001",
    "http://127.0.0.1:3001",
    "https://338rb1cq-3001.uks1.devtunnels.ms"
];

const corsOptions = {
    origin: function (origin, callback) {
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

app.use(cors(corsOptions));

// =========================================================
// REQUEST LOGGING
// =========================================================

app.use((req, res, next) => {
    console.log(
        `[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`
    );

    next();
});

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
const aiAssistantRoutes = require("./routes/aiAssistantRoutes");
const reportRoutes = require("./routes/reportRoutes");
const farmActivityRoutes = require("./routes/farmActivityRoutes");
const pushNotificationRoutes = require("./routes/pushNotificationRoutes");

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
app.use("/api/ai-assistant", aiAssistantRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/farm-activities", farmActivityRoutes);
app.use("/api/push-notifications", pushNotificationRoutes);

// =========================================================
// API HEALTH CHECK
// =========================================================

app.get("/api", (req, res) => {
    return res.json({
        success: true,
        message: "Smart Agricultural Intelligence API is running",

        server: `http://localhost:${PORT}`,

        modules: {
            authentication: true,
            farms: true,
            crops: true,
            dashboard: true,
            diseaseDetection: true,
            cropCatalog: true,
            environmentalIntelligence: true,
            aiAssistant: true,
            persistentConversations: true,
            reports: true,
            pdfExport: true,
            excelExport: true,
            farmCalendar: true,
            activityManagement: true,
            activityReminders: true
        }
    });
});

// =========================================================
// DATABASE TEST
// =========================================================

app.get("/api/test", async (req, res) => {
    try {
        const [rows] = await db.query("SELECT 1 AS test");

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
// AI ASSISTANT ROUTE CHECK
// =========================================================

app.get("/api/ai-assistant/health", (req, res) => {
    return res.json({
        success: true,
        message: "AI Assistant routes are mounted",

        endpoints: {
            status: "GET /api/ai-assistant/status",
            conversations: "GET /api/ai-assistant/conversations",
            createConversation: "POST /api/ai-assistant/conversations",

            conversationMessages:
                "GET /api/ai-assistant/conversations/:id/messages",

            chat: "POST /api/ai-assistant/chat",

            deleteConversation:
                "DELETE /api/ai-assistant/conversations/:id"
        }
    });
});

// =========================================================
// REPORTS ROUTE CHECK
// =========================================================

app.get("/api/reports/health", (req, res) => {
    return res.json({
        success: true,
        message: "SmartAgri Reports routes are mounted",

        endpoints: {
            types: "GET /api/reports/types",
            preview: "GET /api/reports/preview?type=farm",
            pdf: "GET /api/reports/export/pdf?type=farm",
            excel: "GET /api/reports/export/excel?type=farm"
        }
    });
});

// =========================================================
// FARM CALENDAR ROUTE CHECK
// =========================================================

app.get("/api/farm-activities/health", (req, res) => {
    return res.json({
        success: true,
        message: "SmartAgri Farm Calendar routes are mounted",

        endpoints: {
            createActivity: "POST /api/farm-activities",
            allActivities: "GET /api/farm-activities",
            oneActivity: "GET /api/farm-activities/:id",
            updateActivity: "PUT /api/farm-activities/:id",
            updateStatus: "PATCH /api/farm-activities/:id/status",
            deleteActivity: "DELETE /api/farm-activities/:id",

            reminders: "GET /api/farm-activities/reminders",
            upcomingReminders:
                "GET /api/farm-activities/reminders/upcoming",

            addReminder:
                "POST /api/farm-activities/:id/reminders",

            deleteReminder:
                "DELETE /api/farm-activities/:id/reminders/:reminderId"
        }
    });
});

// =========================================================
// API 404 HANDLER
// =========================================================

app.use("/api", (req, res) => {
    console.warn("");
    console.warn("========================================");
    console.warn("         UNMATCHED API ROUTE");
    console.warn("========================================");
    console.warn("Method:", req.method);
    console.warn("URL:", req.originalUrl);
    console.warn("Path:", req.path);
    console.warn("========================================");
    console.warn("");

    return res.status(404).json({
        success: false,
        message: "API endpoint not found",
        requestedUrl: req.originalUrl,
        method: req.method
    });
});

// =========================================================
// GLOBAL ERROR HANDLER
// =========================================================

app.use((error, req, res, next) => {
    console.error("");
    console.error("========================================");
    console.error("             SERVER ERROR");
    console.error("========================================");
    console.error("Method:", req.method);
    console.error("URL:", req.originalUrl);
    console.error("Message:", error.message);
    console.error("Stack:", error.stack);
    console.error("========================================");
    console.error("");

    if (res.headersSent) {
        return next(error);
    }

    const statusCode = error.status || 500;

    return res.status(statusCode).json({
        success: false,

        message:
            statusCode === 500
                ? "Internal server error"
                : error.message
    });
});

// =========================================================
// START SERVER
// =========================================================

startEmailReminderService();
startPushReminderService();

app.listen(PORT, () => {
    console.log("");
    console.log("========================================");
    console.log("       SMART AGRICULTURE API");
    console.log("========================================");

    console.log(`Backend: http://localhost:${PORT}`);
    console.log(`API: http://localhost:${PORT}/api`);
    console.log(`Test: http://localhost:${PORT}/api/test`);

    console.log("----------------------------------------");
    console.log("REGISTERED MODULES");
    console.log("----------------------------------------");

    console.log(`Authentication: http://localhost:${PORT}/api/auth`);
    console.log(`Farms: http://localhost:${PORT}/api/farms`);
    console.log(`Crops: http://localhost:${PORT}/api/crops`);
    console.log(`Dashboard: http://localhost:${PORT}/api/dashboard`);
    console.log(`Disease: http://localhost:${PORT}/api/disease`);
    console.log(`Crop catalog: http://localhost:${PORT}/api/crop-catalog`);
    console.log(`Environment: http://localhost:${PORT}/api/environment`);

    console.log("----------------------------------------");
    console.log("AI ASSISTANT");
    console.log("----------------------------------------");

    console.log(
        `Health: http://localhost:${PORT}/api/ai-assistant/health`
    );

    console.log(
        `Status: http://localhost:${PORT}/api/ai-assistant/status`
    );

    console.log(
        `Conversations: http://localhost:${PORT}/api/ai-assistant/conversations`
    );

    console.log("----------------------------------------");
    console.log("REPORTS");
    console.log("----------------------------------------");

    console.log(
        `Reports: http://localhost:${PORT}/api/reports`
    );

    console.log(
        `Health: http://localhost:${PORT}/api/reports/health`
    );

    console.log("----------------------------------------");
    console.log("FARM CALENDAR");
    console.log("----------------------------------------");

    console.log(
        `Activities: http://localhost:${PORT}/api/farm-activities`
    );

    console.log(
        `Health: http://localhost:${PORT}/api/farm-activities/health`
    );

    console.log(
        `Reminders: http://localhost:${PORT}/api/farm-activities/reminders`
    );

    console.log("----------------------------------------");
    console.log("Frontend: http://localhost:3001");
    console.log("CORS: Local frontend and approved Dev Tunnels");
    console.log("Request diagnostics: ENABLED");
    console.log("========================================");
    console.log("");
});


