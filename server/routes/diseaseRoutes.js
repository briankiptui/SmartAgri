
"use strict";

const express = require("express");
const multer = require("multer");
const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const allowedMimeTypes = new Set([
    "image/jpeg",
    "image/png",
    "image/webp"
]);

// Store uploaded images in memory rather than writing them to disk.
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
        if (!allowedMimeTypes.has(file.mimetype)) {
            const error = new Error(
                "Upload a JPEG, PNG, or WebP plant photograph."
            );

            error.statusCode = 400;
            return callback(error);
        }

        return callback(null, true);
    }
});

function cleanString(value, maxLength = 200) {
    return typeof value === "string"
        ? value.trim().slice(0, maxLength)
        : "";
}

function isValidImageSignature(buffer, mimeType) {
    if (!Buffer.isBuffer(buffer)) return false;

    if (mimeType === "image/jpeg") {
        return buffer.length >= 3 &&
            buffer[0] === 0xff &&
            buffer[1] === 0xd8 &&
            buffer[2] === 0xff;
    }

    if (mimeType === "image/png") {
        const signature = Buffer.from([
            0x89, 0x50, 0x4e, 0x47,
            0x0d, 0x0a, 0x1a, 0x0a
        ]);

        return buffer.length >= 8 &&
            buffer.subarray(0, 8).equals(signature);
    }

    if (mimeType === "image/webp") {
        return buffer.length >= 12 &&
            buffer.toString("ascii", 0, 4) === "RIFF" &&
            buffer.toString("ascii", 8, 12) === "WEBP";
    }

    return false;
}

