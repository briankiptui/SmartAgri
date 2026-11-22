"use strict";

document.addEventListener("DOMContentLoaded", () => {

    const API_BASE = "http://localhost:5000/api";
    const TOKEN_KEY = "smartAgriToken";

    const $ = id => document.getElementById(id);

    const elements = {
        type: $("reportType"),
        start: $("startDate"),
        end: $("endDate"),
        hint: $("filterHint"),
        generate: $("generateReportBtn"),
        clear: $("clearFiltersBtn"),
        status: $("builderStatus"),
        title: $("previewTitle"),
        summary: $("summaryGrid"),
        description: $("reportDescription"),
        count: $("recordsCount"),
        table: $("tableWrap"),
        notes: $("reportNotes"),
        notesList: $("reportNotesList"),
        exports: $("exportActions"),
        pdf: $("exportPdfBtn"),
        excel: $("exportExcelBtn"),
        toast: $("reportsToast"),
        logout: $("reportsLogoutBtn")
    };

    const token = localStorage.getItem(TOKEN_KEY);

    let currentReport = null;
    let toastTimer = null;

    const reportHints = {
        farm: "The date range applies to the farm registration date.",

        "crop-production":
            "The date range uses planting date, or crop registration date when planting date is unavailable.",

        disease:
            "The date range applies to the disease assessment date.",

        "farm-performance":
            "The date range filters crop planting/registration dates and disease assessment dates.",

        "ai-insights":
            "The date range filters AI messages by the date each message was created."
    };

    // =====================================================
    // AUTHENTICATION CHECK
    // =====================================================

    if (!token) {
        window.location.href = "login.html";
        return;
    }

    // =====================================================
    // TOAST NOTIFICATIONS
    // =====================================================

    function showToast(message) {
        elements.toast.textContent = message;
        elements.toast.classList.add("show");

        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            elements.toast.classList.remove("show");
        }, 3500);
    }

    // =====================================================
    // STATUS MESSAGE
    // =====================================================

    function setStatus(message) {
        elements.status.textContent = message;
    }

    // =====================================================
    // HTML ESCAPING
    // =====================================================

    function escapeHTML(value) {
        return String(value ?? "").replace(
            /[&<>"']/g,
            char => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            })[char]
        );
    }

    // =====================================================
    // DISPLAY FORMATTING
    // =====================================================

    function displayValue(value, key) {
        if (
            value === null ||
            value === undefined ||
            value === ""
        ) {
            return "—";
        }

        if (key === "is_healthy") {
            return Number(value) === 1
                ? "Yes"
                : Number(value) === 0
                    ? "No"
                    : "—";
        }

        if (
            key.endsWith("_at") ||
            key.toLowerCase().includes("date")
        ) {
            const date = new Date(value);

            if (!Number.isNaN(date.getTime())) {
                return date.toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric"
                });
            }
        }

        return String(value);
    }

    // =====================================================
    // BUILD REQUEST PARAMETERS
    // =====================================================

    function getParams() {
        const params = new URLSearchParams({
            type: elements.type.value
        });

        if (elements.start.value) {
            params.set("startDate", elements.start.value);
        }

        if (elements.end.value) {
            params.set("endDate", elements.end.value);
        }

        return params;
    }

    // =====================================================
    // API REQUEST
    // =====================================================

    async function apiRequest(url, options = {}) {
        const response = await fetch(url, {
            ...options,

            headers: {
                ...(options.headers || {}),
                Authorization: `Bearer ${token}`
            }
        });

        if (response.status === 401) {
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem("smartAgriUser");

            window.location.href = "login.html";

            throw new Error(
                "Your session has expired. Please sign in again."
            );
        }

        return response;
    }

    // =====================================================
    // RENDER SUMMARY CARDS
    // =====================================================

    function renderSummary(report) {
        const items = [
            ...report.summary.map(item => ({
                label: item.label,
                value: item.value,
                detail: "From your saved records"
            })),

            {
                label: "Records returned",
                value: report.rows.length,
                detail: "Matching the selected filters"
            }
        ].slice(0, 6);

        elements.summary.innerHTML = items.map(item => `
            <article class="summary-card">
                <span>${escapeHTML(item.label)}</span>

                <strong>${escapeHTML(item.value)}</strong>

                <small>${escapeHTML(item.detail)}</small>
            </article>
        `).join("");

        while (elements.summary.children.length < 3) {
            elements.summary.insertAdjacentHTML(
                "beforeend",
                `
                <article class="summary-card summary-placeholder">
                    <span>REPORT INFORMATION</span>
                    <strong>—</strong>
                    <small>See the report records below</small>
                </article>
                `
            );
        }
    }

    // =====================================================
    // RENDER REPORT TABLE
    // =====================================================

    function renderTable(report) {
        elements.count.textContent =
            `${report.rows.length} record${report.rows.length === 1 ? "" : "s"} found`;

        if (!report.rows.length) {
            elements.table.innerHTML = `
                <div class="empty-state">

                    <span class="empty-icon">⌕</span>

                    <strong>No matching records</strong>

                    <p>
                        There is no saved data for this report
                        and date range.
                    </p>

                </div>
            `;

            return;
        }

        const headings = report.columns.map(column => `
            <th scope="col">
                ${escapeHTML(column.header)}
            </th>
        `).join("");

        const body = report.rows.map(row => `
            <tr>
                ${report.columns.map(column => `
                    <td>
                        ${escapeHTML(
                            displayValue(
                                row[column.key],
                                column.key
                            )
                        )}
                    </td>
                `).join("")}
            </tr>
        `).join("");

        elements.table.innerHTML = `
            <table>

                <thead>
                    <tr>
                        ${headings}
                    </tr>
                </thead>

                <tbody>
                    ${body}
                </tbody>

            </table>
        `;
    }

    // =====================================================
    // RENDER REPORT NOTES
    // =====================================================

    function renderNotes(notes) {
        if (!Array.isArray(notes) || !notes.length) {
            elements.notes.hidden = true;
            return;
        }

        elements.notesList.innerHTML = notes.map(note => `
            <li>${escapeHTML(note)}</li>
        `).join("");

        elements.notes.hidden = false;
    }

    // =====================================================
    // GENERATE REPORT PREVIEW
    // =====================================================

    async function generatePreview() {
        if (
            elements.start.value &&
            elements.end.value &&
            elements.start.value > elements.end.value
        ) {
            showToast(
                "The start date cannot be later than the end date."
            );

            return;
        }

        elements.generate.disabled = true;
        elements.generate.textContent = "Generating preview…";

        elements.exports.hidden = true;

        setStatus("Retrieving your records…");

        try {
            const response = await apiRequest(
                `${API_BASE}/reports/preview?${getParams().toString()}`
            );

            const payload = await response.json();

            if (!response.ok || !payload.success) {
                throw new Error(
                    payload.message ||
                    "Could not generate the report."
                );
            }

            currentReport = payload.report;

            elements.title.textContent = currentReport.title;

            elements.description.textContent =
                currentReport.description;

            elements.description.hidden = false;

            renderSummary(currentReport);
            renderTable(currentReport);
            renderNotes(currentReport.notes);

            elements.exports.hidden = false;

            setStatus(
                `Generated ${new Date(
                    currentReport.generatedAt
                ).toLocaleString()}`
            );

            showToast("Your report preview is ready.");

        } catch (error) {
            console.error("Report preview error:", error);

            setStatus(
                error.message || "Unable to generate report."
            );

            showToast(
                error.message || "Unable to generate report."
            );

        } finally {
            elements.generate.disabled = false;

            elements.generate.innerHTML =
                "<span>↗</span> Generate preview";
        }
    }

    // =====================================================
    // DOWNLOAD PDF OR EXCEL REPORT
    // =====================================================

    async function downloadReport(format) {
        if (!currentReport) {
            showToast("Generate a report preview first.");
            return;
        }

        const button = format === "pdf"
            ? elements.pdf
            : elements.excel;

        const originalText = button.textContent;

        button.disabled = true;
        button.textContent = "Preparing…";

        try {
            const response = await apiRequest(
                `${API_BASE}/reports/export/${format}?${getParams().toString()}`
            );

            if (!response.ok) {
                let message = "The report could not be exported.";

                try {
                    const payload = await response.json();

                    message = payload.message || message;

                } catch (_) {
                    // The response may not contain JSON.
                }

                throw new Error(message);
            }

            const blob = await response.blob();

            const disposition =
                response.headers.get("Content-Disposition") || "";

            const match = disposition.match(
                /filename="?([^"]+)"?/i
            );

            const extension = format === "pdf"
                ? "pdf"
                : "xlsx";

            const filename = match
                ? match[1]
                : `SmartAgri_${elements.type.value}.${extension}`;

            const objectUrl = URL.createObjectURL(blob);

            const link = document.createElement("a");

            link.href = objectUrl;
            link.download = filename;

            document.body.appendChild(link);

            link.click();
            link.remove();

            URL.revokeObjectURL(objectUrl);

            showToast(
                `${format.toUpperCase()} report downloaded.`
            );

        } catch (error) {
            console.error(`${format} export error:`, error);

            showToast(
                error.message || "Export failed."
            );

        } finally {
            button.disabled = false;
            button.textContent = originalText;
        }
    }

    // =====================================================
    // REPORT TYPE CHANGE
    // =====================================================

    elements.type.addEventListener("change", () => {
        elements.hint.textContent =
            reportHints[elements.type.value] || "";

        currentReport = null;

        elements.exports.hidden = true;

        elements.title.textContent =
            "Your report will appear here";

        elements.summary.innerHTML = `
            <article class="summary-card summary-placeholder">
                <span>REPORT SUMMARY</span>
                <strong>—</strong>
                <small>Generate a preview to see your data</small>
            </article>

            <article class="summary-card summary-placeholder">
                <span>RECORDS</span>
                <strong>—</strong>
                <small>Live records from your account</small>
            </article>

            <article class="summary-card summary-placeholder">
                <span>DATE RANGE</span>
                <strong>—</strong>
                <small>Optional filters</small>
            </article>
        `;

        elements.description.hidden = true;
        elements.notes.hidden = true;

        elements.count.textContent =
            "No report generated yet";

        elements.table.innerHTML = `
            <div class="empty-state">

                <span class="empty-icon">▤</span>

                <strong>Ready to generate</strong>

                <p>
                    Choose Generate preview to load
                    your selected report.
                </p>

            </div>
        `;

        setStatus(
            "Report type changed. Generate a new preview."
        );
    });

    // =====================================================
    // GENERATE BUTTON
    // =====================================================

    elements.generate.addEventListener(
        "click",
        generatePreview
    );

    // =====================================================
    // CLEAR FILTERS
    // =====================================================

    elements.clear.addEventListener("click", () => {
        elements.start.value = "";
        elements.end.value = "";

        // The old preview no longer matches the selected filters.
        currentReport = null;
        elements.exports.hidden = true;

        setStatus(
            "Date filters cleared. Generate a new preview."
        );

        showToast("Date filters cleared.");
    });

    // =====================================================
    // EXPORT BUTTONS
    // =====================================================

    elements.pdf.addEventListener("click", () => {
        downloadReport("pdf");
    });

    elements.excel.addEventListener("click", () => {
        downloadReport("excel");
    });

    // =====================================================
    // LOG OUT
    // =====================================================

    elements.logout.addEventListener("click", () => {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem("smartAgriUser");

        window.location.href = "login.html";
    });

    // =====================================================
    // INITIALIZE
    // =====================================================

    elements.hint.textContent =
        reportHints[elements.type.value] || "";

});