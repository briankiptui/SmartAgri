"use strict";

(() => {

    const API_BASE = "http://localhost:5000/api";

    const $ = (id) => document.getElementById(id);

    const state = {
        loading: false
    };

    // =====================================================
    // AUTHENTICATION
    // =====================================================

    function getToken() {

        return (
            localStorage.getItem("smartAgriToken") ||
            sessionStorage.getItem("smartAgriToken")
        );

    }

    function redirectToLogin() {

        window.location.replace("login.html");

    }

    function logout() {

        localStorage.removeItem("smartAgriToken");
        localStorage.removeItem("smartAgriUser");

        sessionStorage.removeItem("smartAgriToken");
        sessionStorage.removeItem("smartAgriUser");

        redirectToLogin();

    }

    // =====================================================
    // HELPERS
    // =====================================================

    function setText(id, value) {

        const element = $(id);

        if (element) {
            element.textContent = String(value);
        }

    }

    function isNumber(value) {

        return (
            value !== null &&
            value !== undefined &&
            value !== "" &&
            Number.isFinite(Number(value))
        );

    }

    function formatNumber(value, unit = "") {

        if (!isNumber(value)) {
            return "--";
        }

        return `${Number(value).toFixed(0)}${unit}`;

    }

    function showStatus(message, isError = false) {

        const element = $("weatherStatus");

        if (!element) {
            return;
        }

        element.textContent = message;

        element.classList.toggle("error", isError);

    }

    // =====================================================
    // USER INFORMATION
    // =====================================================

    function loadUser() {

        try {

            const saved =
                localStorage.getItem("smartAgriUser") ||
                sessionStorage.getItem("smartAgriUser");

            if (!saved) {
                return;
            }

            const user = JSON.parse(saved);

            displayUser(user);

        } catch (error) {

            console.warn(
                "Unable to read saved user:",
                error.message
            );

        }

    }

    function displayUser(user) {

        if (!user) {
            return;
        }

        const name =
            user.full_name ||
            user.fullName ||
            user.name ||
            "Farmer";

        setText("userName", name);

        setText(
            "userAvatar",
            name.charAt(0).toUpperCase()
        );

    }

    // =====================================================
    // DATE
    // =====================================================

    function displayDate() {

        const date = new Date();

        setText(
            "currentDate",
            date.toLocaleDateString("en-KE", {
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric"
            })
        );

    }

    // =====================================================
    // WEATHER ICON
    // =====================================================

    function getWeatherIcon(condition) {

        const value =
            String(condition || "").toLowerCase();

        if (
            value.includes("thunder") ||
            value.includes("storm")
        ) {
            return "⛈️";
        }

        if (
            value.includes("rain") ||
            value.includes("drizzle")
        ) {
            return "🌧️";
        }

        if (value.includes("cloud")) {
            return "☁️";
        }

        if (
            value.includes("clear") ||
            value.includes("sun")
        ) {
            return "☀️";
        }

        if (
            value.includes("mist") ||
            value.includes("fog") ||
            value.includes("haze")
        ) {
            return "🌫️";
        }

        return "🌤️";

    }

    // =====================================================
    // RESET WEATHER DISPLAY
    // =====================================================

    function resetWeather() {

        setText("weatherLocation", "Weather unavailable");
        setText("weatherIcon", "🌤️");

        setText("temperature", "--");

        setText(
            "weatherCondition",
            "No current weather data"
        );

        setText(
            "weatherDescription",
            "Weather information could not be retrieved."
        );

        setText("feelsLike", "--");
        setText("heroHumidity", "--");
        setText("heroWind", "--");
        setText("lastUpdated", "--");

        setText("metricTemperature", "--");
        setText("metricHumidity", "--");
        setText("metricWind", "--");
        setText("metricPressure", "--");

        setText("serviceStatus", "Unavailable");
        setText("monitorLocation", "--");

        const container = $("farmingInsights");

        if (container) {

            container.replaceChildren();

            const paragraph =
                document.createElement("p");

            paragraph.textContent =
                "Farming insights are unavailable until current weather data is retrieved.";

            container.appendChild(paragraph);

        }

    }

    // =====================================================
    // FARMING INSIGHTS
    // =====================================================

    function buildInsights(weather) {

        const insights = [];

        const temperature =
            Number(weather.temperature);

        const humidity =
            Number(weather.humidity);

        const windSpeed =
            Number(weather.windSpeed);

        const condition =
            String(weather.condition || "").toLowerCase();

        if (
            isNumber(weather.temperature) &&
            temperature >= 35
        ) {

            insights.push({
                title: "High Temperature",
                description:
                    "High temperatures may increase crop water demand. Check soil moisture and irrigation requirements."
            });

        }

        if (
            isNumber(weather.temperature) &&
            temperature <= 10
        ) {

            insights.push({
                title: "Low Temperature",
                description:
                    "Cool conditions may slow the growth of temperature-sensitive crops. Monitor vulnerable plants."
            });

        }

        if (
            isNumber(weather.humidity) &&
            humidity >= 85
        ) {

            insights.push({
                title: "High Humidity",
                description:
                    "Humid conditions may favor some fungal diseases. Inspect crops for symptoms and maintain suitable airflow."
            });

        }

        if (
            isNumber(weather.windSpeed) &&
            windSpeed >= 10
        ) {

            insights.push({
                title: "Strong Wind",
                description:
                    "Current wind conditions may affect spraying operations. Check product-label wind restrictions before application."
            });

        }

        if (
            condition.includes("rain") ||
            condition.includes("thunder")
        ) {

            insights.push({
                title: "Rainfall Conditions",
                description:
                    "Rain is reported in current weather conditions. Inspect drainage and avoid unnecessary irrigation."
            });

        }

        if (insights.length === 0) {

            insights.push({
                title: "No General Thresholds Triggered",
                description:
                    "The available current conditions have not triggered the basic temperature, humidity, wind or rain screening rules. Continue monitoring your crops."
            });

        }

        renderInsights(insights);

    }

    function renderInsights(insights) {

        const container = $("farmingInsights");

        if (!container) {
            return;
        }

        container.replaceChildren();

        insights.forEach((insight) => {

            const item =
                document.createElement("div");

            item.className = "insight-item";

            const title =
                document.createElement("strong");

            title.textContent = insight.title;

            const description =
                document.createElement("p");

            description.textContent =
                insight.description;

            item.appendChild(title);
            item.appendChild(description);

            container.appendChild(item);

        });

    }

    // =====================================================
    // DISPLAY WEATHER
    // =====================================================

    function renderWeather(weather) {

        if (!weather || typeof weather !== "object") {

            resetWeather();

            showStatus(
                "No weather information is currently available.",
                true
            );

            return;

        }

        const location =
            weather.location ||
            "Farm location";

        const country =
            weather.country
                ? `, ${weather.country}`
                : "";

        const condition =
            weather.condition ||
            "Unknown";

        const description =
            weather.description ||
            "Current weather conditions";

        setText(
            "weatherLocation",
            `${location}${country}`
        );

        setText(
            "weatherIcon",
            getWeatherIcon(condition)
        );

        setText(
            "temperature",
            isNumber(weather.temperature)
                ? Math.round(Number(weather.temperature))
                : "--"
        );

        setText("weatherCondition", condition);

        setText(
            "weatherDescription",
            description
        );

        setText(
            "feelsLike",
            formatNumber(weather.feelsLike, "°C")
        );

        setText(
            "heroHumidity",
            formatNumber(weather.humidity, "%")
        );

        setText(
            "heroWind",
            isNumber(weather.windSpeed)
                ? `${Number(weather.windSpeed).toFixed(1)} m/s`
                : "--"
        );

        setText(
            "metricTemperature",
            formatNumber(weather.temperature, "°C")
        );

        setText(
            "metricHumidity",
            formatNumber(weather.humidity, "%")
        );

        setText(
            "metricWind",
            isNumber(weather.windSpeed)
                ? `${Number(weather.windSpeed).toFixed(1)} m/s`
                : "--"
        );

        setText(
            "metricPressure",
            formatNumber(weather.pressure, " hPa")
        );

        setText("serviceStatus", "Connected");

        setText(
            "monitorLocation",
            `${location}${country}`
        );

        if (weather.timestamp) {

            const date =
                new Date(weather.timestamp);

            setText(
                "lastUpdated",
                Number.isNaN(date.getTime())
                    ? "--"
                    : date.toLocaleTimeString("en-KE", {
                        hour: "2-digit",
                        minute: "2-digit"
                    })
            );

        } else {

            setText("lastUpdated", "--");

        }

        buildInsights(weather);

        showStatus(
            `Current weather information loaded for ${location}.`
        );

    }

    // =====================================================
    // FETCH WEATHER
    // =====================================================

    async function loadWeather() {

        if (state.loading) {
            return;
        }

        const token = getToken();

        if (!token) {

            redirectToLogin();
            return;

        }

        state.loading = true;

        const refreshButton =
            $("refreshWeatherBtn");

        if (refreshButton) {

            refreshButton.disabled = true;
            refreshButton.textContent =
                "Refreshing...";

        }

        showStatus(
            "Retrieving current weather information..."
        );

        try {

            const response = await fetch(
                `${API_BASE}/dashboard`,
                {
                    method: "GET",

                    headers: {
                        Authorization: `Bearer ${token}`,
                        Accept: "application/json"
                    },

                    cache: "no-store"
                }
            );

            if (
                response.status === 401 ||
                response.status === 403
            ) {

                logout();
                return;

            }

            const result = await response.json();

            if (!response.ok || result.success === false) {

                throw new Error(
                    result.message ||
                    `Weather request failed (${response.status}).`
                );

            }

            if (result.farmer) {

                displayUser(result.farmer);

            }

            if (!result.weather) {

                resetWeather();

                showStatus(
                    result.weatherError ||
                    "Current weather information is unavailable.",
                    true
                );

                return;

            }

            renderWeather(result.weather);

        } catch (error) {

            console.error(
                "Weather loading error:",
                error
            );

            resetWeather();

            showStatus(
                error.message ||
                "Unable to connect to the weather service.",
                true
            );

        } finally {

            state.loading = false;

            if (refreshButton) {

                refreshButton.disabled = false;
                refreshButton.textContent =
                    "↻ Refresh Weather";

            }

        }

    }

    // =====================================================
    // EVENTS
    // =====================================================

    function bindEvents() {

        const refreshButton =
            $("refreshWeatherBtn");

        if (refreshButton) {

            refreshButton.addEventListener(
                "click",
                loadWeather
            );

        }

        const logoutButton =
            $("logoutBtn");

        if (logoutButton) {

            logoutButton.addEventListener(
                "click",
                logout
            );

        }

    }

    // =====================================================
    // INITIALIZE
    // =====================================================

    function init() {

        if (!getToken()) {

            redirectToLogin();
            return;

        }

        loadUser();

        displayDate();

        bindEvents();

        loadWeather();

    }

    document.addEventListener(
        "DOMContentLoaded",
        init
    );

})();