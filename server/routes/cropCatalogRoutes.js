"use strict";

const express = require("express");
const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authMiddleware);

/**
 * GET /api/crop-catalog
 * Retrieve all crop names in the catalogue.
 */
router.get("/", async (req, res) => {
    try {
        const [crops] = await db.query(
            `SELECT
                id,
                crop_name,
                scientific_name,
                category,
                created_at
             FROM crop_catalog
             ORDER BY crop_name ASC`
        );

        return res.json({
            success: true,
            crops
        });
    } catch (error) {
        console.error("Load crop catalogue error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load the crop catalogue."
        });
    }
});

/**
 * GET /api/crop-catalog/:cropId/varieties
 * Retrieve varieties belonging to a specific crop.
 */
router.get("/:cropId/varieties", async (req, res) => {
    try {
        const cropId = Number(req.params.cropId);

        if (!Number.isInteger(cropId) || cropId < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop catalogue ID."
            });
        }

        const [cropRows] = await db.query(
            `SELECT id, crop_name
             FROM crop_catalog
             WHERE id = ?
             LIMIT 1`,
            [cropId]
        );

        if (cropRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Crop not found in the catalogue."
            });
        }

        const [varieties] = await db.query(
            `SELECT
                id,
                crop_id,
                variety_name,
                description,
                source,
                verified
             FROM crop_varieties
             WHERE crop_id = ?
             ORDER BY variety_name ASC`,
            [cropId]
        );

        return res.json({
            success: true,
            crop: cropRows[0],
            varieties
        });
    } catch (error) {
        console.error("Load crop varieties error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load crop varieties."
        });
    }
});

/**
 * POST /api/crop-catalog
 * Add a crop name to the catalogue.
 *
 * Newly submitted catalogue entries are not automatically
 * treated as verified agricultural information.
 */
router.post("/", async (req, res) => {
    try {
        const cropName =
            typeof req.body.crop_name === "string"
                ? req.body.crop_name.trim()
                : "";

        const scientificName =
            typeof req.body.scientific_name === "string"
                ? req.body.scientific_name.trim()
                : "";

        const category =
            typeof req.body.category === "string"
                ? req.body.category.trim()
                : "";

        if (!cropName) {
            return res.status(400).json({
                success: false,
                message: "Crop name is required."
            });
        }

        if (cropName.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Crop name cannot exceed 100 characters."
            });
        }

        if (scientificName.length > 150) {
            return res.status(400).json({
                success: false,
                message: "Scientific name cannot exceed 150 characters."
            });
        }

        if (category.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Category cannot exceed 100 characters."
            });
        }

        const [existing] = await db.query(
            `SELECT id, crop_name, scientific_name, category
             FROM crop_catalog
             WHERE LOWER(crop_name) = LOWER(?)
             LIMIT 1`,
            [cropName]
        );

        if (existing.length > 0) {
            return res.status(200).json({
                success: true,
                message: "This crop is already in the catalogue.",
                crop: existing[0],
                existing: true
            });
        }

        const [result] = await db.query(
            `INSERT INTO crop_catalog
                (crop_name, scientific_name, category)
             VALUES (?, ?, ?)`,
            [
                cropName,
                scientificName || null,
                category || null
            ]
        );

        const [created] = await db.query(
            `SELECT
                id,
                crop_name,
                scientific_name,
                category,
                created_at
             FROM crop_catalog
             WHERE id = ?
             LIMIT 1`,
            [result.insertId]
        );

        return res.status(201).json({
            success: true,
            message: "Crop added to the catalogue.",
            crop: created[0],
            existing: false
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "This crop already exists in the catalogue."
            });
        }

        console.error("Add catalogue crop error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to add the crop to the catalogue."
        });
    }
});

/**
 * POST /api/crop-catalog/:cropId/varieties
 * Add a variety to a catalogue crop.
 *
 * User-submitted varieties remain unverified by default.
 */
router.post("/:cropId/varieties", async (req, res) => {
    try {
        const cropId = Number(req.params.cropId);

        const varietyName =
            typeof req.body.variety_name === "string"
                ? req.body.variety_name.trim()
                : "";

        const description =
            typeof req.body.description === "string"
                ? req.body.description.trim()
                : "";

        const source =
            typeof req.body.source === "string"
                ? req.body.source.trim()
                : "";

        if (!Number.isInteger(cropId) || cropId < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop catalogue ID."
            });
        }

        if (!varietyName) {
            return res.status(400).json({
                success: false,
                message: "Variety name is required."
            });
        }

        if (varietyName.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Variety name cannot exceed 100 characters."
            });
        }

        const [cropRows] = await db.query(
            `SELECT id, crop_name
             FROM crop_catalog
             WHERE id = ?
             LIMIT 1`,
            [cropId]
        );

        if (cropRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Crop not found in the catalogue."
            });
        }

        const [existing] = await db.query(
            `SELECT
                id,
                crop_id,
                variety_name,
                description,
                source,
                verified
             FROM crop_varieties
             WHERE crop_id = ?
               AND LOWER(variety_name) = LOWER(?)
             LIMIT 1`,
            [cropId, varietyName]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: "This variety already exists for the selected crop.",
                variety: existing[0]
            });
        }

        const [result] = await db.query(
            `INSERT INTO crop_varieties
                (
                    crop_id,
                    variety_name,
                    description,
                    source,
                    verified
                )
             VALUES (?, ?, ?, ?, FALSE)`,
            [
                cropId,
                varietyName,
                description || null,
                source || null
            ]
        );

        const [created] = await db.query(
            `SELECT
                id,
                crop_id,
                variety_name,
                description,
                source,
                verified,
                created_at
             FROM crop_varieties
             WHERE id = ?
             LIMIT 1`,
            [result.insertId]
        );

        return res.status(201).json({
            success: true,
            message: "Variety added. It has not yet been verified.",
            variety: created[0]
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "This variety already exists for the selected crop."
            });
        }

        console.error("Add crop variety error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to add the crop variety."
        });
    }
});

module.exports = router;