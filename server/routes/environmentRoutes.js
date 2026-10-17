"use strict";

const express = require("express");

const router = express.Router();

// =========================================================
// CONFIGURATION
// =========================================================

const WEATHER_API =
    "https://api.open-meteo.com/v1/forecast";

const FORECAST_DAYS = 16;

// =========================================================
// CROP REQUIREMENTS
// =========================================================

// These are preliminary screening ranges.
// They are not validated agronomic planting thresholds.
// Requirements vary by variety, growth stage and region.

const CROPS = [

    {
        name: "Maize",
        temperature: [18, 32],
        rainfall: [4, 12],
        ph: [5.5, 7.5],
        soil: ["loam", "sandy loam", "clay loam"],
        description: "Requires adequate moisture and warm growing conditions."
    },

    {
        name: "Sorghum",
        temperature: [20, 35],
        rainfall: [1, 8],
        ph: [5.5, 8.5],
        soil: ["sandy loam", "loam", "clay loam"],
        description: "Relatively tolerant of heat and dry conditions."
    },

    {
        name: "Millet",
        temperature: [22, 35],
        rainfall: [1, 7],
        ph: [5.5, 8],
        soil: ["sandy loam", "loam", "sandy"],
        description: "Often suitable for relatively dry environments."
    },

    {
        name: "Beans",
        temperature: [16, 28],
        rainfall: [3, 10],
        ph: [5.5, 7],
        soil: ["loam", "sandy loam"],
        description: "Prefers moderate temperatures and well-drained soils."
    },

    {
        name: "Green Grams",
        temperature: [20, 35],
        rainfall: [1, 8],
        ph: [6, 7.5],
        soil: ["sandy loam", "loam"],
        description: "A relatively drought-tolerant legume."
    },

    {
        name: "Tomatoes",
        temperature: [18, 30],
        rainfall: [3, 10],
        ph: [6, 7],
        soil: ["loam", "sandy loam"],
        description: "Needs reliable water supply and good drainage."
    },

    {
        name: "Potatoes",
        temperature: [12, 24],
        rainfall: [3, 10],
        ph: [5, 6.5],
        soil: ["loam", "sandy loam"],
        description: "Generally prefers cooler growing conditions."
    },

    {
        name: "Rice",
        temperature: [20, 35],
        rainfall: [8, 20],
        ph: [5, 7.5],
        soil: ["clay", "clay loam"],
        description: "Often requires substantial and reliable water."
    },

    {
        name: "Wheat",
        temperature: [12, 25],
        rainfall: [2, 8],
        ph: [6, 7.5],
        soil: ["loam", "clay loam"],
        description: "Generally performs best under moderate temperatures."
    },

    {
        name: "Sunflower",
        temperature: [18, 32],
        rainfall: [2, 9],
        ph: [6, 7.5],
        soil: ["loam", "sandy loam"],
        description: "Can tolerate some dry conditions after establishment."
    }

];

// =========================================================
// HELPERS
// =========================================================

function average(values) {

    const valid = values.filter(
        value => Number.isFinite(value)
    );

    if (!valid.length) {
        return null;
    }

    return valid.reduce(
        (sum, value) => sum + value,
        0
    ) / valid.length;

}

function sum(values) {

    return values.reduce(
        (total, value) =>
            total + (Number.isFinite(value) ? value : 0),
        0
    );

}

function round(value, digits = 1) {

    if (!Number.isFinite(value)) {
        return null;
    }

    return Number(value.toFixed(digits));

}

function isWithin(value, range) {

    return value >= range[0] &&
           value <= range[1];

}

function scoreRange(value, range) {

    if (!Number.isFinite(value)) {
        return null;
    }

    if (isWithin(value, range)) {
        return 100;
    }

    const distance = value < range[0]
        ? range[0] - value
        : value - range[1];

    return Math.max(
        0,
        100 - distance * 12
    );

}

function getSuitability(score) {

    if (score >= 85) {
        return "Highly Suitable";
    }

    if (score >= 70) {
        return "Suitable";
    }

    if (score >= 50) {
        return "Moderately Suitable";
    }

    return "Low Suitability";

}

// =========================================================
// WEATHER API
// =========================================================

