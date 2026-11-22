"use strict";

const express = require("express");
const PDFDocument = require("pdfkit");
const ExcelJS = require("exceljs");
const fs = require("fs");
const path = require("path");

const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authMiddleware);

// =========================================================
// SMARTAGRI BRANDING
// =========================================================

const BRAND = {
    dark: "#123F2B",
    green: "#237A45",
    medium: "#39965B",
    light: "#EAF4ED",
    pale: "#F4F8F5",
    gold: "#D9AD45",
    text: "#26382D",
    muted: "#718078",
    border: "#DCE7DF",
    white: "#FFFFFF",
    red: "#B94343",
    redLight: "#FCECEC",
    amber: "#A66A16",
    amberLight: "#FFF4DF"
};

// Optional image logo. PNG/JPG files can be embedded directly.
// If none is found, the report draws a clean vector SmartAgri emblem.
const LOGO_CANDIDATES = [
    path.join(__dirname, "../../client/images/smart-agriculture-logo.png"),
    path.join(__dirname, "../../client/images/smartagri-logo.png"),
    path.join(__dirname, "../../client/images/logo.png"),
    path.join(__dirname, "../../client/images/smart-agriculture-logo.jpg"),
    path.join(__dirname, "../../client/images/smartagri-logo.jpg")
];

function findLogoAsset() {
    return LOGO_CANDIDATES.find(file => fs.existsSync(file)) || null;
}

// =========================================================
// REPORT DEFINITIONS
// =========================================================

const REPORTS = {
    farm: {
        title: "Farm Report",
        description: "A summary of your registered farms."
    },

    "crop-production": {
        title: "Crop Production Report",
        description: "A summary of crops planted and their production details."
    },

    disease: {
        title: "Disease Report",
        description: "A record of crop health assessments and disease detections."
    },

    "farm-performance": {
        title: "Farm Performance Report",
        description: "An overview of farm activity and crop health."
    },

    "ai-insights": {
        title: "AI Farming Insights Report",
        description: "A summary of your conversations with the SmartAgri AI assistant."
    }
};

// =========================================================
// VALIDATION HELPERS
// =========================================================

function getAuthenticatedUserId(req) {
    const userId = Number(req.user && req.user.id);

    if (!Number.isInteger(userId) || userId <= 0) {
        const error = new Error("Invalid authenticated user.");
        error.status = 401;
        throw error;
    }

    return userId;
}

function validateDate(value, fieldName) {
    if (!value) {
        return null;
    }

    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        const error = new Error(
            `${fieldName} must use YYYY-MM-DD format.`
        );

        error.status = 400;
        throw error;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
    ) {
        const error = new Error(`${fieldName} is not a valid date.`);
        error.status = 400;
        throw error;
    }

    return value;
}

function getDateRange(req) {
    const startDate = validateDate(req.query.startDate, "Start date");
    const endDate = validateDate(req.query.endDate, "End date");

    if (startDate && endDate && startDate > endDate) {
        const error = new Error(
            "Start date cannot be later than end date."
        );

        error.status = 400;
        throw error;
    }

    return { startDate, endDate };
}

function buildDateFilter(column, startDate, endDate) {
    let sql = "";
    const params = [];

    if (startDate) {
        sql += ` AND DATE(${column}) >= ?`;
        params.push(startDate);
    }

    if (endDate) {
        sql += ` AND DATE(${column}) <= ?`;
        params.push(endDate);
    }

    return { sql, params };
}

