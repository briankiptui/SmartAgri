"use strict";

const express = require("express");

const router = express.Router();

// =========================================================
// SMARTAGRI ENVIRONMENTAL INTELLIGENCE
// =========================================================
//
// Features:
//
// 1. Current weather
// 2. 16-day weather forecast
// 3. Historical climate analysis
// 4. 9-month agricultural outlook
// 5. 12-month agricultural outlook
// 6. Improved preliminary crop suitability scoring
// 7. Planting calendar
// 8. Environmental risk screening
//
// IMPORTANT:
//
// Long-range outlooks are based on historical climate
// patterns, NOT deterministic weather predictions.
//
// =========================================================


// =========================================================
// CONFIGURATION
// =========================================================

const WEATHER_API =
    "https://api.open-meteo.com/v1/forecast";

const HISTORICAL_API =
    "https://archive-api.open-meteo.com/v1/archive";

const FORECAST_DAYS = 16;

const HISTORICAL_YEARS = 15;

const REQUEST_TIMEOUT = 30000;

const ALLOWED_SOILS = [
    "sandy",
    "sandy loam",
    "loam",
    "clay loam",
    "clay"
];


// =========================================================
// CROP REQUIREMENTS
// =========================================================
//
// Temperature: approximate growing temperature range (°C)
//
// Rainfall: approximate growing-season rainfall (mm)
//
// Duration: approximate growing duration (days)
//
// These values are preliminary planning assumptions.
// They are not validated variety-specific recommendations.
//
// =========================================================

const CROPS = [

    {
        name: "Maize",
        temperature: [18, 32],
        seasonalRainfall: [450, 900],
        duration: 120,
        ph: [5.5, 7.5],
        soil: ["loam", "sandy loam", "clay loam"],
        description:
            "Requires warm temperatures and reliable moisture during establishment and flowering."
    },

    {
        name: "Sorghum",
        temperature: [20, 35],
        seasonalRainfall: [300, 650],
        duration: 110,
        ph: [5.5, 8.5],
        soil: ["sandy loam", "loam", "clay loam"],
        description:
            "Relatively tolerant of heat and limited rainfall."
    },

    {
        name: "Millet",
        temperature: [22, 35],
        seasonalRainfall: [250, 600],
        duration: 95,
        ph: [5.5, 8],
        soil: ["sandy loam", "loam", "sandy"],
        description:
            "Often suitable for relatively dry and warm environments."
    },

    {
        name: "Beans",
        temperature: [16, 28],
        seasonalRainfall: [300, 550],
        duration: 90,
        ph: [5.5, 7],
        soil: ["loam", "sandy loam"],
        description:
            "Prefers moderate temperatures, sufficient moisture and good drainage."
    },

    {
        name: "Green Grams",
        temperature: [20, 35],
        seasonalRainfall: [200, 450],
        duration: 75,
        ph: [6, 7.5],
        soil: ["sandy loam", "loam"],
        description:
            "A relatively drought-tolerant legume suited to shorter growing seasons."
    },

    {
        name: "Tomatoes",
        temperature: [18, 30],
        seasonalRainfall: [350, 650],
        duration: 110,
        ph: [6, 7],
        soil: ["loam", "sandy loam"],
        description:
            "Requires reliable water availability and well-drained soil."
    },

    {
        name: "Potatoes",
        temperature: [12, 24],
        seasonalRainfall: [350, 650],
        duration: 110,
        ph: [5, 6.5],
        soil: ["loam", "sandy loam"],
        description:
            "Generally prefers cooler conditions and consistent moisture."
    },

    {
        name: "Rice",
        temperature: [20, 35],
        seasonalRainfall: [800, 1500],
        duration: 130,
        ph: [5, 7.5],
        soil: ["clay", "clay loam"],
        description:
            "Requires substantial and dependable water availability."
    },

    {
        name: "Wheat",
        temperature: [12, 25],
        seasonalRainfall: [300, 650],
        duration: 120,
        ph: [6, 7.5],
        soil: ["loam", "clay loam"],
        description:
            "Generally performs best in moderate or relatively cool growing conditions."
    },

    {
        name: "Sunflower",
        temperature: [18, 32],
        seasonalRainfall: [300, 650],
        duration: 110,
        ph: [6, 7.5],
        soil: ["loam", "sandy loam"],
        description:
            "Can tolerate some dry conditions after establishment."
    }

];


