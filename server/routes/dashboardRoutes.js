const express = require("express");
const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

/*
=========================================================
SMART AGRICULTURE DASHBOARD
GET /api/dashboard
=========================================================
*/

router.get("/", authMiddleware, async (req, res) => {

    try {

        console.log("========================================");
        console.log("DASHBOARD REQUEST");
        console.log("Authenticated user:", req.user);
        console.log("========================================");


        // =====================================================
        // USER ID
        // =====================================================

        const userId =
            req.user?.id ||
            req.user?.userId;


        if (!userId) {

            return res.status(401).json({
                success: false,
                message: "Invalid authentication token."
            });

        }


        // =====================================================
        // GET USER
        // =====================================================

        const [users] = await db.execute(
            `
            SELECT
                id,
                farmer_id,
                full_name,
                email,
                phone,
                location,
                role,
                created_at
            FROM users
            WHERE id = ?
            LIMIT 1
            `,
            [userId]
        );


        if (users.length === 0) {

            return res.status(404).json({
                success: false,
                message: "Farmer account not found."
            });

        }


        const user = users[0];


        // =====================================================
        // GET FARMS
        // =====================================================

        const [farms] = await db.execute(
            `
            SELECT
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
            ORDER BY created_at DESC
            `,
            [userId]
        );


        // =====================================================
        // GET CROPS
        // =====================================================

        let crops = [];

        try {

            const [cropRows] = await db.execute(
                `
                SELECT
                    c.*,
                    f.farm_name,
                    f.location AS farm_location
                FROM crops c
                INNER JOIN farms f
                    ON c.farm_id = f.id
                WHERE f.user_id = ?
                ORDER BY c.id DESC
                `,
                [userId]
            );

            crops = cropRows;

        } catch (cropError) {

            console.warn(
                "Crop query warning:",
                cropError.message
            );

            crops = [];

        }


        // =====================================================
        // WEATHER
        // =====================================================

        let weather = null;

        let weatherError = null;


        /*
        -------------------------------------------------------
        Determine weather location.

        Priority:
        1. Latest farm location
        2. Farmer registered location
        -------------------------------------------------------
        */

        const weatherLocation =
            farms.length > 0 && farms[0].location
                ? String(farms[0].location).trim()
                : user.location
                    ? String(user.location).trim()
                    : null;


        console.log(
            "Weather location:",
            weatherLocation
        );


        // =====================================================
        // CHECK API KEY
        // =====================================================

        const weatherApiKey =
            process.env.WEATHER_API_KEY;


        if (!weatherApiKey) {

            weatherError =
                "WEATHER_API_KEY is not configured in server/.env";

            console.warn(
                weatherError
            );

        }


        // =====================================================
        // FETCH WEATHER
        // =====================================================

        if (
            weatherLocation &&
            weatherApiKey
        ) {

            try {

                const weatherURL =
                    `https://api.openweathermap.org/data/2.5/weather` +
                    `?q=${encodeURIComponent(weatherLocation)}` +
                    `&appid=${encodeURIComponent(weatherApiKey)}` +
                    `&units=metric`;


                console.log(
                    "Weather request:",
                    weatherURL.replace(
                        weatherApiKey,
                        "HIDDEN_API_KEY"
                    )
                );


                const weatherResponse =
                    await fetch(weatherURL);


                let weatherData = {};

                try {

                    weatherData =
                        await weatherResponse.json();

                } catch (jsonError) {

                    weatherData = {};

                }


                console.log(
                    "OpenWeather status:",
                    weatherResponse.status
                );


                if (weatherResponse.ok) {

                    weather = {

                        temperature:
                            Math.round(
                                Number(
                                    weatherData.main?.temp ?? 0
                                )
                            ),

                        feelsLike:
                            Math.round(
                                Number(
                                    weatherData.main?.feels_like ?? 0
                                )
                            ),

                        humidity:
                            Number(
                                weatherData.main?.humidity ?? 0
                            ),

                        pressure:
                            Number(
                                weatherData.main?.pressure ?? 0
                            ),

                        windSpeed:
                            Number(
                                weatherData.wind?.speed ?? 0
                            ),

                        condition:
                            weatherData.weather?.[0]?.main ||
                            "Unknown",

                        description:
                            weatherData.weather?.[0]?.description ||
                            "Weather information",

                        icon:
                            weatherData.weather?.[0]?.icon ||
                            null,

                        location:
                            weatherData.name ||
                            weatherLocation,

                        country:
                            weatherData.sys?.country ||
                            "",

                        timestamp:
                            new Date().toISOString()

                    };


                    console.log(
                        "Weather loaded successfully:"
                    );

                    console.log(
                        weather
                    );

                } else {

                    weatherError =
                        weatherData?.message ||
                        `OpenWeather request failed with status ${weatherResponse.status}`;


                    console.warn(
                        "Weather API error:",
                        weatherError
                    );

                }

            } catch (error) {

                weatherError =
                    error.message ||
                    "Weather request failed.";


                console.warn(
                    "Weather request failed:",
                    weatherError
                );

            }

        } else if (!weatherLocation) {

            weatherError =
                "No farm or farmer location is available.";

            console.warn(
                weatherError
            );

        }


        // =====================================================
        // SUMMARY
        // =====================================================

        const totalFarms =
            farms.length;

        const totalCrops =
            crops.length;

        const activeFarms =
            farms.length;

        const alerts =
            0;


        // =====================================================
        // FARMER
        // =====================================================

        const farmer = {

            id:
                user.id,

            farmerId:
                user.farmer_id,

            name:
                user.full_name,

            full_name:
                user.full_name,

            email:
                user.email,

            phone:
                user.phone,

            location:
                user.location,

            role:
                user.role

        };


        // =====================================================
        // FORMAT CROPS
        // =====================================================

        const formattedCrops =
            crops.map(crop => {

                return {

                    ...crop,

                    name:
                        crop.name ||
                        crop.crop_name ||
                        "Unknown Crop",

                    variety:
                        crop.variety ||
                        "Variety not specified",

                    growthStage:
                        crop.growthStage ||
                        crop.growth_stage ||
                        "Not specified",

                    farm_name:
                        crop.farm_name ||
                        "Unknown farm"

                };

            });


        // =====================================================
        // RESPONSE
        // =====================================================

        const dashboardData = {

            success: true,

            farmer,

            summary: {

                totalFarms,

                totalCrops,

                activeFarms,

                alerts

            },

            farms,

            crops:
                formattedCrops,

            weather,

            weatherError,

            alerts: []

        };


        console.log(
            "========================================"
        );

        console.log(
            "DASHBOARD DATA READY"
        );

        console.log(
            "Farms:",
            farms.length
        );

        console.log(
            "Crops:",
            formattedCrops.length
        );

        console.log(
            "Weather:",
            weather
                ? "AVAILABLE"
                : "UNAVAILABLE"
        );

        if (weatherError) {

            console.log(
                "Weather error:",
                weatherError
            );

        }

        console.log(
            "========================================"
        );


        return res.json(
            dashboardData
        );


    } catch (error) {

        console.error(
            "========================================"
        );

        console.error(
            "DASHBOARD ERROR"
        );

        console.error(
            error
        );

        console.error(
            "========================================"
        );


        return res.status(500).json({

            success: false,

            message:
                "Failed to load dashboard data.",

            error:
                error.message

        });

    }

});


module.exports = router;