function formatDate(value) {
    if (!value) {
        return "Not available";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function formatDateTime(value) {
    if (!value) {
        return "Not available";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    return date.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatValue(value) {
    if (value === null || value === undefined || value === "") {
        return "Not available";
    }

    if (value instanceof Date) {
        return formatDate(value);
    }

    if (typeof value === "object") {
        return JSON.stringify(value);
    }

    return String(value);
}

function formatReportCell(column, value) {
    if (column.key === "is_healthy") {
        return value === 1 || value === true
            ? "Yes"
            : value === 0 || value === false
                ? "No"
                : "Not available";
    }

    if (
        column.key.toLowerCase().includes("date") ||
        column.key.endsWith("_at")
    ) {
        return value ? formatDate(value) : "Not available";
    }

    return formatValue(value);
}

function safeFilename(value) {
    return String(value || "report")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "");
}

// =========================================================
// REPORT GENERATION
// =========================================================

async function generateReport(type, userId, startDate, endDate) {
    const definition = REPORTS[type];

    if (!definition) {
        const error = new Error("Unsupported report type.");
        error.status = 400;
        throw error;
    }

    let rows = [];
    let columns = [];
    let summary = [];
    let notes = [];

    // -----------------------------------------------------
    // FARM REPORT
    // -----------------------------------------------------

    if (type === "farm") {
        const filter = buildDateFilter(
            "created_at",
            startDate,
            endDate
        );

        const [result] = await db.query(
            `
            SELECT
                id,
                farm_name,
                location,
                size,
                size_unit,
                soil_type,
                created_at
            FROM farms
            WHERE user_id = ?
            ${filter.sql}
            ORDER BY created_at DESC
            `,
            [userId, ...filter.params]
        );

        rows = result;

        columns = [
            { header: "Farm Name", key: "farm_name", width: 25 },
            { header: "Location", key: "location", width: 25 },
            { header: "Farm Size", key: "size", width: 15 },
            { header: "Size Unit", key: "size_unit", width: 15 },
            { header: "Soil Type", key: "soil_type", width: 20 },
            { header: "Date Registered", key: "created_at", width: 20 }
        ];

        const totalLand = rows.reduce(
            (total, farm) => total + Number(farm.size || 0),
            0
        );

        summary = [
            { label: "Total farms", value: rows.length },
            {
                label: "Total registered land",
                value: totalLand.toFixed(2)
            }
        ];

        notes = [
            "The date filter applies to the farm registration date.",
            "Land sizes are displayed in their original units."
        ];
    }

    // -----------------------------------------------------
    // CROP PRODUCTION REPORT
    // -----------------------------------------------------

    else if (type === "crop-production") {
        const filter = buildDateFilter(
            "COALESCE(c.planting_date, c.created_at)",
            startDate,
            endDate
        );

        const [result] = await db.query(
            `
            SELECT
                c.id,
                f.farm_name,
                f.location,
                c.crop_name,
                c.variety,
                c.planting_date,
                c.expected_harvest_date,
                c.area_planted,
                c.growth_stage,
                c.created_at
            FROM crops c
            INNER JOIN farms f ON f.id = c.farm_id
            WHERE f.user_id = ?
            ${filter.sql}
            ORDER BY c.planting_date DESC, c.created_at DESC
            `,
            [userId, ...filter.params]
        );

        rows = result;

        columns = [
            { header: "Farm", key: "farm_name", width: 22 },
            { header: "Location", key: "location", width: 22 },
            { header: "Crop", key: "crop_name", width: 20 },
            { header: "Variety", key: "variety", width: 20 },
            { header: "Planting Date", key: "planting_date", width: 18 },
            {
                header: "Expected Harvest",
                key: "expected_harvest_date",
                width: 20
            },
            { header: "Area Planted", key: "area_planted", width: 15 },
            { header: "Growth Stage", key: "growth_stage", width: 20 }
        ];

        const totalArea = rows.reduce(
            (total, crop) => total + Number(crop.area_planted || 0),
            0
        );

        summary = [
            { label: "Total crop records", value: rows.length },
            { label: "Total area planted", value: totalArea.toFixed(2) }
        ];

        notes = [
            "The date filter uses the planting date.",
            "Where a planting date is unavailable, the crop registration date is used.",
            "Area values retain their original units."
        ];
    }

    // -----------------------------------------------------
    // DISEASE REPORT
    // -----------------------------------------------------

    else if (type === "disease") {
        const filter = buildDateFilter(
            "d.analyzed_at",
            startDate,
            endDate
        );

        const [result] = await db.query(
            `
            SELECT
                d.id,
                f.farm_name,
                c.crop_name,
                d.status,
                d.is_healthy,
                d.provider,
                d.disease_name,
                d.confidence,
                d.suggestions,
                d.notes,
                d.analyzed_at
            FROM disease_assessments d
            INNER JOIN crops c ON c.id = d.crop_id
            INNER JOIN farms f ON f.id = c.farm_id
            WHERE f.user_id = ?
            ${filter.sql}
            ORDER BY d.analyzed_at DESC
            `,
            [userId, ...filter.params]
        );

        rows = result;

        columns = [
            { header: "Farm", key: "farm_name", width: 22 },
            { header: "Crop", key: "crop_name", width: 20 },
            { header: "Assessment Status", key: "status", width: 20 },
            { header: "Healthy", key: "is_healthy", width: 12 },
            { header: "Disease Detected", key: "disease_name", width: 25 },
            { header: "Provider", key: "provider", width: 18 },
            { header: "Confidence (%)", key: "confidence", width: 16 },
            { header: "Recommendations", key: "suggestions", width: 40 },
            { header: "Notes", key: "notes", width: 35 },
            { header: "Analysis Date", key: "analyzed_at", width: 20 }
        ];

        const healthy = rows.filter(
            row => Number(row.is_healthy) === 1
        ).length;

        const unhealthy = rows.filter(
            row => Number(row.is_healthy) === 0
        ).length;

        summary = [
            { label: "Total assessments", value: rows.length },
            { label: "Healthy assessments", value: healthy },
            { label: "Unhealthy assessments", value: unhealthy }
        ];

        notes = [
            "The date filter applies to the assessment date.",
            "Disease assessments are linked to crops and their registered farms.",
            "AI or provider assessments are predictions and should not be treated as confirmed diagnoses without appropriate verification."
        ];
    }

    // -----------------------------------------------------
    // FARM PERFORMANCE REPORT
    // -----------------------------------------------------

    else if (type === "farm-performance") {
        const cropFilter = buildDateFilter(
            "COALESCE(c.planting_date, c.created_at)",
            startDate,
            endDate
        );

        const diseaseFilter = buildDateFilter(
            "d.analyzed_at",
            startDate,
            endDate
        );

        const [result] = await db.query(
            `
            SELECT
                f.id,
                f.farm_name,
                f.location,
                f.size,
                f.size_unit,

                (
                    SELECT COUNT(*)
                    FROM crops c
                    WHERE c.farm_id = f.id
                    ${cropFilter.sql}
                ) AS total_crops,

                (
                    SELECT COALESCE(SUM(c.area_planted), 0)
                    FROM crops c
                    WHERE c.farm_id = f.id
                    ${cropFilter.sql}
                ) AS total_area_planted,

                (
                    SELECT COUNT(*)
                    FROM disease_assessments d
                    INNER JOIN crops dc ON dc.id = d.crop_id
                    WHERE dc.farm_id = f.id
                    ${diseaseFilter.sql}
                ) AS disease_checks,

                (
                    SELECT COUNT(*)
                    FROM disease_assessments d
                    INNER JOIN crops dc ON dc.id = d.crop_id
                    WHERE dc.farm_id = f.id
                    AND d.is_healthy = 1
                    ${diseaseFilter.sql}
                ) AS healthy_checks,

                (
                    SELECT COUNT(*)
                    FROM disease_assessments d
                    INNER JOIN crops dc ON dc.id = d.crop_id
                    WHERE dc.farm_id = f.id
                    AND d.is_healthy = 0
                    ${diseaseFilter.sql}
                ) AS unhealthy_checks

            FROM farms f
            WHERE f.user_id = ?
            ORDER BY f.farm_name ASC
            `,
            [
                ...cropFilter.params,
                ...cropFilter.params,
                ...diseaseFilter.params,
                ...diseaseFilter.params,
                ...diseaseFilter.params,
                userId
            ]
        );

        rows = result;

        columns = [
            { header: "Farm", key: "farm_name", width: 22 },
            { header: "Location", key: "location", width: 22 },
            { header: "Farm Size", key: "size", width: 15 },
            { header: "Size Unit", key: "size_unit", width: 15 },
            { header: "Total Crops", key: "total_crops", width: 15 },
            {
                header: "Area Planted",
                key: "total_area_planted",
                width: 18
            },
            { header: "Disease Checks", key: "disease_checks", width: 18 },
            { header: "Healthy Checks", key: "healthy_checks", width: 18 },
            {
                header: "Unhealthy Checks",
                key: "unhealthy_checks",
                width: 20
            }
        ];

        const totals = rows.reduce(
            (acc, farm) => {
                acc.crops += Number(farm.total_crops || 0);
                acc.area += Number(farm.total_area_planted || 0);
                acc.checks += Number(farm.disease_checks || 0);
                acc.healthy += Number(farm.healthy_checks || 0);
                acc.unhealthy += Number(farm.unhealthy_checks || 0);

                return acc;
            },
            {
                crops: 0,
                area: 0,
                checks: 0,
                healthy: 0,
                unhealthy: 0
            }
        );

        summary = [
            { label: "Total farms", value: rows.length },
            { label: "Total crop records", value: totals.crops },
            { label: "Total area planted", value: totals.area.toFixed(2) },
            { label: "Disease assessments", value: totals.checks },
            { label: "Healthy assessments", value: totals.healthy },
            { label: "Unhealthy assessments", value: totals.unhealthy }
        ];

        notes = [
            "The date range filters crop planting records and disease assessments.",
            "All farms belonging to the authenticated farmer are included, even when they have no activity in the selected period.",
            "Area values retain their original units."
        ];
    }

    // -----------------------------------------------------
    // AI FARMING INSIGHTS REPORT
    // -----------------------------------------------------

    else if (type === "ai-insights") {
        const filter = buildDateFilter(
            "m.created_at",
            startDate,
            endDate
        );

        const [result] = await db.query(
            `
            SELECT
                ac.id,
                ac.title,
                ac.created_at,
                ac.last_message_at,

                COUNT(m.id) AS total_messages,

                COALESCE(
                    SUM(CASE WHEN m.role = 'user' THEN 1 ELSE 0 END),
                    0
                ) AS farmer_questions,

                COALESCE(
                    SUM(CASE WHEN m.role = 'assistant' THEN 1 ELSE 0 END),
                    0
                ) AS ai_responses,

                MIN(m.created_at) AS first_message_at,
                MAX(m.created_at) AS latest_message_at

            FROM ai_conversations ac

            LEFT JOIN ai_messages m
                ON m.conversation_id = ac.id
                ${filter.sql}

            WHERE ac.user_id = ?

            GROUP BY
                ac.id,
                ac.title,
                ac.created_at,
                ac.last_message_at

            ORDER BY ac.created_at DESC
            `,
            [...filter.params, userId]
        );

        rows = result;

        columns = [
            { header: "Conversation", key: "title", width: 35 },
            { header: "Total Messages", key: "total_messages", width: 18 },
            {
                header: "Farmer Questions",
                key: "farmer_questions",
                width: 20
            },
            { header: "AI Responses", key: "ai_responses", width: 18 },
            {
                header: "Conversation Created",
                key: "created_at",
                width: 22
            },
            {
                header: "First Message",
                key: "first_message_at",
                width: 22
            },
            {
                header: "Latest Message",
                key: "latest_message_at",
                width: 22
            }
        ];

        const totals = rows.reduce(
            (acc, conversation) => {
                acc.messages += Number(conversation.total_messages || 0);
                acc.questions += Number(conversation.farmer_questions || 0);
                acc.responses += Number(conversation.ai_responses || 0);

                return acc;
            },
            { messages: 0, questions: 0, responses: 0 }
        );

        summary = [
            { label: "AI conversations", value: rows.length },
            { label: "Total messages", value: totals.messages },
            { label: "Farmer questions", value: totals.questions },
            { label: "AI responses", value: totals.responses }
        ];

        notes = [
            "The date range filters messages, not conversation creation dates.",
            "Conversation titles are taken from the saved AI conversation records.",
            "Message content is not included in this report."
        ];
    }

    return {
        type,
        title: definition.title,
        description: definition.description,
        generatedAt: new Date().toISOString(),
        period: {
            startDate,
            endDate
        },
        summary,
        columns,
        rows,
        notes
    };
}

// =========================================================
// SHARED REPORT REQUEST
// =========================================================

async function getReportFromRequest(req) {
    const userId = getAuthenticatedUserId(req);
    const { startDate, endDate } = getDateRange(req);

    const type = String(req.query.type || "").trim();

    if (!REPORTS[type]) {
        const error = new Error("Select a valid report type.");
        error.status = 400;
        throw error;
    }

    return generateReport(type, userId, startDate, endDate);
}

// =========================================================
// PDF DESIGN HELPERS
// =========================================================

function drawVectorLogo(doc, x, y, size) {
    doc.save();

    doc
        .roundedRect(x, y, size, size, 10)
        .fill(BRAND.white);

    // Stem
    doc
        .lineWidth(2.2)
        .strokeColor(BRAND.green)
        .moveTo(x + size * 0.50, y + size * 0.77)
        .lineTo(x + size * 0.50, y + size * 0.30)
        .stroke();

    // Left leaf
    doc
        .fillColor(BRAND.medium)
        .ellipse(
            x + size * 0.34,
            y + size * 0.39,
            size * 0.15,
            size * 0.08
        )
        .fill();

    // Right leaf
    doc
        .fillColor(BRAND.green)
        .ellipse(
            x + size * 0.62,
            y + size * 0.28,
            size * 0.15,
            size * 0.08
        )
        .fill();

    // Soil line
    doc
        .lineWidth(2)
        .strokeColor(BRAND.gold)
        .moveTo(x + size * 0.27, y + size * 0.79)
        .lineTo(x + size * 0.73, y + size * 0.79)
        .stroke();

    doc.restore();
}

function drawPdfBrand(doc) {
    const logo = findLogoAsset();

    if (logo) {
        try {
            doc.image(logo, 42, 24, {
                fit: [48, 48]
            });

            return;
        } catch (error) {
            console.warn("SmartAgri logo could not be embedded:", error.message);
        }
    }

    drawVectorLogo(doc, 42, 24, 48);
}

function drawPdfPageHeader(doc, report, firstPage) {
    const pageWidth = doc.page.width;

    doc.save();

    doc
        .rect(0, 0, pageWidth, firstPage ? 150 : 91)
        .fill(BRAND.dark);

    drawPdfBrand(doc);

    doc
        .fillColor(BRAND.white)
        .font("Helvetica-Bold")
        .fontSize(21)
        .text("SmartAgri", 101, 29, {
            lineBreak: false
        });

    doc
        .fillColor("#D7E9DC")
        .font("Helvetica")
        .fontSize(7.5)
        .text(
            "AGRICULTURAL INTELLIGENCE PLATFORM",
            102,
            54,
            { characterSpacing: 0.7 }
        );

    doc
        .fillColor(BRAND.gold)
        .font("Helvetica-Bold")
        .fontSize(7)
        .text("OFFICIAL REPORT", pageWidth - 130, 34, {
            width: 88,
            align: "right"
        });

    if (firstPage) {
        doc
            .fillColor(BRAND.white)
            .font("Helvetica-Bold")
            .fontSize(19)
            .text(report.title, 42, 88, {
                width: pageWidth - 84
            });

        doc
            .fillColor("#D7E9DC")
            .font("Helvetica")
            .fontSize(8.5)
            .text(report.description, 43, 116, {
                width: pageWidth - 86
            });
    } else {
        doc
            .fillColor(BRAND.white)
            .font("Helvetica-Bold")
            .fontSize(11)
            .text(report.title, 42, 67, {
                width: pageWidth - 84
            });
    }

    doc.restore();

    doc.y = firstPage ? 166 : 108;
}

function drawPdfFooter(doc, report) {
    const range = doc.bufferedPageRange();

    for (let index = 0; index < range.count; index += 1) {
        doc.switchToPage(range.start + index);

        const pageWidth = doc.page.width;
        const pageHeight = doc.page.height;

        doc.save();

        doc
            .moveTo(42, pageHeight - 39)
            .lineTo(pageWidth - 42, pageHeight - 39)
            .lineWidth(0.6)
            .strokeColor(BRAND.border)
            .stroke();

        doc
            .font("Helvetica")
            .fontSize(7)
            .fillColor(BRAND.muted)
            .text(
                "SMARTAGRI  |  Agricultural Intelligence & Disease Prediction",
                42,
                pageHeight - 29,
                {
                    width: pageWidth - 120,
                    lineBreak: false
                }
            );

        doc
            .font("Helvetica-Bold")
            .fontSize(7)
            .fillColor(BRAND.green)
            .text(
                `PAGE ${index + 1} OF ${range.count}`,
                pageWidth - 100,
                pageHeight - 29,
                {
                    width: 58,
                    align: "right",
                    lineBreak: false
                }
            );

        doc.restore();
    }
}

function ensurePdfSpace(doc, report, requiredHeight) {
    const bottomLimit = doc.page.height - 58;

    if (doc.y + requiredHeight <= bottomLimit) {
        return;
    }

    doc.addPage();
    drawPdfPageHeader(doc, report, false);
}

function drawPdfSectionTitle(doc, title) {
    const x = 42;
    const width = doc.page.width - 84;
    const y = doc.y;

    doc
        .roundedRect(x, y, width, 24, 5)
        .fill(BRAND.light);

    doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .fillColor(BRAND.dark)
        .text(title, x + 10, y + 7, {
            width: width - 20,
            lineBreak: false
        });

    doc.y = y + 34;
}

function drawPdfSummary(doc, report) {
    drawPdfSectionTitle(doc, "REPORT AT A GLANCE");

    const gap = 9;
    const x = 42;
    const availableWidth = doc.page.width - 84;
    const count = Math.max(report.summary.length, 1);
    const cardWidth = (availableWidth - gap * (count - 1)) / count;
    const cardHeight = 62;
    const y = doc.y;

    report.summary.forEach((item, index) => {
        const cardX = x + index * (cardWidth + gap);

        doc
            .roundedRect(cardX, y, cardWidth, cardHeight, 6)
            .fill(BRAND.pale);

        doc
            .roundedRect(cardX, y, 4, cardHeight, 2)
            .fill(BRAND.green);

        doc
            .font("Helvetica")
            .fontSize(7)
            .fillColor(BRAND.muted)
            .text(String(item.label), cardX + 10, y + 11, {
                width: cardWidth - 18,
                height: 20
            });

        doc
            .font("Helvetica-Bold")
            .fontSize(15)
            .fillColor(BRAND.dark)
            .text(String(item.value), cardX + 10, y + 34, {
                width: cardWidth - 18,
                height: 19
            });
    });

    doc.y = y + cardHeight + 22;
}

function drawPdfRecord(doc, report, row, index) {
    const x = 42;
    const width = doc.page.width - 84;
    const innerGap = 14;
    const innerWidth = (width - 28 - innerGap) / 2;
    const leftX = x + 14;
    const rightX = leftX + innerWidth + innerGap;
    const topPadding = 31;
    const bottomPadding = 12;
    const fields = report.columns.map(column => ({
        label: column.header,
        value: formatReportCell(column, row[column.key]),
        key: column.key
    }));

    const pairs = [];

    for (let i = 0; i < fields.length; i += 2) {
        pairs.push([
            fields[i],
            fields[i + 1] || null
        ]);
    }

    const measuredPairs = pairs.map(pair => {
        const leftValue = pair[0]
            ? String(pair[0].value)
            : "";

        const rightValue = pair[1]
            ? String(pair[1].value)
            : "";

        doc.font("Helvetica").fontSize(8);

        const leftHeight = doc.heightOfString(leftValue, {
            width: innerWidth,
            lineGap: 1
        });

        const rightHeight = doc.heightOfString(rightValue, {
            width: innerWidth,
            lineGap: 1
        });

        return {
            pair,
            height: Math.max(leftHeight, rightHeight, 10) + 20
        };
    });

    const contentHeight = measuredPairs.reduce(
        (total, item) => total + item.height,
        0
    );

    const cardHeight = topPadding + contentHeight + bottomPadding;

    ensurePdfSpace(doc, report, cardHeight + 10);

    const y = doc.y;

    doc
        .roundedRect(x, y, width, cardHeight, 7)
        .fill(index % 2 === 0 ? BRAND.pale : BRAND.white);

    doc
        .roundedRect(x, y, width, cardHeight, 7)
        .lineWidth(0.7)
        .strokeColor(BRAND.border)
        .stroke();

    doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .fillColor(BRAND.green)
        .text(`RECORD ${String(index + 1).padStart(2, "0")}`, x + 14, y + 11, {
            lineBreak: false
        });

    let currentY = y + topPadding;

    measuredPairs.forEach(item => {
        const [leftField, rightField] = item.pair;

        [
            { field: leftField, fieldX: leftX },
            { field: rightField, fieldX: rightX }
        ].forEach(({ field, fieldX }) => {
            if (!field) {
                return;
            }

            doc
                .font("Helvetica-Bold")
                .fontSize(6.8)
                .fillColor(BRAND.muted)
                .text(field.label.toUpperCase(), fieldX, currentY, {
                    width: innerWidth,
                    lineBreak: false
                });

            doc
                .font("Helvetica")
                .fontSize(8)
                .fillColor(BRAND.text)
                .text(String(field.value), fieldX, currentY + 9, {
                    width: innerWidth,
                    lineGap: 1
                });
        });

        currentY += item.height;
    });

    doc.y = y + cardHeight + 9;
}

function drawPdfNotes(doc, report) {
    if (!report.notes.length) {
        return;
    }

    ensurePdfSpace(doc, report, 60);

    drawPdfSectionTitle(doc, "IMPORTANT NOTES");

    report.notes.forEach(note => {
        doc.font("Helvetica").fontSize(8);

        const noteHeight = doc.heightOfString(String(note), {
            width: doc.page.width - 110
        });

        ensurePdfSpace(doc, report, noteHeight + 13);

        const y = doc.y;

        doc
            .circle(51, y + 5, 2)
            .fill(BRAND.green);

        doc
            .font("Helvetica")
            .fontSize(8)
            .fillColor(BRAND.text)
            .text(String(note), 62, y, {
                width: doc.page.width - 104
            });

        doc.y += 7;
    });
}

// =========================================================
// EXCEL DESIGN HELPERS
// =========================================================

function excelColor(hex) {
    return String(hex).replace("#", "").toUpperCase();
}

function styleExcelTitle(sheet, rowNumber, lastColumn) {
    const row = sheet.getRow(rowNumber);

    row.height = 30;

    for (let column = 1; column <= lastColumn; column += 1) {
        const cell = row.getCell(column);

        cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: excelColor(BRAND.dark) }
        };

        cell.font = {
            name: "Aptos Display",
            bold: true,
            size: 15,
            color: { argb: "FFFFFFFF" }
        };

        cell.alignment = {
            vertical: "middle"
        };
    }
}

function styleExcelHeader(row) {
    row.height = 27;

    row.eachCell(cell => {
        cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: excelColor(BRAND.green) }
        };

        cell.font = {
            name: "Aptos",
            bold: true,
            color: { argb: "FFFFFFFF" },
            size: 10
        };

        cell.alignment = {
            vertical: "middle",
            horizontal: "left",
            wrapText: true
        };

        cell.border = {
            bottom: {
                style: "medium",
                color: { argb: excelColor(BRAND.dark) }
            }
        };
    });
}