async function getWeather(latitude, longitude) {

    const params = new URLSearchParams({

        latitude: String(latitude),

        longitude: String(longitude),

        current: [
            "temperature_2m",
            "relative_humidity_2m",
            "wind_speed_10m"
        ].join(","),

        daily: [
            "temperature_2m_max",
            "temperature_2m_min",
            "precipitation_sum",
            "precipitation_probability_max"
        ].join(","),

        forecast_days: String(FORECAST_DAYS),

        timezone: "auto"

    });

    const url = `${WEATHER_API}?${params.toString()}`;

    const response = await fetch(url, {
        signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {

        throw new Error(
            `Weather service returned HTTP ${response.status}`
        );

    }

    const data = await response.json();

    if (
        data.error ||
        !data.current ||
        !data.daily ||
        !Array.isArray(data.daily.time)
    ) {

        throw new Error(
            data.reason || "Invalid weather data"
        );

    }

    return data;

}

// =========================================================
// ENVIRONMENT ANALYSIS
// =========================================================

function analyzeEnvironment(weather) {

    const daily = weather.daily;

    const days = daily.time.map((date, index) => ({

        date,

        maximumTemperature:
            daily.temperature_2m_max[index],

        minimumTemperature:
            daily.temperature_2m_min[index],

        rainfall:
            daily.precipitation_sum[index],

        rainfallProbability:
            daily.precipitation_probability_max[index]

    }));

    const next7Days = days.slice(0, 7);

    const next16Days = days.slice(0, 16);

    const avgMaximum = average(
        next7Days.map(day => day.maximumTemperature)
    );

    const avgMinimum = average(
        next7Days.map(day => day.minimumTemperature)
    );

    const avgTemperature =
        Number.isFinite(avgMaximum) &&
        Number.isFinite(avgMinimum)
            ? (avgMaximum + avgMinimum) / 2
            : null;

    const rainfall7Days = sum(
        next7Days.map(day => day.rainfall)
    );

    const rainfall16Days = sum(
        next16Days.map(day => day.rainfall)
    );

    const dailyRainfallAverage =
        rainfall7Days / Math.max(next7Days.length, 1);

    const dryDays = next7Days.filter(
        day => Number(day.rainfall) < 1
    ).length;

    const hotDays = next7Days.filter(
        day => Number(day.maximumTemperature) >= 35
    ).length;

    const heavyRainDays = next7Days.filter(
        day => Number(day.rainfall) >= 20
    ).length;

    const risks = [];

    if (dryDays >= 5) {

        risks.push({
            type: "Dry Conditions",
            level: "Moderate",
            message:
                "Several days with little rainfall are forecast. Check soil moisture and irrigation availability."
        });

    }

    if (hotDays >= 3) {

        risks.push({
            type: "Heat Stress",
            level: "High",
            message:
                "Multiple days of high temperatures are forecast."
        });

    }

    if (heavyRainDays >= 2) {

        risks.push({
            type: "Heavy Rainfall",
            level: "Moderate",
            message:
                "Heavy rainfall may increase drainage and waterlogging risks."
        });

    }

    if (!risks.length) {

        risks.push({
            type: "Weather Conditions",
            level: "Low",
            message:
                "No major weather threshold was triggered in this short-term screening."
        });

    }

    return {

        current: {

            temperature:
                weather.current.temperature_2m,

            humidity:
                weather.current.relative_humidity_2m,

            windSpeed:
                weather.current.wind_speed_10m

        },

        forecast: {

            averageTemperature:
                round(avgTemperature),

            rainfall7Days:
                round(rainfall7Days),

            rainfall16Days:
                round(rainfall16Days),

            averageDailyRainfall:
                round(dailyRainfallAverage),

            dryDays,

            hotDays,

            heavyRainDays,

            days

        },

        risks

    };

}

// =========================================================
// CROP RECOMMENDATION ENGINE
// =========================================================

function recommendCrops(environment, soil) {

    const temperature =
        environment.forecast.averageTemperature;

    const rainfall =
        environment.forecast.averageDailyRainfall;

    const soilPH = soil.ph;

    const soilType = soil.type;

    return CROPS.map(crop => {

        const factors = [];

        const reasons = [];

        const temperatureScore = scoreRange(
            temperature,
            crop.temperature
        );

        if (temperatureScore !== null) {

            factors.push({
                score: temperatureScore,
                weight: 0.5
            });

            reasons.push(
                temperatureScore >= 80
                    ? "Forecast temperature is within or near the crop's preliminary screening range."
                    : "Forecast temperature may be unfavorable."
            );

        }

        const rainfallScore = scoreRange(
            rainfall,
            crop.rainfall
        );

        if (rainfallScore !== null) {

            factors.push({
                score: rainfallScore,
                weight: 0.3
            });

            reasons.push(
                rainfallScore >= 80
                    ? "Short-term rainfall is within or near the screening range."
                    : "Short-term rainfall may be insufficient or excessive."
            );

        }

        if (soilPH !== null) {

            const phScore = scoreRange(
                soilPH,
                crop.ph
            );

            factors.push({
                score: phScore,
                weight: 0.15
            });

            reasons.push(
                phScore >= 80
                    ? "Provided soil pH is within or near the screening range."
                    : "Provided soil pH may be unsuitable."
            );

        }

        if (soilType) {

            const soilScore =
                crop.soil.includes(soilType)
                    ? 100
                    : 35;

            factors.push({
                score: soilScore,
                weight: 0.05
            });

            reasons.push(
                soilScore === 100
                    ? "Provided soil type matches a preferred soil category."
                    : "Provided soil type is not among the preferred categories."
            );

        }

        const totalWeight = factors.reduce(
            (total, factor) =>
                total + factor.weight,
            0
        );

        const weightedScore = factors.reduce(
            (total, factor) =>
                total + factor.score * factor.weight,
            0
        );

        const score = totalWeight
            ? Math.round(weightedScore / totalWeight)
            : 0;

        return {

            crop: crop.name,

            score,

            suitability: getSuitability(score),

            description: crop.description,

            reasons,

            requirements: {

                temperature: crop.temperature,

                rainfall: crop.rainfall,

                soilPH: crop.ph,

                soilTypes: crop.soil

            }

        };

    }).sort(
        (a, b) => b.score - a.score
    );

}

// =========================================================
// STATUS ENDPOINT
// =========================================================

router.get("/status", (req, res) => {

    return res.json({

        success: true,

        module: "SmartAgri Environmental Intelligence",

        status: "running",

        features: [
            "GPS-based environmental analysis",
            "Weather forecast retrieval",
            "Preliminary crop suitability scoring",
            "Short-term environmental risk screening"
        ],

        forecastDays: FORECAST_DAYS

    });

});

// =========================================================
// ENVIRONMENT SCAN + RECOMMENDATION
// =========================================================

router.post("/analyze", async (req, res) => {

    try {

        const {
            latitude,
            longitude,
            soilPH,
            soilType
        } = req.body || {};

        const lat = Number(latitude);

        const lon = Number(longitude);

        if (
            latitude === undefined ||
            longitude === undefined ||
            latitude === null ||
            longitude === null ||
            String(latitude).trim() === "" ||
            String(longitude).trim() === "" ||
            !Number.isFinite(lat) ||
            !Number.isFinite(lon) ||
            lat < -90 ||
            lat > 90 ||
            lon < -180 ||
            lon > 180
        ) {

            return res.status(400).json({

                success: false,

                message:
                    "Valid GPS latitude and longitude are required."

            });

        }

        let ph = null;

        if (
            soilPH !== undefined &&
            soilPH !== null &&
            String(soilPH).trim() !== ""
        ) {

            ph = Number(soilPH);

            if (
                !Number.isFinite(ph) ||
                ph < 0 ||
                ph > 14
            ) {

                return res.status(400).json({

                    success: false,

                    message:
                        "Soil pH must be between 0 and 14."

                });

            }

        }

        const allowedSoils = [
            "sandy",
            "sandy loam",
            "loam",
            "clay loam",
            "clay"
        ];

        const normalizedSoilType =
            typeof soilType === "string"
                ? soilType.trim().toLowerCase()
                : "";

        if (
            normalizedSoilType &&
            !allowedSoils.includes(normalizedSoilType)
        ) {

            return res.status(400).json({

                success: false,

                message:
                    "Unsupported soil type. Use sandy, sandy loam, loam, clay loam, or clay."

            });

        }

        // =================================================
        // FETCH REAL WEATHER DATA
        // =================================================

        const weather = await getWeather(
            lat,
            lon
        );

        // =================================================
        // ANALYZE ENVIRONMENT
        // =================================================

        const environment =
            analyzeEnvironment(weather);

        // =================================================
        // ANALYZE SOIL INPUT
        // =================================================

        const soil = {

            ph,

            type: normalizedSoilType || null,

            source: "farmer-provided"

        };

        // =================================================
        // GENERATE RECOMMENDATIONS
        // =================================================

        const recommendations =
            recommendCrops(environment, soil);

        // =================================================
        // RETURN RESULTS
        // =================================================

        return res.json({

            success: true,

            message:
                "Environmental scan completed successfully.",

            location: {

                latitude: lat,

                longitude: lon,

                timezone: weather.timezone

            },

            environment,

            soil,

            recommendations,

            topRecommendations:
                recommendations.slice(0, 5),

            analysis: {

                method:
                    "Preliminary rule-based crop screening",

                weatherSource:
                    "Open-Meteo",

                forecastDays:
                    environment.forecast.days.length,

                generatedAt:
                    new Date().toISOString(),

                limitations: [
                    "Scores are preliminary screening indicators, not calibrated probabilities of crop success.",
                    "The forecast covers up to 16 days and does not predict the entire growing season.",
                    "Rainfall thresholds are simplified screening values, not complete crop water requirements.",
                    "Soil conditions are not measured automatically.",
                    "Planting decisions require local seasonal forecasts, soil assessment, water availability, and agronomic guidance."
                ]

            }

        });

    } catch (error) {

        console.error(
            "Environmental analysis error:",
            error
        );

        return res.status(502).json({

            success: false,

            message:
                "Environmental analysis could not be completed. Please try again later."

        });

    }

});

module.exports = router;