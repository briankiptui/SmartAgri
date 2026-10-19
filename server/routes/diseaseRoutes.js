"use strict";

const express = require("express");
const multer = require("multer");
const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");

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

const SUPPORTED_TAJIRI_CROPS = new Set([
    "maize",
    "rice",
    "wheat",
    "sorghum",
    "millet",
    "bean",
    "peanut",
    "soybean",
    "sunflower",
    "tomato",
    "pepper",
    "potato",
    "sweetpotato",
    "cabbage",
    "onion",
    "cucumber",
    "eggplant",
    "okra",
    "pumpkin",
    "banana",
    "mango",
    "citrus",
    "papaya",
    "pineapple",
    "watermelon",
    "grape",
    "coffee",
    "cotton",
    "sugarcane",
    "tobacco",
    "cassava"
]);

// Images stay in memory and are never written to disk.
const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: MAX_IMAGE_BYTES,
        files: 1,
        fields: 2,
        parts: 3,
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

// -----------------------------------------------------
// GENERAL HELPERS
// -----------------------------------------------------

function cleanString(value, maxLength = 200) {
    return typeof value === "string"
        ? value.trim().slice(0, maxLength)
        : "";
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
            0x89,
            0x50,
            0x4e,
            0x47,
            0x0d,
            0x0a,
            0x1a,
            0x0a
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

// -----------------------------------------------------
// VERIFY THE FARMER OWNS THE REGISTERED CROP
// -----------------------------------------------------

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

// -----------------------------------------------------
// NORMALISE TREATMENT INFORMATION
// -----------------------------------------------------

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

        prevention: cleanList(
            treatment.prevention
        ),

        general: generalParts
            .join(" ")
            .slice(0, 1600)
    };
}

// -----------------------------------------------------
// NORMALISE PLANT.ID RESPONSES
// -----------------------------------------------------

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
                cleanString(details.local_name, 180) ||
                null,

            description:
                extractText(details.description, 1800) ||
                "The image model did not provide a detailed description.",

            cause:
                extractText(details.cause, 1400) ||
                null,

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

// -----------------------------------------------------
// NORMALISE TAJIRI RESPONSES
// -----------------------------------------------------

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
                cleanString(item?.name, 180) ||
                null,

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

// -----------------------------------------------------
// HANDLE IMAGE UPLOAD ERRORS
// -----------------------------------------------------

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
                        "Upload one plant image only, with an optional crop name and observation note."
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

// -----------------------------------------------------
// VALIDATE THE UPLOADED IMAGE
// -----------------------------------------------------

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

// -----------------------------------------------------
// NORMALISE CROP NAMES
// -----------------------------------------------------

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

// -----------------------------------------------------
// PROVIDER ERROR HELPERS
// -----------------------------------------------------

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

// -----------------------------------------------------
// CALL TAJIRI VISION
// -----------------------------------------------------

async function callTajiri({
    imageBuffer,
    mimeType,
    cropName,
    growthStage,
    notes
}) {
    const configuredUrl = new URL(TAJIRI_BASE_URL);

    const urls = [configuredUrl.toString()];

    // Retry the alternate route spelling if the first returns 404/405.
    const path = configuredUrl.pathname.replace(/\/+$/, "");

    if (path.endsWith("/diagnoses")) {
        const alternate = new URL(configuredUrl.toString());

        alternate.pathname =
            `${path.slice(0, -"diagnoses".length)}diagnosis/`;

        urls.push(alternate.toString());

    } else if (path.endsWith("/diagnosis")) {
        const alternate = new URL(configuredUrl.toString());

        alternate.pathname =
            `${path.slice(0, -"diagnosis".length)}diagnoses/`;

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
                providerErrorMessage(
                    response.status,
                    body
                )
            );

            continue;
        }

        if (!response.ok) {
            throw new Error(
                providerErrorMessage(
                    response.status,
                    body
                )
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

// -----------------------------------------------------
// CALL PLANT.ID AS A FALLBACK
// -----------------------------------------------------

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
            providerErrorMessage(
                response.status,
                data
            )
        );
    }

    return data?.result || {};
}

// -----------------------------------------------------
// MAIN IMAGE-ASSESSMENT FUNCTION
// -----------------------------------------------------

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

    let providerName = "Tajiri Vision";
    let suggestions = [];
    let isHealthy = null;
    let extraDisclaimer = "";

    try {
        const result = await callTajiri({
            imageBuffer: req.file.buffer,
            mimeType: req.file.mimetype,
            cropName,
            growthStage: crop?.growth_stage,
            notes
        });

        if (
            result?.image_analysis?.is_plant === false
        ) {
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

        suggestions =
            normaliseTajiriSuggestions(result);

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

        // Use Plant.id only if it is configured.
        if (!process.env.PLANT_ID_API_KEY) {
            return res.status(503).json({
                success: false,
                message:
                    `The crop disease service is temporarily unavailable. ${tajiriError.message} Plant.id fallback is not available unless PLANT_ID_API_KEY has usable credits.`
            });
        }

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
            `${extraDisclaimer}This is an AI-generated image assessment, not a confirmed diagnosis. Model confidence is not diagnostic certainty; similar symptoms can have different causes, and results depend on crop variety, image quality, and local conditions. Confirm the problem with a qualified agricultural extension officer before applying pesticides or other treatments. Always follow the product label and local requirements.`
    };

    return res.json({
        success: true,

        provider: providerName,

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

// -----------------------------------------------------
// DIAGNOSTIC ENDPOINT
// GET /api/disease/status
// -----------------------------------------------------

router.get("/status", (req, res) => {
    res.json({
        success: true,

        service:
            "SmartAgri plant image assessment",

        primaryProvider:
            "Tajiri Vision (public beta; availability and rate limits may change)",

        primaryProviderConfigured:
            Boolean(TAJIRI_BASE_URL),

        fallbackProviderConfigured:
            Boolean(process.env.PLANT_ID_API_KEY),

        supportedImageTypes: [
            "image/jpeg",
            "image/png",
            "image/webp"
        ],

        maxUploadBytes: MAX_IMAGE_BYTES
    });
});

// -----------------------------------------------------
// ANALYSE AN UNREGISTERED PLANT
// POST /api/disease/analyze
// -----------------------------------------------------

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

// -----------------------------------------------------
// ANALYSE A REGISTERED CROP
// POST /api/disease/crops/:id/analyze
// -----------------------------------------------------

router.post(
    "/crops/:id/analyze",
    authMiddleware,
    handleUpload(upload.single("image")),
    async (req, res) => {
        const cropId = Number(req.params.id);

        if (
            !Number.isInteger(cropId) ||
            cropId <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop ID."
            });
        }

        try {
            const crop = await getOwnedCrop(
                cropId,
                req.user.id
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

module.exports = router;