"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const API_URL = "http://localhost:5000/api";
    const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
    const VALID_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

    const $ = id => document.getElementById(id);
    const elements = {
        farmerName: $("farmerName"), farmerMeta: $("farmerMeta"), farmerAvatar: $("farmerAvatar"),
        cropSelect: $("cropSelect"), cropRecordState: $("cropRecordState"), cropRecordText: $("cropRecordText"), plantName: $("plantName"), scanNotes: $("scanNotes"),
        metricTemperature: $("metricTemperature"), metricTemperatureNote: $("metricTemperatureNote"),
        metricHumidity: $("metricHumidity"), metricHumidityNote: $("metricHumidityNote"),
        metricDiseaseRisk: $("metricDiseaseRisk"), metricDiseaseRiskNote: $("metricDiseaseRiskNote"),
        metricWind: $("metricWind"), metricWindNote: $("metricWindNote"),
        photoStage: $("photoStage"), photoEmptyState: $("photoEmptyState"), cameraPreview: $("cameraPreview"),
        photoPreview: $("photoPreview"), cameraCanvas: $("cameraCanvas"), stageImageLabel: $("stageImageLabel"),
        photoInput: $("photoInput"), openCameraBtn: $("openCameraBtn"), deviceCameraBtn: $("deviceCameraBtn"),
        stopCameraBtn: $("stopCameraBtn"), clearPhotoBtn: $("clearPhotoBtn"), cameraControls: $("cameraControls"),
        capturePhotoBtn: $("capturePhotoBtn"), analyzePhotoBtn: $("analyzePhotoBtn"), scanStatus: $("scanStatus"),
        resultStatusBadge: $("resultStatusBadge"), resultsEmpty: $("resultsEmpty"), resultsOutput: $("resultsOutput"),
        weatherLocation: $("weatherLocation"), weatherCondition: $("weatherCondition"), weatherBigTemperature: $("weatherBigTemperature"),
        weatherFeelsLike: $("weatherFeelsLike"), weatherHumidity: $("weatherHumidity"), weatherWind: $("weatherWind"),
        weatherClouds: $("weatherClouds"), weatherRiskLabel: $("weatherRiskLabel"), weatherRiskText: $("weatherRiskText"),
        recommendationsEmpty: $("recommendationsEmpty"), recommendationList: $("recommendationList"),
        refreshPageBtn: $("refreshPageBtn"), refreshWeatherBtn: $("refreshWeatherBtn"), settingsBtn: $("settingsBtn"), logoutBtn: $("logoutBtn")
    };

    let crops = [];
    let selectedFile = null;
    let cameraStream = null;
    let previewObjectUrl = null;
    let analysisInProgress = false;
    let redirectingToLogin = false;

    // -----------------------------------------------------
    // Authentication / API helpers
    // -----------------------------------------------------
    function getToken() {
        return localStorage.getItem("smartAgriToken") || localStorage.getItem("token");
    }

    function redirectToLogin() {
        if (redirectingToLogin) return;
        redirectingToLogin = true;
        localStorage.removeItem("smartAgriToken");
        localStorage.removeItem("token");
        localStorage.removeItem("smartAgriUser");
        localStorage.removeItem("smartAgriFarmerId");
        window.location.href = "login.html";
    }

    async function apiRequest(endpoint, options = {}) {
        const authToken = getToken();
        if (!authToken) {
            redirectToLogin();
            throw new Error("Your session has expired. Please log in again.");
        }

        let response;
        try {
            response = await fetch(`${API_URL}${endpoint}`, {
                ...options,
                headers: {
                    Accept: "application/json",
                    ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
                    ...(options.headers || {}),
                    Authorization: `Bearer ${authToken}`
                }
            });
        } catch (error) {
            throw new Error("Cannot connect to the SmartAgri API. Confirm that the backend is running on port 5000.");
        }

        let data = {};
        try { data = await response.json(); } catch { /* Some error responses are not JSON. */ }

        if (response.status === 401) {
            redirectToLogin();
            throw new Error("Your session has expired. Please log in again.");
        }
        if (!response.ok || data.success === false) {
            throw new Error(data.message || `Request failed (${response.status}).`);
        }
        return data;
    }

    function showScanStatus(message, tone = "normal") {
        elements.scanStatus.textContent = message || "";
        elements.scanStatus.className = "inline-status";
        if (message) elements.scanStatus.classList.add("visible");
        if (tone === "error") elements.scanStatus.classList.add("status-error");
        if (tone === "working") elements.scanStatus.classList.add("status-working");
    }

    function formatNumber(value, digits = 1) {
        const number = Number(value);
        return Number.isFinite(number) ? number.toLocaleString(undefined, { maximumFractionDigits: digits }) : "—";
    }

    function setText(element, value, fallback = "—") {
        if (element) element.textContent = value === null || value === undefined || value === "" ? fallback : String(value);
    }

    function getCurrentCrop() {
        return crops.find(crop => String(crop.id) === String(elements.cropSelect.value)) || null;
    }

    // -----------------------------------------------------
    // Farmer profile and crop list
    // -----------------------------------------------------
    async function loadFarmer() {
        const stored = localStorage.getItem("smartAgriUser");
        if (stored) {
            try { renderFarmer(JSON.parse(stored)); } catch { /* Ignore malformed cached profile. */ }
        }
        try {
            const data = await apiRequest("/auth/me");
            if (redirectingToLogin) return;
            const user = data.user || data.farmer || data;
            renderFarmer(user);
            localStorage.setItem("smartAgriUser", JSON.stringify(user));
        } catch (error) {
            if (!redirectingToLogin) console.warn("Profile refresh unavailable:", error.message);
        }
    }

    function renderFarmer(user) {
        if (!user || typeof user !== "object") return;
        const fullName = user.name || user.full_name || user.fullName || "Farmer";
        setText(elements.farmerName, fullName, "Farmer");
        setText(elements.farmerMeta, user.farmer_id || user.farmerId || user.role || "Farmer account", "Farmer account");
        setText(elements.farmerAvatar, String(fullName).trim().charAt(0).toUpperCase() || "F", "F");
    }

    async function loadCrops() {
        const data = await apiRequest("/crops");
        crops = Array.isArray(data.crops) ? data.crops : [];
        const currentParam = new URLSearchParams(window.location.search).get("id");
        elements.cropSelect.replaceChildren();

        const anyOption = document.createElement("option");
        anyOption.value = "";
        anyOption.textContent = "Any plant — not registered";
        elements.cropSelect.appendChild(anyOption);

        crops.forEach(crop => {
            const option = document.createElement("option");
            option.value = String(crop.id);
            const farm = crop.farm_name ? ` · ${crop.farm_name}` : "";
            option.textContent = `${crop.crop_name || "Unnamed crop"}${farm}`;
            elements.cropSelect.appendChild(option);
        });

        const paramCrop = currentParam && crops.find(crop => String(crop.id) === currentParam);
        elements.cropSelect.value = paramCrop ? String(paramCrop.id) : "";
        updateCropContext();
    }

    function updateCropContext() {
        const crop = getCurrentCrop();
        elements.cropRecordState.classList.toggle("record-registered", Boolean(crop));
        setText(elements.cropRecordText, crop ? "Linked to registered crop" : "General photo assessment");
        const previousId = elements.cropSelect.dataset.previousValue || "";
        if (crop && previousId !== String(crop.id)) {
            elements.plantName.value = crop.crop_name || "";
        } else if (!crop && previousId) {
            const previousCrop = crops.find(item => String(item.id) === previousId);
            if (previousCrop && elements.plantName.value === previousCrop.crop_name) elements.plantName.value = "";
        }
        elements.cropSelect.dataset.previousValue = elements.cropSelect.value;
        loadWeatherContext();
    }

    // -----------------------------------------------------
    // Weather context (available only for registered crop records)
    // -----------------------------------------------------
    function setUnknownWeather(message = "Select a registered crop to view its farm weather.") {
        setText(elements.metricTemperature, "—");
        setText(elements.metricTemperatureNote, "Weather not loaded");
        setText(elements.metricHumidity, "—");
        setText(elements.metricHumidityNote, "Weather data not loaded");
        setText(elements.metricDiseaseRisk, "Not assessed");
        setText(elements.metricDiseaseRiskNote, "Weather risk, not diagnosis");
        setText(elements.metricWind, "—");
        setText(elements.metricWindNote, "Current conditions");
        setText(elements.weatherLocation, message);
        setText(elements.weatherCondition, "Weather data unavailable");
        setText(elements.weatherBigTemperature, "—°C");
        setText(elements.weatherFeelsLike, "No current weather values");
        setText(elements.weatherHumidity, "—");
        setText(elements.weatherWind, "—");
        setText(elements.weatherClouds, "—");
        setText(elements.weatherRiskText, "Choose a registered crop to load weather-based risk context. You can still analyze any plant photo without a crop record.");
        setRiskLabel("Not assessed", "unknown");
        elements.recommendationList.replaceChildren();
        elements.recommendationList.hidden = true;
        elements.recommendationsEmpty.hidden = false;
    }

    function setRiskLabel(label, risk) {
        setText(elements.weatherRiskLabel, label, "Not assessed");
        elements.weatherRiskLabel.className = `risk-pill risk-${risk || "unknown"}`;
    }

    async function loadWeatherContext() {
        const crop = getCurrentCrop();
        if (!crop) {
            setUnknownWeather();
            return;
        }

        setText(elements.weatherLocation, crop.location || crop.farm_name || "Registered farm");
        setText(elements.weatherCondition, "Loading weather…");
        setText(elements.weatherBigTemperature, "—°C");
        setText(elements.weatherRiskText, "Retrieving the latest weather information for this crop's farm.");
        setRiskLabel("Loading", "unknown");

        try {
            const data = await apiRequest(`/crops/${encodeURIComponent(crop.id)}/recommendation`);
            if (redirectingToLogin || getCurrentCrop()?.id !== crop.id) return;
            renderWeatherContext(data, crop);
        } catch (error) {
            if (redirectingToLogin) return;
            setUnknownWeather(`Weather could not be loaded for ${crop.location || crop.farm_name || "this farm"}.`);
            setText(elements.weatherRiskText, error.message || "Weather information is currently unavailable.");
            setText(elements.metricTemperatureNote, "Weather unavailable");
        }
    }

    function renderWeatherContext(data, crop) {
        const weather = data.weather || {};
        const intel = data.intelligence || {};
        const risk = typeof intel.diseaseRisk === "object" ? intel.diseaseRisk : {};
        const riskLevel = String(risk.level || "unknown").toLowerCase();
        const temperature = weather.temperature;
        const humidity = weather.humidity;
        const windSpeed = weather.windSpeed;
        const clouds = weather.clouds;
        const temperatureText = Number.isFinite(Number(temperature)) ? `${formatNumber(temperature)}°C` : "—";
        const humidityText = Number.isFinite(Number(humidity)) ? `${formatNumber(humidity, 0)}%` : "—";
        const windText = Number.isFinite(Number(windSpeed)) ? `${formatNumber(windSpeed)} m/s` : "—";
        const cloudsText = Number.isFinite(Number(clouds)) ? `${formatNumber(clouds, 0)}%` : "—";
        const weatherPlace = [weather.location, weather.country].filter(Boolean).join(", ") || crop.location || crop.farm_name || "Registered farm";

        setText(elements.weatherLocation, weatherPlace);
        setText(elements.weatherCondition, weather.condition || "Current conditions");
        setText(elements.weatherBigTemperature, `${Number.isFinite(Number(temperature)) ? formatNumber(temperature) : "—"}°C`);
        setText(elements.weatherFeelsLike, Number.isFinite(Number(weather.feelsLike)) ? `Feels like ${formatNumber(weather.feelsLike)}°C` : "Latest reported conditions");
        setText(elements.weatherHumidity, humidityText);
        setText(elements.weatherWind, windText);
        setText(elements.weatherClouds, cloudsText);

        setText(elements.metricTemperature, temperatureText);
        setText(elements.metricTemperatureNote, intel.temperature?.status || "Current observation");
        setText(elements.metricHumidity, humidityText);
        setText(elements.metricHumidityNote, intel.humidity?.status || "Relative humidity");
        setText(elements.metricDiseaseRisk, risk.level || "Unknown", "Unknown");
        setText(elements.metricDiseaseRiskNote, "Weather risk, not diagnosis");
        setText(elements.metricWind, windText);
        setText(elements.metricWindNote, weather.condition || "Current wind speed");

        if (riskLevel === "low") setRiskLabel("Low", "low");
        else if (riskLevel === "moderate") setRiskLabel("Moderate", "moderate");
        else if (riskLevel === "high") setRiskLabel("High", "high");
        else setRiskLabel("Not assessed", "unknown");
        setText(elements.weatherRiskText, risk.message || "Weather-based environmental risk is available; inspect the crop for actual symptoms.");

        renderRecommendations(intel);
    }

    function renderRecommendations(intel) {
        const warnings = Array.isArray(intel.warnings) ? intel.warnings : [];
        const actions = Array.isArray(intel.actions) ? intel.actions : [];
        const recommendations = Array.isArray(intel.recommendations) ? intel.recommendations : [];
        const items = [
            ...warnings.slice(0, 2).map(text => ({ text, kind: "warning" })),
            ...actions.slice(0, 3).map(text => ({ text, kind: "action" })),
            ...recommendations.slice(0, 2).map(text => ({ text, kind: "recommendation" }))
        ].slice(0, 5);

        elements.recommendationList.replaceChildren();
        if (!items.length) {
            elements.recommendationList.hidden = true;
            elements.recommendationsEmpty.hidden = false;
            return;
        }

        items.forEach(item => {
            const row = document.createElement("div");
            row.className = "recommendation-item";
            const icon = document.createElement("span");
            icon.textContent = item.kind === "warning" ? "!" : "✓";
            if (item.kind === "warning") {
                icon.style.color = "#a26e23";
                icon.style.background = "#fff5df";
            }
            const p = document.createElement("p");
            p.textContent = item.text;
            row.append(icon, p);
            elements.recommendationList.appendChild(row);
        });
        elements.recommendationsEmpty.hidden = true;
        elements.recommendationList.hidden = false;
    }

    // -----------------------------------------------------
    // Photo and camera controls
    // -----------------------------------------------------
    function releasePreviewUrl() {
        if (previewObjectUrl) {
            URL.revokeObjectURL(previewObjectUrl);
            previewObjectUrl = null;
        }
    }

    function stopCamera(showEmpty = true) {
        if (cameraStream) {
            cameraStream.getTracks().forEach(track => track.stop());
            cameraStream = null;
        }
        elements.cameraPreview.pause();
        elements.cameraPreview.srcObject = null;
        elements.cameraPreview.style.display = "none";
        elements.stopCameraBtn.hidden = true;
        elements.cameraControls.hidden = true;
        elements.openCameraBtn.disabled = false;
        elements.openCameraBtn.innerHTML = '<span class="button-icon">◎</span> Open live camera';
        if (!selectedFile) {
            elements.photoEmptyState.hidden = !showEmpty;
            elements.photoPreview.style.display = "none";
            elements.stageImageLabel.style.display = "none";
        }
    }

    function clearPhoto() {
        stopCamera(true);
        selectedFile = null;
        elements.photoInput.value = "";
        releasePreviewUrl();
        elements.photoPreview.removeAttribute("src");
        elements.photoPreview.style.display = "none";
        elements.photoEmptyState.hidden = false;
        elements.stageImageLabel.style.display = "none";
        elements.clearPhotoBtn.hidden = true;
        elements.analyzePhotoBtn.disabled = true;
        elements.resultsOutput.replaceChildren();
        elements.resultsOutput.hidden = true;
        elements.resultsEmpty.hidden = false;
        elements.resultStatusBadge.textContent = "AWAITING PHOTO";
        elements.resultStatusBadge.className = "result-badge result-badge-neutral";
        showScanStatus("");
    }

    function validateImage(file) {
        if (!file) return false;
        if (!VALID_IMAGE_TYPES.has(file.type)) {
            showScanStatus("Choose a JPEG, PNG, or WebP image.", "error");
            return false;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            showScanStatus("That image is larger than the 8 MB limit. Choose a smaller image.", "error");
            return false;
        }
        return true;
    }

    function acceptImage(file, message = "Photo ready. You can analyze it now.") {
        if (!validateImage(file)) return;
        stopCamera(false);
        releasePreviewUrl();
        selectedFile = file;
        previewObjectUrl = URL.createObjectURL(file);
        elements.photoPreview.src = previewObjectUrl;
        elements.photoPreview.style.display = "block";
        elements.photoEmptyState.hidden = true;
        elements.cameraPreview.style.display = "none";
        elements.stageImageLabel.style.display = "inline-flex";
        elements.clearPhotoBtn.hidden = false;
        elements.analyzePhotoBtn.disabled = false;
        showScanStatus(message, "normal");
    }

    async function startCamera() {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
            showScanStatus("Live camera needs browser permission and a secure context. Use localhost or HTTPS, or choose Camera / gallery instead.", "error");
            return;
        }
        clearPhoto();
        elements.openCameraBtn.disabled = true;
        elements.openCameraBtn.textContent = "Opening camera…";
        try {
            cameraStream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } }
            });
            elements.cameraPreview.srcObject = cameraStream;
            elements.cameraPreview.style.display = "block";
            elements.photoEmptyState.hidden = true;
            elements.photoPreview.style.display = "none";
            elements.stageImageLabel.style.display = "none";
            elements.stopCameraBtn.hidden = false;
            elements.cameraControls.hidden = false;
            elements.openCameraBtn.disabled = false;
            elements.openCameraBtn.innerHTML = '<span class="button-icon">◎</span> Restart camera';
            await elements.cameraPreview.play();
            showScanStatus("Camera is ready. Center the affected leaf or plant part and capture a clear photo.");
        } catch (error) {
            stopCamera(true);
            const message = error?.name === "NotAllowedError"
                ? "Camera access was blocked. Allow camera permission in your browser's site settings, then try again."
                : error?.name === "NotFoundError"
                    ? "No camera was found on this device. Use Camera / gallery to choose an image."
                    : "The camera could not be opened. Check camera permission or use Camera / gallery instead.";
            showScanStatus(message, "error");
        }
    }

    function capturePhoto() {
        const video = elements.cameraPreview;
        if (!cameraStream || !video.videoWidth || !video.videoHeight) {
            showScanStatus("Wait for the camera preview to become ready, then capture the photo.", "error");
            return;
        }
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
        const width = Math.max(1, Math.round(video.videoWidth * scale));
        const height = Math.max(1, Math.round(video.videoHeight * scale));
        elements.cameraCanvas.width = width;
        elements.cameraCanvas.height = height;
        const context = elements.cameraCanvas.getContext("2d");
        context.drawImage(video, 0, 0, width, height);
        elements.capturePhotoBtn.disabled = true;
        elements.capturePhotoBtn.textContent = "Capturing…";
        elements.cameraCanvas.toBlob(blob => {
            elements.capturePhotoBtn.disabled = false;
            elements.capturePhotoBtn.textContent = "Capture photo";
            if (!blob) {
                showScanStatus("The camera could not create an image. Please try again.", "error");
                return;
            }
            const file = new File([blob], `smartagri-plant-${Date.now()}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
            acceptImage(file, "Photo captured successfully. Review it below, then start the assessment.");
            stopCamera(false);
        }, "image/jpeg", 0.9);
    }

    elements.openCameraBtn.addEventListener("click", startCamera);
    elements.deviceCameraBtn.addEventListener("click", () => elements.photoInput.click());
    elements.stopCameraBtn.addEventListener("click", () => {
        stopCamera(true);
        showScanStatus("Camera stopped. You can reopen the camera or choose an existing photo.");
    });
    elements.clearPhotoBtn.addEventListener("click", clearPhoto);
    elements.capturePhotoBtn.addEventListener("click", capturePhoto);
    elements.photoInput.addEventListener("change", () => {
        const file = elements.photoInput.files?.[0];
        if (file) acceptImage(file);
    });

    elements.photoStage.addEventListener("dragover", event => {
        event.preventDefault();
        elements.photoStage.classList.add("is-dragging");
    });
    elements.photoStage.addEventListener("dragleave", () => elements.photoStage.classList.remove("is-dragging"));
    elements.photoStage.addEventListener("drop", event => {
        event.preventDefault();
        elements.photoStage.classList.remove("is-dragging");
        const file = event.dataTransfer?.files?.[0];
        if (file) acceptImage(file);
    });

    // -----------------------------------------------------
    // Image assessment results
    // -----------------------------------------------------
    function addTextElement(parent, tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        node.textContent = text;
        parent.appendChild(node);
        return node;
    }

    function addDetail(parent, heading, text) {
        if (!text) return;
        const section = document.createElement("section");
        section.className = "disease-detail";
        addTextElement(section, "h4", "", heading);
        addTextElement(section, "p", "", text);
        parent.appendChild(section);
    }

    function renderTreatment(parent, treatment) {
        if (!treatment) return;
        const groups = [
            ["Biological treatment", treatment.biological],
            ["Chemical treatment", treatment.chemical],
            ["Prevention and management", treatment.prevention]
        ];
        groups.forEach(([label, values]) => {
            const entries = Array.isArray(values) ? values.filter(Boolean) : [];
            if (!entries.length) return;
            const section = document.createElement("section");
            section.className = "treatment-group";
            addTextElement(section, "h4", "", label);
            const list = document.createElement("ul");
            entries.forEach(item => addTextElement(list, "li", "", String(item)));
            section.appendChild(list);
            parent.appendChild(section);
        });
        if (typeof treatment === "string" && treatment.trim()) {
            addDetail(parent, "Treatment information", treatment.trim());
        } else if (treatment.general) {
            addDetail(parent, "Additional guidance", treatment.general);
        }
        const hasStructuredEntries = groups.some(([, values]) => Array.isArray(values) && values.some(Boolean));
        if (!hasStructuredEntries && !treatment.general && typeof treatment !== "string") {
            addDetail(parent, "Treatment information", "No specific treatment details were returned for this suggestion. Confirm the problem locally before applying a treatment.");
        }
    }

    function renderResults(data) {
        const assessment = data.assessment || {};
        const suggestions = Array.isArray(assessment.suggestions) ? assessment.suggestions : [];
        elements.resultsOutput.replaceChildren();
        elements.resultsEmpty.hidden = true;
        elements.resultsOutput.hidden = false;

        let badgeText = "ASSESSMENT UNCERTAIN";
        let badgeClass = "result-badge result-badge-neutral";
        let summaryTitle = "Assessment needs review";
        let summaryText = "The image model could not provide a clear conclusion. Try a well-lit close-up of the affected plant part.";
        let summarySymbol = "?";
        if (assessment.status === "no_disease_detected") {
            badgeText = "NO LIKELY ISSUE DETECTED";
            badgeClass = "result-badge result-badge-good";
            summaryTitle = "No likely disease detected in this photo";
            summaryText = "This does not guarantee the plant is disease-free. Continue observing the plant, especially if visible symptoms remain.";
            summarySymbol = "✓";
        } else if (assessment.status === "possible_disease_detected") {
            badgeText = "POSSIBLE ISSUE(S) FOUND";
            badgeClass = "result-badge result-badge-watch";
            summaryTitle = "Possible plant health issue(s) detected";
            summaryText = "Review the suggestions below as possibilities, not confirmed diagnoses. Similar symptoms can have different causes.";
            summarySymbol = "!";
        }
        elements.resultStatusBadge.textContent = badgeText;
        elements.resultStatusBadge.className = badgeClass;

        const summary = document.createElement("div");
        summary.className = "assessment-summary";
        addTextElement(summary, "span", "assessment-status-icon", summarySymbol);
        const summaryCopy = document.createElement("div");
        addTextElement(summaryCopy, "h3", "", summaryTitle);
        addTextElement(summaryCopy, "p", "", summaryText);
        summary.appendChild(summaryCopy);
        elements.resultsOutput.appendChild(summary);

        if (suggestions.length) {
            suggestions.forEach((suggestion, index) => {
                const card = document.createElement("article");
                card.className = "disease-card";
                const top = document.createElement("div");
                top.className = "disease-card-top";
                addTextElement(top, "h3", "", `${index + 1}. ${suggestion.localName || suggestion.name || "Possible plant health issue"}`);
                if (suggestion.probabilityPercent !== null && suggestion.probabilityPercent !== undefined) {
                    addTextElement(top, "span", "disease-rank", `${Number(suggestion.probabilityPercent)}%`);
                }
                card.appendChild(top);

                if (suggestion.probabilityPercent !== null && suggestion.probabilityPercent !== undefined) {
                    const confidence = document.createElement("div");
                    confidence.className = "confidence-row";
                    addTextElement(confidence, "span", "", "Model probability (not diagnostic certainty)");
                    addTextElement(confidence, "strong", "", `${Number(suggestion.probabilityPercent)}%`);
                    card.appendChild(confidence);
                    const track = document.createElement("div");
                    track.className = "confidence-track";
                    const fill = document.createElement("div");
                    fill.className = "confidence-fill";
                    fill.style.width = `${Math.max(0, Math.min(100, Number(suggestion.probabilityPercent)))}%`;
                    track.appendChild(fill);
                    card.appendChild(track);
                }

                addDetail(card, "Description", suggestion.description);
                addDetail(card, "Possible cause", suggestion.cause);
                if (suggestion.treatment && typeof suggestion.treatment === "object") {
                    renderTreatment(card, suggestion.treatment);
                } else {
                    addDetail(card, "Treatment information", suggestion.treatment || "No treatment detail was returned for this suggestion. Ask a qualified local agricultural adviser before choosing a treatment.");
                }
                elements.resultsOutput.appendChild(card);
            });
        } else {
            const noSuggestions = document.createElement("div");
            noSuggestions.className = "results-empty";
            addTextElement(noSuggestions, "div", "results-empty-icon", "i");
            const copy = document.createElement("div");
            addTextElement(copy, "strong", "", "No detailed disease suggestions were returned");
            addTextElement(copy, "p", "", "If symptoms are present, try a close, sharp photo of the affected area and compare with local agricultural advice.");
            noSuggestions.appendChild(copy);
            elements.resultsOutput.appendChild(noSuggestions);
        }

        addTextElement(elements.resultsOutput, "p", "assessment-disclaimer", assessment.disclaimer || "This is a preliminary AI-generated image assessment, not a confirmed diagnosis. Ask a qualified agricultural adviser to verify serious or persistent symptoms before applying a pesticide.");
        addTextElement(elements.resultsOutput, "p", "assessment-meta", `${data.provider || "Image analysis service"} · ${assessment.analyzedAt ? new Date(assessment.analyzedAt).toLocaleString() : "Just now"}`);
    }

    async function analyzePhoto() {
        if (analysisInProgress) return;
        if (!selectedFile) {
            showScanStatus("Take a plant photo or select an image before starting the assessment.", "error");
            return;
        }

        const crop = getCurrentCrop();
        const suppliedName = elements.plantName.value.trim();
        const formData = new FormData();
        formData.append("image", selectedFile, selectedFile.name || "plant-photo.jpg");
        if (suppliedName) formData.append("crop_name", suppliedName);
        if (elements.scanNotes.value.trim()) formData.append("observation_notes", elements.scanNotes.value.trim());

        const endpoint = crop
            ? `/disease/crops/${encodeURIComponent(crop.id)}/analyze`
            : "/disease/analyze";

        analysisInProgress = true;
        elements.analyzePhotoBtn.disabled = true;
        elements.analyzePhotoBtn.innerHTML = '<span class="button-icon">◌</span> Analyzing photo…';
        showScanStatus("The image is being sent to the plant health assessment service. This may take several seconds.", "working");
        elements.resultStatusBadge.textContent = "ANALYSIS IN PROGRESS";
        elements.resultStatusBadge.className = "result-badge result-badge-neutral";
        elements.resultsEmpty.hidden = false;
        const emptyTitle = elements.resultsEmpty.querySelector("strong");
        const emptyText = elements.resultsEmpty.querySelector("p");
        if (emptyTitle) emptyTitle.textContent = "Analysis in progress";
        if (emptyText) emptyText.textContent = "Your photo is being assessed. Results will appear here when the response arrives.";
        elements.resultsOutput.hidden = true;
        elements.resultsOutput.replaceChildren();

        try {
            const authToken = getToken();
            const response = await fetch(`${API_URL}${endpoint}`, {
                method: "POST",
                headers: { Authorization: `Bearer ${authToken}`, Accept: "application/json" },
                body: formData,
                signal: AbortSignal.timeout(65000)
            });
            let data = {};
            try { data = await response.json(); } catch { /* Handle non-JSON API error. */ }

            if (response.status === 401) {
                redirectToLogin();
                return;
            }
            if (!response.ok || data.success !== true) {
                throw new Error(data.message || `Image assessment failed (${response.status}).`);
            }
            renderResults(data);
            showScanStatus("Assessment returned. Review the possible issues and their limitations below.");
            elements.resultsEmpty.hidden = true;
        } catch (error) {
            const message = error.name === "TimeoutError"
                ? "The assessment took too long. Try a smaller, clearer image and retry."
                : error.message || "The plant image could not be analyzed.";
            showScanStatus(message, "error");
            elements.resultStatusBadge.textContent = "ASSESSMENT FAILED";
            elements.resultStatusBadge.className = "result-badge result-badge-alert";
            elements.resultsEmpty.hidden = false;
            elements.resultsEmpty.querySelector("strong").textContent = "Assessment could not be completed";
            elements.resultsEmpty.querySelector("p").textContent = message;
            elements.resultsOutput.hidden = true;
        } finally {
            analysisInProgress = false;
            elements.analyzePhotoBtn.disabled = !selectedFile;
            elements.analyzePhotoBtn.innerHTML = '<span class="button-icon">✦</span> Analyze plant photo <span class="button-arrow">→</span>';
        }
    }

    // -----------------------------------------------------
    // Event wiring / initialization
    // -----------------------------------------------------
    elements.analyzePhotoBtn.addEventListener("click", analyzePhoto);
    elements.cropSelect.addEventListener("change", updateCropContext);
    elements.refreshWeatherBtn.addEventListener("click", loadWeatherContext);
    elements.refreshPageBtn.addEventListener("click", async () => {
        elements.refreshPageBtn.disabled = true;
        elements.refreshPageBtn.textContent = "Refreshing…";
        try {
            await loadCrops();
            await loadFarmer();
            if (!redirectingToLogin) showScanStatus("Crop and farmer information refreshed.");
        } catch (error) {
            showScanStatus(error.message, "error");
        } finally {
            elements.refreshPageBtn.disabled = false;
            elements.refreshPageBtn.innerHTML = '<span class="button-icon">↻</span> Refresh data';
        }
    });
    elements.logoutBtn.addEventListener("click", redirectToLogin);
    elements.settingsBtn.addEventListener("click", () => {
        localStorage.setItem("smartAgriCurrentSection", "settings");
        window.location.href = "dashboard.html";
    });
    window.addEventListener("pagehide", () => {
        stopCamera(false);
        releasePreviewUrl();
    });

    async function initialize() {
        if (!getToken()) {
            redirectToLogin();
            return;
        }
        clearPhoto();
        await loadFarmer();
        if (redirectingToLogin) return;
        try {
            await loadCrops();
        } catch (error) {
            if (redirectingToLogin) return;
            console.error("Could not load crop records:", error);
            setUnknownWeather("Crop records could not be loaded. Photo assessment can still be attempted without a registered crop.");
            showScanStatus(`Registered crops could not be loaded: ${error.message}. You can still assess an unregistered plant photo.`, "error");
            const option = document.createElement("option");
            option.value = "";
            option.textContent = "Any plant — not registered";
            elements.cropSelect.replaceChildren(option);
            crops = [];
        }
    }

    initialize();

    // -----------------------------------------------------
    // Smart Planting Advisor (separate from image diagnosis)
    // -----------------------------------------------------
    const advisor = {
        latitude: $("advisorLatitude"), longitude: $("advisorLongitude"),
        soilPH: $("advisorSoilPH"), soilType: $("advisorSoilType"),
        gps: $("advisorGpsBtn"), scan: $("advisorScanBtn"),
        status: $("advisorStatus"), temperature: $("advisorTemperature"),
        humidity: $("advisorHumidity"), rainfall: $("advisorRainfall"),
        days: $("advisorDays"), risks: $("advisorRisks"),
        results: $("advisorResultsPanel"), recommendations: $("advisorRecommendations"),
        forecastRows: $("advisorForecastRows"),
        outlook9Title: $("outlook9Title"), outlook9Text: $("outlook9Text"), outlook9Actions: $("outlook9Actions"),
        outlook12Title: $("outlook12Title"), outlook12Text: $("outlook12Text"), outlook12Actions: $("outlook12Actions"),
        calendar: $("plantingCalendarGrid"), calendarYear: $("calendarYearLabel"), calendarCaveat: $("calendarCaveat")
    };

    function advisorStatus(message, tone = "normal") {
        advisor.status.textContent = message;
        advisor.status.className = "inline-status";
        if (message) advisor.status.classList.add("visible");
        if (tone === "error") advisor.status.classList.add("status-error");
        if (tone === "working") advisor.status.classList.add("status-working");
    }

    function advisorNumber(value, unit = "", digits = 1) {
        if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "—";
        return `${Number(value).toFixed(digits)}${unit}`;
    }

    function advisorAddText(parent, tag, text, className = "") {
        const node = document.createElement(tag);
        if (className) node.className = className;
        node.textContent = text;
        parent.appendChild(node);
        return node;
    }

    // Long-range planning uses the backend's monthly suitability results when available.
    // It never presents historical climate averages as a deterministic weather forecast.
    function renderSeasonalPlanning(data) {
        const now = new Date();
        const recommendations = Array.isArray(data.recommendations) ? data.recommendations
            : Array.isArray(data.cropRecommendations) ? data.cropRecommendations
            : Array.isArray(data.rankings) ? data.rankings
            : Array.isArray(data.crops) ? data.crops : [];
        const analysis = data.analysis || data.metadata || {};
        const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        const asArray = value => Array.isArray(value) ? value : value == null ? [] : [value];

        function monthEntry(value, fallbackYear) {
            if (value == null) return null;
            if (typeof value === "number" && value >= 1 && value <= 12) {
                return { month: value - 1, year: fallbackYear, score: null };
            }
            if (typeof value === "string") {
                const match = value.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s*(?:[,/-]\s*|\s+)?(20\d{2})?/i);
                if (match) return { month: monthNames.findIndex(name => name.toLowerCase() === match[1].toLowerCase()), year: Number(match[2]) || fallbackYear, score: null };
                const numeric = value.match(/^(\d{1,2})(?:[-/](20\d{2}))?$/);
                if (numeric && Number(numeric[1]) >= 1 && Number(numeric[1]) <= 12) return { month: Number(numeric[1]) - 1, year: Number(numeric[2]) || fallbackYear, score: null };
                return null;
            }
            if (typeof value !== "object") return null;
            let monthValue = value.month ?? value.monthName ?? value.plantingMonth ?? value.name ?? value.date;
            let year = Number(value.year || value.plantingYear || fallbackYear) || fallbackYear;
            if (typeof monthValue === "string" && /^20\d{2}-\d{2}/.test(monthValue)) {
                const date = new Date(`${monthValue.slice(0, 7)}-01T00:00:00`);
                if (!Number.isNaN(date.getTime())) return { month: date.getMonth(), year: date.getFullYear(), score: Number(value.score ?? value.suitabilityScore ?? value.rating) };
            }
            if (typeof monthValue === "string") {
                const found = monthNames.findIndex(name => name.toLowerCase() === monthValue.trim().toLowerCase());
                if (found >= 0) return { month: found, year, score: Number(value.score ?? value.suitabilityScore ?? value.rating) };
                const parsed = monthEntry(monthValue, year);
                if (parsed) return { ...parsed, score: Number(value.score ?? value.suitabilityScore ?? value.rating) || parsed.score };
            }
            if (typeof monthValue === "number" && monthValue >= 1 && monthValue <= 12) return { month: monthValue - 1, year, score: Number(value.score ?? value.suitabilityScore ?? value.rating) };
            return null;
        }

        function entriesFor(crop, key, fallbackYear) {
            return asArray(crop && crop[key]).map(entry => monthEntry(entry, fallbackYear)).filter(Boolean);
        }

        const evaluated = recommendations.map(crop => ({
            crop,
            best: entriesFor(crop, "bestPlantingMonths", now.getFullYear()),
            all: entriesFor(crop, "allEvaluatedMonths", now.getFullYear())
        }));
        const topCrops = recommendations.slice(0, 3).map(item => item.crop || item.name).filter(Boolean);
        const cropLabel = topCrops.length ? topCrops.join(", ") : "locally suitable crops";
        const lat = Number(advisor.latitude.value);
        const lon = Number(advisor.longitude.value);
        const eastAfricaPattern = Number.isFinite(lat) && Number.isFinite(lon) && lat >= -5.5 && lat <= 5.5 && lon >= 33 && lon <= 42.5;
        const dateLabel = date => date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
        const windowEnd9 = new Date(now.getFullYear(), now.getMonth() + 8, 1);
        const windowEnd12 = new Date(now.getFullYear(), now.getMonth() + 11, 1);

        function upcomingBestMonths(horizon) {
            const end = new Date(now.getFullYear(), now.getMonth() + horizon, 1);
            const found = [];
            evaluated.forEach(({ crop, best, all }) => {
                const source = best.length ? best : all;
                source.forEach(entry => {
                    const date = new Date(entry.year, entry.month, 1);
                    if (date >= new Date(now.getFullYear(), now.getMonth(), 1) && date < end) {
                        found.push({ crop: crop.crop || crop.name || "Crop", date, score: Number.isFinite(entry.score) ? entry.score : Number(crop.score) });
                    }
                });
            });
            found.sort((a, b) => b.score - a.score || a.date - b.date);
            const seen = new Set();
            return found.filter(item => {
                const key = `${item.crop}|${item.date.getFullYear()}-${item.date.getMonth()}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            }).slice(0, 6);
        }

        const best9 = upcomingBestMonths(9);
        const best12 = upcomingBestMonths(12);
        const bestSummary = items => items.length
            ? items.slice(0, 4).map(item => `${item.crop} (${dateLabel(item.date)}${Number.isFinite(item.score) ? `, score ${Math.round(item.score)}/100` : ""})`).join("; ")
            : "No crop-specific monthly planting window was returned by the analysis. Use local extension guidance and the next seasonal forecast to set dates.";

        setText(advisor.outlook9Title, `Next 9 months · ${now.getFullYear()}–${windowEnd9.getFullYear()}`);
        setText(advisor.outlook9Text, `Planning window: ${dateLabel(now)}–${dateLabel(windowEnd9)}. ${best9.length ? `Top monthly planting windows from the returned suitability analysis: ${bestSummary(best9)}.` : `Prioritize ${cropLabel}; no scored planting months were supplied for this window.`} ${eastAfricaPattern ? "The seasonal notes use a broad East African rainfall pattern, not a local forecast." : "Confirm local season timing before committing seed or inputs."}`);
        setText(advisor.outlook12Title, `Next 12 months · ${now.getFullYear()}–${windowEnd12.getFullYear()}`);
        setText(advisor.outlook12Text, `Annual planning window: ${dateLabel(now)}–${dateLabel(windowEnd12)}. ${best12.length ? `Monthly planting windows: ${bestSummary(best12)}.` : `Use this cycle to plan around ${cropLabel} while checking local seasonal forecasts.`} Include crop rotation, input purchasing, harvest handling, storage and water reserves.`);

        advisor.outlook9Actions.replaceChildren();
        advisor.outlook12Actions.replaceChildren();
        const actions9 = [
            best9.length ? `Prepare for the first listed planting window: ${best9[0].crop} in ${dateLabel(best9[0].date)}; recheck weather nearer the date.` : "Check the next seasonal forecast and local planting calendar before sowing.",
            "Use the short-range forecast for immediate field decisions; it is not a 9-month forecast.",
            "Check soil condition, drainage, water access, seed availability and crop-specific input needs."
        ];
        const actions12 = [
            best12.length ? `Budget seed and labour around the listed windows, beginning with ${best12[0].crop} in ${dateLabel(best12[0].date)}.` : "Set tentative planting windows with local extension advice, then update them as forecasts improve.",
            "Plan rotation and soil-restoration periods between crops; avoid repeating the same crop without checking disease and nutrient risks.",
            "Review the plan monthly. Historical climate patterns and suitability scores do not guarantee rainfall or crop success."
        ];
        actions9.forEach(item => advisorAddText(advisor.outlook9Actions, "li", item));
        actions12.forEach(item => advisorAddText(advisor.outlook12Actions, "li", item));

        advisor.calendar.replaceChildren();
        setText(advisor.calendarYear, `${now.getFullYear()}–${windowEnd12.getFullYear()}`);
        for (let offset = 0; offset < 12; offset++) {
            const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
            const month = date.getMonth();
            const matching = [];
            evaluated.forEach(({ crop, best, all }) => {
                const entries = best.length ? best : all;
                const matches = entries.filter(entry => entry.month === month && entry.year === date.getFullYear());
                if (matches.length) {
                    const bestScore = Math.max(...matches.map(entry => Number.isFinite(entry.score) ? entry.score : Number(crop.score) || 0));
                    matching.push({ name: crop.crop || crop.name || "Crop", score: bestScore, suitability: crop.suitability || "Preliminary fit" });
                }
            });
            matching.sort((a, b) => b.score - a.score);
            const seasonalNotes = () => {
                if (eastAfricaPattern) {
                    if ([2, 3, 4].includes(month)) return { season: "Long-rains planning", tone: "rain", task: "Prepare seedbeds and drainage; plant only after effective local rains establish.", risk: "Watch waterlogging, erosion and fungal pressure during prolonged wet spells." };
                    if ([9, 10, 11].includes(month)) return { season: "Short-rains planning", tone: "rain", task: "Check local rain onset, prepare seed and inputs, and stagger planting where onset is uncertain.", risk: "Rainfall may be variable; avoid committing all seed before useful rain is established." };
                    if ([0, 1].includes(month)) return { season: "Generally drier period", tone: "dry", task: "Plan water access, conserve soil moisture and maintain equipment; assess irrigation only where available.", risk: "Heat and moisture stress may constrain rain-fed planting." };
                    return { season: "Drier / transition period", tone: "dry", task: "Review field performance, repair conservation structures, source inputs and prepare for the next local rains.", risk: "Timing varies by county, altitude, coast/arid zone and year." };
                }
                return { season: "Local seasonal check", tone: "neutral", task: "Check your local seasonal forecast and extension calendar before choosing planting dates.", risk: "Seasonal timing differs by region; do not treat this card as a weather prediction." };
            };
            const guidance = seasonalNotes();
            const card = advisorAddText(advisor.calendar, "article", "", `calendar-month calendar-${guidance.tone}${offset === 0 ? " calendar-current" : ""}`);
            const top = advisorAddText(card, "div", "", "calendar-month-top");
            advisorAddText(top, "span", date.toLocaleDateString(undefined, { month: "short" }).toUpperCase(), "calendar-month-name");
            advisorAddText(top, "span", String(date.getFullYear()), "calendar-year");
            advisorAddText(card, "h4", offset === 0 ? `${guidance.season} · Current month` : guidance.season);
            if (matching.length) {
                advisorAddText(card, "p", "Scored planting windows from this analysis:");
                const list = advisorAddText(card, "ul", "calendar-crop-list");
                matching.slice(0, 3).forEach(item => advisorAddText(list, "li", `${item.name}${Number.isFinite(item.score) && item.score > 0 ? ` · ${Math.round(item.score)}/100` : ""}`));
            } else {
                advisorAddText(card, "p", "No crop-specific scored window was returned for this month. Check local guidance before planting.");
            }
            advisorAddText(card, "p", guidance.task);
            const caution = advisorAddText(card, "p", "", "calendar-risk");
            advisorAddText(caution, "strong", "Keep in mind: ");
            caution.appendChild(document.createTextNode(guidance.risk));
        }
        const limitations = Array.isArray(analysis.limitations) ? analysis.limitations : [];
        const keyLimitation = limitations.find(item => /historical|seasonal|planting calendar|guarantee|forecast/i.test(String(item)));
        setText(advisor.calendarCaveat, `${eastAfricaPattern ? "Regional pattern shown for planning only: many East African areas have long rains around March–May and short rains around October–December, but timing varies by county, altitude, coast/arid zone and year. " : "General calendar only; seasonal timing differs by region and hemisphere. "}${keyLimitation ? String(keyLimitation) + " " : "Historical climate patterns and suitability scores are not guarantees of future weather or crop success. "}Confirm dates with local seasonal forecasts and agricultural extension advice.`);
    }

    function renderAdvisor(data) {
        const root = data && typeof data === "object" ? (data.data && typeof data.data === "object" ? data.data : data) : {};
        data = root;
        const environment = data.environment || data.weather || {};
        const current = environment.current || data.currentWeather || data.current || {};
        const forecast = environment.forecast || data.forecast || {};
        setText(advisor.temperature, advisorNumber(current.temperature, "°C"));
        setText(advisor.humidity, advisorNumber(current.humidity, "%", 0));
        setText(advisor.rainfall, advisorNumber(forecast.rainfall7Days ?? forecast.rainfallNext7Days ?? forecast.totalRainfall, " mm"));
        const forecastDays = Array.isArray(forecast.days) ? forecast.days : Array.isArray(forecast.daily) ? forecast.daily : [];
        setText(advisor.days, `${forecastDays.length || Number(forecast.forecastDays) || 0} days`);
        advisor.risks.replaceChildren();
        (environment.risks || data.risks || []).forEach(risk => {
            const row = advisorAddText(advisor.risks, "div", "", "advisor-risk");
            advisorAddText(row, "strong", `${risk.type || "Risk"} · ${risk.level || "Unknown"}`);
            advisorAddText(row, "p", risk.message || "");
        });
        advisor.recommendations.replaceChildren();
        const cropRecommendations = Array.isArray(data.recommendations) ? data.recommendations
            : Array.isArray(data.cropRecommendations) ? data.cropRecommendations
            : Array.isArray(data.rankings) ? data.rankings
            : Array.isArray(data.crops) ? data.crops : [];
        cropRecommendations.forEach(item => {
            const card = advisorAddText(advisor.recommendations, "article", "", "advisor-crop");
            const head = advisorAddText(card, "div", "", "advisor-crop-head");
            advisorAddText(head, "h3", item.crop || "Crop");
            const score = advisorAddText(head, "strong", `${item.score ?? "—"}/100`, "advisor-score");
            score.setAttribute("aria-label", "Preliminary suitability score");
            const track = advisorAddText(card, "div", "", "advisor-score-track");
            const fill = advisorAddText(track, "div", "", "advisor-score-fill");
            fill.style.width = `${Math.max(0, Math.min(100, Number(item.score) || 0))}%`;
            advisorAddText(card, "p", `${item.suitability || "Unrated"} · ${item.description || ""}`);
            const list = advisorAddText(card, "ul", "");
            (item.reasons || []).slice(0, 3).forEach(reason => advisorAddText(list, "li", reason));
        });
        advisor.forecastRows.replaceChildren();
        forecastDays.forEach(day => {
            const row = document.createElement("tr");
            [day.date || day.time || day.day, advisorNumber(day.maximumTemperature ?? day.temperatureMax ?? day.temperature_2m_max, "°C"), advisorNumber(day.minimumTemperature ?? day.temperatureMin ?? day.temperature_2m_min, "°C"), advisorNumber(day.rainfall ?? day.precipitation ?? day.precipitation_sum, " mm"), advisorNumber(day.rainfallProbability ?? day.precipitationProbability ?? day.precipitation_probability_max, "%", 0)]
                .forEach(value => advisorAddText(row, "td", value || "—"));
            advisor.forecastRows.appendChild(row);
        });
        renderSeasonalPlanning(data);
        advisor.results.hidden = false;
    }

    advisor.gps.addEventListener("click", () => {
        if (!navigator.geolocation) {
            advisorStatus("Geolocation is unavailable. Enter latitude and longitude manually.", "error");
            return;
        }
        advisor.gps.disabled = true;
        advisorStatus("Requesting location permission…", "working");
        navigator.geolocation.getCurrentPosition(
            position => {
                advisor.latitude.value = position.coords.latitude.toFixed(6);
                advisor.longitude.value = position.coords.longitude.toFixed(6);
                advisor.gps.disabled = false;
                advisorStatus("GPS coordinates loaded. Review optional soil details, then analyze.");
            },
            error => {
                advisor.gps.disabled = false;
                advisorStatus(error.code === 1 ? "Location permission denied. Enter coordinates manually." : "Could not determine location. Enter coordinates manually.", "error");
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
        );
    });

    advisor.scan.addEventListener("click", async () => {
        const latitude = advisor.latitude.value.trim();
        const longitude = advisor.longitude.value.trim();
        if (!latitude || !longitude || !Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude)) ||
            Number(latitude) < -90 || Number(latitude) > 90 || Number(longitude) < -180 || Number(longitude) > 180) {
            advisorStatus("Enter valid latitude (-90 to 90) and longitude (-180 to 180).", "error");
            return;
        }
        const ph = advisor.soilPH.value.trim();
        if (ph && (!Number.isFinite(Number(ph)) || Number(ph) < 0 || Number(ph) > 14)) {
            advisorStatus("Soil pH must be between 0 and 14.", "error");
            return;
        }
        advisor.scan.disabled = true;
        advisorStatus("Retrieving the environmental forecast and comparing crops…", "working");
        try {
            const payload = { latitude: Number(latitude), longitude: Number(longitude) };
            if (ph) payload.soilPH = Number(ph);
            if (advisor.soilType.value) payload.soilType = advisor.soilType.value;
            const data = await apiRequest("/environment/analyze", { method: "POST", body: JSON.stringify(payload) });
            if (redirectingToLogin) return;
            renderAdvisor(data);
            advisorStatus("Environmental screening complete. These are preliminary rankings, not planting guarantees.");
        } catch (error) {
            if (!redirectingToLogin) advisorStatus(error.message || "Environmental analysis failed.", "error");
        } finally {
            advisor.scan.disabled = false;
        }
    });

});