// =========================================================
// GENERAL HELPERS
// =========================================================

function validNumber(value) {

    return (
        typeof value === "number" &&
        Number.isFinite(value)
    );

}


function average(values) {

    const valid = values.filter(validNumber);

    if (!valid.length) {
        return null;
    }

    return valid.reduce(
        (total, value) => total + value,
        0
    ) / valid.length;

}


function sum(values) {

    const valid = values.filter(validNumber);

    if (!valid.length) {
        return null;
    }

    return valid.reduce(
        (total, value) => total + value,
        0
    );

}


function round(value, digits = 1) {

    if (!validNumber(value)) {
        return null;
    }

    return Number(value.toFixed(digits));

}


function clamp(value, minimum = 0, maximum = 100) {

    return Math.max(
        minimum,
        Math.min(maximum, value)
    );

}


function isWithin(value, range) {

    return (
        value >= range[0] &&
        value <= range[1]
    );

}


function formatDate(date) {

    return date.toISOString().slice(0, 10);

}


function addMonths(date, months) {

    return new Date(
        Date.UTC(
            date.getUTCFullYear(),
            date.getUTCMonth() + months,
            1
        )
    );

}


function getMonthName(monthIndex) {

    return new Date(
        Date.UTC(2024, monthIndex, 1)
    ).toLocaleString("en-US", {
        month: "long",
        timeZone: "UTC"
    });

}


// =========================================================
// IMPROVED RANGE SCORING
// =========================================================
//
// A score of 100 represents a close match to a
// preliminary range, not guaranteed crop success.
//
// =========================================================

function scoreRange(value, range, tolerance = 5) {

    if (!validNumber(value)) {
        return null;
    }

    const [minimum, maximum] = range;

    const midpoint = (minimum + maximum) / 2;

    const halfWidth = (maximum - minimum) / 2;

    if (isWithin(value, range)) {

        const distanceFromCenter =
            Math.abs(value - midpoint);

        const normalizedDistance =
            halfWidth > 0
                ? distanceFromCenter / halfWidth
                : 0;

        return Math.round(
            100 - normalizedDistance * 15
        );

    }

    const distance =
        value < minimum
            ? minimum - value
            : value - maximum;

    return Math.round(
        clamp(
            85 - (distance / tolerance) * 65
        )
    );

}


// =========================================================
// SUITABILITY LABELS
// =========================================================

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
// API FETCH HELPER
// =========================================================

async function fetchJSON(url) {

    const response = await fetch(url, {
        signal: AbortSignal.timeout(
            REQUEST_TIMEOUT
        )
    });

    if (!response.ok) {

        throw new Error(
            `Weather service returned HTTP ${response.status}`
        );

    }

    const data = await response.json();

    if (data.error) {

        throw new Error(
            data.reason || "Weather service error"
        );

    }

    return data;

}


// =========================================================
// SHORT-TERM WEATHER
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

    const url =
        `${WEATHER_API}?${params.toString()}`;

    const data = await fetchJSON(url);

    if (
        !data.current ||
        !data.daily ||
        !Array.isArray(data.daily.time)
    ) {

        throw new Error(
            "Invalid short-term weather response"
        );

    }

    return data;

}


// =========================================================
// HISTORICAL WEATHER
// =========================================================
//
// Uses complete historical calendar years.
//
// Historical observations are used to estimate
// typical monthly climate conditions.
//
// =========================================================

async function getHistoricalWeather(latitude, longitude) {

    const currentYear =
        new Date().getUTCFullYear();

    const lastYear = currentYear - 1;

    const firstYear =
        lastYear - HISTORICAL_YEARS + 1;

    const params = new URLSearchParams({

        latitude: String(latitude),

        longitude: String(longitude),

        start_date: `${firstYear}-01-01`,

        end_date: `${lastYear}-12-31`,

        daily: [
            "temperature_2m_max",
            "temperature_2m_min",
            "precipitation_sum"
        ].join(","),

        timezone: "auto"

    });

    const url =
        `${HISTORICAL_API}?${params.toString()}`;

    const data = await fetchJSON(url);

    if (
        !data.daily ||
        !Array.isArray(data.daily.time)
    ) {

        throw new Error(
            "Invalid historical weather response"
        );

    }

    return {
        data,
        firstYear,
        lastYear
    };

}