function styleExcelDataRows(sheet, startRow, endRow) {
    for (let rowNumber = startRow; rowNumber <= endRow; rowNumber += 1) {
        const row = sheet.getRow(rowNumber);

        row.height = 25;

        row.eachCell(cell => {
            cell.font = {
                name: "Aptos",
                size: 10,
                color: { argb: excelColor(BRAND.text) }
            };

            cell.alignment = {
                vertical: "middle",
                wrapText: true
            };

            cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: {
                    argb: rowNumber % 2 === 0
                        ? "FFFFFFFF"
                        : excelColor(BRAND.pale)
                }
            };

            cell.border = {
                bottom: {
                    style: "hair",
                    color: { argb: excelColor(BRAND.border) }
                }
            };
        });
    }
}

function addExcelBranding(workbook, sheet, lastColumn, report) {
    const logo = findLogoAsset();

    sheet.mergeCells(1, 1, 2, lastColumn);
    sheet.getCell("A1").value = "SA   SMARTAGRI";

    sheet.getCell("A1").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: excelColor(BRAND.dark) }
    };

    sheet.getCell("A1").font = {
        name: "Aptos Display",
        bold: true,
        size: 22,
        color: { argb: "FFFFFFFF" }
    };

    sheet.getCell("A1").alignment = {
        vertical: "middle",
        horizontal: "left",
        indent: 1
    };

    sheet.getRow(1).height = 27;
    sheet.getRow(2).height = 20;

    if (logo) {
        try {
            const extension = path.extname(logo).toLowerCase().replace(".", "");

            const imageId = workbook.addImage({
                filename: logo,
                extension
            });

            sheet.addImage(imageId, {
                tl: { col: 0.1, row: 0.1 },
                br: { col: 0.85, row: 1.9 }
            });

            sheet.getCell("A1").value = "SMARTAGRI";
        } catch (error) {
            console.warn("Excel logo could not be embedded:", error.message);
        }
    }

    sheet.mergeCells(3, 1, 3, lastColumn);

    sheet.getCell("A3").value =
        "AGRICULTURAL INTELLIGENCE & DISEASE PREDICTION PLATFORM";

    sheet.getCell("A3").font = {
        name: "Aptos",
        bold: true,
        size: 9,
        color: { argb: excelColor(BRAND.green) }
    };

    sheet.getCell("A3").alignment = {
        vertical: "middle",
        horizontal: "left"
    };

    sheet.getRow(3).height = 22;

    sheet.mergeCells(5, 1, 5, lastColumn);

    sheet.getCell("A5").value = report.title;

    sheet.getCell("A5").font = {
        name: "Aptos Display",
        bold: true,
        size: 17,
        color: { argb: excelColor(BRAND.dark) }
    };

    sheet.getCell("A5").alignment = {
        vertical: "middle"
    };

    sheet.getRow(5).height = 30;

    sheet.mergeCells(6, 1, 6, lastColumn);

    sheet.getCell("A6").value = report.description;

    sheet.getCell("A6").font = {
        name: "Aptos",
        italic: true,
        size: 10,
        color: { argb: excelColor(BRAND.muted) }
    };

    sheet.getRow(6).height = 22;
}

