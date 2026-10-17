// ========================================
// SMART AGRI CROP INTELLIGENCE ENGINE
// ========================================

// --------------------------------------------------
// GENERIC CROP KNOWLEDGE
// --------------------------------------------------
// The system supports ANY crop.
// These are broad agronomic heuristics, not crop-specific
// prescriptions. More detailed crop profiles can be added
// later without changing the API.
// --------------------------------------------------

function getCropProfile(cropName) {
    const name = String(cropName || "").trim().toLowerCase();

    // General profile for unknown/unlisted crops
    const profile = {
        name: cropName || "Crop",
        coldLimit: 15,
        heatLimit: 32,
        lowHumidity: 35,
        highHumidity: 80
    };

    // Common crop categories
    if (
        name.includes("maize") ||
        name.includes("corn")
    ) {
        return {
            ...profile,
            category: "cereal",
            coldLimit: 10,
            heatLimit: 35,
            lowHumidity: 35,
            highHumidity: 80
        };
    }

    if (
        name.includes("bean") ||
        name.includes("beans")
    ) {
        return {
            ...profile,
            category: "legume",
            coldLimit: 12,
            heatLimit: 32,
            lowHumidity: 35,
            highHumidity: 80
        };
    }

    if (
        name.includes("tomato") ||
        name.includes("tomatoes")
    ) {
        return {
            ...profile,
            category: "vegetable",
            coldLimit: 10,
            heatLimit: 30,
            lowHumidity: 35,
            highHumidity: 80
        };
    }

    if (
        name.includes("potato") ||
        name.includes("potatoes")
    ) {
        return {
            ...profile,
            category: "tuber",
            coldLimit: 7,
            heatLimit: 30,
            lowHumidity: 35,
            highHumidity: 80
        };
    }

    if (
        name.includes("rice")
    ) {
        return {
            ...profile,
            category: "cereal",
            coldLimit: 15,
            heatLimit: 35,
            lowHumidity: 40,
            highHumidity: 85
        };
    }

    if (
        name.includes("wheat")
    ) {
        return {
            ...profile,
            category: "cereal",
            coldLimit: 5,
            heatLimit: 30,
            lowHumidity: 30,
            highHumidity: 80
        };
    }

    return profile;
}


// --------------------------------------------------
// GROWTH STAGE ANALYSIS
// --------------------------------------------------

function analyzeGrowthStage(growthStage) {

    if (!growthStage) {
        return {
            stage: "Not specified",
            message:
                "Growth stage has not been specified. Update the crop record for more targeted advice."
        };
    }

    const stage = String(growthStage)
        .trim()
        .toLowerCase();

    if (
        stage.includes("seed") ||
        stage.includes("germination")
    ) {
        return {
            stage: growthStage,
            message:
                "During early establishment, monitor soil moisture closely and avoid prolonged moisture stress."
        };
    }

    if (
        stage.includes("vegetative") ||
        stage.includes("growth")
    ) {
        return {
            stage: growthStage,
            message:
                "During vegetative growth, monitor water availability, plant development, and signs of nutrient or pest stress."
        };
    }

    if (
        stage.includes("flower") ||
        stage.includes("flowering")
    ) {
        return {
            stage: growthStage,
            message:
                "During flowering, monitor moisture and heat conditions carefully because environmental stress can affect crop development."
        };
    }

    if (
        stage.includes("fruit") ||
        stage.includes("fruiting") ||
        stage.includes("grain")
    ) {
        return {
            stage: growthStage,
            message:
                "During reproductive development, maintain close monitoring of moisture, disease symptoms, and environmental stress."
        };
    }

    if (
        stage.includes("matur") ||
        stage.includes("harvest")
    ) {
        return {
            stage: growthStage,
            message:
                "As the crop approaches maturity, monitor weather conditions and prepare field operations according to crop requirements."
        };
    }

    return {
        stage: growthStage,
        message:
            `Continue monitoring the crop during the ${growthStage} stage.`
    };
}


