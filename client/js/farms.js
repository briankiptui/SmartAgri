"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const API_URL = "http://localhost:5000/api";
    const $ = id => document.getElementById(id);

    const state = {
        farms: [],
        loading: false,
        saving: false,
        redirecting: false,
        toastTimer: null
    };

    const elements = {
        currentDate: $("currentDate"),
        headerUserName: $("headerUserName"),
        headerAvatar: $("headerAvatar"),
        headerUserRole: $("headerUserRole"),

        totalFarms: $("totalFarms"),
        totalLand: $("totalLand"),
        soilTypes: $("soilTypes"),
        farmCountLabel: $("farmCountLabel"),
        farmsContainer: $("farmsContainer"),

        farmSearch: $("farmSearch"),
        farmSort: $("farmSort"),

        openAddFarmBtn: $("openAddFarmBtn"),
        farmModal: $("farmModal"),
        farmModalTitle: $("farmModalTitle"),
        farmForm: $("farmForm"),
        farmId: $("farmId"),
        farmName: $("farmName"),
        farmLocation: $("farmLocation"),
        farmSize: $("farmSize"),
        farmSizeUnit: $("farmSizeUnit"),
        soilType: $("soilType"),
        farmFormMessage: $("farmFormMessage"),
        closeFarmModal: $("closeFarmModal"),
        cancelFarmBtn: $("cancelFarmBtn"),
        saveFarmBtn: $("saveFarmBtn"),

        settingsBtn: $("settingsBtn"),
        profileButton: $("profileButton"),
        logoutBtn: $("logoutBtn"),

        toast: $("farmsToast")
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
    // API HELPER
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
                    "The server took too long to respond."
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
            // Handle a non-JSON response.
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
                `Request failed (${response.status}).`
            );

            error.status = response.status;

            throw error;
        }

        return data;
    }


    // =====================================================
    // GENERAL HELPERS
    // =====================================================

    function escapeHTML(value) {
        return String(value ?? "").replace(
            /[&<>"']/g,
            char => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[char]
        );
    }

    function setText(element, value, fallback = "—") {
        if (!element) return;

        element.textContent =
            value === null ||
            value === undefined ||
            value === ""
                ? fallback
                : String(value);
    }

    function number(value, digits = 2) {
        const parsed = Number(value);

        return Number.isFinite(parsed)
            ? parsed.toLocaleString("en-KE", {
                maximumFractionDigits: digits
            })
            : "0";
    }

    function showToast(message, type = "success") {
        if (!elements.toast) return;

        elements.toast.textContent = message;
        elements.toast.className = `toast show ${type}`;

        clearTimeout(state.toastTimer);

        state.toastTimer = setTimeout(() => {
            elements.toast.className = "toast";
        }, 3500);
    }

    function setFormMessage(message, type = "error") {
        if (!elements.farmFormMessage) return;

        elements.farmFormMessage.textContent = message || "";
        elements.farmFormMessage.className = "form-message";

        if (message) {
            elements.farmFormMessage.classList.add(type);
        }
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
    // RESPONSE NORMALIZATION
    // =====================================================

    function extractFarms(response) {
        if (Array.isArray(response)) {
            return response;
        }

        if (!response || typeof response !== "object") {
            return [];
        }

        if (Array.isArray(response.farms)) {
            return response.farms;
        }

        if (Array.isArray(response.data?.farms)) {
            return response.data.farms;
        }

        if (Array.isArray(response.data)) {
            return response.data;
        }

        if (Array.isArray(response.data?.data)) {
            return response.data.data;
        }

        return [];
    }

    function farmName(farm) {
        return (
            farm.farm_name ||
            farm.name ||
            "Unnamed farm"
        );
    }

    function farmLocation(farm) {
        return (
            farm.location ||
            farm.region ||
            "Location not recorded"
        );
    }

    function farmSoil(farm) {
        return (
            farm.soil_type ||
            farm.soilType ||
            ""
        );
    }

    function farmSize(farm) {
        const value = Number(farm.size);

        if (
            farm.size === null ||
            farm.size === undefined ||
            farm.size === "" ||
            !Number.isFinite(value) ||
            value < 0
        ) {
            return null;
        }

        return value;
    }

    function farmUnit(farm) {
        return String(
            farm.size_unit ||
            farm.sizeUnit ||
            "acres"
        ).toLowerCase();
    }

    function farmAreaInAcres(farm) {
        const size = farmSize(farm);

        if (size === null) return null;

        const unit = farmUnit(farm);

        if (
            unit === "hectare" ||
            unit === "hectares" ||
            unit === "ha"
        ) {
            return size * 2.47105;
        }

        if (
            unit === "acre" ||
            unit === "acres" ||
            unit === "ac"
        ) {
            return size;
        }

        return null;
    }

    function formatFarmArea(farm) {
        const size = farmSize(farm);

        if (size === null) {
            return "Area not recorded";
        }

        const unit = farmUnit(farm);

        if (
            unit === "hectare" ||
            unit === "hectares" ||
            unit === "ha"
        ) {
            return `${number(size)} ha`;
        }

        if (
            unit === "acre" ||
            unit === "acres" ||
            unit === "ac"
        ) {
            return `${number(size)} ac`;
        }

        return `${number(size)} ${unit}`;
    }


    // =====================================================
    // FARMER PROFILE
    // =====================================================

    function renderUser(user) {
        if (!user || typeof user !== "object") {
            return;
        }

        const name =
            user.full_name ||
            user.fullName ||
            user.name ||
            "Farmer";

        const role = user.role || "Farmer";

        setText(elements.headerUserName, name);

        setText(
            elements.headerUserRole,
            role.replace(/\b\w/g, letter => letter.toUpperCase())
        );

        setText(
            elements.headerAvatar,
            String(name).trim().charAt(0).toUpperCase() || "F"
        );

        localStorage.setItem(
            "smartAgriUser",
            JSON.stringify(user)
        );
    }

    async function loadUserProfile() {
        const cachedUser = localStorage.getItem("smartAgriUser");

        if (cachedUser) {
            try {
                renderUser(JSON.parse(cachedUser));
            } catch {
                // Continue to retrieve the live profile.
            }
        }

        try {
            const response = await apiRequest("/auth/me");

            const user =
                response.user ||
                response.farmer ||
                response.data?.user ||
                response.data?.farmer ||
                response.data ||
                response;

            renderUser(user);
        } catch (error) {
            if (!state.redirecting) {
                console.warn(
                    "Could not refresh the farmer profile:",
                    error.message
                );
            }
        }
    }


    // =====================================================
    // SUMMARY STATISTICS
    // =====================================================

    function renderSummary() {
        setText(
            elements.totalFarms,
            state.farms.length
        );

        setText(
            elements.farmCountLabel,
            `${state.farms.length} farm${state.farms.length === 1 ? "" : "s"}`
        );

        let totalAcres = 0;

        state.farms.forEach(farm => {
            const acres = farmAreaInAcres(farm);

            if (acres !== null) {
                totalAcres += acres;
            }
        });

        setText(
            elements.totalLand,
            `${number(totalAcres)} ac`
        );

        const recordedSoilTypes = new Set(
            state.farms
                .map(farmSoil)
                .map(soil => soil.trim().toLowerCase())
                .filter(Boolean)
        );

        setText(
            elements.soilTypes,
            recordedSoilTypes.size
        );
    }


    // =====================================================
    // SORT FARMS
    // =====================================================

    function getSortedFilteredFarms() {
        const query = String(
            elements.farmSearch?.value || ""
        ).trim().toLowerCase();

        const sort = elements.farmSort?.value || "newest";

        const farms = state.farms.filter(farm => {
            const searchable = [
                farmName(farm),
                farmLocation(farm),
                farmSoil(farm),
                farm.id
            ].join(" ").toLowerCase();

            return searchable.includes(query);
        });

        const toTimestamp = farm => {
            const date =
                farm.created_at ||
                farm.createdAt ||
                farm.created_date ||
                "";

            const timestamp = Date.parse(date);

            if (Number.isFinite(timestamp)) {
                return timestamp;
            }

            return Number(farm.id) || 0;
        };

        farms.sort((a, b) => {
            if (sort === "name") {
                return farmName(a).localeCompare(farmName(b));
            }

            if (sort === "largest") {
                return (
                    (farmAreaInAcres(b) ?? -1) -
                    (farmAreaInAcres(a) ?? -1)
                );
            }

            if (sort === "smallest") {
                const areaA = farmAreaInAcres(a);
                const areaB = farmAreaInAcres(b);

                if (areaA === null) return 1;
                if (areaB === null) return -1;

                return areaA - areaB;
            }

            // Newest ID/date first.
            return toTimestamp(b) - toTimestamp(a);
        });

        return farms;
    }


    // =====================================================
    // RENDER FARM CARDS
    // =====================================================

    function renderFarms() {
        if (!elements.farmsContainer) return;

        const farms = getSortedFilteredFarms();

        if (!state.farms.length) {
            elements.farmsContainer.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">▤</div>

                    <div>
                        <h3>You haven't added a farm yet</h3>

                        <p>
                            Start by registering your first farm.
                            You can then manage its area, location and
                            soil information from this page.
                        </p>

                        <button
                            type="button"
                            class="primary-button"
                            data-farm-action="add"
                        >
                            <span>＋</span>
                            Add your first farm
                        </button>
                    </div>
                </div>
            `;

            return;
        }

        if (!farms.length) {
            elements.farmsContainer.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">⌕</div>

                    <div>
                        <h3>No matching farms</h3>

                        <p>
                            Try another search term or clear the search
                            to show all your registered farms.
                        </p>

                        <button
                            type="button"
                            class="secondary-button"
                            data-farm-action="clear-search"
                        >
                            Clear search
                        </button>
                    </div>
                </div>
            `;

            return;
        }

        elements.farmsContainer.innerHTML = farms.map(farm => {
            const id = Number(farm.id);

            if (!Number.isSafeInteger(id) || id <= 0) {
                return "";
            }

            const name = farmName(farm);
            const location = farmLocation(farm);
            const area = formatFarmArea(farm);
            const soil = farmSoil(farm) || "Not recorded";

            return `
                <article class="farm-card" data-farm-id="${id}">

                    <div class="farm-card-visual">

                        <span class="farm-visual-icon" aria-hidden="true">
                            ▤
                        </span>

                        <span class="farm-status">Registered</span>

                    </div>

                    <div class="farm-card-content">

                        <div class="farm-card-topline">

                            <div>
                                <h3>${escapeHTML(name)}</h3>

                                <p class="farm-card-location">
                                    <span aria-hidden="true">⌖</span>
                                    ${escapeHTML(location)}
                                </p>
                            </div>

                            <span class="farm-id">
                                #${id}
                            </span>

                        </div>

                        <div class="farm-details">

                            <div class="farm-detail">
                                <span class="farm-detail-label">
                                    LAND AREA
                                </span>

                                <strong class="farm-detail-value">
                                    ${escapeHTML(area)}
                                </strong>
                            </div>

                            <div class="farm-detail">
                                <span class="farm-detail-label">
                                    SOIL TYPE
                                </span>

                                <strong class="farm-detail-value">
                                    ${escapeHTML(soil)}
                                </strong>
                            </div>

                        </div>

                        <div class="farm-card-actions">

                            <button
                                type="button"
                                class="farm-action-btn"
                                data-farm-action="edit"
                                data-farm-id="${id}"
                            >
                                ✎ Edit farm
                            </button>

                            <button
                                type="button"
                                class="farm-action-btn danger delete-button"
                                data-farm-action="delete"
                                data-farm-id="${id}"
                            >
                                Delete
                            </button>

                        </div>

                    </div>

                </article>
            `;
        }).join("");
    }


    // =====================================================
    // LOAD FARMS
    // =====================================================

    async function loadFarms() {
        if (state.loading || state.redirecting) return;

        state.loading = true;

        elements.farmsContainer.innerHTML = `
            <div class="loading-state">
                <span class="loading-spinner"></span>
                Loading your registered farms...
            </div>
        `;

        try {
            const response = await apiRequest("/farms");

            state.farms = extractFarms(response);

            renderSummary();
            renderFarms();

        } catch (error) {
            if (state.redirecting) return;

            console.error("Farm loading error:", error);

            elements.farmsContainer.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">!</div>

                    <div>
                        <h3>We couldn't load your farms</h3>

                        <p>${escapeHTML(error.message)}</p>

                        <button
                            type="button"
                            class="primary-button"
                            data-farm-action="retry"
                        >
                            Try again
                        </button>
                    </div>
                </div>
            `;

            showToast(
                error.message || "Unable to load your farms.",
                "error"
            );
        } finally {
            state.loading = false;
        }
    }


    // =====================================================
    // OPEN / CLOSE FARM MODAL
    // =====================================================

    function openFarmModal(farm = null) {
        elements.farmForm.reset();

        setFormMessage("");

        elements.farmId.value = farm?.id || "";
        elements.farmName.value =
            farm?.farm_name || farm?.name || "";

        elements.farmLocation.value =
            farm?.location || "";

        elements.farmSize.value =
            farm?.size ?? "";

        elements.farmSizeUnit.value =
            farm?.size_unit ||
            farm?.sizeUnit ||
            "acres";

        elements.soilType.value =
            farm?.soil_type ||
            farm?.soilType ||
            "";

        const editing = Boolean(farm);

        setText(
            elements.farmModalTitle,
            editing ? "Edit farm details" : "Add a new farm"
        );

        setText(
            elements.saveFarmBtn,
            editing ? "Update farm" : "Save farm"
        );

        elements.farmModal.classList.remove("hidden");
        elements.farmModal.setAttribute("aria-hidden", "false");

        document.body.classList.add("modal-open");

        window.setTimeout(() => {
            elements.farmName.focus();
        }, 50);
    }

    function closeFarmModal() {
        elements.farmModal.classList.add("hidden");
        elements.farmModal.setAttribute("aria-hidden", "true");

        document.body.classList.remove("modal-open");

        elements.farmForm.reset();
        elements.farmId.value = "";

        setFormMessage("");
        setText(elements.saveFarmBtn, "Save farm");
    }

    function getFarmById(id) {
        return state.farms.find(
            farm => String(farm.id) === String(id)
        );
    }


    // =====================================================
    // ADD / EDIT FARM
    // =====================================================

    async function saveFarm(event) {
        event.preventDefault();

        if (state.saving) return;

        const farmId = elements.farmId.value.trim();

        const name = elements.farmName.value.trim();
        const location = elements.farmLocation.value.trim();
        const sizeText = elements.farmSize.value;
        const size = Number(sizeText);

        if (!name || !location || sizeText === "") {
            setFormMessage(
                "Please complete the farm name, location and size.",
                "error"
            );
            return;
        }

        if (!Number.isFinite(size) || size <= 0) {
            setFormMessage(
                "Farm size must be greater than zero.",
                "error"
            );
            return;
        }

        const body = {
            farm_name: name,
            location,
            size,
            size_unit: elements.farmSizeUnit.value,
            soil_type: elements.soilType.value || null
        };

        state.saving = true;

        elements.saveFarmBtn.disabled = true;

        setText(
            elements.saveFarmBtn,
            farmId ? "Updating..." : "Saving..."
        );

        setFormMessage("");

        try {
            if (farmId) {
                await apiRequest(
                    `/farms/${encodeURIComponent(farmId)}`,
                    {
                        method: "PUT",
                        body: JSON.stringify(body)
                    }
                );

                showToast("Farm updated successfully.");
            } else {
                await apiRequest("/farms", {
                    method: "POST",
                    body: JSON.stringify(body)
                });

                showToast("Farm added successfully.");
            }

            closeFarmModal();

            await loadFarms();

        } catch (error) {
            if (state.redirecting) return;

            console.error("Saving farm failed:", error);

            setFormMessage(
                error.message || "Unable to save the farm.",
                "error"
            );
        } finally {
            state.saving = false;

            elements.saveFarmBtn.disabled = false;

            setText(
                elements.saveFarmBtn,
                elements.farmId.value
                    ? "Update farm"
                    : "Save farm"
            );
        }
    }


    // =====================================================
    // DELETE FARM
    // =====================================================

    async function deleteFarm(id) {
        const farm = getFarmById(id);

        if (!farm) {
            showToast("The farm record could not be found.", "error");
            return;
        }

        const name = farmName(farm);

        const confirmed = window.confirm(
            `Delete "${name}"?\n\nThis action cannot be undone.`
        );

        if (!confirmed) return;

        try {
            await apiRequest(
                `/farms/${encodeURIComponent(id)}`,
                {
                    method: "DELETE"
                }
            );

            showToast("Farm deleted successfully.");

            await loadFarms();

        } catch (error) {
            if (state.redirecting) return;

            console.error("Deleting farm failed:", error);

            showToast(
                error.message || "Unable to delete the farm.",
                "error"
            );
        }
    }


    // =====================================================
    // SEARCH AND SORT
    // =====================================================

    elements.farmSearch?.addEventListener(
        "input",
        renderFarms
    );

    elements.farmSort?.addEventListener(
        "change",
        renderFarms
    );


    // =====================================================
    // EVENT HANDLERS
    // =====================================================

    elements.openAddFarmBtn?.addEventListener(
        "click",
        () => openFarmModal()
    );

    elements.closeFarmModal?.addEventListener(
        "click",
        closeFarmModal
    );

    elements.cancelFarmBtn?.addEventListener(
        "click",
        closeFarmModal
    );

    elements.farmForm?.addEventListener(
        "submit",
        saveFarm
    );

    elements.farmModal?.addEventListener(
        "click",
        event => {
            if (event.target.matches("[data-close-modal]")) {
                closeFarmModal();
            }
        }
    );

    // Event delegation for dynamically rendered farm cards.
    elements.farmsContainer?.addEventListener(
        "click",
        async event => {
            const button = event.target.closest(
                "[data-farm-action]"
            );

            if (!button) return;

            const action = button.dataset.farmAction;
            const id = button.dataset.farmId;

            if (action === "add") {
                openFarmModal();
                return;
            }

            if (action === "clear-search") {
                elements.farmSearch.value = "";
                renderFarms();
                return;
            }

            if (action === "retry") {
                await loadFarms();
                return;
            }

            if (action === "edit") {
                const farm = getFarmById(id);

                if (!farm) {
                    showToast("Farm not found.", "error");
                    return;
                }

                openFarmModal(farm);
                return;
            }

            if (action === "delete") {
                await deleteFarm(id);
            }
        }
    );

    elements.settingsBtn?.addEventListener(
        "click",
        () => {
            window.location.href = "dashboard.html";
        }
    );

    elements.profileButton?.addEventListener(
        "click",
        () => {
            window.location.href = "dashboard.html";
        }
    );

    elements.logoutBtn?.addEventListener(
        "click",
        logout
    );

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape" &&
            !elements.farmModal.classList.contains("hidden")
        ) {
            closeFarmModal();
        }
    });


    // =====================================================
    // STARTUP
    // =====================================================

    updateCurrentDate();

    if (!getToken()) {
        logout();
        return;
    }

    loadUserProfile();
    loadFarms();
});