function addExcelSummarySheet(workbook, report) {
    const sheet = workbook.addWorksheet("Summary", {
        properties: {
            tabColor: BRAND.green,
            defaultRowHeight: 20
        },
        views: [
            {
                state: "normal",
                showGridLines: false
            }
        ]
    });

    const lastColumn = 6;

    addExcelBranding(workbook, sheet, lastColumn, report);

    sheet.getColumn(1).width = 25;
    sheet.getColumn(2).width = 23;
    sheet.getColumn(3).width = 5;
    sheet.getColumn(4).width = 25;
    sheet.getColumn(5).width = 23;
    sheet.getColumn(6).width = 5;

    sheet.getCell("A8").value = "REPORT INFORMATION";
    sheet.getCell("A8").font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 10
    };

    sheet.mergeCells("A8:F8");

    sheet.getCell("A8").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: excelColor(BRAND.green) }
    };

    sheet.getCell("A9").value = "Generated";
    sheet.getCell("B9").value = formatDateTime(report.generatedAt);
    sheet.getCell("A10").value = "Start date";
    sheet.getCell("B10").value =
        report.period.startDate || "All available dates";
    sheet.getCell("A11").value = "End date";
    sheet.getCell("B11").value =
        report.period.endDate || "Present";

    sheet.getCell("D9").value = "Report type";
    sheet.getCell("E9").value = report.title;
    sheet.mergeCells("E9:F9");

    sheet.getCell("D10").value = "Records";
    sheet.getCell("E10").value = report.rows.length;

    ["A9", "A10", "A11", "D9", "D10"].forEach(address => {
        sheet.getCell(address).font = {
            bold: true,
            color: { argb: excelColor(BRAND.dark) }
        };
    });

    ["B9", "B10", "B11", "E9", "E10"].forEach(address => {
        sheet.getCell(address).font = {
            color: { argb: excelColor(BRAND.text) }
        };
    });

    sheet.getRow(13).height = 25;
    sheet.mergeCells("A13:F13");

    sheet.getCell("A13").value = "KEY REPORT INDICATORS";
    sheet.getCell("A13").font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 10
    };

    sheet.getCell("A13").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: excelColor(BRAND.green) }
    };

    const metricPositions = [
        ["A15", "B15"],
        ["D15", "E15"],
        ["A18", "B18"],
        ["D18", "E18"],
        ["A21", "B21"],
        ["D21", "E21"]
    ];

    report.summary.forEach((item, index) => {
        const position = metricPositions[index];

        if (!position) {
            return;
        }

        const [labelCell, valueCell] = position;

        sheet.getCell(labelCell).value = item.label;
        sheet.getCell(valueCell).value = item.value;

        [labelCell, valueCell].forEach(address => {
            sheet.getCell(address).fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: excelColor(BRAND.light) }
            };

            sheet.getCell(address).border = {
                bottom: {
                    style: "thin",
                    color: { argb: excelColor(BRAND.border) }
                }
            };

            sheet.getCell(address).alignment = {
                vertical: "middle",
                wrapText: true
            };
        });

        sheet.getCell(labelCell).font = {
            bold: true,
            size: 10,
            color: { argb: excelColor(BRAND.green) }
        };

        sheet.getCell(valueCell).font = {
            bold: true,
            size: 14,
            color: { argb: excelColor(BRAND.dark) }
        };

        sheet.getRow(sheet.getCell(labelCell).row).height = 29;
    });

    const notesStart = 24;

    sheet.mergeCells(notesStart, 1, notesStart, lastColumn);

    sheet.getCell(`A${notesStart}`).value = "REPORT NOTES";
    sheet.getCell(`A${notesStart}`).font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 10
    };

    sheet.getCell(`A${notesStart}`).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: excelColor(BRAND.green) }
    };

    let noteRow = notesStart + 1;

    report.notes.forEach(note => {
        sheet.mergeCells(noteRow, 1, noteRow, lastColumn);

        const cell = sheet.getCell(noteRow, 1);
        cell.value = `• ${note}`;

        cell.font = {
            size: 9,
            color: { argb: excelColor(BRAND.text) }
        };

        cell.alignment = {
            wrapText: true,
            vertical: "middle"
        };

        cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: {
                argb: noteRow % 2 === 0
                    ? excelColor(BRAND.pale)
                    : "FFFFFFFF"
            }
        };

        sheet.getRow(noteRow).height = 32;
        noteRow += 1;
    });

    sheet.mergeCells(noteRow + 2, 1, noteRow + 2, lastColumn);

    sheet.getCell(`A${noteRow + 2}`).value =
        "SMARTAGRI  |  Agricultural Intelligence & Disease Prediction";

    sheet.getCell(`A${noteRow + 2}`).font = {
        bold: true,
        size: 9,
        color: { argb: excelColor(BRAND.green) }
    };

    sheet.getCell(`A${noteRow + 2}`).alignment = {
        horizontal: "center"
    };

    sheet.views = [
        {
            state: "normal",
            showGridLines: false
        }
    ];

    return sheet;
}