// --------------------------------------------------
// MAIN CROP INTELLIGENCE FUNCTION
// --------------------------------------------------

function analyzeCropWeather({
    cropName,
    growthStage,
    temperature,
    humidity,
    clouds,
    windSpeed,
    condition
}) {

    const recommendations = [];
    const warnings = [];
    const actions = [];

    const profile = getCropProfile(cropName);

    const stageAnalysis =
        analyzeGrowthStage(growthStage);

    let temperatureStatus = "Suitable";
    let humidityStatus = "Suitable";
    let waterStatus = "Monitor";
    let diseaseRisk = "Low";
    let overallStatus = "Good";


    // ========================================
    // TEMPERATURE ANALYSIS
    // ========================================

    if (temperature < profile.coldLimit) {

        temperatureStatus = "Low";

        warnings.push(
            `The current temperature of ${temperature}°C is below the general lower threshold being used for ${cropName || "this crop"}. Monitor for cold stress.`
        );

        actions.push(
            "Monitor the crop for signs of cold stress and slowed growth."
        );

    } else if (temperature > profile.heatLimit) {

        temperatureStatus = "High";

        warnings.push(
            `The current temperature of ${temperature}°C is above the general upper threshold being used for ${cropName || "this crop"}. Monitor for heat stress and increased moisture loss.`
        );

        actions.push(
            "Check soil moisture and monitor plants for heat stress."
        );

    } else {

        temperatureStatus = "Suitable";

        recommendations.push(
            `The current temperature of ${temperature}°C is within the general monitoring range used for ${cropName || "this crop"}.`
        );
    }


    // ========================================
    // HUMIDITY ANALYSIS
    // ========================================

    if (humidity < profile.lowHumidity) {

        humidityStatus = "Low";

        waterStatus = "High Attention";

        warnings.push(
            `Humidity is low at ${humidity}%. Moisture loss may increase.`
        );

        actions.push(
            "Check soil moisture and consider irrigation if the soil is dry."
        );

    } else if (humidity > profile.highHumidity) {

        humidityStatus = "High";

        diseaseRisk = "Moderate";

        warnings.push(
            `Humidity is high at ${humidity}%, which can create favorable conditions for some fungal and moisture-related diseases.`
        );

        actions.push(
            "Inspect leaves, stems, and other plant parts regularly for disease symptoms."
        );

    } else {

        humidityStatus = "Moderate";

        recommendations.push(
            `Current humidity is ${humidity}%, which is within a moderate range.`
        );
    }


    // ========================================
    // CLOUD COVER ANALYSIS
    // ========================================

    if (clouds >= 80) {

        recommendations.push(
            `Cloud cover is high at ${clouds}%. Monitor rainfall conditions before applying additional irrigation.`
        );

        waterStatus =
            waterStatus === "High Attention"
                ? "High Attention"
                : "Monitor";

    } else if (clouds <= 25) {

        recommendations.push(
            `Cloud cover is relatively low at ${clouds}%.`
        );

        actions.push(
            "Monitor soil moisture, especially if rainfall has been limited."
        );

    } else {

        recommendations.push(
            `Current cloud cover is ${clouds}%.`
        );
    }


    // ========================================
    // WEATHER CONDITION
    // ========================================

    if (condition) {

        const weatherCondition =
            String(condition).toLowerCase();

        if (
            weatherCondition.includes("rain") ||
            weatherCondition.includes("drizzle")
        ) {

            recommendations.push(
                `Current weather condition is ${condition}. Check recent rainfall before irrigation.`
            );

            actions.push(
                "Avoid unnecessary irrigation immediately after substantial rainfall."
            );
        }

        if (
            weatherCondition.includes("storm") ||
            weatherCondition.includes("thunder")
        ) {

            warnings.push(
                "Storm-related weather is currently reported. Monitor the farm for heavy rainfall, wind damage, and waterlogging."
            );

            actions.push(
                "Inspect drainage and vulnerable areas of the farm after severe weather."
            );
        }
    }


    // ========================================
    // WIND ANALYSIS
    // ========================================

    if (windSpeed > 8) {

        warnings.push(
            `Wind speed is relatively high at ${windSpeed} m/s. Young or exposed crops may be vulnerable to physical damage.`
        );

        actions.push(
            "Inspect crops for broken stems, leaf damage, or lodging caused by strong winds."
        );

    } else {

        recommendations.push(
            "Current wind conditions are relatively moderate."
        );
    }


    // ========================================
    // DISEASE RISK ANALYSIS
    // ========================================

    if (
        humidity >= 80 &&
        clouds >= 70
    ) {

        diseaseRisk = "High";

        warnings.push(
            "High humidity combined with high cloud cover may create environmental conditions favorable to some crop diseases."
        );

    } else if (
        humidity >= 65 &&
        clouds >= 60
    ) {

        diseaseRisk = "Moderate";

        recommendations.push(
            "Weather conditions indicate moderate environmental disease pressure. Increase crop scouting."
        );

    } else {

        diseaseRisk = "Low";
    }


    // ========================================
    // GROWTH STAGE
    // ========================================

    actions.push(
        stageAnalysis.message
    );


    // ========================================
    // WATER STATUS
    // ========================================

    if (waterStatus === "High Attention") {

        warnings.push(
            "Water availability requires close attention based on the current weather conditions."
        );

    } else {

        recommendations.push(
            "Monitor soil moisture and rainfall before making irrigation decisions."
        );
    }


    // ========================================
    // OVERALL STATUS
    // ========================================

    if (
        temperatureStatus === "High" ||
        temperatureStatus === "Low" ||
        diseaseRisk === "High"
    ) {

        overallStatus = "Attention Required";

    } else if (
        diseaseRisk === "Moderate" ||
        waterStatus === "High Attention"
    ) {

        overallStatus = "Monitor";

    } else {

        overallStatus = "Good";
    }


    // ========================================
    // GENERAL FARM ACTIONS
    // ========================================

    actions.push(
        "Continue monitoring weather conditions before irrigation, spraying, or other field operations."
    );

    actions.push(
        "Record major changes in crop condition in the farm management system."
    );


    // ========================================
    // RETURN INTELLIGENCE
    // ========================================

    return {

        crop: {
            name: cropName || "Unknown crop",
            category: profile.category || "general"
        },

        growthStage: {
            value: growthStage || "Not specified",
            message: stageAnalysis.message
        },

        overallStatus,

        temperature: {
            status: temperatureStatus,
            value: temperature,
            threshold: {
                lower: profile.coldLimit,
                upper: profile.heatLimit
            },
            message:
                temperatureStatus === "Suitable"
                    ? "Temperature conditions are currently within the general monitoring range."
                    : "Temperature conditions require monitoring."
        },

        humidity: {
            status: humidityStatus,
            value: humidity,
            message:
                humidityStatus === "High"
                    ? "High humidity may increase disease pressure."
                    : humidityStatus === "Low"
                        ? "Low humidity may increase moisture loss."
                        : "Humidity conditions are currently moderate."
        },

        water: {
            status: waterStatus,
            message:
                waterStatus === "High Attention"
                    ? "Monitor soil moisture closely and assess irrigation needs."
                    : "Monitor soil moisture and rainfall before irrigation."
        },

        diseaseRisk: {
            level: diseaseRisk,
            message:
                diseaseRisk === "High"
                    ? "Environmental conditions may favor some crop diseases."
                    : diseaseRisk === "Moderate"
                        ? "Some disease-favorable conditions are present. Increase crop scouting."
                        : "Current weather conditions indicate relatively low environmental disease pressure."
        },

        weather: {
            condition: condition || "Unknown",
            cloudCover: clouds,
            windSpeed
        },

        recommendations,

        warnings,

        actions
    };
}


// ========================================
// EXPORT FUNCTION
// ========================================

module.exports = {
    analyzeCropWeather
};