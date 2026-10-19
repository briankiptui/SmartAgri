"use strict";

/**
 * SmartAgri Crop Intelligence Service
 *
 * Backend-only environmental analysis.
 * This module must not contain browser APIs such as document,
 * window, localStorage, or navigator.
 *
 * IMPORTANT:
 * Environmental risk is not a confirmed plant disease diagnosis.
 */

const RISK_LEVELS = {
    LOW: "low",
    MODERATE: "moderate",
    HIGH: "high",
    UNKNOWN: "unknown"
};

/**
 * Convert a value to a finite number or null.
 */
function toNumber(value) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
}

/**
 * Evaluate temperature conditions.
 */
function assessTemperature(temperature) {
    if (temperature === null) {
        return {
            status: "Temperature data unavailable",
            message: "Temperature could not be assessed."
        };
    }

    if (temperature >= 35) {
        return {
            status: "Very hot conditions",
            message:
                "High temperatures may cause heat stress in susceptible crops. " +
                "Check soil moisture and observe plants for wilting."
        };
    }

    if (temperature >= 30) {
        return {
            status: "Warm conditions",
            message:
                "Monitor crops for heat stress, particularly during dry or windy weather."
        };
    }

    if (temperature < 10) {
        return {
            status: "Cool conditions",
            message:
                "Cool temperatures may slow growth or stress temperature-sensitive crops."
        };
    }

    return {
        status: "Temperature within a broad moderate range",
        message:
            "Compare the current temperature with the requirements of your particular crop and variety."
    };
}

/**
 * Evaluate relative humidity.
 */
function assessHumidity(humidity) {
    if (humidity === null) {
        return {
            status: "Humidity data unavailable",
            message: "Relative humidity could not be assessed."
        };
    }

    if (humidity >= 85) {
        return {
            status: "High humidity",
            message:
                "High humidity can favour some fungal or bacterial diseases, " +
                "depending on the crop, pathogen and duration of leaf wetness."
        };
    }

    if (humidity >= 70) {
        return {
            status: "Elevated humidity",
            message:
                "Monitor susceptible crops for disease symptoms, especially where foliage remains wet."
        };
    }

    if (humidity < 30) {
        return {
            status: "Low humidity",
            message:
                "Dry air can increase moisture loss. Check crop water needs and soil moisture."
        };
    }

    return {
        status: "Moderate humidity",
        message:
            "Humidity alone cannot determine whether a crop will develop a disease."
    };
}

/**
 * Estimate environmental risk from the supplied weather observations.
 *
 * This is a simple rule-based screening tool, not a trained disease model.
 */
function assessDiseaseRisk({
    temperature,
    humidity,
    clouds,
    windSpeed,
    condition
}) {
    const reasons = [];

    const normalizedCondition = String(condition || "")
        .toLowerCase();

    let score = 0;

    if (humidity !== null) {
        if (humidity >= 90) {
            score += 3;
            reasons.push("Very high relative humidity");
        } else if (humidity >= 80) {
            score += 2;
            reasons.push("High relative humidity");
        } else if (humidity >= 70) {
            score += 1;
            reasons.push("Elevated relative humidity");
        }
    }

    if (clouds !== null && clouds >= 80) {
        score += 1;
        reasons.push("Extensive cloud cover");
    }

    if (
        normalizedCondition.includes("rain") ||
        normalizedCondition.includes("drizzle")
    ) {
        score += 2;
        reasons.push("Rain or drizzle reported");
    }

    if (
        normalizedCondition.includes("thunderstorm")
    ) {
        score += 2;
        reasons.push("Thunderstorm conditions reported");
    }

    if (temperature !== null && humidity !== null) {
        if (
            temperature >= 18 &&
            temperature <= 30 &&
            humidity >= 80
        ) {
            score += 1;
            reasons.push(
                "Temperature and humidity may favour some plant pathogens"
            );
        }
    }

    if (windSpeed !== null && windSpeed >= 10) {
        reasons.push(
            "Strong winds may damage plants or spread some airborne spores"
        );
    }

    let level = RISK_LEVELS.LOW;

    if (score >= 5) {
        level = RISK_LEVELS.HIGH;
    } else if (score >= 2) {
        level = RISK_LEVELS.MODERATE;
    }

    if (
        temperature === null &&
        humidity === null &&
        clouds === null &&
        !condition
    ) {
        level = RISK_LEVELS.UNKNOWN;
    }

    const messages = {
        low:
            "The available observations indicate relatively limited weather-related warning signals. " +
            "This does not mean the crop is disease-free.",

        moderate:
            "Some weather conditions may favour plant health problems. " +
            "Inspect susceptible crops and avoid unnecessary leaf wetness where practical.",

        high:
            "Several weather-related warning signals are present. " +
            "Inspect crops carefully and seek local agricultural advice if symptoms appear.",

        unknown:
            "There is insufficient weather information to estimate environmental risk."
    };

    return {
        level,
        score,
        message: messages[level],
        reasons,
        disclaimer:
            "This is a preliminary weather-based screening indicator, not a diagnosis or a validated prediction of disease occurrence."
    };
}

