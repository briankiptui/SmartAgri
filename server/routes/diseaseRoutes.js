
"use strict";

const express = require("express");
const multer = require("multer");
const db = require("../db");
const path = require("path");
const fs = require("fs");
const fsp = require("fs/promises");
const crypto = require("crypto");

const authMiddleware = require("../middleware/authMiddleware");

const {
    createConversation,
    getConversationHistory,
    saveConversationExchange
} = require("../services/aiAssistantService");

const router = express.Router();

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp"
]);

const TAJIRI_BASE_URL = (
    process.env.TAJIRI_API_URL ||
    "https://api.tajirifarm.com/diagnoses/"
).trim();

const UPLOAD_DIRECTORY = path.join(
    __dirname,
    "..",
    "uploads",
    "ai-assessments"
);

const SUPPORTED_TAJIRI_CROPS = new Set([
    "maize", "rice", "wheat", "sorghum", "millet",
    "bean", "peanut", "soybean", "sunflower",
    "tomato", "pepper", "potato", "sweetpotato",
    "cabbage", "onion", "cucumber", "eggplant",
    "okra", "pumpkin", "banana", "mango", "citrus",
    "papaya", "pineapple", "watermelon", "grape",
    "coffee", "cotton", "sugarcane", "tobacco", "cassava"
]);

// =========================================================
// IMAGE UPLOAD CONFIGURATION
// =========================================================

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: MAX_IMAGE_BYTES,
        files: 1,
        fields: 4,
        parts: 5,
        fieldNestingDepth: 1
    },

    fileFilter(req, file, callback) {
        if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
            const error = new Error(
                "Upload a JPEG, PNG, or WebP plant photograph."
            );

            error.statusCode = 400;

            return callback(error);
        }

        return callback(null, true);
    }
});

// =========================================================
// GENERAL HELPERS
// =========================================================

function cleanString(value, maxLength = 200) {
    return typeof value === "string"
        ? value.trim().slice(0, maxLength)
        : "";
}

function getValidId(value) {
    const id = Number(value);

    if (!Number.isSafeInteger(id) || id <= 0) {
        return null;
    }

    return id;
}

function isValidImageSignature(buffer, mimeType) {
    if (!Buffer.isBuffer(buffer)) {
        return false;
    }

    if (mimeType === "image/jpeg") {
        return (
            buffer.length >= 3 &&
            buffer[0] === 0xff &&
            buffer[1] === 0xd8 &&
            buffer[2] === 0xff
        );
    }

    if (mimeType === "image/png") {
        const signature = Buffer.from([
            0x89, 0x50, 0x4e, 0x47,
            0x0d, 0x0a, 0x1a, 0x0a
        ]);

        return (
            buffer.length >= 8 &&
            buffer.subarray(0, 8).equals(signature)
        );
    }

    if (mimeType === "image/webp") {
        return (
            buffer.length >= 12 &&
            buffer.toString("ascii", 0, 4) === "RIFF" &&
            buffer.toString("ascii", 8, 12) === "WEBP"
        );
    }

    return false;
}

function extractText(value, maxLength = 1600) {
    if (typeof value === "string") {
        return value.trim().slice(0, maxLength);
    }

    if (
        typeof value === "number" ||
        typeof value === "boolean"
    ) {
        return String(value);
    }

    if (Array.isArray(value)) {
        return value
            .map(item => extractText(item, 500))
            .filter(Boolean)
            .join("\n")
            .slice(0, maxLength);
    }

    if (value && typeof value === "object") {
        const candidate =
            value.text ||
            value.value ||
            value.description ||
            value.summary ||
            value.name;

        if (typeof candidate === "string") {
            return candidate.trim().slice(0, maxLength);
        }
    }

    return "";
}

// =========================================================
// OWNERSHIP CHECK
// =========================================================