// =========================================================
// SHORT-TERM ENVIRONMENT ANALYSIS
// =========================================================

function analyzeEnvironment(weather) {

    const daily = weather.daily;

    const days = daily.time.map((date, index) => ({

        date,

        maximumTemperature:
            daily.temperature_2m_max?.[index] ?? null,

        minimumTemperature:
            daily.temperature_2m_min?.[index] ?? null,

        rainfall:
            daily.precipitation_sum?.[index] ?? null,

        rainfallProbability:
            daily.precipitation_probability_max?.[index] ?? null

    }));

    const next7Days = days.slice(0, 7);

    const avgMaximum = average(
        next7Days.map(day => day.maximumTemperature)
    );

    const avgMinimum = average(
        next7Days.map(day => day.minimumTemperature)
    );

    const avgTemperature =
        validNumber(avgMaximum) &&
        validNumber(avgMinimum)
            ? (avgMaximum + avgMinimum) / 2
            : null;

    const rainfall7Days = sum(
        next7Days.map(day => day.rainfall)
    );

    const rainfall16Days = sum(
        days.map(day => day.rainfall)
    );

    const validRainDays = next7Days.filter(
        day => validNumber(day.rainfall)
    );

    const dailyRainfallAverage =
        validRainDays.length
            ? sum(validRainDays.map(day => day.rainfall)) /
              validRainDays.length
            : null;

    const dryDays = next7Days.filter(
        day =>
            validNumber(day.rainfall) &&
            day.rainfall < 1
    ).length;

    const hotDays = next7Days.filter(
        day =>
            validNumber(day.maximumTemperature) &&
            day.maximumTemperature >= 35
    ).length;

    const heavyRainDays = next7Days.filter(
        day =>
            validNumber(day.rainfall) &&
            day.rainfall >= 20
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
                "Multiple days of high temperatures are forecast. Monitor crop water requirements."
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
                "No major weather threshold was triggered in the available short-term forecast."
        });

    }

    return {

        current: {

            temperature:
                weather.current.temperature_2m ?? null,

            humidity:
                weather.current.relative_humidity_2m ?? null,

            windSpeed:
                weather.current.wind_speed_10m ?? null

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
// HISTORICAL MONTHLY CLIMATE
// =========================================================
//
// For each calendar month:
//
// - Mean daily temperature
// - Typical monthly rainfall
// - Mean daily maximum temperature
// - Mean daily minimum temperature
// - Historical rainfall variability
//
// Missing data are not treated as zero rainfall.
//
// =========================================================

function analyzeHistoricalClimate(historical) {

    const daily = historical.data.daily;

    const records = new Map();

    daily.time.forEach((date, index) => {

        const year = Number(date.slice(0, 4));

        const month = Number(date.slice(5, 7));

        const key = `${year}-${month}`;

        if (!records.has(key)) {

            records.set(key, {
                year,
                month,
                maximums: [],
                minimums: [],
                rainfall: [],
                observedDays: 0,
                rainfallDays: 0
            });

        }

        const record = records.get(key);

        const maximum =
            daily.temperature_2m_max?.[index];

        const minimum =
            daily.temperature_2m_min?.[index];

        const rainfall =
            daily.precipitation_sum?.[index];

        record.observedDays++;

        if (validNumber(maximum)) {
            record.maximums.push(maximum);
        }

        if (validNumber(minimum)) {
            record.minimums.push(minimum);
        }

        if (validNumber(rainfall)) {
            record.rainfall.push(rainfall);
            record.rainfallDays++;
        }

    });

    const monthlyRecords = Array.from(
        records.values()
    ).map(record => {

        const maximum = average(record.maximums);

        const minimum = average(record.minimums);

        const temperature =
            validNumber(maximum) &&
            validNumber(minimum)
                ? (maximum + minimum) / 2
                : null;

        // Avoid treating an incomplete month as a
        // complete monthly rainfall observation.

        const rainfallCoverage =
            record.observedDays > 0
                ? record.rainfallDays /
                  record.observedDays
                : 0;

        const rainfall =
            rainfallCoverage >= 0.9
                ? sum(record.rainfall)
                : null;

        return {

            year: record.year,

            month: record.month,

            temperature,

            maximumTemperature: maximum,

            minimumTemperature: minimum,

            rainfall

        };

    });

    const monthlyClimate = [];

    for (let month = 1; month <= 12; month++) {

        const matching = monthlyRecords.filter(
            record => record.month === month
        );

        const rainfallValues = matching
            .map(record => record.rainfall)
            .filter(validNumber);

        const typicalRainfall =
            average(rainfallValues);

        const temperature = average(
            matching.map(record => record.temperature)
        );

        const maximumTemperature = average(
            matching.map(
                record => record.maximumTemperature
            )
        );

        const minimumTemperature = average(
            matching.map(
                record => record.minimumTemperature
            )
        );

        const rainfallVariation =
            rainfallValues.length >= 2
                ? Math.sqrt(
                    rainfallValues.reduce(
                        (total, value) =>
                            total +
                            Math.pow(
                                value - typicalRainfall,
                                2
                            ),
                        0
                    ) / rainfallValues.length
                )
                : null;

        monthlyClimate.push({

            month,

            monthName: getMonthName(month - 1),

            averageTemperature:
                round(temperature),

            averageMaximumTemperature:
                round(maximumTemperature),

            averageMinimumTemperature:
                round(minimumTemperature),

            averageRainfall:
                round(typicalRainfall),

            rainfallVariation:
                round(rainfallVariation),

            temperatureSamples:
                matching.filter(
                    record =>
                        validNumber(record.temperature)
                ).length,

            rainfallSamples:
                rainfallValues.length

        });

    }

    return {

        source: "Open-Meteo Historical Weather API",

        period: {

            startYear: historical.firstYear,

            endYear: historical.lastYear,

            requestedYears: HISTORICAL_YEARS

        },

        monthlyClimate,

        disclaimer:
            "Historical monthly averages describe past climate patterns. They are not forecasts of future monthly rainfall or temperature."

    };

}


// =========================================================
// 9-MONTH AND 12-MONTH OUTLOOKS
// =========================================================

function buildMonthlyOutlook(climate, months) {

    const now = new Date();

    const start = new Date(
        Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            1
        )
    );

    const outlook = [];

    for (let index = 0; index < months; index++) {

        const date = addMonths(start, index);

        const month = date.getUTCMonth() + 1;

        const historicalMonth =
            climate.monthlyClimate.find(
                item => item.month === month
            );

        const rainfall =
            historicalMonth?.averageRainfall ?? null;

        const temperature =
            historicalMonth?.averageTemperature ?? null;

        let rainfallCategory = "Unknown";

        if (validNumber(rainfall)) {

            if (rainfall < 40) {
                rainfallCategory = "Historically Dry";
            } else if (rainfall < 100) {
                rainfallCategory = "Moderate Rainfall";
            } else if (rainfall < 180) {
                rainfallCategory = "Relatively Wet";
            } else {
                rainfallCategory = "Historically Very Wet";
            }

        }

        const risks = [];

        if (
            validNumber(rainfall) &&
            rainfall < 40
        ) {

            risks.push(
                "Historically low rainfall; check irrigation and water availability."
            );

        }

        if (
            validNumber(temperature) &&
            temperature >= 30
        ) {

            risks.push(
                "Historically high temperatures may increase crop water demand."
            );

        }

        if (
            validNumber(rainfall) &&
            rainfall >= 180
        ) {

            risks.push(
                "Historically wet conditions may require drainage planning."
            );

        }

        outlook.push({

            year: date.getUTCFullYear(),

            month,

            monthName: getMonthName(month - 1),

            label:
                `${getMonthName(month - 1)} ${date.getUTCFullYear()}`,

            averageTemperature: temperature,

            averageMaximumTemperature:
                historicalMonth?.averageMaximumTemperature ?? null,

            averageMinimumTemperature:
                historicalMonth?.averageMinimumTemperature ?? null,

            expectedRainfall: rainfall,

            averageRainfall: rainfall,

            rainfallVariation:
                historicalMonth?.rainfallVariation ?? null,

            rainfallCategory,

            risks,

            dataType:
                "historical_climate_average",

            isForecast: false

        });

    }

    return {

        months,

        method:
            "Historical monthly climate averages",

        isWeatherForecast: false,

        description:
            "Agricultural planning outlook based on historical monthly weather patterns.",

        disclaimer:
            "These values are historical climate averages, not predictions of exact weather during the coming months.",

        monthlyOutlook: outlook

    };

}


// =========================================================
// ESTIMATE GROWING-SEASON CLIMATE
// =========================================================

function estimateGrowingSeason(
    monthlyOutlook,
    startIndex,
    durationDays
) {

    const durationMonths =
        Math.max(
            1,
            Math.ceil(durationDays / 30)
        );

    const selectedMonths =
        monthlyOutlook.slice(
            startIndex,
            startIndex + durationMonths
        );

    if (
        selectedMonths.length < durationMonths
    ) {

        return null;

    }

    const temperatures =
        selectedMonths.map(
            month => month.averageTemperature
        );

    const rainfall =
        selectedMonths.map(
            month => month.averageRainfall
        );

    const temperature =
        average(temperatures);

    const totalRainfall =
        rainfall.every(validNumber)
            ? sum(rainfall)
            : null;

    return {

        averageTemperature:
            round(temperature),

        totalRainfall:
            round(totalRainfall),

        durationMonths,

        months:
            selectedMonths.map(
                month => month.label
            )

    };

}


// =========================================================
// CROP SCORING
// =========================================================

function calculateCropScore(
    crop,
    temperature,
    rainfall,
    soil
) {

    const factors = [];

    const reasons = [];

    const temperatureScore = scoreRange(
        temperature,
        crop.temperature,
        7
    );

    if (temperatureScore !== null) {

        factors.push({
            score: temperatureScore,
            weight: 0.35
        });

        reasons.push(
            temperatureScore >= 75
                ? "Temperature conditions are reasonably aligned with this crop's preliminary growing range."
                : "Temperature conditions may limit crop performance."
        );

    }

    const rainfallScore = scoreRange(
        rainfall,
        crop.seasonalRainfall,
        350
    );

    if (rainfallScore !== null) {

        factors.push({
            score: rainfallScore,
            weight: 0.4
        });

        reasons.push(
            rainfallScore >= 75
                ? "Historical growing-season rainfall is reasonably aligned with the crop's preliminary water requirements."
                : "Historical growing-season rainfall may be insufficient or excessive."
        );

    }

    if (soil.ph !== null) {

        const phScore = scoreRange(
            soil.ph,
            crop.ph,
            1.5
        );

        if (phScore !== null) {

            factors.push({
                score: phScore,
                weight: 0.15
            });

            reasons.push(
                phScore >= 75
                    ? "Provided soil pH is reasonably suitable."
                    : "Provided soil pH may limit crop performance."
            );

        }

    }

    if (soil.type) {

        const soilScore =
            crop.soil.includes(soil.type)
                ? 95
                : 35;

        factors.push({
            score: soilScore,
            weight: 0.1
        });

        reasons.push(
            soilScore >= 75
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
        : null;

    return {

        score,

        suitability:
            score === null
                ? "Insufficient Data"
                : getSuitability(score),

        reasons,

        assessedFactors:
            factors.length

    };

}


// =========================================================
// CROP RECOMMENDATIONS
// =========================================================

function recommendCrops(
    environment,
    soil,
    climate,
    outlook
) {

    const months =
        outlook.monthlyOutlook;

    return CROPS.map(crop => {

        const durationMonths =
            Math.max(
                1,
                Math.ceil(crop.duration / 30)
            );

        const growingSeason =
            estimateGrowingSeason(
                months,
                0,
                crop.duration
            );

        const temperature =
            growingSeason?.averageTemperature ?? null;

        const rainfall =
            growingSeason?.totalRainfall ?? null;

        const assessment =
            calculateCropScore(
                crop,
                temperature,
                rainfall,
                soil
            );

        const requirements = {

            temperature:
                crop.temperature,

            rainfall:
                crop.seasonalRainfall,

            soilPH:
                crop.ph,

            soilTypes:
                crop.soil,

            growingDays:
                crop.duration

        };

        return {

            crop: crop.name,

            score:
                assessment.score,

            suitability:
                assessment.suitability,

            description:
                crop.description,

            reasons:
                assessment.reasons,

            requirements,

            growingSeason,

            assessmentBasis:
                "Historical climate and farmer-provided soil information",

            limitations: [
                "Suitability scores are preliminary screening indicators.",
                "Historical rainfall is not a prediction of future rainfall.",
                "Irrigation, soil fertility, pests, crop variety and farm management are not fully assessed."
            ]

        };

    }).sort(
        (a, b) =>
            (b.score ?? -1) -
            (a.score ?? -1)
    );

}


// =========================================================
// PLANTING CALENDAR
// =========================================================
//
// Evaluates historical conditions for potential
// planting months.
//
// This does not determine the actual onset of rains.
//
// =========================================================

function buildPlantingCalendar(
    outlook,
    soil
) {

    const months =
        outlook.monthlyOutlook;

    return CROPS.map(crop => {

        const plantingOptions = [];

        for (
            let index = 0;
            index < months.length;
            index++
        ) {

            const season =
                estimateGrowingSeason(
                    months,
                    index,
                    crop.duration
                );

            if (!season) {
                continue;
            }

            const assessment =
                calculateCropScore(
                    crop,
                    season.averageTemperature,
                    season.totalRainfall,
                    soil
                );

            if (assessment.score === null) {
                continue;
            }

            const plantingMonth =
                months[index];

            const harvestDate = new Date(
                Date.UTC(
                    plantingMonth.year,
                    plantingMonth.month - 1,
                    1 + crop.duration
                )
            );

            plantingOptions.push({

                plantingMonth:
                    plantingMonth.label,

                plantingYear:
                    plantingMonth.year,

                plantingMonthNumber:
                    plantingMonth.month,

                estimatedHarvestMonth:
                    `${getMonthName(
                        harvestDate.getUTCMonth()
                    )} ${harvestDate.getUTCFullYear()}`,

                score:
                    assessment.score,

                suitability:
                    assessment.suitability,

                historicalSeasonRainfall:
                    season.totalRainfall,

                historicalSeasonTemperature:
                    season.averageTemperature,

                reasons:
                    assessment.reasons

            });

        }

        plantingOptions.sort(
            (a, b) => b.score - a.score
        );

        return {

            crop:
                crop.name,

            growingDays:
                crop.duration,

            bestPlantingMonths:
                plantingOptions.slice(0, 3),

            allEvaluatedMonths:
                plantingOptions,

            disclaimer:
                "Planting months are ranked using historical climate patterns. Confirm seasonal forecasts, rainfall onset, soil moisture and irrigation before planting."

        };

    });

}


// =========================================================
// REQUEST VALIDATION
// =========================================================

function validateRequest(body) {

    const {
        latitude,
        longitude,
        soilPH,
        soilType
    } = body || {};

    if (
        latitude === undefined ||
        longitude === undefined ||
        latitude === null ||
        longitude === null ||
        String(latitude).trim() === "" ||
        String(longitude).trim() === ""
    ) {

        return {
            error:
                "Valid GPS latitude and longitude are required."
        };

    }

    const lat = Number(latitude);

    const lon = Number(longitude);

    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180
    ) {

        return {
            error:
                "Valid GPS latitude and longitude are required."
        };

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

            return {
                error:
                    "Soil pH must be between 0 and 14."
            };

        }

    }

    const normalizedSoilType =
        typeof soilType === "string"
            ? soilType.trim().toLowerCase()
            : "";

    if (
        normalizedSoilType &&
        !ALLOWED_SOILS.includes(
            normalizedSoilType
        )
    ) {

        return {
            error:
                "Unsupported soil type. Use sandy, sandy loam, loam, clay loam, or clay."
        };

    }

    return {

        latitude: lat,

        longitude: lon,

        soil: {

            ph,

            type:
                normalizedSoilType || null,

            source:
                "farmer-provided"

        }

    };

}


// =========================================================
// STATUS ENDPOINT
// =========================================================

router.get("/status", (req, res) => {

    return res.json({

        success: true,

        module:
            "SmartAgri Environmental Intelligence",

        status:
            "running",

        features: [

            "GPS-based environmental analysis",

            "16-day weather forecast",

            "Historical climate analysis",

            "9-month agricultural outlook",

            "12-month agricultural outlook",

            "Crop suitability screening",

            "Planting calendar",

            "Environmental risk screening"

        ],

        forecastDays:
            FORECAST_DAYS,

        historicalYears:
            HISTORICAL_YEARS,

        outlookMonths: [
            9,
            12
        ]

    });

});


// =========================================================
// MAIN ENVIRONMENTAL ANALYSIS ENDPOINT
// =========================================================

router.post("/analyze", async (req, res) => {

    try {

        // ---------------------------------------------
        // VALIDATE INPUT
        // ---------------------------------------------

        const input =
            validateRequest(req.body);

        if (input.error) {

            return res.status(400).json({

                success: false,

                message:
                    input.error

            });

        }

        const {
            latitude,
            longitude,
            soil
        } = input;


        // ---------------------------------------------
        // FETCH SHORT-TERM AND HISTORICAL DATA
        // ---------------------------------------------

        const [
            weather,
            historical
        ] = await Promise.all([

            getWeather(
                latitude,
                longitude
            ),

            getHistoricalWeather(
                latitude,
                longitude
            )

        ]);


        // ---------------------------------------------
        // ANALYZE SHORT-TERM WEATHER
        // ---------------------------------------------

        const environment =
            analyzeEnvironment(weather);


        // ---------------------------------------------
        // ANALYZE HISTORICAL CLIMATE
        // ---------------------------------------------

        const climate =
            analyzeHistoricalClimate(
                historical
            );


        // ---------------------------------------------
        // BUILD LONG-RANGE OUTLOOKS
        // ---------------------------------------------

        const outlook9Months =
            buildMonthlyOutlook(
                climate,
                9
            );

        const outlook12Months =
            buildMonthlyOutlook(
                climate,
                12
            );


        // ---------------------------------------------
        // GENERATE CROP RECOMMENDATIONS
        // ---------------------------------------------

        const recommendations =
            recommendCrops(
                environment,
                soil,
                climate,
                outlook12Months
            );


        // ---------------------------------------------
        // BUILD PLANTING CALENDAR
        // ---------------------------------------------

        const plantingCalendar =
            buildPlantingCalendar(
                outlook12Months,
                soil
            );


        // ---------------------------------------------
        // RETURN RESULTS
        // ---------------------------------------------

        return res.json({

            success: true,

            message:
                "Environmental and agricultural climate analysis completed successfully.",

            location: {

                latitude,

                longitude,

                timezone:
                    weather.timezone

            },

            // Existing frontend structure retained.

            environment,

            soil,

            recommendations,

            topRecommendations:
                recommendations.slice(0, 5),


            // -----------------------------------------
            // NEW HISTORICAL CLIMATE DATA
            // -----------------------------------------

            climate,


            // -----------------------------------------
            // NEW 9-MONTH OUTLOOK
            // -----------------------------------------

            outlook9Months,


            // -----------------------------------------
            // NEW 12-MONTH OUTLOOK
            // -----------------------------------------

            outlook12Months,


            // -----------------------------------------
            // NEW PLANTING CALENDAR
            // -----------------------------------------

            plantingCalendar,


            // -----------------------------------------
            // ANALYSIS METADATA
            // -----------------------------------------

            analysis: {

                method:
                    "Rule-based agricultural suitability screening using historical climate and short-term forecast data",

                weatherSource:
                    "Open-Meteo",

                historicalSource:
                    "Open-Meteo Historical Weather API",

                forecastDays:
                    environment.forecast.days.length,

                historicalYears:
                    HISTORICAL_YEARS,

                outlookMonths:
                    12,

                generatedAt:
                    new Date().toISOString(),

                limitations: [

                    "Crop suitability scores are preliminary indicators, not calibrated probabilities of crop success.",

                    "The short-term weather forecast covers up to 16 days.",

                    "The 9-month and 12-month outlooks use historical monthly climate averages, not deterministic weather predictions.",

                    "Historical climate patterns do not guarantee future rainfall or temperature.",

                    "Seasonal forecast information is not included in this version.",

                    "Soil pH and soil type are farmer-provided rather than automatically measured.",

                    "Crop water requirements vary by variety, growth stage, soil and irrigation conditions.",

                    "Planting calendar suggestions require confirmation using seasonal forecasts and local agricultural guidance."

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
                "Environmental analysis could not be completed. Check the weather service connection and try again."

        });

    }

});


module.exports = router;