/**
 * Generate practical, general crop-management actions.
 */
function buildActions({
    temperature,
    humidity,
    clouds,
    windSpeed,
    condition
}) {
    const actions = [];
    const warnings = [];
    const recommendations = [];

    const normalizedCondition = String(condition || "")
        .toLowerCase();

    if (temperature !== null && temperature >= 35) {
        warnings.push(
            "High temperatures may stress susceptible crops."
        );

        actions.push(
            "Check soil moisture early in the day and provide appropriate irrigation if available."
        );
    }

    if (temperature !== null && temperature < 10) {
        warnings.push(
            "Cool conditions may affect temperature-sensitive crops."
        );

        actions.push(
            "Check whether the crop and variety are suitable for the current temperature."
        );
    }

    if (humidity !== null && humidity >= 85) {
        warnings.push(
            "High humidity may favour some plant diseases under suitable conditions."
        );

        actions.push(
            "Inspect leaves, stems and fruits for new spots, lesions, mould or unusual discoloration."
        );

        actions.push(
            "Where practical, avoid unnecessary overhead irrigation and maintain appropriate plant spacing."
        );
    }

    if (
        normalizedCondition.includes("rain") ||
        normalizedCondition.includes("drizzle") ||
        normalizedCondition.includes("thunderstorm")
    ) {
        actions.push(
            "Check field drainage and avoid working saturated soil where this could cause compaction."
        );
    }

    if (windSpeed !== null && windSpeed >= 10) {
        warnings.push(
            "Strong winds may damage vulnerable crops."
        );

        actions.push(
            "Inspect crop supports and exposed plants for wind damage."
        );
    }

    if (humidity !== null && humidity < 30) {
        actions.push(
            "Monitor soil moisture and plant wilting, particularly in young crops."
        );
    }

    if (
        clouds !== null &&
        clouds <= 20 &&
        temperature !== null &&
        temperature >= 30
    ) {
        recommendations.push(
            "Monitor heat and moisture stress during periods of strong sunshine."
        );
    }

    if (!actions.length) {
        actions.push(
            "Inspect your crop regularly and compare observed conditions with its specific growing requirements."
        );
    }

    recommendations.push(
        "Record unusual symptoms and photograph affected plant parts to support further assessment."
    );

    recommendations.push(
        "Confirm serious or persistent crop problems with a qualified agricultural adviser before applying pesticides."
    );

    return {
        warnings,
        actions,
        recommendations
    };
}

/**
 * Public function used by server/routes/cropRoutes.js.
 *
 * @param {Object} weather - Current weather observations.
 * @returns {Object} Crop environmental intelligence.
 */
function analyzeCropWeather(weather = {}) {
    const temperature = toNumber(weather.temperature);
    const humidity = toNumber(weather.humidity);
    const clouds = toNumber(weather.clouds);
    const windSpeed = toNumber(weather.windSpeed);

    const condition = String(
        weather.condition || ""
    ).trim();

    const temperatureAssessment =
        assessTemperature(temperature);

    const humidityAssessment =
        assessHumidity(humidity);

    const diseaseRisk = assessDiseaseRisk({
        temperature,
        humidity,
        clouds,
        windSpeed,
        condition
    });

    const management = buildActions({
        temperature,
        humidity,
        clouds,
        windSpeed,
        condition
    });

    return {
        cropName: weather.cropName || "Unspecified crop",

        growthStage: weather.growthStage || "Not specified",

        temperature: {
            value: temperature,
            status: temperatureAssessment.status,
            message: temperatureAssessment.message
        },

        humidity: {
            value: humidity,
            status: humidityAssessment.status,
            message: humidityAssessment.message
        },

        diseaseRisk,

        warnings: management.warnings,

        actions: management.actions,

        recommendations: management.recommendations,

        analyzedAt: new Date().toISOString(),

        disclaimer:
            "SmartAgri environmental screening uses available weather observations and general rules. " +
            "It does not confirm a disease, replace a crop-specific validated model, " +
            "or guarantee crop suitability or yield."
    };
}

module.exports = {
    analyzeCropWeather
};