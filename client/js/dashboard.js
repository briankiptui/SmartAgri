"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const API_URL = "http://localhost:5000/api";
    const $ = id => document.getElementById(id);

    const state = {
        user: null,
        dashboard: {},
        farms: [],
        crops: [],
        loading: false,
        loadingWeather: false,
        redirecting: false,
        toastTimer: null
    };

    const elements = {
        currentDate: $("currentDate"),
        userAvatar: $("userAvatar"),
        userName: $("userName"),
        userRole: $("userRole"),
        welcomeName: $("welcomeName"),

        totalFarms: $("totalFarms"),
        totalCrops: $("totalCrops"),
        totalLand: $("totalLand"),
        regionCount: $("regionCount"),

        dataStatus: $("dataStatus"),
        weatherRegions: $("weatherRegions"),
        refreshWeatherBtn: $("refreshWeatherBtn"),

        settingsBtn: $("settingsBtn"),
        logoutBtn: $("logoutBtn"),
        profileButton: $("profileButton"),

        accountModal: $("accountModal"),
        closeAccountModal: $("closeAccountModal"),
        accountDoneBtn: $("accountDoneBtn"),

        toast: $("dashboardToast")
    };


    // =====================================================
    // AUTHENTICATION
    // =====================================================

    function getToken() {
        return (
            localStorage.getItem("smartAgriToken") ||
            localStorage.getItem("token")
        );
    }

    function logout() {
        if (state.redirecting) return;

        state.redirecting = true;

        [
            "smartAgriToken",
            "smartAgriUser",
            "smartAgriFarmerId",
            "smartAgriDashboard",
            "smartAgriCurrentSection",
            "token",
            "user"
        ].forEach(key => localStorage.removeItem(key));

        window.location.href = "login.html";
    }


    // =====================================================
    // API REQUESTS
    // =====================================================

    async function apiRequest(endpoint, options = {}) {
        const token = getToken();

        if (!token) {
            logout();

            throw new Error(
                "Your session has expired. Please log in again."
            );
        }

        let response;

        try {
            response = await fetch(`${API_URL}${endpoint}`, {
                ...options,

                headers: {
                    Accept: "application/json",

                    ...(options.body &&
                    !(options.body instanceof FormData)
                        ? {
                            "Content-Type": "application/json"
                        }
                        : {}),

                    ...(options.headers || {}),

                    Authorization: `Bearer ${token}`
                },

                signal:
                    options.signal ||
                    AbortSignal.timeout(15000)
            });
        } catch (error) {
            if (error?.name === "TimeoutError") {
                throw new Error(
                    "The request timed out. Please try again."
                );
            }

            if (error?.name === "AbortError") {
                throw error;
            }

            throw new Error(
                "Cannot connect to SmartAgri. Check that the backend is running on port 5000."
            );
        }

        let data = {};

        try {
            data = await response.json();
        } catch {
            // Some server responses may not contain JSON.
        }

        if (
            response.status === 401 ||
            response.status === 403
        ) {
            logout();

            throw new Error(
                "Your session has expired. Please log in again."
            );
        }

        if (!response.ok || data.success === false) {
            const error = new Error(
                data.message ||
                `Request failed with status ${response.status}.`
            );

            error.status = response.status;

            throw error;
        }

        return data;
    }


    // =====================================================
    // GENERAL HELPERS
    // =====================================================

    function setText(element, value, fallback = "—") {
        if (!element) return;

        element.textContent =
            value === null ||
            value === undefined ||
            value === ""
                ? fallback
                : String(value);
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(
            /[&<>"']/g,
            character => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[character]
        );
    }

    function number(value, digits = 1) {
        const parsed = Number(value);

        return Number.isFinite(parsed)
            ? parsed.toLocaleString("en-KE", {
                maximumFractionDigits: digits
            })
            : "—";
    }

    function isNumber(value) {
        return (
            value !== null &&
            value !== undefined &&
            value !== "" &&
            Number.isFinite(Number(value))
        );
    }

    function titleCase(value) {
        return String(value || "Farmer")
            .replace(/[_-]+/g, " ")
            .replace(/\b\w/g, letter => letter.toUpperCase());
    }

    function normalizeLocation(value) {
        return String(value || "")
            .trim()
            .replace(/\s+/g, " ")
            .toLowerCase();
    }

    function locationMatches(first, second) {
        const a = normalizeLocation(first);
        const b = normalizeLocation(second);

        if (!a || !b) return false;

        return (
            a === b ||
            a.includes(b) ||
            b.includes(a)
        );
    }

    function showToast(message, type = "success") {
        if (!elements.toast) return;

        elements.toast.textContent = message;

        elements.toast.className =
            `toast show${type === "error" ? " error" : ""}`;

        clearTimeout(state.toastTimer);

        state.toastTimer = setTimeout(() => {
            elements.toast.className = "toast";
        }, 3500);
    }

    function updateCurrentDate() {
        setText(
            elements.currentDate,
            new Date().toLocaleDateString("en-KE", {
                weekday: "short",
                day: "2-digit",
                month: "short",
                year: "numeric"
            })
        );
    }


    // =====================================================
    // NORMALIZE API RESPONSE SHAPES
    // =====================================================

    function unwrapObject(response) {
        if (!response || typeof response !== "object") {
            return {};
        }

        const nested = response.data;

        if (
            nested &&
            typeof nested === "object" &&
            !Array.isArray(nested)
        ) {
            return {
                ...response,
                ...nested
            };
        }

        return response;
    }

    function extractList(response, key) {
        if (Array.isArray(response)) {
            return response;
        }

        if (!response || typeof response !== "object") {
            return [];
        }

        if (Array.isArray(response[key])) {
            return response[key];
        }

        if (
            response.data &&
            Array.isArray(response.data[key])
        ) {
            return response.data[key];
        }

        if (Array.isArray(response.data)) {
            return response.data;
        }

        if (
            response.data &&
            Array.isArray(response.data.data)
        ) {
            return response.data.data;
        }

        return [];
    }


    // =====================================================
    // FARMER PROFILE
    // =====================================================

    function renderUser(user) {
        if (!user || typeof user !== "object") return;

        state.user = user;

        const fullName =
            user.full_name ||
            user.fullName ||
            user.name ||
            "Farmer";

        const farmerId =
            user.farmer_id ||
            user.farmerId ||
            localStorage.getItem("smartAgriFarmerId") ||
            "Not available";

        const role = user.role || "Farmer";

        setText(elements.userName, fullName);

        setText(
            elements.userRole,
            titleCase(role)
        );

        setText(
            elements.welcomeName,
            String(fullName).trim().split(/\s+/)[0]
        );

        setText(
            elements.userAvatar,
            String(fullName).trim().charAt(0).toUpperCase() || "F"
        );

        setText($("accountName"), fullName);
        setText($("accountFarmerId"), farmerId);
        setText($("accountEmail"), user.email, "Not provided");
        setText($("accountPhone"), user.phone, "Not provided");
        setText($("accountLocation"), user.location, "Not provided");
        setText($("accountRole"), titleCase(role));

        localStorage.setItem(
            "smartAgriUser",
            JSON.stringify(user)
        );

        if (farmerId !== "Not available") {
            localStorage.setItem(
                "smartAgriFarmerId",
                farmerId
            );
        }
    }


    // =====================================================
    // BUILD DISTINCT FARM REGIONS
    // =====================================================

    function getFarmLocation(farm) {
        return (
            farm.location ||
            farm.region ||
            farm.county ||
            farm.farm_location ||
            farm.address ||
            ""
        );
    }

    function getFarmName(farm) {
        return (
            farm.farm_name ||
            farm.name ||
            "Unnamed farm"
        );
    }

    function getRegions() {
        const regions = new Map();

        state.farms.forEach(farm => {
            const location = getFarmLocation(farm);

            // A real location is needed to retrieve weather.
            if (!location || !String(location).trim()) {
                return;
            }

            const key = normalizeLocation(location);

            if (!regions.has(key)) {
                regions.set(key, {
                    location: String(location).trim(),
                    farms: []
                });
            }

            regions.get(key).farms.push(farm);
        });

        return Array.from(regions.values()).sort(
            (a, b) => a.location.localeCompare(b.location)
        );
    }


    // =====================================================
    // OVERVIEW STATISTICS
    // =====================================================

    function renderOverview() {
        const summary = state.dashboard.summary || {};

        const totalFarms =
            summary.totalFarms ??
            summary.total_farms ??
            state.farms.length;

        const totalCrops =
            summary.totalCrops ??
            summary.total_crops ??
            state.crops.length;

        setText(elements.totalFarms, totalFarms);
        setText(elements.totalCrops, totalCrops);

        let totalAcres = 0;

        state.farms.forEach(farm => {
            const size = Number(farm.size);

            if (
                farm.size === null ||
                farm.size === undefined ||
                farm.size === "" ||
                !Number.isFinite(size) ||
                size < 0
            ) {
                return;
            }

            const unit = String(
                farm.size_unit || "acres"
            ).trim().toLowerCase();

            if (
                unit === "hectare" ||
                unit === "hectares" ||
                unit === "ha"
            ) {
                totalAcres += size * 2.47105;
            } else if (
                unit === "acre" ||
                unit === "acres" ||
                unit === "ac"
            ) {
                totalAcres += size;
            }
        });

        setText(
            elements.totalLand,
            `${number(totalAcres, 2)} ac`
        );

        setText(
            elements.regionCount,
            getRegions().length
        );
    }


    // =====================================================
    // WEATHER NORMALIZATION
    // =====================================================

    function normalizeWeather(raw) {
        if (!raw || typeof raw !== "object") {
            return null;
        }

        // Support OpenWeather-style responses and the
        // weather object returned by SmartAgri's crop API.
        const weather =
            raw.weather &&
            !Array.isArray(raw.weather) &&
            typeof raw.weather === "object" &&
            (
                raw.weather.temperature !== undefined ||
                raw.weather.main ||
                raw.weather.condition
            )
                ? raw.weather
                : raw;

        const main = weather.main || {};

        const weatherDescription =
            Array.isArray(weather.weather)
                ? weather.weather[0] || {}
                : {};

        const temperature =
            weather.temperature ??
            weather.temp ??
            main.temp;

        const feelsLike =
            weather.feelsLike ??
            weather.feels_like ??
            main.feels_like;

        const humidity =
            weather.humidity ??
            main.humidity;

        const windSpeed =
            weather.windSpeed ??
            weather.wind_speed ??
            weather.wind?.speed;

        const clouds =
            weather.cloudCover ??
            (
                typeof weather.clouds === "number"
                    ? weather.clouds
                    : weather.clouds?.all
            );

        const condition =
            weather.condition ||
            weather.description ||
            weatherDescription.description ||
            weatherDescription.main ||
            "";

        const location =
            weather.location ||
            weather.city ||
            weather.name ||
            "";

        const country =
            weather.country ||
            weather.sys?.country ||
            "";

        // Do not treat an empty object as a successful
        // weather observation.
        if (
            !isNumber(temperature) &&
            !isNumber(humidity) &&
            !condition
        ) {
            return null;
        }

        return {
            temperature,
            feelsLike,
            humidity,
            windSpeed,
            clouds,
            condition,
            location,
            country
        };
    }


    // =====================================================
    // EXISTING DASHBOARD WEATHER FALLBACK
    // =====================================================

    function getDashboardWeatherForRegion(
        region,
        regions
    ) {
        const raw = state.dashboard.weather;

        if (!raw) return null;

        const weatherList = Array.isArray(raw)
            ? raw
            : [raw];

        // Prefer a weather result that identifies the region.
        const matchingWeather = weatherList.find(item => {
            const normalized = normalizeWeather(item);

            return (
                normalized &&
                normalized.location &&
                locationMatches(
                    normalized.location,
                    region.location
                )
            );
        });

        if (matchingWeather) {
            return matchingWeather;
        }

        // If the dashboard API supplies only one weather
        // observation and the farmer has one region, it can
        // be used for that region.
        if (
            regions.length === 1 &&
            weatherList.length === 1
        ) {
            return weatherList[0];
        }

        return null;
    }


    // =====================================================
    // MATCH CROPS TO FARM REGIONS
    // =====================================================

    function findCropForRegion(region) {
        // First, match using the farm ID.
        for (const farm of region.farms) {
            const farmId = farm.id;

            if (
                farmId === null ||
                farmId === undefined
            ) {
                continue;
            }

            const matchingCrop = state.crops.find(crop => {
                const cropFarmId =
                    crop.farm_id ??
                    crop.farmId ??
                    crop.farm?.id;

                return (
                    cropFarmId !== null &&
                    cropFarmId !== undefined &&
                    String(cropFarmId) === String(farmId)
                );
            });

            if (matchingCrop) {
                return matchingCrop;
            }
        }

        // If the API response does not include farm_id,
        // use the linked farm name as a fallback.
        for (const farm of region.farms) {
            const farmName = getFarmName(farm);

            const matchingCrop = state.crops.find(crop => {
                const cropFarmName =
                    crop.farm_name ||
                    crop.farmName ||
                    crop.farm?.farm_name ||
                    crop.farm?.name;

                return (
                    cropFarmName &&
                    normalizeLocation(cropFarmName) ===
                    normalizeLocation(farmName)
                );
            });

            if (matchingCrop) {
                return matchingCrop;
            }
        }

        // Last fallback: match the crop's stored location.
        return state.crops.find(crop => {
            const location =
                crop.farm_location ||
                crop.location ||
                crop.farm?.location;

            return locationMatches(
                location,
                region.location
            );
        }) || null;
    }


    // =====================================================
    // FETCH WEATHER FOR ONE REGION
    // =====================================================

    async function fetchRegionWeather(
        region,
        regions
    ) {
        const dashboardWeather =
            getDashboardWeatherForRegion(region, regions);

        const matchedWeather =
            normalizeWeather(dashboardWeather);

        if (matchedWeather) {
            // Never assign a differently named regional
            // observation to another region.
            return {
                weather: matchedWeather,
                message: ""
            };
        }

        const crop = findCropForRegion(region);

        if (!crop || !crop.id) {
            return {
                weather: null,
                message:
                    "No crop is linked to this region yet. The existing weather service retrieves location-based conditions through a crop recommendation request."
            };
        }

        try {
            const response = await apiRequest(
                `/crops/${encodeURIComponent(crop.id)}/recommendation`
            );

            const root = response?.data || response;

            const rawWeather =
                response?.weather ||
                root?.weather ||
                null;

            const weather = normalizeWeather(rawWeather);

            if (!weather) {
                return {
                    weather: null,
                    message:
                        "The weather service did not return usable current conditions for this location."
                };
            }

            return {
                weather,
                message: ""
            };
        } catch (error) {
            if (state.redirecting) {
                throw error;
            }

            console.warn(
                `Weather unavailable for ${region.location}:`,
                error.message
            );

            return {
                weather: null,
                message:
                    "Current weather could not be retrieved. Check the weather API configuration, the farm location and the backend logs."
            };
        }
    }


    // =====================================================
    // WEATHER SYMBOL
    // =====================================================

    function getWeatherSymbol(condition) {
        const value = String(condition || "").toLowerCase();

        if (
            value.includes("thunder") ||
            value.includes("storm")
        ) {
            return "ϟ";
        }

        if (
            value.includes("rain") ||
            value.includes("drizzle")
        ) {
            return "☂";
        }

        if (value.includes("snow")) {
            return "❄";
        }

        if (
            value.includes("cloud") ||
            value.includes("overcast")
        ) {
            return "☁";
        }

        if (
            value.includes("fog") ||
            value.includes("mist")
        ) {
            return "≋";
        }

        return "☼";
    }


    // =====================================================
    // RENDER WEATHER CARD
    // =====================================================

    function renderWeatherCard(region, result) {
        const weather = result.weather;
        const hasWeather = Boolean(weather);

        const farmCount = region.farms.length;

        const farmLabel =
            `${farmCount} registered farm${farmCount === 1 ? "" : "s"}`;

        const temperatureText =
            hasWeather && isNumber(weather.temperature)
                ? `${number(weather.temperature)}°C`
                : "—°C";

        const feelsLikeText =
            hasWeather && isNumber(weather.feelsLike)
                ? `Feels like ${number(weather.feelsLike)}°C`
                : hasWeather
                    ? "Latest available observation"
                    : "No current observation available";

        const conditionText =
            hasWeather
                ? titleCase(weather.condition || "Current conditions")
                : "Weather unavailable";

        const displayLocation =
            hasWeather && weather.location
                ? [weather.location, weather.country]
                    .filter(Boolean)
                    .join(", ")
                : region.location;

        const humidityText =
            hasWeather && isNumber(weather.humidity)
                ? `${number(weather.humidity, 0)}%`
                : "—";

        const windText =
            hasWeather && isNumber(weather.windSpeed)
                ? `${number(weather.windSpeed, 1)} m/s`
                : "—";

        const cloudsText =
            hasWeather && isNumber(weather.clouds)
                ? `${number(weather.clouds, 0)}%`
                : "—";

        const symbol = hasWeather
            ? getWeatherSymbol(weather.condition)
            : "☼";

        const footnote = hasWeather
            ? "Current conditions returned by the weather service. Actual field conditions may vary across the region."
            : (
                result.message ||
                "Weather data is not available for this region."
            );

        return `
            <article class="content-card weather-card weather-region-card">

                <div class="card-heading">
                    <div>
                        <span class="section-kicker">
                            REGIONAL WEATHER
                        </span>

                        <h2>${escapeHTML(region.location)}</h2>

                        <p>${escapeHTML(farmLabel)}</p>
                    </div>

                    <span
                        class="weather-symbol"
                        aria-hidden="true"
                    >${symbol}</span>
                </div>

                <div class="weather-location">
                    <span aria-hidden="true">⌖</span>
                    <span>${escapeHTML(displayLocation)}</span>
                </div>

                <div class="weather-main">

                    <div>
                        <span class="weather-condition">
                            ${escapeHTML(conditionText)}
                        </span>

                        <strong>${escapeHTML(temperatureText)}</strong>

                        <span class="weather-feels">
                            ${escapeHTML(feelsLikeText)}
                        </span>
                    </div>

                    <div class="weather-illustration" aria-hidden="true">
                        <span>${symbol}</span>
                        <i></i>
                        <b></b>
                    </div>

                </div>

                <div class="weather-details">

                    <div>
                        <span>Humidity</span>
                        <strong>${escapeHTML(humidityText)}</strong>
                    </div>

                    <div>
                        <span>Wind</span>
                        <strong>${escapeHTML(windText)}</strong>
                    </div>

                    <div>
                        <span>Cloud cover</span>
                        <strong>${escapeHTML(cloudsText)}</strong>
                    </div>

                </div>

                <p class="weather-footnote">
                    ${escapeHTML(footnote)}
                </p>

                <a
                    href="crop-intelligence.html"
                    class="weather-link"
                >
                    Open Crop Intelligence <span>→</span>
                </a>

            </article>
        `;
    }


    // =====================================================
    // EMPTY STATE
    // =====================================================

    function renderWeatherEmpty(
        title,
        message,
        buttonText = "Manage farms",
        href = "farms.html"
    ) {
        if (!elements.weatherRegions) return;

        elements.weatherRegions.innerHTML = `
            <article class="content-card">
                <div style="padding:25px;">
                    <div class="section-kicker">REGIONAL WEATHER</div>

                    <h2 style="
                        margin:8px 0;
                        font-family:Manrope,sans-serif;
                        font-size:16px;
                        color:#23432e;
                    ">${escapeHTML(title)}</h2>

                    <p style="
                        margin:0 0 17px;
                        color:#819085;
                        font-size:11px;
                        line-height:1.8;
                    ">${escapeHTML(message)}</p>

                    <a
                        class="button button-primary"
                        href="${href}"
                    >${escapeHTML(buttonText)} →</a>
                </div>
            </article>
        `;
    }


    // =====================================================
    // LOAD WEATHER FOR ALL REGISTERED REGIONS
    // =====================================================

    async function loadRegionalWeather() {
        if (state.loadingWeather || state.redirecting) {
            return;
        }

        state.loadingWeather = true;

        if (elements.refreshWeatherBtn) {
            elements.refreshWeatherBtn.disabled = true;
            elements.refreshWeatherBtn.textContent = "Refreshing...";
        }

        try {
            const regions = getRegions();

            if (!regions.length) {
                const farmsExist = state.farms.length > 0;

                renderWeatherEmpty(
                    farmsExist
                        ? "Farm locations needed"
                        : "No farms registered yet",

                    farmsExist
                        ? "Your registered farms do not have a recognized location. Open Farm Management and save the county, town or region for each farm so weather can be retrieved."
                        : "Register a farm and provide its location to start viewing regional weather.",

                    farmsExist
                        ? "Update farm locations"
                        : "Add your first farm",

                    "farms.html"
                );

                return;
            }

            if (elements.weatherRegions) {
                elements.weatherRegions.innerHTML = `
                    <div class="content-card weather-card">
                        <div class="loading-state">
                            <span class="loading-spinner"></span>
                            Retrieving current weather for your regions...
                        </div>
                    </div>
                `;
            }

            // One lookup per distinct region, not one lookup
            // for every farm located in the same area.
            const results = await Promise.all(
                regions.map(async region => ({
                    region,
                    result: await fetchRegionWeather(
                        region,
                        regions
                    )
                }))
            );

            if (state.redirecting) return;

            elements.weatherRegions.innerHTML =
                results.map(({ region, result }) =>
                    renderWeatherCard(region, result)
                ).join("");

            const successful = results.filter(
                item => Boolean(item.result.weather)
            ).length;

            if (successful === regions.length) {
                setText(
                    $("dataStatus"),
                    "Overview and regional weather loaded"
                );
            } else if (successful > 0) {
                setText(
                    $("dataStatus"),
                    "Some regional weather is unavailable"
                );
            } else {
                setText(
                    $("dataStatus"),
                    "Regional weather unavailable"
                );
            }

        } catch (error) {
            if (!state.redirecting) {
                console.error(
                    "Regional weather loading failed:",
                    error
                );

                renderWeatherEmpty(
                    "Unable to load regional weather",
                    error.message ||
                    "A connection error occurred while loading weather."
                );

                showToast(
                    "Weather could not be refreshed.",
                    "error"
                );
            }
        } finally {
            state.loadingWeather = false;

            if (elements.refreshWeatherBtn) {
                elements.refreshWeatherBtn.disabled = false;
                elements.refreshWeatherBtn.innerHTML =
                    'Refresh weather <span>↻</span>';
            }
        }
    }


    // =====================================================
    // LOAD ALL DASHBOARD DATA
    // =====================================================

    async function loadDashboard() {
        if (state.loading || state.redirecting) return;

        state.loading = true;

        setText(elements.dataStatus, "Loading overview");

        try {
            const [
                profileResult,
                dashboardResult,
                farmsResult,
                cropsResult
            ] = await Promise.allSettled([
                apiRequest("/auth/me"),
                apiRequest("/dashboard"),
                apiRequest("/farms"),
                apiRequest("/crops")
            ]);

            if (state.redirecting) return;

            const problems = [];

            // Farmer profile.
            if (profileResult.status === "fulfilled") {
                const response = profileResult.value || {};

                const user =
                    response.user ||
                    response.farmer ||
                    response.data?.user ||
                    response.data?.farmer ||
                    response.data ||
                    response;

                renderUser(user);
            } else {
                problems.push("profile");

                const cachedUser =
                    localStorage.getItem("smartAgriUser");

                if (cachedUser) {
                    try {
                        renderUser(JSON.parse(cachedUser));
                    } catch {
                        // Continue using the live API where possible.
                    }
                }
            }

            // Dashboard summary and any general weather
            // supplied by the existing dashboard endpoint.
            if (dashboardResult.status === "fulfilled") {
                state.dashboard = unwrapObject(
                    dashboardResult.value
                );

                localStorage.setItem(
                    "smartAgriDashboard",
                    JSON.stringify(state.dashboard)
                );
            } else {
                state.dashboard = {};
                problems.push("dashboard summary");
            }

            // Farm records.
            if (farmsResult.status === "fulfilled") {
                state.farms = extractList(
                    farmsResult.value,
                    "farms"
                );
            } else if (
                Array.isArray(state.dashboard.farms)
            ) {
                state.farms = state.dashboard.farms;
            } else {
                state.farms = [];
                problems.push("farms");
            }

            // Crop records.
            if (cropsResult.status === "fulfilled") {
                state.crops = extractList(
                    cropsResult.value,
                    "crops"
                );
            } else if (
                Array.isArray(state.dashboard.crops)
            ) {
                state.crops = state.dashboard.crops;
            } else {
                state.crops = [];
                problems.push("crops");
            }

            if (state.redirecting) return;

            renderOverview();

            if (problems.length) {
                console.warn(
                    "Some dashboard data could not load:",
                    problems
                );

                setText(
                    elements.dataStatus,
                    "Overview loaded with missing data"
                );

                showToast(
                    "Some overview information could not be loaded. Check the browser console.",
                    "error"
                );
            } else {
                setText(
                    elements.dataStatus,
                    "Overview loaded"
                );
            }

            await loadRegionalWeather();

        } finally {
            state.loading = false;
        }
    }


    // =====================================================
    // ACCOUNT DETAILS MODAL
    // =====================================================

    function openAccountModal() {
        if (!elements.accountModal) return;

        elements.accountModal.hidden = false;

        document.body.classList.add("modal-open");
    }

    function closeAccountModal() {
        if (!elements.accountModal) return;

        elements.accountModal.hidden = true;

        document.body.classList.remove("modal-open");
    }

    elements.settingsBtn?.addEventListener(
        "click",
        openAccountModal
    );

    elements.profileButton?.addEventListener(
        "click",
        openAccountModal
    );

    elements.logoutBtn?.addEventListener(
        "click",
        logout
    );

    elements.closeAccountModal?.addEventListener(
        "click",
        closeAccountModal
    );

    elements.accountDoneBtn?.addEventListener(
        "click",
        closeAccountModal
    );

    elements.accountModal?.addEventListener(
        "click",
        event => {
            if (event.target === elements.accountModal) {
                closeAccountModal();
            }
        }
    );

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeAccountModal();
        }
    });


    // =====================================================
    // NAVIGATION AND HORIZONTAL TAB HIGHLIGHTING
    // =====================================================

    document.querySelectorAll(
        "[data-scroll-target]"
    ).forEach(link => {
        link.addEventListener("click", event => {
            const targetId = link.dataset.scrollTarget;

            const target = $(targetId);

            if (!target) return;

            event.preventDefault();

            target.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });

            history.replaceState(
                null,
                "",
                `#${targetId}`
            );

            // Keep workspace tabs synchronized.
            document.querySelectorAll(
                ".workspace-tab"
            ).forEach(tab => {
                const active =
                    tab.dataset.scrollTarget === targetId;

                tab.classList.toggle("active", active);

                if (active) {
                    tab.setAttribute("aria-current", "page");
                } else {
                    tab.removeAttribute("aria-current");
                }
            });

            // Keep the icon rail synchronized.
            document.querySelectorAll(
                ".side-nav .nav-link[data-scroll-target]"
            ).forEach(item => {
                const active =
                    item.dataset.scrollTarget === targetId;

                item.classList.toggle("active", active);

                if (active) {
                    item.setAttribute("aria-current", "page");
                } else {
                    item.removeAttribute("aria-current");
                }
            });
        });
    });


    // =====================================================
    // REFRESH REGIONAL WEATHER
    // =====================================================

    elements.refreshWeatherBtn?.addEventListener(
        "click",
        async () => {
            await loadRegionalWeather();
        }
    );


    // =====================================================
    // STARTUP
    // =====================================================

    updateCurrentDate();

    if (!getToken()) {
        logout();
        return;
    }

    loadDashboard().catch(error => {
        if (state.redirecting) return;

        console.error(
            "Dashboard initialization failed:",
            error
        );

        setText(
            elements.dataStatus,
            "Unable to load dashboard"
        );

        renderWeatherEmpty(
            "Dashboard connection failed",
            error.message ||
            "Check that your API server is running and try again.",
            "Refresh dashboard",
            "dashboard.html"
        );

        showToast(
            error.message ||
            "Unable to load SmartAgri.",
            "error"
        );
    });
});