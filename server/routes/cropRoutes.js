const express = require("express");
const router = express.Router();

const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");

const {
    analyzeCropWeather
} = require("../services/cropIntelligence");

// ======================================================
// HELPER: GET A CROP OWNED BY THE LOGGED-IN FARMER
// ======================================================

async function getOwnedCrop(cropId, userId) {
    const [rows] = await db.query(
        `SELECT
            crops.*,
            farms.farm_name,
            farms.location
         FROM crops
         INNER JOIN farms
            ON crops.farm_id = farms.id
         WHERE crops.id = ?
           AND farms.user_id = ?`,
        [cropId, userId]
    );

    return rows.length ? rows[0] : null;
}

// ======================================================
// ADD NEW CROP
// POST /api/crops
// ======================================================

router.post("/", authMiddleware, async (req, res) => {
    try {
        const {
            farm_id,
            crop_name,
            variety,
            planting_date,
            expected_harvest_date,
            growth_stage
        } = req.body;

        const farmId = Number(farm_id);

        if (
            !Number.isInteger(farmId) ||
            farmId <= 0 ||
            !crop_name ||
            !String(crop_name).trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "A valid farm and crop name are required."
            });
        }

        // Ensure that the selected farm belongs to this farmer.
        const [farms] = await db.query(
            `SELECT id
             FROM farms
             WHERE id = ?
               AND user_id = ?`,
            [farmId, req.user.id]
        );

        if (farms.length === 0) {
            return res.status(403).json({
                success: false,
                message: "You do not have access to the selected farm."
            });
        }

        const [result] = await db.query(
            `INSERT INTO crops (
                farm_id,
                crop_name,
                variety,
                planting_date,
                expected_harvest_date,
                growth_stage
            )
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                farmId,
                String(crop_name).trim(),
                variety || null,
                planting_date || null,
                expected_harvest_date || null,
                growth_stage || null
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Crop added successfully.",
            cropId: result.insertId
        });

    } catch (error) {
        console.error("Add crop error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while adding crop."
        });
    }
});

// ======================================================
// GET ALL CROPS FOR THE LOGGED-IN FARMER
// GET /api/crops
// ======================================================

router.get("/", authMiddleware, async (req, res) => {
    try {
        const [crops] = await db.query(
            `SELECT
                crops.*,
                farms.farm_name,
                farms.location
             FROM crops
             INNER JOIN farms
                ON crops.farm_id = farms.id
             WHERE farms.user_id = ?
             ORDER BY crops.id DESC`,
            [req.user.id]
        );

        return res.json({
            success: true,
            count: crops.length,
            crops
        });

    } catch (error) {
        console.error("Get crops error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while fetching crops."
        });
    }
});

// ======================================================
// GET CROPS FOR A SPECIFIC FARM
// GET /api/crops/farm/:farmId
// ======================================================

router.get(
    "/farm/:farmId",
    authMiddleware,
    async (req, res) => {
        try {
            const farmId = Number(req.params.farmId);

            if (!Number.isInteger(farmId) || farmId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid farm ID."
                });
            }

            // Verify farm ownership.
            const [farms] = await db.query(
                `SELECT id
                 FROM farms
                 WHERE id = ?
                   AND user_id = ?`,
                [farmId, req.user.id]
            );

            if (farms.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Farm not found."
                });
            }

            const [crops] = await db.query(
                `SELECT
                    crops.*,
                    farms.farm_name,
                    farms.location
                 FROM crops
                 INNER JOIN farms
                    ON crops.farm_id = farms.id
                 WHERE crops.farm_id = ?
                   AND farms.user_id = ?
                 ORDER BY crops.id DESC`,
                [farmId, req.user.id]
            );

            return res.json({
                success: true,
                count: crops.length,
                crops
            });

        } catch (error) {
            console.error("Get farm crops error:", error);

            return res.status(500).json({
                success: false,
                message: "Server error while fetching farm crops."
            });
        }
    }
);

// ======================================================
// GET ONE CROP
// GET /api/crops/:id
// ======================================================

router.get("/:id", authMiddleware, async (req, res) => {
    try {
        const cropId = Number(req.params.id);

        if (!Number.isInteger(cropId) || cropId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop ID."
            });
        }

        const crop = await getOwnedCrop(
            cropId,
            req.user.id
        );

        if (!crop) {
            return res.status(404).json({
                success: false,
                message: "Crop not found."
            });
        }

        return res.json({
            success: true,
            crop
        });

    } catch (error) {
        console.error("Get crop error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while fetching crop."
        });
    }
});

// ======================================================
// UPDATE CROP
// PUT /api/crops/:id
// ======================================================

router.put("/:id", authMiddleware, async (req, res) => {
    try {
        const {
            farm_id,
            crop_name,
            variety,
            planting_date,
            expected_harvest_date,
            growth_stage
        } = req.body;

        const cropId = Number(req.params.id);
        const farmId = Number(farm_id);

        if (!Number.isInteger(cropId) || cropId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop ID."
            });
        }

        if (
            !Number.isInteger(farmId) ||
            farmId <= 0 ||
            !crop_name ||
            !String(crop_name).trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "A valid farm and crop name are required."
            });
        }

        // Verify that the crop belongs to this farmer.
        const existingCrop = await getOwnedCrop(
            cropId,
            req.user.id
        );

        if (!existingCrop) {
            return res.status(404).json({
                success: false,
                message: "Crop not found."
            });
        }

        // Verify that the new farm also belongs to this farmer.
        const [farms] = await db.query(
            `SELECT id
             FROM farms
             WHERE id = ?
               AND user_id = ?`,
            [farmId, req.user.id]
        );

        if (farms.length === 0) {
            return res.status(403).json({
                success: false,
                message: "You do not have access to the selected farm."
            });
        }

        // Update all editable crop fields, including farm_id.
        await db.query(
            `UPDATE crops
             SET
                farm_id = ?,
                crop_name = ?,
                variety = ?,
                planting_date = ?,
                expected_harvest_date = ?,
                growth_stage = ?
             WHERE id = ?`,
            [
                farmId,
                String(crop_name).trim(),
                variety || null,
                planting_date || null,
                expected_harvest_date || null,
                growth_stage || null,
                cropId
            ]
        );

        return res.json({
            success: true,
            message: "Crop updated successfully."
        });

    } catch (error) {
        console.error("Update crop error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while updating crop."
        });
    }
});

// ======================================================
// DELETE CROP
// DELETE /api/crops/:id
// ======================================================

router.delete("/:id", authMiddleware, async (req, res) => {
    try {
        const cropId = Number(req.params.id);

        if (!Number.isInteger(cropId) || cropId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop ID."
            });
        }

        // Only allow the owner of the crop to delete it.
        const crop = await getOwnedCrop(
            cropId,
            req.user.id
        );

        if (!crop) {
            return res.status(404).json({
                success: false,
                message: "Crop not found."
            });
        }

        await db.query(
            `DELETE FROM crops
             WHERE id = ?`,
            [cropId]
        );

        return res.json({
            success: true,
            message: "Crop deleted successfully."
        });

    } catch (error) {
        console.error("Delete crop error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while deleting crop."
        });
    }
});

// ======================================================
// WEATHER-BASED CROP INTELLIGENCE
// GET /api/crops/:id/recommendation
// ======================================================

router.get(
    "/:id/recommendation",
    authMiddleware,
    async (req, res) => {
        try {
            const cropId = Number(req.params.id);

            if (!Number.isInteger(cropId) || cropId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid crop ID."
                });
            }

            // Retrieve the crop and verify ownership.
            const crop = await getOwnedCrop(
                cropId,
                req.user.id
            );

            if (!crop) {
                return res.status(404).json({
                    success: false,
                    message: "Crop not found."
                });
            }

            if (!crop.location) {
                return res.status(400).json({
                    success: false,
                    message: "Farm location is required for weather analysis."
                });
            }

            const apiKey = process.env.WEATHER_API_KEY;

            if (!apiKey) {
                return res.status(500).json({
                    success: false,
                    message: "Weather API key is not configured."
                });
            }

            // Retrieve current weather for the farm location.
            const weatherUrl =
                "https://api.openweathermap.org/data/2.5/weather" +
                `?q=${encodeURIComponent(crop.location)}` +
                `&appid=${apiKey}` +
                "&units=metric";

            const weatherResponse = await fetch(weatherUrl);

            let weatherData;

            try {
                weatherData = await weatherResponse.json();
            } catch {
                weatherData = {};
            }

            if (!weatherResponse.ok) {
                console.error(
                    "OpenWeather error:",
                    weatherData
                );

                return res.status(502).json({
                    success: false,
                    message: "Unable to retrieve weather information.",
                    weatherError:
                        weatherData.message ||
                        "The weather service returned an error."
                });
            }

            const temperature = weatherData.main?.temp;
            const humidity = weatherData.main?.humidity;
            const clouds = weatherData.clouds?.all ?? 0;
            const windSpeed = weatherData.wind?.speed ?? 0;

            const condition =
                weatherData.weather?.[0]?.description ||
                "Unknown";

            // Run the existing weather-based intelligence engine.
            const intelligence = analyzeCropWeather({
                cropName: crop.crop_name,
                growthStage: crop.growth_stage,
                temperature,
                humidity,
                clouds,
                windSpeed,
                condition
            });

            return res.json({
                success: true,

                crop: {
                    id: crop.id,
                    name: crop.crop_name,
                    variety: crop.variety,
                    growthStage: crop.growth_stage,
                    farm: crop.farm_name,
                    location: crop.location
                },

                weather: {
                    location: weatherData.name,
                    country: weatherData.sys?.country,
                    temperature,
                    feelsLike: weatherData.main?.feels_like,
                    humidity,
                    pressure: weatherData.main?.pressure,
                    clouds,
                    windSpeed,
                    windDirection: weatherData.wind?.deg,
                    condition
                },

                intelligence
            });

        } catch (error) {
            console.error(
                "Crop recommendation error:",
                error
            );

            return res.status(500).json({
                success: false,
                message:
                    "Server error while generating crop recommendation."
            });
        }
    }
);

// ======================================================
// EXPORT ROUTER
// ======================================================

module.exports = router;