function addExcelDataSheet(workbook, report) {
    const sheet = workbook.addWorksheet("Report Data", {
        properties: {
            tabColor: BRAND.gold,
            defaultRowHeight: 22
        },
        views: [
            {
                state: "normal",
                showGridLines: false
            }
        ]
    });

    sheet.columns = report.columns.map(column => ({
        header: column.header,
        key: column.key,
        width: Math.max(14, Math.min(Number(column.width) || 18, 42))
    }));

    const excelRows = report.rows.map(row => {
        const formatted = {};

        report.columns.forEach(column => {
            const value = row[column.key];

            if (column.key === "is_healthy") {
                formatted[column.key] =
                    value === 1 || value === true
                        ? "Yes"
                        : value === 0 || value === false
                            ? "No"
                            : "Not available";
            } else {
                formatted[column.key] =
                    value === null || value === undefined
                        ? "Not available"
                        : value;
            }
        });

        return formatted;
    });

    sheet.addRows(excelRows);

    styleExcelHeader(sheet.getRow(1));

    if (excelRows.length > 0) {
        styleExcelDataRows(sheet, 2, excelRows.length + 1);
    }

    sheet.views = [
        {
            state: "frozen",
            ySplit: 1,
            showGridLines: false
        }
    ];

    if (report.columns.length > 0) {
        sheet.autoFilter = {
            from: {
                row: 1,
                column: 1
            },
            to: {
                row: 1,
                column: report.columns.length
            }
        };
    }

    // Highlight healthy/unhealthy results where that column exists.
    const healthyColumn = report.columns.findIndex(
        column => column.key === "is_healthy"
    );

    if (healthyColumn >= 0) {
        const excelColumn = healthyColumn + 1;

        for (let rowNumber = 2; rowNumber <= excelRows.length + 1; rowNumber += 1) {
            const cell = sheet.getRow(rowNumber).getCell(excelColumn);
            const value = String(cell.value || "").toLowerCase();

            if (value === "yes") {
                cell.font = {
                    bold: true,
                    color: { argb: "FF237A45" }
                };
            } else if (value === "no") {
                cell.font = {
                    bold: true,
                    color: { argb: "FFB94343" }
                };
            }
        }
    }

    // Highlight confidence values without changing the underlying values.
    const confidenceColumn = report.columns.findIndex(
        column => column.key === "confidence"
    );

    if (confidenceColumn >= 0) {
        for (let rowNumber = 2; rowNumber <= excelRows.length + 1; rowNumber += 1) {
            const cell = sheet.getRow(rowNumber).getCell(confidenceColumn + 1);
            const numericValue = Number(cell.value);

            if (Number.isFinite(numericValue)) {
                cell.numFmt = '0.00';
            }
        }
    }

    return sheet;
}