async function getOwnedCrop(cropId, userId) {
    const [rows] = await db.execute(
        `SELECT
            crops.id,
            crops.crop_name,
            crops.variety,
            crops.growth_stage,
            crops.farm_id,
            farms.farm_name,
            farms.location
         FROM crops
         INNER JOIN farms
            ON farms.id = crops.farm_id
         WHERE crops.id = ?
           AND farms.user_id = ?
         LIMIT 1`,
        [cropId, userId]
    );

    return rows.length ? rows[0] : null;
}

// =========================================================
// TREATMENT NORMALISATION
// =========================================================

function normaliseTreatment(value) {
    const treatment =
        value && typeof value === "object"
            ? value
            : {};

    const cleanList = input => {
        if (Array.isArray(input)) {
            return input
                .map(item => extractText(item, 700))
                .filter(Boolean)
                .slice(0, 8);
        }

        const text = extractText(input, 1000);

        return text ? [text] : [];
    };

    const generalParts = [
        ...cleanList(treatment.immediate_actions),
        extractText(
            treatment.general || treatment.description,
            1200
        )
    ].filter(Boolean);

    return {
        biological: cleanList(
            treatment.natural_alternatives ||
            treatment.biological
        ),

        chemical: cleanList(
            treatment.recommended_products ||
            treatment.chemical ||
            treatment.recommended_sprays
        ),

        prevention: cleanList(treatment.prevention),

        general: generalParts.join(" ").slice(0, 1600)
    };
}

// =========================================================
// PLANT.ID RESPONSE NORMALISATION
// =========================================================

function normalisePlantIdSuggestions(result) {
    const suggestions = Array.isArray(
        result?.disease?.suggestions
    )
        ? result.disease.suggestions
        : [];

    return suggestions.slice(0, 5).map(item => {
        const rawProbability = Number(item?.probability);

        const probability = Number.isFinite(rawProbability)
            ? Math.max(0, Math.min(1, rawProbability))
            : null;

        const details = item?.details || {};
        const treatment = details.treatment;

        return {
            name:
                cleanString(item?.name, 180) ||
                "Possible plant health issue",

            probability,

            probabilityPercent:
                probability === null
                    ? null
                    : Math.round(probability * 100),

            localName:
                cleanString(details.local_name, 180) || null,

            description:
                extractText(details.description, 1800) ||
                "The image model did not provide a detailed description.",

            cause:
                extractText(details.cause, 1400) || null,

            treatment:
                typeof treatment === "string"
                    ? {
                        biological: [],
                        chemical: [],
                        prevention: [],
                        general: treatment
                    }
                    : normaliseTreatment(treatment)
        };
    });
}

// =========================================================
// TAJIRI RESPONSE NORMALISATION
// =========================================================

function normaliseTajiriSuggestions(data) {
    const diagnoses = Array.isArray(data?.diagnoses)
        ? data.diagnoses
        : [];

    const treatment = normaliseTreatment(
        data?.treatment || {}
    );

    return diagnoses.slice(0, 5).map(item => {
        const rawConfidence = Number(item?.confidence);

        const probability = Number.isFinite(rawConfidence)
            ? Math.max(0, Math.min(1, rawConfidence))
            : null;

        return {
            name:
                cleanString(item?.name, 180) ||
                cleanString(item?.scientific_name, 180) ||
                "Possible plant health issue",

            probability,

            probabilityPercent:
                probability === null
                    ? null
                    : Math.round(probability * 100),

            localName:
                cleanString(item?.name, 180) || null,

            description:
                cleanString(item?.description, 1800) ||
                "The image model did not return a detailed description.",

            cause: [
                cleanString(item?.category, 100),

                cleanString(item?.scientific_name, 180)
                    ? `Scientific name: ${cleanString(
                        item.scientific_name,
                        180
                    )}`
                    : ""
            ].filter(Boolean).join(" · ") || null,

            treatment
        };
    });
}

// =========================================================
// UPLOAD ERROR HANDLING
// =========================================================

