"use strict";

/*
 * SmartAgri plant-photo assessment add-on.
 * Supports both registered crops and any unregistered plant photo.
 * Add <script src="js/disease-detection.js"></script> before </body>
 * in crop-intelligence.html. Existing weather intelligence is unchanged.
 */

(() => {
    const API_URL = "http://localhost:5000/api";
    const token = () =>
        localStorage.getItem("smartAgriToken") || localStorage.getItem("token");

    let crops = [];
    let chosenFile = null;
    let busy = false;
    let cameraStream = null;
    let previewObjectUrl = null;
    let lastAutoCropName = "";

    function addStyles() {
        if (document.getElementById("smartAgriDiseaseStyles")) return;

        const style = document.createElement("style");
        style.id = "smartAgriDiseaseStyles";
        style.textContent = `
            #smartAgriDiseaseLaunch{position:fixed;right:22px;bottom:22px;z-index:8000;border:0;border-radius:999px;padding:14px 20px;background:#176b43;color:#fff;font-weight:700;font-size:14px;box-shadow:0 8px 24px #0002;cursor:pointer}
            #smartAgriDiseaseLaunch:hover{filter:brightness(1.07)}
            #smartAgriDiseaseOverlay{position:fixed;inset:0;z-index:9000;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(8,32,20,.64);font-family:Arial,Helvetica,sans-serif}
            #smartAgriDiseaseOverlay *{box-sizing:border-box}
            .sad-modal{width:min(760px,100%);max-height:92vh;overflow:auto;background:#fff;border-radius:18px;padding:24px;box-shadow:0 24px 70px #0003;color:#17352a}
            .sad-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-bottom:18px}
            .sad-modal h2{font-size:24px;margin:0 0 8px;color:#174d34}
            .sad-muted{color:#64756d;font-size:14px;line-height:1.55;margin:0}
            .sad-close{border:0;background:#eef4f0;border-radius:9px;width:38px;height:38px;font-size:25px;cursor:pointer;color:#244b37;flex-shrink:0}
            .sad-field{display:block;margin:15px 0 8px;font-size:13px;font-weight:700;color:#29483a}
            .sad-select,.sad-file,.sad-text{width:100%;border:1px solid #ccd9d0;border-radius:10px;padding:12px;background:white;color:#203d2d;font-size:14px}
            .sad-text:disabled{background:#f2f5f3;color:#718078}
            .sad-drop{border:2px dashed #a8c8b4;border-radius:14px;padding:20px;text-align:center;background:#f6faf7;margin-top:14px}
            .sad-drop p{margin:0 0 12px;color:#4e6d5a;font-size:14px;line-height:1.5}
            #sadPreview{display:none;max-width:100%;max-height:260px;object-fit:contain;border-radius:12px;margin:14px auto 0}
            #sadCameraPreview{display:none;width:100%;max-height:360px;object-fit:contain;border-radius:12px;margin:14px auto 0;background:#10271b}
            #sadCameraCanvas{display:none}
            .sad-camera-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
            .sad-camera-actions[hidden]{display:none!important}
            .sad-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
            .sad-primary,.sad-secondary{border:0;border-radius:10px;padding:12px 17px;font-weight:700;cursor:pointer;font-size:14px}
            .sad-primary{background:#176b43;color:#fff}.sad-primary:disabled{opacity:.55;cursor:wait}
            .sad-secondary{background:#edf3ef;color:#244b37}
            .sad-disclosure{background:#fff9e9;border:1px solid #ead9a6;border-radius:10px;padding:12px 14px;color:#655322;font-size:12px;line-height:1.55;margin-top:15px}
            #sadStatus{font-size:14px;line-height:1.5;margin:14px 0 0;white-space:pre-wrap}
            #sadResults{margin-top:18px}
            .sad-result-card{border:1px solid #dbe5de;border-radius:12px;padding:15px;margin-top:11px;background:#fbfdfb}
            .sad-result-card h3{font-size:16px;margin:0 0 8px;color:#174d34}
            .sad-percent{display:inline-block;border-radius:999px;background:#e4f4e9;color:#176b43;padding:5px 9px;font-size:12px;font-weight:700;margin-bottom:10px}
            .sad-result-card p{font-size:13px;line-height:1.55;color:#3d5548;margin:7px 0}
            .sad-disclaimer{font-size:12px;line-height:1.55;color:#6c5a24;background:#fff9e9;border-radius:10px;padding:12px;margin-top:12px}
            @media(max-width:560px){#smartAgriDiseaseLaunch{right:12px;bottom:12px;padding:12px 14px}.sad-modal{padding:18px}.sad-modal h2{font-size:21px}}
        `;
        document.head.appendChild(style);
    }

    function buildUI() {
        if (document.getElementById("smartAgriDiseaseLaunch")) return;

        const launch = document.createElement("button");
        launch.type = "button";
        launch.id = "smartAgriDiseaseLaunch";
        launch.textContent = "🌿 Analyze Plant Photo";
        launch.setAttribute("aria-haspopup", "dialog");

        const overlay = document.createElement("div");
        overlay.id = "smartAgriDiseaseOverlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.setAttribute("aria-labelledby", "sadTitle");
        overlay.innerHTML = `
            <section class="sad-modal">
                <div class="sad-modal-head">
                    <div>
                        <h2 id="sadTitle">Plant Disease Assessment</h2>
                        <p class="sad-muted">Analyze a photo of a registered crop or any unregistered plant. The image model returns possible health issues and model probabilities when available.</p>
                    </div>
                    <button type="button" class="sad-close" id="sadClose" aria-label="Close">×</button>
                </div>

                <label class="sad-field" for="sadCrop">Crop record (optional)</label>
                <select class="sad-select" id="sadCrop">
                    <option value="">Any plant — not registered</option>
                </select>
                <p class="sad-muted" style="margin-top:7px">Choose a registered crop if you want to associate this assessment with its record. Otherwise, leave the selection on “Any plant — not registered.”</p>

                <label class="sad-field" for="sadCropName">Plant / crop name (optional)</label>
                <input class="sad-text" id="sadCropName" type="text" maxlength="100" placeholder="e.g. cassava, coffee, avocado, maize">
                <p class="sad-muted" style="margin-top:6px">You can analyze a photo without entering a name. A name you type is only a label; the photo model must not be treated as confirming species from this field.</p>

                <div class="sad-drop">
                    <p><strong>Take a photo now or choose an existing image</strong><br>JPEG, PNG, or WebP · Maximum 8 MB</p>
                    <div class="sad-camera-actions">
                        <button type="button" class="sad-primary" id="sadOpenCamera">📷 Open Live Camera</button>
                        <button type="button" class="sad-secondary" id="sadNativeCamera">📱 Device Camera / Gallery</button>
                    </div>
                    <video id="sadCameraPreview" autoplay muted playsinline aria-label="Live camera preview"></video>
                    <canvas id="sadCameraCanvas"></canvas>
                    <div class="sad-camera-actions" id="sadCameraControls" hidden>
                        <button type="button" class="sad-primary" id="sadCapturePhoto">Capture Photo</button>
                        <button type="button" class="sad-secondary" id="sadStopCamera">Stop Camera</button>
                    </div>
                    <label class="sad-field" for="sadFile">Or upload a photo from your device</label>
                    <input class="sad-file" type="file" id="sadFile" accept="image/jpeg,image/png,image/webp" capture="environment">
                    <img id="sadPreview" alt="Preview of the selected plant photo">
                </div>

                <div class="sad-disclosure">Privacy notice: the selected photo is sent to the external Plant.id by Kindwise service for analysis. SmartAgri processes the upload in memory and does not save it to the server's disk. Do not upload a photo you are not comfortable sharing with that provider.</div>

                <div class="sad-actions">
                    <button type="button" class="sad-primary" id="sadAnalyze">Analyze Photo</button>
                    <button type="button" class="sad-secondary" id="sadCancel">Cancel</button>
                </div>
                <p id="sadStatus" role="status" aria-live="polite"></p>
                <div id="sadResults"></div>
            </section>
        `;

        document.body.append(launch, overlay);

        const fileInput = overlay.querySelector("#sadFile");
        const preview = overlay.querySelector("#sadPreview");
        const status = overlay.querySelector("#sadStatus");
        const cropSelect = overlay.querySelector("#sadCrop");
        const cropNameInput = overlay.querySelector("#sadCropName");
        const analyzeButton = overlay.querySelector("#sadAnalyze");
        const openCameraButton = overlay.querySelector("#sadOpenCamera");
        const nativeCameraButton = overlay.querySelector("#sadNativeCamera");
        const capturePhotoButton = overlay.querySelector("#sadCapturePhoto");
        const stopCameraButton = overlay.querySelector("#sadStopCamera");
        const cameraPreview = overlay.querySelector("#sadCameraPreview");
        const cameraCanvas = overlay.querySelector("#sadCameraCanvas");
        const cameraControls = overlay.querySelector("#sadCameraControls");
        const resultsContainer = overlay.querySelector("#sadResults");

        function stopCamera() {
            if (cameraStream) {
                cameraStream.getTracks().forEach(track => track.stop());
                cameraStream = null;
            }
            cameraPreview.srcObject = null;
            cameraPreview.style.display = "none";
            cameraControls.hidden = true;
            openCameraButton.disabled = false;
            openCameraButton.textContent = "📷 Open Live Camera";
        }

        function clearPreviewObjectUrl() {
            if (previewObjectUrl) {
                URL.revokeObjectURL(previewObjectUrl);
                previewObjectUrl = null;
            }
        }

        function resetPhotoSelection() {
            chosenFile = null;
            fileInput.value = "";
            clearPreviewObjectUrl();
            preview.style.display = "none";
            preview.removeAttribute("src");
            resultsContainer.replaceChildren();
        }

        function displayChosenPhoto(file, message = "Photo selected. Ready to analyze.") {
            clearPreviewObjectUrl();
            previewObjectUrl = URL.createObjectURL(file);
            preview.src = previewObjectUrl;
            preview.style.display = "block";
            status.textContent = message;
        }

        function validateImageFile(file) {
            const allowed = ["image/jpeg", "image/png", "image/webp"];
            if (!allowed.includes(file.type)) {
                status.textContent = "Choose a JPEG, PNG, or WebP photograph.";
                return false;
            }
            if (file.size > 8 * 1024 * 1024) {
                status.textContent = "This image exceeds the 8 MB upload limit.";
                return false;
            }
            return true;
        }

        function setCropNameForSelection() {
            const selectedCrop = crops.find(crop => String(crop.id) === cropSelect.value);

            if (selectedCrop) {
                cropNameInput.value = selectedCrop.crop_name || "";
                cropNameInput.disabled = true;
                lastAutoCropName = cropNameInput.value;
                return;
            }

            if (cropNameInput.disabled || cropNameInput.value === lastAutoCropName) {
                cropNameInput.value = "";
            }
            cropNameInput.disabled = false;
            lastAutoCropName = "";
        }

        async function open() {
            if (!token()) {
                window.location.href = "login.html";
                return;
            }

            resetPhotoSelection();
            stopCamera();
            cropNameInput.disabled = false;
            cropNameInput.value = "";
            lastAutoCropName = "";
            status.textContent = "";
            overlay.style.display = "flex";
            await loadCrops(cropSelect, status);
            setCropNameForSelection();
            cropSelect.focus();
        }

        function close() {
            if (busy) return;
            stopCamera();
            overlay.style.display = "none";
            resetPhotoSelection();
        }

        async function startCamera() {
            if (!navigator.mediaDevices?.getUserMedia) {
                status.textContent = "Live camera access is unavailable in this browser or page context. Use Device Camera / Gallery or upload a photo. Camera preview requires HTTPS or localhost.";
                return;
            }

            stopCamera();
            status.textContent = "Requesting camera permission...";
            openCameraButton.disabled = true;

            try {
                cameraStream = await navigator.mediaDevices.getUserMedia({
                    video: {
                        facingMode: { ideal: "environment" },
                        width: { ideal: 1280 },
                        height: { ideal: 720 }
                    },
                    audio: false
                });

                cameraPreview.srcObject = cameraStream;
                cameraPreview.style.display = "block";
                cameraControls.hidden = false;
                openCameraButton.textContent = "Camera Ready";
                await cameraPreview.play();
                status.textContent = "Camera is ready. Point it at the affected plant part and capture a clear photo.";
            } catch (error) {
                stopCamera();

                if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
                    status.textContent = "Camera permission was denied. Allow camera access in your browser's site settings, then try again. You can also upload or select a device photo.";
                } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
                    status.textContent = "No camera was found on this device. Use the upload option to choose an existing photo.";
                } else if (error.name === "NotReadableError" || error.name === "TrackStartError") {
                    status.textContent = "The camera may already be in use by another application. Close other apps using the camera and try again.";
                } else {
                    status.textContent = `Unable to open the camera: ${error.message || "unknown camera error"}. Use the photo upload option if the problem continues.`;
                }
            }
        }

        async function captureCameraPhoto() {
            if (!cameraStream || !cameraPreview.videoWidth || !cameraPreview.videoHeight) {
                status.textContent = "Wait until the live camera preview appears, then capture the photo.";
                return;
            }

            const sourceWidth = cameraPreview.videoWidth;
            const sourceHeight = cameraPreview.videoHeight;
            const maxDimension = 1600;
            const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
            const width = Math.max(1, Math.round(sourceWidth * scale));
            const height = Math.max(1, Math.round(sourceHeight * scale));

            cameraCanvas.width = width;
            cameraCanvas.height = height;

            const context = cameraCanvas.getContext("2d");
            if (!context) {
                status.textContent = "Unable to capture from the camera. Please try uploading an existing photo.";
                return;
            }

            context.drawImage(cameraPreview, 0, 0, width, height);
            capturePhotoButton.disabled = true;
            status.textContent = "Capturing photo...";

            cameraCanvas.toBlob(blob => {
                capturePhotoButton.disabled = false;

                if (!blob) {
                    status.textContent = "The camera could not create an image. Please try again.";
                    return;
                }

                const file = new File([blob], `smartagri-camera-${Date.now()}.jpg`, {
                    type: "image/jpeg",
                    lastModified: Date.now()
                });

                if (!validateImageFile(file)) return;

                chosenFile = file;
                fileInput.value = "";
                displayChosenPhoto(file, "Photo captured successfully. It is ready for disease assessment.");
                stopCamera();
            }, "image/jpeg", 0.9);
        }

        launch.addEventListener("click", open);
        openCameraButton.addEventListener("click", startCamera);
        nativeCameraButton.addEventListener("click", () => fileInput.click());
        capturePhotoButton.addEventListener("click", captureCameraPhoto);
        stopCameraButton.addEventListener("click", () => {
            stopCamera();
            status.textContent = chosenFile
                ? "Camera stopped. Your selected photo is ready to analyze."
                : "Camera stopped. Take a photo or upload an existing image.";
        });
        cropSelect.addEventListener("change", setCropNameForSelection);
        overlay.querySelector("#sadClose").addEventListener("click", close);
        overlay.querySelector("#sadCancel").addEventListener("click", close);
        overlay.addEventListener("click", event => {
            if (event.target === overlay) close();
        });
        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && overlay.style.display === "flex") close();
        });

        fileInput.addEventListener("change", () => {
            const selectedFile = fileInput.files?.[0] || null;
            stopCamera();
            chosenFile = null;
            clearPreviewObjectUrl();
            preview.style.display = "none";
            preview.removeAttribute("src");
            status.textContent = "";
            resultsContainer.replaceChildren();

            if (!selectedFile) return;

            if (!validateImageFile(selectedFile)) {
                fileInput.value = "";
                return;
            }

            chosenFile = selectedFile;
            displayChosenPhoto(chosenFile);
        });

        window.addEventListener("pagehide", stopCamera, { once: true });
        analyzeButton.addEventListener("click", analyzePhoto);

        async function analyzePhoto() {
            if (busy) return;

            if (!chosenFile) {
                status.textContent = "Select or capture a plant photograph first.";
                return;
            }

            const cropId = cropSelect.value;
            const cropName = cropNameInput.value.trim();
            const formData = new FormData();
            formData.append("image", chosenFile);

            let endpoint = `${API_URL}/disease/analyze`;
            if (cropId) {
                endpoint = `${API_URL}/disease/crops/${encodeURIComponent(cropId)}/analyze`;
            } else if (cropName) {
                formData.append("crop_name", cropName);
            }

            busy = true;
            analyzeButton.disabled = true;
            analyzeButton.textContent = "Analyzing photo...";
            status.textContent = "Sending photo for image analysis. This may take a little while...";
            resultsContainer.replaceChildren();

            try {
                const response = await fetch(endpoint, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token()}` },
                    body: formData,
                    signal: AbortSignal.timeout(55000)
                });

                let data = {};
                try { data = await response.json(); } catch { data = {}; }

                if (response.status === 401) {
                    localStorage.removeItem("smartAgriToken");
                    localStorage.removeItem("token");
                    localStorage.removeItem("smartAgriUser");
                    window.location.href = "login.html";
                    return;
                }

                if (!response.ok || data.success !== true) {
                    throw new Error(data.message || `Analysis failed (${response.status}).`);
                }

                status.textContent = data.assessment?.status === "no_disease_detected"
                    ? "The model did not detect a likely disease in this image. This does not guarantee the plant is disease-free."
                    : data.assessment?.status === "possible_disease_detected"
                        ? "The model found possible plant health issues below. These are predictions, not confirmed diagnoses."
                        : "The model could not make a clear assessment from this photo. Try a sharper photo showing the affected area.";

                renderResults(data);
            } catch (error) {
                status.textContent = error.name === "TimeoutError"
                    ? "Analysis took too long. Try again with a smaller or clearer photo."
                    : (error.message || "Unable to analyze this photo.");
            } finally {
                busy = false;
                analyzeButton.disabled = false;
                analyzeButton.textContent = "Analyze Photo";
            }
        }

        function renderResults(data) {
            const container = resultsContainer;
            const assessment = data.assessment || {};
            const suggestions = Array.isArray(assessment.suggestions)
                ? assessment.suggestions
                : [];

            const heading = document.createElement("h3");
            heading.textContent = `Results for ${data.crop?.name || "selected plant"}`;
            heading.style.cssText = "font-size:18px;margin:18px 0 8px;color:#174d34";
            container.appendChild(heading);

            const context = document.createElement("p");
            context.className = "sad-muted";
            context.textContent = data.crop?.registered
                ? "This assessment is associated with your registered crop record."
                : "This assessment was run without requiring a registered crop record.";
            container.appendChild(context);

            if (suggestions.length === 0) {
                const message = document.createElement("p");
                message.className = "sad-muted";
                message.textContent = "No disease suggestions were returned. Recheck the plant and try a clear close-up photo if symptoms remain.";
                container.appendChild(message);
            } else {
                suggestions.forEach((suggestion, index) => {
                    const card = document.createElement("article");
                    card.className = "sad-result-card";

                    const title = document.createElement("h3");
                    title.textContent = `${index + 1}. ${suggestion.localName || suggestion.name}`;
                    card.appendChild(title);

                    if (suggestion.probabilityPercent !== null && suggestion.probabilityPercent !== undefined) {
                        const percent = document.createElement("span");
                        percent.className = "sad-percent";
                        percent.textContent = `Model probability: ${suggestion.probabilityPercent}%`;
                        card.appendChild(percent);
                    }

                    addResultParagraph(card, "Description", suggestion.description);
                    if (suggestion.cause) addResultParagraph(card, "Possible cause", suggestion.cause);
                    addResultParagraph(
                        card,
                        "Treatment information",
                        suggestion.treatment || "The provider did not return treatment details for this suggestion. Do not choose a pesticide based only on the prediction; consult a qualified local agricultural adviser and follow the product label."
                    );
                    container.appendChild(card);
                });
            }

            const disclaimer = document.createElement("p");
            disclaimer.className = "sad-disclaimer";
            disclaimer.textContent = assessment.disclaimer ||
                "AI image results are provisional and are not a confirmed diagnosis. Confirm disease and treatment with a qualified agricultural adviser, especially before using pesticides.";
            container.appendChild(disclaimer);
        }

        function addResultParagraph(parent, label, value) {
            const paragraph = document.createElement("p");
            const strong = document.createElement("strong");
            strong.textContent = `${label}: `;
            paragraph.append(strong, document.createTextNode(String(value || "Not available")));
            parent.appendChild(paragraph);
        }
    }

    async function loadCrops(select, status) {
        select.innerHTML = "";
        const genericOption = document.createElement("option");
        genericOption.value = "";
        genericOption.textContent = "Any plant — not registered";
        select.appendChild(genericOption);

        if (!token()) {
            window.location.href = "login.html";
            return;
        }

        try {
            const response = await fetch(`${API_URL}/crops`, {
                headers: {
                    Accept: "application/json",
                    Authorization: `Bearer ${token()}`
                }
            });

            let data = {};
            try { data = await response.json(); } catch { data = {}; }

            if (response.status === 401) {
                localStorage.removeItem("smartAgriToken");
                localStorage.removeItem("token");
                localStorage.removeItem("smartAgriUser");
                window.location.href = "login.html";
                return;
            }

            if (!response.ok || data.success === false) {
                throw new Error(data.message || "Could not load registered crops.");
            }

            crops = Array.isArray(data.crops) ? data.crops : [];

            crops.forEach(crop => {
                const option = document.createElement("option");
                option.value = String(crop.id);
                option.textContent = `${crop.crop_name || "Crop"} — ${crop.farm_name || "Farm"}`;
                select.appendChild(option);
            });

            const requestedCropId = new URLSearchParams(window.location.search).get("id");
            if (requestedCropId && crops.some(crop => String(crop.id) === requestedCropId)) {
                select.value = requestedCropId;
            } else {
                select.value = "";
            }

            if (!crops.length) {
                status.textContent = "No registered crops were found. That's okay — you can still analyze any plant photo without registering it.";
            }
        } catch (error) {
            // Failure to load registered crops should not block a generic image assessment.
            crops = [];
            select.innerHTML = "";
            select.appendChild(genericOption);
            select.value = "";
            status.textContent = `Registered crop records could not be loaded (${error.message}), but you can still analyze an unregistered plant photo.`;
        }
    }

    function init() {
        addStyles();
        buildUI();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
        init();
    }
})();
