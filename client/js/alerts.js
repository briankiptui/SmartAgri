"use strict";

document.addEventListener("DOMContentLoaded", () => {

    const API_URL = "http://localhost:5000/api";

    const $ = id => document.getElementById(id);

    const elements = {
        farmerAvatar: $("farmerAvatar"),
        farmerName: $("farmerName"),
        farmerMeta: $("farmerMeta"),

        connectionStatus: $("connectionStatus"),

        sidebarAlertCount: $("sidebarAlertCount"),

        totalAlerts: $("totalAlerts"),
        totalAlertsNote: $("totalAlertsNote"),
        highAlerts: $("highAlerts"),
        otherAlerts: $("otherAlerts"),
        dataStatus: $("dataStatus"),
        lastUpdated: $("lastUpdated"),

        refreshButton: $("refreshAlertsBtn"),

        search: $("alertSearch"),
        severityFilter: $("severityFilter"),
        clearFiltersButton: $("clearFiltersBtn"),

        alertList: $("alertList"),
        recordCount: $("recordCount"),
        listFooterText: $("listFooterText"),

        pageMessage: $("pageMessage"),

        settingsButton: $("settingsBtn"),
        logoutButton: $("logoutBtn")
    };

    const state = {
        user: null,
        alerts: [],
        loading: false,
        redirecting: false,
        lastUpdated: null
    };


    // --------------------------------------------------
    // AUTHENTICATION
    // --------------------------------------------------

    function getToken() {
        return (
            localStorage.getItem("smartAgriToken") ||
            localStorage.getItem("token")
        );
    }


    function clearSession() {
        [
            "smartAgriToken",
            "smartAgriUser",
            "smartAgriFarmerId",
            "smartAgriDashboard",
            "token",
            "user",
            "smartAgriCurrentSection"
        ].forEach(key => {
            localStorage.removeItem(key);
        });
    }


    function logout() {
        if (state.redirecting) {
            return;
        }

        state.redirecting = true;

        clearSession();

        window.location.href = "login.html";
    }


    function loadUser() {
        const storedUser =
            localStorage.getItem("smartAgriUser") ||
            localStorage.getItem("user");

        if (!storedUser) {
            return;
        }

        try {
            state.user = JSON.parse(storedUser);
        } catch (error) {
            console.warn(
                "Could not parse stored farmer details.",
                error
            );
        }

        const user = state.user || {};

        const name =
            user.fullName ||
            user.full_name ||
            user.name ||
            user.username ||
            "Farmer";

        const role =
            user.role ||
            "Farmer account";

        setText(elements.farmerName, name);
        setText(elements.farmerMeta, titleCase(role));

        if (elements.farmerAvatar) {
            elements.farmerAvatar.textContent =
                getInitials(name);
        }
    }


    function getInitials(value) {
        const words = String(value || "Farmer")
            .trim()
            .split(/\s+/)
            .filter(Boolean);

        if (!words.length) {
            return "F";
        }

        return words
            .slice(0, 2)
            .map(word => word.charAt(0))
            .join("")
            .toUpperCase();
    }


    // --------------------------------------------------
    // API REQUEST
    // --------------------------------------------------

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
            response = await fetch(
                `${API_URL}${endpoint}`,
                {
                    ...options,

                    headers: {
                        Accept: "application/json",
                        ...(options.headers || {}),
                        Authorization: `Bearer ${token}`
                    },

                    signal:
                        options.signal ||
                        AbortSignal.timeout(15000)
                }
            );

        } catch (error) {

            if (error.name === "TimeoutError") {
                throw new Error(
                    "The request timed out. Check your backend and try again."
                );
            }

            throw new Error(
                "Cannot connect to SmartAgri. Make sure the backend is running on port 5000."
            );
        }


        let data = {};

        try {
            data = await response.json();
        } catch {
            // Handle non-JSON error responses below.
        }


        if (response.status === 401) {
            logout();

            throw new Error(
                "Your session has expired. Please log in again."
            );
        }


        if (!response.ok || data.success === false) {
            throw new Error(
                data.message ||
                `The request failed with status ${response.status}.`
            );
        }

        return data;
    }


    // --------------------------------------------------
    // GENERAL HELPERS
    // --------------------------------------------------

    function setText(element, value, fallback = "—") {
        if (!element) {
            return;
        }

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


    function titleCase(value) {
        return String(value || "")
            .replace(/[_-]+/g, " ")
            .replace(/\b\w/g, letter => letter.toUpperCase());
    }


    function normaliseSeverity(alert) {
        const raw = String(
            alert.severity ||
            alert.level ||
            alert.priority ||
            alert.riskLevel ||
            alert.risk_level ||
            ""
        ).trim().toLowerCase();

        if (
            raw.includes("critical") ||
            raw.includes("high") ||
            raw.includes("danger") ||
            raw.includes("urgent")
        ) {
            return "high";
        }

        if (
            raw.includes("medium") ||
            raw.includes("moderate")
        ) {
            return "medium";
        }

        if (
            raw.includes("low") ||
            raw.includes("minor")
        ) {
            return "low";
        }

        if (
            raw.includes("info") ||
            raw.includes("notice")
        ) {
            return "low";
        }

        return "unknown";
    }


    function severityLabel(alert) {
        const raw = String(
            alert.severity ||
            alert.level ||
            alert.priority ||
            alert.riskLevel ||
            alert.risk_level ||
            ""
        ).trim();

        if (!raw) {
            return "Unspecified";
        }

        return titleCase(raw);
    }


    function formatDate(value) {
        if (!value) {
            return "";
        }

        const parsed = new Date(value);

        if (Number.isNaN(parsed.getTime())) {
            return String(value);
        }

        return parsed.toLocaleString("en-KE", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }


    function getAlertDate(alert) {
        return (
            alert.created_at ||
            alert.createdAt ||
            alert.timestamp ||
            alert.date ||
            alert.updated_at ||
            alert.updatedAt ||
            ""
        );
    }


    function getAlertTitle(alert) {
        return (
            alert.title ||
            alert.cropName ||
            alert.crop_name ||
            alert.farm_name ||
            alert.farmName ||
            alert.farm ||
            alert.type ||
            "Farm advisory"
        );
    }


    function getAlertMessage(alert) {
        return (
            alert.message ||
            alert.description ||
            alert.details ||
            alert.recommendation ||
            alert.advice ||
            "Review the recorded alert details and investigate if necessary."
        );
    }


    function getFarmName(alert) {
        if (typeof alert.farm === "object" && alert.farm !== null) {
            return (
                alert.farm.name ||
                alert.farm.farm_name ||
                ""
            );
        }

        return (
            alert.farmName ||
            alert.farm_name ||
            alert.farm ||
            ""
        );
    }


    function getCropName(alert) {
        if (typeof alert.crop === "object" && alert.crop !== null) {
            return (
                alert.crop.name ||
                alert.crop.crop_name ||
                ""
            );
        }

        return (
            alert.cropName ||
            alert.crop_name ||
            alert.crop ||
            ""
        );
    }


    function showMessage(message, tone = "normal") {
        if (!elements.pageMessage) {
            return;
        }

        elements.pageMessage.textContent = message;
        elements.pageMessage.className = "page-message";

        if (tone === "error") {
            elements.pageMessage.classList.add("error");
        }

        elements.pageMessage.hidden = !message;
    }


    // --------------------------------------------------
    // SVG ICONS
    // --------------------------------------------------

    function getAlertIcon(severity) {
        if (severity === "high") {
            return `
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 3 22 20H2L12 3Z"/>
                    <path d="M12 9v5"/>
                    <circle cx="12" cy="17" r=".8"
                        fill="currentColor"/>
                </svg>
            `;
        }

        if (severity === "medium") {
            return `
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="9"/>
                    <path d="M12 7v5"/>
                    <path d="M12 16h.01"/>
                </svg>
            `;
        }

        if (severity === "low") {
            return `
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="9"/>
                    <path d="M12 11v5"/>
                    <path d="M12 8h.01"/>
                </svg>
            `;
        }

        return `
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3 4 7v5c0 5 3.5 8 8 9 4.5-1 8-4 8-9V7l-8-4Z"/>
                <path d="M12 8v4"/>
                <path d="M12 15h.01"/>
            </svg>
        `;
    }


    function getDateIcon() {
        return `
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9"/>
                <path d="M12 7v5l3 2"/>
            </svg>
        `;
    }


    function getLocationIcon() {
        return `
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/>
                <circle cx="12" cy="10" r="2.5"/>
            </svg>
        `;
    }


    function getArrowIcon() {
        return `
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14"/>
                <path d="m13 6 6 6-6 6"/>
            </svg>
        `;
    }


    // --------------------------------------------------
    // LOAD ALERT DATA
    // --------------------------------------------------

    async function loadAlerts() {

        if (state.loading) {
            return;
        }

        state.loading = true;

        elements.refreshButton.disabled = true;

        elements.refreshButton.innerHTML = `
            <span class="loading-spinner"
                style="width:15px;height:15px;border-width:2px;">
            </span>
            <span>Refreshing...</span>
        `;

        setText(elements.connectionStatus, "CONNECTING");

        showMessage("");

        if (elements.alertList) {
            elements.alertList.innerHTML = `
                <div class="loading-state">
                    <span class="loading-spinner"></span>
                    <span>Loading available alert records...</span>
                </div>
            `;
        }

        try {

            const result = await apiRequest("/dashboard");

            /*
             * Existing SmartAgri dashboard data includes an alerts array.
             * Only display records returned by the API.
             * Do not generate fake alert records here.
             */

            const dashboard =
                result.dashboard ||
                result.data ||
                result;

            const alerts = Array.isArray(dashboard.alerts)
                ? dashboard.alerts
                : [];

            state.alerts = alerts;

            state.lastUpdated = new Date();

            renderSummary();

            renderAlerts();

            setText(elements.connectionStatus, "SYSTEM ONLINE");

            setText(elements.dataStatus, "Connected");

            setText(
                elements.lastUpdated,
                `Updated ${state.lastUpdated.toLocaleTimeString(
                    "en-KE",
                    {
                        hour: "2-digit",
                        minute: "2-digit"
                    }
                )}`
            );

        } catch (error) {

            console.error("SmartAgri alerts error:", error);

            setText(elements.connectionStatus, "CONNECTION ISSUE");

            setText(elements.dataStatus, "Unavailable");

            setText(elements.totalAlerts, "—");
            setText(elements.highAlerts, "—");
            setText(elements.otherAlerts, "—");

            setText(
                elements.totalAlertsNote,
                "Unable to retrieve alert records"
            );

            setText(
                elements.lastUpdated,
                "Request failed"
            );

            if (elements.alertList) {
                elements.alertList.innerHTML = `
                    <div class="empty-state">
                        <span class="empty-state-icon">
                            ${getAlertIcon("high")}
                        </span>

                        <div>
                            <h3>Unable to load alerts</h3>

                            <p>
                                ${escapeHTML(error.message)}
                            </p>

                            <p>
                                Check that the SmartAgri backend is running
                                and that you are logged in.
                            </p>

                            <button
                                type="button"
                                class="button button-outline"
                                id="retryAlertsBtn"
                                style="margin-top:13px;"
                            >
                                Try again
                            </button>
                        </div>
                    </div>
                `;

                $("retryAlertsBtn")?.addEventListener(
                    "click",
                    loadAlerts
                );
            }

            setText(elements.recordCount, "Unavailable");

            setText(
                elements.listFooterText,
                "Alert records could not be retrieved."
            );

            showMessage(
                "The alert request failed. No conclusion about farm health can be drawn from unavailable data.",
                "error"
            );

        } finally {

            state.loading = false;

            elements.refreshButton.disabled = false;

            elements.refreshButton.innerHTML = `
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20 7v5h-5"/>
                    <path d="M4 17v-5h5"/>
                    <path d="M5.6 9A7 7 0 0 1 17.5 6L20 12"/>
                    <path d="M4 12l2.5 6A7 7 0 0 0 18.4 15"/>
                </svg>
                <span>Refresh alerts</span>
            `;
        }
    }


    // --------------------------------------------------
    // SUMMARY CARDS
    // --------------------------------------------------

    function renderSummary() {

        const total = state.alerts.length;

        const high = state.alerts.filter(alert => {
            const severity = normaliseSeverity(alert);

            return severity === "high";
        }).length;

        const other = total - high;

        setText(elements.totalAlerts, total);
        setText(elements.highAlerts, high);
        setText(elements.otherAlerts, other);

        setText(
            elements.totalAlertsNote,
            total === 1
                ? "1 alert record returned"
                : `${total} alert records returned`
        );

        setText(
            elements.sidebarAlertCount,
            total > 99 ? "99+" : total
        );

        if (total === 0) {
            setText(elements.dataStatus, "No records");
        } else {
            setText(elements.dataStatus, "Connected");
        }
    }


    // --------------------------------------------------
    // RENDER ALERT RECORDS
    // --------------------------------------------------

    function renderAlerts() {

        const query = String(
            elements.search.value || ""
        ).trim().toLowerCase();

        const selectedSeverity =
            elements.severityFilter.value;

        const filteredAlerts = state.alerts.filter(alert => {

            const severity = normaliseSeverity(alert);

            const searchText = [
                getAlertTitle(alert),
                getAlertMessage(alert),
                getFarmName(alert),
                getCropName(alert),
                severityLabel(alert),
                alert.type || ""
            ].join(" ").toLowerCase();

            const matchesSearch =
                !query || searchText.includes(query);

            const matchesSeverity =
                selectedSeverity === "all" ||
                (
                    selectedSeverity === "unknown" &&
                    severity === "unknown"
                ) ||
                severity === selectedSeverity;

            return matchesSearch && matchesSeverity;
        });


        const sortedAlerts = [...filteredAlerts].sort((a, b) => {

            const firstDate = Date.parse(getAlertDate(a)) || 0;
            const secondDate = Date.parse(getAlertDate(b)) || 0;

            return secondDate - firstDate;
        });


        setText(
            elements.recordCount,
            `${sortedAlerts.length} ${
                sortedAlerts.length === 1
                    ? "record"
                    : "records"
            }`
        );


        if (!sortedAlerts.length) {

            const noSourceAlerts = state.alerts.length === 0;

            elements.alertList.innerHTML = noSourceAlerts
                ? `
                    <div class="empty-state">
                        <span class="empty-state-icon">
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M12 3v18"/>
                                <path d="M3 12h18"/>
                                <circle cx="12" cy="12" r="9"/>
                            </svg>
                        </span>

                        <div>
                            <h3>No alert records returned</h3>

                            <p>
                                The dashboard API did not return any alert
                                records. This does not confirm that every
                                crop is healthy; continue checking your
                                farms and crops.
                            </p>

                            <a href="crop-intelligence.html">
                                Check Crop Intelligence
                                <span aria-hidden="true">→</span>
                            </a>
                        </div>
                    </div>
                `
                : `
                    <div class="empty-state">
                        <span class="empty-state-icon">
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <circle cx="11" cy="11" r="7"/>
                                <path d="m16 16 5 5"/>
                            </svg>
                        </span>

                        <div>
                            <h3>No matching alerts</h3>

                            <p>
                                Try changing the search term or selected
                                priority to find other records.
                            </p>
                        </div>
                    </div>
                `;

            setText(
                elements.listFooterText,
                noSourceAlerts
                    ? "No alert records were supplied by the current API response."
                    : "No records match the current filters."
            );

            return;
        }


        elements.alertList.innerHTML = sortedAlerts
            .map((alert, index) => renderAlertRecord(alert, index))
            .join("");


        setText(
            elements.listFooterText,
            `Showing ${sortedAlerts.length} of ${state.alerts.length} returned alert records.`
        );
    }


    function renderAlertRecord(alert, index) {

        const severity = normaliseSeverity(alert);

        const title = getAlertTitle(alert);

        const message = getAlertMessage(alert);

        const farm = getFarmName(alert);

        const crop = getCropName(alert);

        const date = formatDate(getAlertDate(alert));

        const badgeClass =
            severity === "high"
                ? "badge-high"
                : severity === "medium"
                    ? "badge-medium"
                    : severity === "low"
                        ? "badge-low"
                        : "badge-unknown";

        const iconClass =
            severity === "high"
                ? "severity-high"
                : severity === "medium"
                    ? "severity-medium"
                    : severity === "low"
                        ? "severity-low"
                        : "";

        const metaParts = [];

        if (farm) {
            metaParts.push(`
                <span>
                    ${getLocationIcon()}
                    ${escapeHTML(farm)}
                </span>
            `);
        }

        if (crop) {
            metaParts.push(`
                <span>
                    ${escapeHTML(crop)}
                </span>
            `);
        }

        if (date) {
            metaParts.push(`
                <span>
                    ${getDateIcon()}
                    ${escapeHTML(date)}
                </span>
            `);
        }

        const headingId = `alert-heading-${index}`;

        return `
            <article
                class="alert-record"
                aria-labelledby="${headingId}"
            >

                <span class="alert-symbol ${iconClass}">
                    ${getAlertIcon(severity)}
                </span>

                <div class="alert-main">

                    <div class="alert-title-row">

                        <h3 id="${headingId}">
                            ${escapeHTML(title)}
                        </h3>

                        <span class="severity-badge ${badgeClass}">
                            ${escapeHTML(severityLabel(alert))}
                        </span>

                    </div>

                    <p class="alert-message">
                        ${escapeHTML(message)}
                    </p>

                    ${
                        metaParts.length
                            ? `
                                <div class="alert-meta">
                                    ${metaParts.join("")}
                                </div>
                            `
                            : ""
                    }

                </div>

                <a
                    class="alert-action"
                    href="crop-intelligence.html"
                    aria-label="Open Crop Intelligence to investigate this alert"
                >
                    Investigate
                    ${getArrowIcon()}
                </a>

            </article>
        `;
    }


    // --------------------------------------------------
    // FILTER EVENTS
    // --------------------------------------------------

    elements.search.addEventListener(
        "input",
        renderAlerts
    );


    elements.severityFilter.addEventListener(
        "change",
        renderAlerts
    );


    elements.clearFiltersButton.addEventListener(
        "click",
        () => {
            elements.search.value = "";
            elements.severityFilter.value = "all";

            renderAlerts();

            elements.search.focus();
        }
    );


    elements.refreshButton.addEventListener(
        "click",
        loadAlerts
    );


    // --------------------------------------------------
    // SETTINGS AND LOGOUT
    // --------------------------------------------------

    elements.logoutButton.addEventListener(
        "click",
        logout
    );


    elements.settingsButton.addEventListener(
        "click",
        () => {
            showMessage(
                "Account settings are not yet connected to this page."
            );
        }
    );


    // --------------------------------------------------
    // START PAGE
    // --------------------------------------------------

    loadUser();

    if (!getToken()) {
        logout();
        return;
    }

    loadAlerts();

});