function handleUpload(uploadMiddleware) {
    return (req, res, next) => {
        uploadMiddleware(req, res, error => {
            if (!error) {
                return next();
            }

            if (error instanceof multer.MulterError) {
                if (error.code === "LIMIT_FILE_SIZE") {
                    return res.status(413).json({
                        success: false,
                        message:
                            "The image is too large. Maximum upload size is 8 MB."
                    });
                }

                if (error.code === "LIMIT_UNEXPECTED_FILE") {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Upload one image using the image field."
                    });
                }

                return res.status(400).json({
                    success: false,
                    message:
                        "Upload one plant image only, with optional crop information and an observation note."
                });
            }

            return res.status(error.statusCode || 400).json({
                success: false,
                message:
                    error.message ||
                    "Unable to process the uploaded image."
            });
        });
    };
}

// =========================================================
// IMAGE VALIDATION
// =========================================================

function validateUploadedImage(req, res) {
    if (!req.file) {
        res.status(400).json({
            success: false,
            message:
                "Take or select a plant photograph before starting the assessment."
        });

        return false;
    }

    if (
        !isValidImageSignature(
            req.file.buffer,
            req.file.mimetype
        )
    ) {
        res.status(400).json({
            success: false,
            message:
                "The file content does not match a supported image. Choose a valid JPEG, PNG, or WebP photograph."
        });

        return false;
    }

    return true;
}

// =========================================================
// CROP NAME NORMALISATION
// =========================================================

function normaliseCropType(name) {
    const normalised = cleanString(name, 100)
        .toLowerCase()
        .replace(/\b(corn)\b/g, "maize")
        .replace(/\b(common beans?)\b/g, "bean")
        .replace(/\b(sweet potato)\b/g, "sweetpotato")
        .replace(/\b(groundnut|ground nuts)\b/g, "peanut")
        .replace(/\b(egg plant)\b/g, "eggplant")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");

    return SUPPORTED_TAJIRI_CROPS.has(normalised)
        ? normalised
        : null;
}

// =========================================================
// PROVIDER ERROR HELPER
// =========================================================

function providerErrorMessage(status, body) {
    const details = cleanString(
        body?.detail ||
        body?.message ||
        body?.error,
        240
    );

    return details ||
        `The image-analysis provider returned HTTP ${status}.`;
}

// =========================================================
// TAJIRI VISION
// =========================================================

async function callTajiri({
    imageBuffer,
    mimeType,
    cropName,
    growthStage,
    notes
}) {
    const configuredUrl = new URL(TAJIRI_BASE_URL);
    const urls = [configuredUrl.toString()];

    const routePath = configuredUrl.pathname.replace(/\/+$/, "");

    if (routePath.endsWith("/diagnoses")) {
        const alternate = new URL(configuredUrl.toString());

        alternate.pathname =
            `${routePath.slice(0, -"diagnoses".length)}diagnosis/`;

        urls.push(alternate.toString());

    } else if (routePath.endsWith("/diagnosis")) {
        const alternate = new URL(configuredUrl.toString());

        alternate.pathname =
            `${routePath.slice(0, -"diagnosis".length)}diagnoses/`;

        urls.push(alternate.toString());
    }

    let lastError = null;

    for (const url of urls) {
        const form = new FormData();

        const filename =
            mimeType === "image/png"
                ? "plant.png"
                : mimeType === "image/webp"
                    ? "plant.webp"
                    : "plant.jpg";

        form.append(
            "image",
            new Blob(
                [imageBuffer],
                { type: mimeType }
            ),
            filename
        );

        const cropType = normaliseCropType(cropName);

        if (cropType) {
            form.append("crop_type", cropType);
        }

        form.append("region", "Kenya");

        if (growthStage) {
            form.append(
                "growth_stage",
                cleanString(growthStage, 80)
            );
        }

        if (notes) {
            form.append(
                "description",
                cleanString(notes, 500)
            );
        }

        form.append("language", "en");
        form.append("detail_level", "standard");

        let response;

        try {
            response = await fetch(url, {
                method: "POST",
                body: form,
                signal: AbortSignal.timeout(45000)
            });

        } catch (error) {
            throw new Error(
                `Tajiri Vision could not be reached: ${error.message}`
            );
        }

        let body = {};

        try {
            body = await response.json();
        } catch {
            body = {};
        }

        if (
            (response.status === 404 ||
                response.status === 405) &&
            urls.length > 1 &&
            url === urls[0]
        ) {
            lastError = new Error(
                providerErrorMessage(response.status, body)
            );

            continue;
        }

        if (!response.ok) {
            throw new Error(
                providerErrorMessage(response.status, body)
            );
        }

        if (body?.error) {
            throw new Error(
                extractText(body.error, 300) ||
                "Tajiri Vision returned an analysis error."
            );
        }

        return body;
    }

    throw lastError ||
        new Error("Tajiri Vision endpoint could not be found.");
}