// =========================================================
// GET AVAILABLE REPORT TYPES
// =========================================================

router.get("/types", (req, res) => {
    return res.json({
        success: true,
        reports: Object.entries(REPORTS).map(([type, details]) => ({
            type,
            title: details.title,
            description: details.description
        }))
    });
});

// =========================================================
// PREVIEW REPORT
// =========================================================

router.get("/preview", async (req, res) => {
    try {
        const report = await getReportFromRequest(req);

        return res.json({
            success: true,
            report
        });

    } catch (error) {
        console.error("Report preview error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Unable to generate report preview."
        });
    }
});

// =========================================================
// EXPORT PDF
// =========================================================

router.get("/export/pdf", async (req, res) => {
    try {
        const report = await getReportFromRequest(req);

        const filename =
            `SmartAgri_${safeFilename(report.type)}_${Date.now()}.pdf`;

        const doc = new PDFDocument({
            size: "A4",
            margins: {
                top: 42,
                bottom: 52,
                left: 42,
                right: 42
            },
            bufferPages: true,
            info: {
                Title: report.title,
                Author: "SmartAgri",
                Subject: report.description,
                Creator: "Smart Agricultural Intelligence & Disease Prediction Platform"
            }
        });

        res.setHeader("Content-Type", "application/pdf");

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );

        doc.on("error", error => {
            console.error("PDF document stream error:", error);

            if (!res.headersSent) {
                res.status(500).end();
            } else {
                res.end();
            }
        });

        doc.pipe(res);

        // First page branding and report title.
        drawPdfPageHeader(doc, report, true);

        // Report information.
        doc
            .font("Helvetica")
            .fontSize(8)
            .fillColor(BRAND.muted)
            .text(
                `Generated: ${formatDateTime(report.generatedAt)}`,
                42,
                doc.y
            );

        doc
            .font("Helvetica")
            .fontSize(8)
            .fillColor(BRAND.muted)
            .text(
                `Reporting period: ${report.period.startDate || "All available dates"} to ${report.period.endDate || "Present"}`,
                42,
                doc.y + 3
            );

        doc.y += 20;

        drawPdfSummary(doc, report);

        drawPdfSectionTitle(doc, "REPORT RECORDS");

        if (report.rows.length === 0) {
            ensurePdfSpace(doc, report, 55);

            doc
                .roundedRect(
                    42,
                    doc.y,
                    doc.page.width - 84,
                    43,
                    6
                )
                .fill(BRAND.pale);

            doc
                .font("Helvetica")
                .fontSize(9)
                .fillColor(BRAND.muted)
                .text(
                    "No records were found for the selected criteria.",
                    55,
                    doc.y + 15,
                    {
                        width: doc.page.width - 110,
                        align: "center"
                    }
                );

            doc.y += 55;
        } else {
            report.rows.forEach((row, index) => {
                drawPdfRecord(doc, report, row, index);
            });
        }

        drawPdfNotes(doc, report);

        // Apply a consistent footer and page numbering to every page.
        drawPdfFooter(doc, report);

        doc.end();

    } catch (error) {
        console.error("PDF export error:", error);

        if (res.headersSent) {
            return res.end();
        }

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Unable to export PDF report."
        });
    }
});

// =========================================================
// EXPORT EXCEL
// =========================================================

router.get("/export/excel", async (req, res) => {
    try {
        const report = await getReportFromRequest(req);

        const workbook = new ExcelJS.Workbook();

        workbook.creator = "SmartAgri";
        workbook.lastModifiedBy = "SmartAgri";
        workbook.subject = report.title;
        workbook.title = report.title;
        workbook.description = report.description;
        workbook.company =
            "Smart Agricultural Intelligence & Disease Prediction Platform";
        workbook.created = new Date();
        workbook.modified = new Date();

        workbook.views = [
            {
                x: 0,
                y: 0,
                width: 18000,
                height: 10000,
                firstSheet: 0,
                activeTab: 0
            }
        ];

        addExcelSummarySheet(workbook, report);
        addExcelDataSheet(workbook, report);

        const filename =
            `SmartAgri_${safeFilename(report.type)}_${Date.now()}.xlsx`;

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );

        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error("Excel export error:", error);

        if (res.headersSent) {
            return res.end();
        }

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Unable to export Excel report."
        });
    }
});

// =========================================================
// EXPORT ROUTER
// =========================================================

module.exports = router;