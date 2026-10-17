const express = require("express");
const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();


// =========================================================
// ADD FARM
// POST /api/farms
// =========================================================

router.post("/", authMiddleware, async (req, res) => {
    try {

        const {
            farm_name,
            location,
            size,
            size_unit,
            soil_type
        } = req.body;


        // ---------------------------------------------
        // VALIDATION
        // ---------------------------------------------

        if (!farm_name || !location || size === undefined || size === null || size === "") {
            return res.status(400).json({
                success: false,
                message: "Farm name, location and size are required."
            });
        }


        if (Number(size) <= 0) {
            return res.status(400).json({
                success: false,
                message: "Farm size must be greater than zero."
            });
        }


        // ---------------------------------------------
        // INSERT FARM
        // ---------------------------------------------

        const [result] = await db.execute(
            `INSERT INTO farms
            (
                user_id,
                farm_name,
                location,
                size,
                size_unit,
                soil_type
            )
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                req.user.id,
                farm_name.trim(),
                location.trim(),
                Number(size),
                size_unit ? size_unit.trim() : "acres",
                soil_type ? soil_type.trim() : null
            ]
        );


        // ---------------------------------------------
        // RESPONSE
        // ---------------------------------------------

        return res.status(201).json({
            success: true,
            message: "Farm added successfully.",
            farm: {
                id: result.insertId,
                user_id: req.user.id,
                farm_name: farm_name.trim(),
                location: location.trim(),
                size: Number(size),
                size_unit: size_unit ? size_unit.trim() : "acres",
                soil_type: soil_type ? soil_type.trim() : null
            }
        });

    } catch (error) {

        console.error("Add farm error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while adding farm.",
            error: error.message
        });
    }
});


// =========================================================
// GET ALL FARMER FARMS
// GET /api/farms
// =========================================================

router.get("/", authMiddleware, async (req, res) => {
    try {

        const [farms] = await db.execute(
            `SELECT
                id,
                user_id,
                farm_name,
                location,
                size,
                size_unit,
                soil_type,
                created_at
             FROM farms
             WHERE user_id = ?
             ORDER BY created_at DESC`,
            [req.user.id]
        );


        return res.json({
            success: true,
            count: farms.length,
            farms
        });

    } catch (error) {

        console.error("Get farms error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while retrieving farms.",
            error: error.message
        });
    }
});


// =========================================================
// GET ONE FARM
// GET /api/farms/:id
// =========================================================

router.get("/:id", authMiddleware, async (req, res) => {
    try {

        const [farms] = await db.execute(
            `SELECT
                id,
                user_id,
                farm_name,
                location,
                size,
                size_unit,
                soil_type,
                created_at
             FROM farms
             WHERE id = ?
             AND user_id = ?
             LIMIT 1`,
            [
                req.params.id,
                req.user.id
            ]
        );


        if (farms.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Farm not found."
            });
        }


        return res.json({
            success: true,
            farm: farms[0]
        });

    } catch (error) {

        console.error("Get farm error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while retrieving farm.",
            error: error.message
        });
    }
});


// =========================================================
// UPDATE FARM
// PUT /api/farms/:id
// =========================================================

router.put("/:id", authMiddleware, async (req, res) => {
    try {

        const {
            farm_name,
            location,
            size,
            size_unit,
            soil_type
        } = req.body;


        if (!farm_name || !location || size === undefined || size === null || size === "") {
            return res.status(400).json({
                success: false,
                message: "Farm name, location and size are required."
            });
        }


        if (Number(size) <= 0) {
            return res.status(400).json({
                success: false,
                message: "Farm size must be greater than zero."
            });
        }


        const [result] = await db.execute(
            `UPDATE farms
             SET
                farm_name = ?,
                location = ?,
                size = ?,
                size_unit = ?,
                soil_type = ?
             WHERE id = ?
             AND user_id = ?`,
            [
                farm_name.trim(),
                location.trim(),
                Number(size),
                size_unit ? size_unit.trim() : "acres",
                soil_type ? soil_type.trim() : null,
                req.params.id,
                req.user.id
            ]
        );


        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Farm not found."
            });
        }


        return res.json({
            success: true,
            message: "Farm updated successfully."
        });

    } catch (error) {

        console.error("Update farm error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while updating farm.",
            error: error.message
        });
    }
});


// =========================================================
// DELETE FARM
// DELETE /api/farms/:id
// =========================================================

router.delete("/:id", authMiddleware, async (req, res) => {
    try {

        const [result] = await db.execute(
            `DELETE FROM farms
             WHERE id = ?
             AND user_id = ?`,
            [
                req.params.id,
                req.user.id
            ]
        );


        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Farm not found."
            });
        }


        return res.json({
            success: true,
            message: "Farm deleted successfully."
        });

    } catch (error) {

        console.error("Delete farm error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while deleting farm.",
            error: error.message
        });
    }
});


// =========================================================
// EXPORT ROUTER
// =========================================================

module.exports = router;