// =========================================================
// PLANT.ID FALLBACK
// =========================================================

async function callPlantId({ imageBuffer }) {
    const apiKey = process.env.PLANT_ID_API_KEY;

    if (!apiKey) {
        throw new Error(
            "Plant.id fallback is not configured."
        );
    }

    const providerUrl = new URL(
        "https://plant.id/api/v3/health_assessment"
    );

    providerUrl.searchParams.set(
        "details",
        "local_name,description,treatment,cause"
    );

    const response = await fetch(providerUrl, {
        method: "POST",

        headers: {
            "Api-Key": apiKey,
            "Content-Type": "application/json",
            Accept: "application/json"
        },

        body: JSON.stringify({
            images: [
                imageBuffer.toString("base64")
            ],
            similar_images: true
        }),

        signal: AbortSignal.timeout(45000)
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        throw new Error(
            providerErrorMessage(response.status, data)
        );
    }

    return data?.result || {};
}

// =========================================================
// BUILD ASSESSMENT MESSAGE FOR CHAT HISTORY
// =========================================================

function buildAssessmentMessage(assessment, cropName, provider) {
    const lines = [];

    lines.push(
        `I assessed the plant photograph for ${cropName}.`
    );

    lines.push(
        `The assessment status is ${assessment.status.replace(/_/g, " ")}.`
    );

    lines.push(`Analysis provider: ${provider}.`);

    if (assessment.suggestions.length) {
        for (const suggestion of assessment.suggestions) {
            lines.push(
                `Possible issue: ${suggestion.name}.`
            );

            if (suggestion.probabilityPercent !== null) {
                lines.push(
                    `Model confidence: ${suggestion.probabilityPercent}%.`
                );
            }

            if (suggestion.description) {
                lines.push(suggestion.description);
            }

            if (suggestion.cause) {
                lines.push(
                    `Possible cause: ${suggestion.cause}.`
                );
            }

            const treatment = suggestion.treatment;

            if (treatment?.general) {
                lines.push(treatment.general);
            }

            if (treatment?.biological?.length) {
                lines.push(
                    `Biological options: ${treatment.biological.join("; ")}.`
                );
            }

            if (treatment?.chemical?.length) {
                lines.push(
                    `Chemical options: ${treatment.chemical.join("; ")}.`
                );
            }

            if (treatment?.prevention?.length) {
                lines.push(
                    `Prevention: ${treatment.prevention.join("; ")}.`
                );
            }
        }
    } else if (assessment.isHealthy === true) {
        lines.push(
            "The model did not detect a disease in this photograph. Continue monitoring the plant."
        );
    } else {
        lines.push(
            "The image did not provide enough information to identify a specific disease."
        );
    }

    lines.push(assessment.disclaimer);

    return lines.join("\n\n");
}

// =========================================================
// PERSIST IMAGE FILE
// =========================================================

async function saveUploadedImage(file) {
    await fsp.mkdir(UPLOAD_DIRECTORY, {
        recursive: true
    });

    const extension =
        file.mimetype === "image/png"
            ? ".png"
            : file.mimetype === "image/webp"
                ? ".webp"
                : ".jpg";

    const filename =
        `${crypto.randomUUID()}${extension}`;

    const absolutePath = path.join(
        UPLOAD_DIRECTORY,
        filename
    );

    await fsp.writeFile(
        absolutePath,
        file.buffer,
        { flag: "wx" }
    );

    return {
        filename,
        absolutePath,
        relativePath: `ai-assessments/${filename}`,
        mimeType: file.mimetype,
        originalName: path.basename(
            cleanString(file.originalname, 255) || filename
        )
    };
}

// =========================================================
// DELETE AN IMAGE FILE SAFELY
// =========================================================

async function removeUploadedImage(absolutePath) {
    if (!absolutePath) {
        return;
    }

    const resolvedPath = path.resolve(absolutePath);
    const resolvedDirectory = path.resolve(UPLOAD_DIRECTORY);

    if (
        !resolvedPath.startsWith(
            resolvedDirectory + path.sep
        )
    ) {
        throw new Error(
            "Refusing to delete a file outside the AI assessment directory."
        );
    }

    await fsp.unlink(resolvedPath).catch(error => {
        if (error.code !== "ENOENT") {
            throw error;
        }
    });
}

// =========================================================
// SAVE IMAGE ASSESSMENT TO CONVERSATION
// =========================================================

async function persistAssessmentConversation({
    userId,
    conversationId,
    question,
    answer,
    image
}) {
    let activeConversationId = conversationId;
    let createdConversation = false;

    if (!activeConversationId) {
        const conversation = await createConversation(
            userId,
            question
        );

        if (!conversation?.id) {
            throw new Error(
                "Unable to create the image assessment conversation."
            );
        }

        activeConversationId = Number(conversation.id);
        createdConversation = true;

    } else {
        const history = await getConversationHistory(
            userId,
            activeConversationId
        );

        if (history === null) {
            const error = new Error("Conversation not found.");
            error.statusCode = 404;
            throw error;
        }
    }

    let savedImage = null;

    try {
        savedImage = await saveUploadedImage(image);

        await saveConversationExchange(
            userId,
            activeConversationId,
            question,
            answer,
            {
                messageType: "image",
                attachmentPath: savedImage.relativePath,
                attachmentName: savedImage.originalName,
                attachmentMimeType: savedImage.mimeType
            }
        );

        // Find the ID of the image message for protected retrieval.
        const [rows] = await db.execute(
            `SELECT m.id
             FROM ai_messages m
             INNER JOIN ai_conversations c
                ON c.id = m.conversation_id
             WHERE c.id = ?
               AND c.user_id = ?
               AND m.role = 'user'
               AND m.attachment_path = ?
             ORDER BY m.id DESC
             LIMIT 1`,
            [
                activeConversationId,
                userId,
                savedImage.relativePath
            ]
        );

        if (!rows.length) {
            throw new Error(
                "The saved image message could not be located."
            );
        }

        return {
            conversationId: activeConversationId,
            messageId: rows[0].id,
            imageUrl: `/api/disease/images/${rows[0].id}`,
            createdConversation
        };

    } catch (error) {
        if (savedImage?.absolutePath) {
            try {
                await removeUploadedImage(
                    savedImage.absolutePath
                );
            } catch (cleanupError) {
                console.error(
                    "Image cleanup failed:",
                    cleanupError
                );
            }
        }

        // Do not delete a conversation that existed before this request.
        if (createdConversation) {
            try {
                const [messageRows] = await db.execute(
                    `SELECT COUNT(*) AS total
                     FROM ai_messages
                     WHERE conversation_id = ?`,
                    [activeConversationId]
                );

                if (Number(messageRows[0]?.total || 0) === 0) {
                    const [result] = await db.execute(
                        `DELETE FROM ai_conversations
                         WHERE id = ?
                           AND user_id = ?`,
                        [activeConversationId, userId]
                    );

                    void result;
                }
            } catch (cleanupError) {
                console.error(
                    "Empty conversation cleanup failed:",
                    cleanupError
                );
            }
        }

        throw error;
    }
}

// =========================================================
// MAIN IMAGE ASSESSMENT
// =========================================================

async function runImageAssessment(req, res, crop) {
    if (!validateUploadedImage(req, res)) {
        return;
    }

    const suppliedName = cleanString(
        req.body?.crop_name,
        100
    );

    const cropName =
        crop?.crop_name ||
        suppliedName ||
        "Unspecified plant";

    const notes = cleanString(
        req.body?.observation_notes,
        180
    );

    const userId = getValidId(req.user?.id);

    if (!userId) {
        return res.status(401).json({
            success: false,
            message: "Please sign in again."
        });
    }

    const conversationId =
        req.body?.conversationId
            ? getValidId(req.body.conversationId)
            : null;

    if (
        req.body?.conversationId &&
        !conversationId
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid conversation ID."
        });
    }

    let providerName = "Tajiri Vision";
    let suggestions = [];
    let isHealthy = null;
    let extraDisclaimer = "";

    // -------------------------------------------------
    // PRIMARY PROVIDER
    // -------------------------------------------------

    try {
        const result = await callTajiri({
            imageBuffer: req.file.buffer,
            mimeType: req.file.mimetype,
            cropName,
            growthStage: crop?.growth_stage,
            notes
        });

        if (result?.image_analysis?.is_plant === false) {
            return res.status(422).json({
                success: false,
                message:
                    "The uploaded image does not appear to contain a plant. Please upload a clear photo of a leaf, stem, fruit, or other affected plant part."
            });
        }

        const qualityIssue = cleanString(
            result?.image_analysis?.quality_issue,
            500
        );

        if (qualityIssue) {
            extraDisclaimer =
                `Image quality note: ${qualityIssue} `;
        }

        suggestions = normaliseTajiriSuggestions(result);

        const health = cleanString(
            result?.crop_health,
            40
        ).toLowerCase();

        if (health === "healthy") {
            isHealthy = true;
        } else if (health === "unhealthy") {
            isHealthy = false;
        }

    } catch (tajiriError) {
        console.warn(
            "Tajiri Vision assessment failed:",
            tajiriError.message
        );

        if (!process.env.PLANT_ID_API_KEY) {
            return res.status(503).json({
                success: false,
                message:
                    `The crop disease service is temporarily unavailable. ${tajiriError.message} Plant.id fallback is not configured.`
            });
        }

        // -------------------------------------------------
        // FALLBACK PROVIDER
        // -------------------------------------------------

        try {
            const result = await callPlantId({
                imageBuffer: req.file.buffer
            });

            providerName = "Plant.id by Kindwise";

            isHealthy =
                typeof result?.is_healthy?.binary === "boolean"
                    ? result.is_healthy.binary
                    : null;

            suggestions =
                normalisePlantIdSuggestions(result);

        } catch (fallbackError) {
            console.error(
                "Both plant image providers failed:",
                {
                    tajiri: tajiriError.message,
                    plantId: fallbackError.message
                }
            );

            return res.status(503).json({
                success: false,
                message:
                    `Image analysis is currently unavailable. Tajiri Vision: ${tajiriError.message}. Plant.id fallback: ${fallbackError.message}`
            });
        }
    }

    // -------------------------------------------------
    // DETERMINE ASSESSMENT STATUS
    // -------------------------------------------------

    let status = "uncertain";

    if (isHealthy === true) {
        status = "no_disease_detected";

    } else if (
        isHealthy === false ||
        suggestions.length > 0
    ) {
        status = "possible_disease_detected";
    }

    const assessment = {
        status,
        isHealthy,
        suggestions,
        analyzedAt: new Date().toISOString(),
        notes: notes || null,

        disclaimer:
            `${extraDisclaimer}This is an AI-generated image assessment, not a confirmed diagnosis. Model confidence is not diagnostic certainty. Similar symptoms can have different causes, and results depend on crop variety, image quality, and local conditions. Confirm the problem with a qualified agricultural extension officer before applying pesticides or other treatments. Always follow the product label and local requirements.`
    };

    // -------------------------------------------------
    // SAVE REGISTERED CROP ASSESSMENT
    // -------------------------------------------------

    if (crop?.id) {
        const topSuggestion = suggestions
            .filter(item => item && item.name)
            .sort(
                (a, b) =>
                    (Number(b.probability) || 0) -
                    (Number(a.probability) || 0)
            )[0];

        const confidence =
            topSuggestion &&
            Number.isFinite(Number(topSuggestion.probability))
                ? Math.max(
                    0,
                    Math.min(
                        100,
                        Number(topSuggestion.probability) * 100
                    )
                )
                : null;

        try {
            await db.execute(
                `INSERT INTO disease_assessments
                    (
                        crop_id,
                        status,
                        is_healthy,
                        provider,
                        disease_name,
                        confidence,
                        suggestions,
                        notes
                    )
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    crop.id,
                    status,
                    isHealthy,
                    providerName,
                    topSuggestion?.name || null,
                    confidence,
                    JSON.stringify(suggestions),
                    notes || null
                ]
            );

        } catch (saveError) {
            console.error(
                "Unable to save crop disease assessment:",
                saveError
            );

            return res.status(500).json({
                success: false,
                message:
                    "The image was assessed, but SmartAgri could not save the assessment history."
            });
        }
    }

    // -------------------------------------------------
    // SAVE IMAGE AND ASSESSMENT IN CHAT HISTORY
    // -------------------------------------------------

    const question =
        cleanString(req.body?.question, 1500) ||
        (
            notes
                ? `Please assess this ${cropName} photograph. ${notes}`
                : `Please assess this plant photograph and identify any visible health problems. Crop: ${cropName}.`
        );

    const answer = buildAssessmentMessage(
        assessment,
        cropName,
        providerName
    );

    let persistence;

    try {
        persistence = await persistAssessmentConversation({
            userId,
            conversationId,
            question,
            answer,
            image: req.file
        });

    } catch (error) {
        console.error(
            "Image conversation persistence error:",
            error
        );

        return res.status(error.statusCode || 500).json({
            success: false,
            message:
                error.statusCode === 404
                    ? "Conversation not found."
                    : "The image was assessed, but SmartAgri could not save it to your conversation history."
        });
    }

    // -------------------------------------------------
    // RETURN ASSESSMENT
    // -------------------------------------------------

    return res.status(200).json({
        success: true,
        message: "Plant image assessment completed.",

        provider: providerName,

        conversationId: persistence.conversationId,

        messageId: persistence.messageId,

        imageUrl: persistence.imageUrl,

        crop: {
            id: crop?.id ?? null,
            name: cropName,
            variety: crop?.variety || null,
            growthStage: crop?.growth_stage || null,
            farm: crop?.farm_name || null,
            location: crop?.location || null,
            registered: Boolean(crop)
        },

        assessment
    });
}

// =========================================================
// DISEASE SERVICE STATUS
// GET /api/disease/status
// =========================================================

router.get("/status", (req, res) => {
    return res.json({
        success: true,
        service: "SmartAgri plant image assessment",

        primaryProvider:
            "Tajiri Vision",

        primaryProviderConfigured:
            Boolean(TAJIRI_BASE_URL),

        fallbackProviderConfigured:
            Boolean(process.env.PLANT_ID_API_KEY),

        conversationPersistence: true,

        protectedImageRetrieval: true,

        supportedImageTypes: [
            "image/jpeg",
            "image/png",
            "image/webp"
        ],

        maxUploadBytes: MAX_IMAGE_BYTES
    });
});

// =========================================================
// PROTECTED SAVED IMAGE RETRIEVAL
// GET /api/disease/images/:messageId
// =========================================================

router.get(
    "/images/:messageId",
    authMiddleware,
    async (req, res) => {
        try {
            const userId = getValidId(req.user?.id);
            const messageId = getValidId(req.params.messageId);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Please sign in again."
                });
            }

            if (!messageId) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid image message ID."
                });
            }

            // Verify that the image belongs to a conversation
            // owned by the currently authenticated farmer.
            const [rows] = await db.execute(
                `SELECT
                    m.attachment_path,
                    m.attachment_name,
                    m.attachment_mime_type
                 FROM ai_messages m
                 INNER JOIN ai_conversations c
                    ON c.id = m.conversation_id
                 WHERE m.id = ?
                   AND m.role = 'user'
                   AND m.message_type = 'image'
                   AND c.user_id = ?
                 LIMIT 1`,
                [messageId, userId]
            );

            if (!rows.length || !rows[0].attachment_path) {
                return res.status(404).json({
                    success: false,
                    message: "Image not found."
                });
            }

            const relativePath = rows[0].attachment_path;

            // Only accept files saved in the dedicated
            // AI assessment directory.
            const expectedPrefix = "ai-assessments/";

            if (!relativePath.startsWith(expectedPrefix)) {
                return res.status(403).json({
                    success: false,
                    message: "Invalid image storage path."
                });
            }

            const filename = path.basename(relativePath);

            if (
                filename !== relativePath.substring(
                    expectedPrefix.length
                )
            ) {
                return res.status(403).json({
                    success: false,
                    message: "Invalid image storage path."
                });
            }

            const absolutePath = path.resolve(
                UPLOAD_DIRECTORY,
                filename
            );

            const resolvedDirectory = path.resolve(
                UPLOAD_DIRECTORY
            );

            if (
                !absolutePath.startsWith(
                    resolvedDirectory + path.sep
                )
            ) {
                return res.status(403).json({
                    success: false,
                    message: "Invalid image storage path."
                });
            }

            await fsp.access(
                absolutePath,
                fs.constants.R_OK
            );

            res.setHeader(
                "Content-Type",
                rows[0].attachment_mime_type ||
                    "application/octet-stream"
            );

            res.setHeader(
                "Content-Disposition",
                "inline"
            );

            res.setHeader(
                "Cache-Control",
                "private, no-store"
            );

            return res.sendFile(absolutePath);

        } catch (error) {
            if (error.code === "ENOENT") {
                return res.status(404).json({
                    success: false,
                    message: "The saved image file could not be found."
                });
            }

            console.error(
                "Saved AI image retrieval error:",
                error
            );

            return res.status(500).json({
                success: false,
                message: "Unable to retrieve this image."
            });
        }
    }
);

// =========================================================
// ANALYSE AN UNREGISTERED PLANT
// POST /api/disease/analyze
// =========================================================

router.post(
    "/analyze",
    authMiddleware,
    handleUpload(upload.single("image")),
    async (req, res) => {
        try {
            return await runImageAssessment(
                req,
                res,
                null
            );

        } catch (error) {
            console.error(
                "Unregistered plant assessment failed:",
                error
            );

            return res.status(500).json({
                success: false,
                message:
                    "An unexpected error occurred while assessing the plant photo."
            });
        }
    }
);

// =========================================================
// ANALYSE A REGISTERED CROP
// POST /api/disease/crops/:id/analyze
// =========================================================

router.post(
    "/crops/:id/analyze",
    authMiddleware,
    handleUpload(upload.single("image")),
    async (req, res) => {
        const cropId = getValidId(req.params.id);
        const userId = getValidId(req.user?.id);

        if (!cropId) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop ID."
            });
        }

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Please sign in again."
            });
        }

        try {
            const crop = await getOwnedCrop(
                cropId,
                userId
            );

            if (!crop) {
                return res.status(404).json({
                    success: false,
                    message:
                        "Crop not found or you do not have access to it."
                });
            }

            return await runImageAssessment(
                req,
                res,
                crop
            );

        } catch (error) {
            console.error(
                "Registered crop assessment failed:",
                error
            );

            return res.status(500).json({
                success: false,
                message:
                    "Unable to verify the crop or complete image analysis."
            });
        }
    }
);

// =========================================================
// UNKNOWN DISEASE ENDPOINT
// =========================================================

router.use((req, res) => {
    console.warn(
        "UNMATCHED DISEASE ROUTE:",
        req.method,
        req.originalUrl
    );

    return res.status(404).json({
        success: false,
        message: "Disease endpoint not found.",
        method: req.method,
        path: req.originalUrl
    });
});

module.exports = router;