// Retrieve a crop only if it belongs to the logged-in farmer.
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
         INNER JOIN farms ON farms.id = crops.farm_id
         WHERE crops.id = ? AND farms.user_id = ?
         LIMIT 1`,
        [cropId, userId]
    );

    return rows.length ? rows[0] : null;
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
            value.summary;

        if (typeof candidate === "string") {
            return candidate.trim().slice(0, maxLength);
        }
    }

    return "";
}

function normaliseTreatment(value) {
    // Keep treatment categories separate when the provider supplies them.
    if (typeof value === "string") {
        return {
            biological: [],
            chemical: [],
            prevention: [],
            general: cleanString(value, 1600)
        };
    }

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

    return {
        biological: cleanList(treatment.biological),
        chemical: cleanList(treatment.chemical),
        prevention: cleanList(treatment.prevention),

        general: extractText(
            treatment.general || treatment.description,
            1200
        )
    };
}

function normaliseDiseaseSuggestions(result) {
    const suggestions = Array.isArray(
        result?.disease?.suggestions
    )
        ? result.disease.suggestions
        : [];

    return suggestions.slice(0, 5).map(item => {
        const probability = Number(item?.probability);

        const safeProbability = Number.isFinite(probability)
            ? Math.max(0, Math.min(1, probability))
            : null;

        const details = item?.details || {};

        return {
            name: cleanString(item?.name, 180) ||
                "Possible plant health issue",

            probability: safeProbability,

            probabilityPercent: safeProbability === null
                ? null
                : Math.round(safeProbability * 100),

            localName: cleanString(
                details.local_name,
                180
            ) || null,

            description: extractText(
                details.description,
                1800
            ) || "The image model did not provide a detailed description for this suggestion.",

            cause: extractText(
                details.cause,
                1400
            ) || null,

            treatment: normaliseTreatment(
                details.treatment
            )
        };
    });
}

function handleUpload(uploadMiddleware) {
    return (req, res, next) => {
        uploadMiddleware(req, res, error => {
            if (!error) return next();

            if (error instanceof multer.MulterError) {
                if (error.code === "LIMIT_FILE_SIZE") {
                    return res.status(413).json({
                        success: false,
                        message: "The image is too large. Maximum upload size is 8 MB."
                    });
                }

                if (error.code === "LIMIT_UNEXPECTED_FILE") {
                    return res.status(400).json({
                        success: false,
                        message: "Upload one image using the image field."
                    });
                }

                return res.status(400).json({
                    success: false,
                    message: "Upload one plant image only, with an optional crop name and observation note."
                });
            }

            return res.status(error.statusCode || 400).json({
                success: false,
                message: error.message ||
                    "Unable to process the uploaded image."
            });
        });
    };
}

function validateUploadedImage(req, res) {
    if (!req.file) {
        res.status(400).json({
            success: false,
            message: "Take or select a plant photograph before starting the assessment."
        });

        return false;
    }

    if (!isValidImageSignature(
        req.file.buffer,
        req.file.mimetype
    )) {
        res.status(400).json({
            success: false,
            message: "The file content does not match a supported image. Choose a valid JPEG, PNG, or WebP photograph."
        });

        return false;
    }

    return true;
}

async function runImageAssessment(req, res, crop) {
    if (!validateUploadedImage(req, res)) return;

    const apiKey = cleanString(
        process.env.PLANT_ID_API_KEY,
        500
    );

    if (!apiKey) {
        return res.status(503).json({
            success: false,
            message: "Photo assessment is not configured. Add PLANT_ID_API_KEY to server/.env and restart the backend."
        });
    }

    const suppliedName = cleanString(
        req.body?.crop_name,
        100
    );

    const cropName =
        crop?.crop_name ||
        suppliedName ||
        "Unspecified plant";

    /*
     * Correct Plant.id v3 API endpoint.
     * The API key remains on the backend and is sent in the Api-Key header.
     */
    const providerUrl = new URL(
        "https://api.plant.id/v3/health_assessment"
    );

    providerUrl.searchParams.set(
        "details",
        "local_name,description,treatment,cause"
    );

    let providerResponse;

    try {
        providerResponse = await fetch(providerUrl, {
            method: "POST",

            headers: {
                "Api-Key": apiKey,
                "Content-Type": "application/json",
                Accept: "application/json"
            },

            body: JSON.stringify({
                images: [
                    req.file.buffer.toString("base64")
                ],
                similar_images: true
            }),

            signal: AbortSignal.timeout(45000)
        });
    } catch (error) {
        console.error(
            "Plant image provider connection error:",
            error.message
        );

        return res.status(502).json({
            success: false,
            message: "Could not reach the plant image-analysis service. Check the server's internet connection and try again."
        });
    }

    let providerData = {};

    try {
        providerData = await providerResponse.json();
    } catch {
        providerData = {};
    }

    if (!providerResponse.ok) {
        // Log status and provider message, never the API key.
        console.error(
            "Plant image provider rejected assessment:",
            {
                status: providerResponse.status,
                message:
                    providerData?.message ||
                    providerData?.error ||
                    "No provider message"
            }
        );

        if ([402, 429].includes(providerResponse.status)) {
            return res.status(503).json({
                success: false,
                message: "The image-analysis account may have insufficient credits or reached a usage limit. Check your provider account."
            });
        }

        if ([401, 403].includes(providerResponse.status)) {
            return res.status(503).json({
                success: false,
                message: "Plant.id rejected the API credentials. Confirm that PLANT_ID_API_KEY is a valid Plant.id API key from your Kindwise account."
            });
        }

        return res.status(502).json({
            success: false,
            message: `Plant.id could not complete the assessment (HTTP ${providerResponse.status}). Check the backend terminal for the provider error.`
        });
    }

    const result = providerData?.result || {};

    const isHealthy =
        typeof result?.is_healthy?.binary === "boolean"
            ? result.is_healthy.binary
            : null;

    const suggestions = normaliseDiseaseSuggestions(result);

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

        notes: cleanString(
            req.body?.observation_notes,
            180
        ) || null,

        disclaimer: "This is an AI-generated image assessment, not a confirmed diagnosis. For an unregistered plant, the name entered by the user is a label and does not independently verify species. Image quality, crop variety, local conditions, and visually similar disorders may affect results. Confirm the problem with a qualified agricultural extension officer before applying pesticides or other treatments."
    };

    return res.json({
        success: true,
        provider: "Plant.id by Kindwise",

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

// Diagnostic endpoint: reports configuration status without revealing secrets.
router.get("/status", (req, res) => {
    res.json({
        success: true,
        service: "SmartAgri plant image assessment",
        configured: Boolean(
            cleanString(process.env.PLANT_ID_API_KEY, 500)
        ),
        supportedImageTypes: [
            "image/jpeg",
            "image/png",
            "image/webp"
        ],
        maxUploadBytes: MAX_IMAGE_BYTES
    });
});

// POST /api/disease/analyze
// Assess a plant photo without requiring a registered crop.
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
                message: "An unexpected error occurred while assessing the plant photo."
            });
        }
    }
);

// POST /api/disease/crops/:id/analyze
// Assess a registered crop only if it belongs to the current farmer.
router.post(
    "/crops/:id/analyze",
    authMiddleware,
    handleUpload(upload.single("image")),
    async (req, res) => {
        const cropId = Number(req.params.id);

        if (!Number.isInteger(cropId) || cropId <= 0) {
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
                    message: "Crop not found or you do not have access to it."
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
                message: "Unable to verify the crop or complete image analysis."
            });
        }
    }
);

module.exports = router;
