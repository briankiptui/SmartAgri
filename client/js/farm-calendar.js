
"use strict";

(() => {
    const API_BASE = "http://localhost:5000/api";
    const token = localStorage.getItem("smartAgriToken");

    const $ = (id) => document.getElementById(id);

    const state = {
        farms: [],
        crops: [],
        activities: [],
        view: "month",
        cursor: new Date(),
        editingId: null
    };

    // =====================================================
    // DATE HELPERS
    // =====================================================

    const pad = (number) => String(number).padStart(2, "0");

    const dateKey = (date) =>
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

    const parseDate = (value) => {
        if (!value) return null;

        const raw = String(value).slice(0, 10);
        const [year, month, day] = raw.split("-").map(Number);

        return year && month && day
            ? new Date(year, month - 1, day)
            : null;
    };

    const startOfWeek = (date) => {
        const d = new Date(date);
        d.setDate(d.getDate() - d.getDay());
        d.setHours(0, 0, 0, 0);
        return d;
    };

    const addDays = (date, number) => {
        const d = new Date(date);
        d.setDate(d.getDate() + number);
        return d;
    };

    const sameDay = (a, b) =>
        !!a && !!b && dateKey(a) === dateKey(b);

    const escapeHtml = (value) =>
        String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[character]));

    const titleCase = (value) =>
        String(value || "other")
            .replace(/_/g, " ")
            .replace(/\b\w/g, character => character.toUpperCase());

    const localDateTime = (date, time) =>
        `${dateKey(date)}T${time || "09:00"}:00`;

    const getArray = (data, keys) => {
        if (Array.isArray(data)) return data;

        for (const key of keys) {
            if (Array.isArray(data?.[key])) {
                return data[key];
            }
        }

        if (Array.isArray(data?.data)) {
            return data.data;
        }

        return [];
    };

    // =====================================================
    // API CONNECTION
    // =====================================================

    async function api(path, options = {}) {
        const response = await fetch(`${API_BASE}${path}`, {
            ...options,
            headers: {
                ...(options.body
                    ? { "Content-Type": "application/json" }
                    : {}),
                ...(token
                    ? { Authorization: `Bearer ${token}` }
                    : {}),
                ...(options.headers || {})
            }
        });

        const payload = await response.json().catch(() => ({}));

        if (!response.ok || payload.success === false) {
            throw new Error(
                payload.message ||
                payload.error ||
                `Request failed (${response.status})`
            );
        }

        return payload;
    }

    // =====================================================
    // NOTIFICATIONS
    // =====================================================

    function notify(message) {
        const toast = $("toast");

        if (!toast) return;

        toast.textContent = message;
        toast.classList.add("show");

        clearTimeout(notify.timer);

        notify.timer = setTimeout(() => {
            toast.classList.remove("show");
        }, 2800);
    }

    // =====================================================
    // FARM AND CROP HELPERS
    // =====================================================

    function getFarmName(id) {
        const farm = state.farms.find(
            item => Number(item.id) === Number(id)
        );

        return farm?.farm_name ||
            farm?.name ||
            `Farm #${id}`;
    }

    function getCropName(id) {
        const crop = state.crops.find(
            item => Number(item.id) === Number(id)
        );

        return crop?.crop_name ||
            crop?.name ||
            "";
    }

    function isOverdue(activity) {
        const date = parseDate(activity.scheduled_date);

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        return date &&
            date < today &&
            !["completed", "cancelled"].includes(activity.status);
    }

    function activityTime(activity) {
        return activity?.scheduled_time
            ? String(activity.scheduled_time).slice(0, 5)
            : "";
    }

    // =====================================================
    // FILTERING
    // =====================================================

    function filteredActivities() {
        const farm = $("farmFilter").value;
        const status = $("statusFilter").value;
        const type = $("typeFilter").value;

        return state.activities.filter(activity => (
            (!farm || String(activity.farm_id) === farm) &&
            (!status || activity.status === status) &&
            (!type || activity.activity_type === type)
        ));
    }

    // =====================================================
    // LOAD INITIAL DATA
    // =====================================================

    async function loadInitialData() {
        if (!token) {
            notify("Please sign in to access your farm calendar.");

            $("calendarGrid").innerHTML = `
                <div class="loading-state">
                    Your session is missing. Please sign in again.
                </div>
            `;

            return;
        }

        try {
            const [farmResult, cropResult] = await Promise.all([
                api("/farms"),
                api("/crops")
            ]);

            state.farms = getArray(farmResult, [
                "farms",
                "results"
            ]);

            state.crops = getArray(cropResult, [
                "crops",
                "results"
            ]);

            populateFarmSelects();

            await loadActivities();

        } catch (error) {
            $("calendarGrid").innerHTML = `
                <div class="loading-state">
                    ${escapeHtml(error.message)}.
                    Check that the backend is running and your session is valid.
                </div>
            `;

            notify(error.message);
        }
    }

    // =====================================================
    // POPULATE FARM SELECTS
    // =====================================================

    function populateFarmSelects() {
        const options = state.farms.map(farm => `
            <option value="${farm.id}">
                ${escapeHtml(
                    farm.farm_name ||
                    farm.name ||
                    `Farm #${farm.id}`
                )}
            </option>
        `).join("");

        $("farmFilter").insertAdjacentHTML("beforeend", options);
        $("activityFarm").insertAdjacentHTML("beforeend", options);
    }

    // =====================================================
    // LOAD FARM ACTIVITIES
    // =====================================================

    async function loadActivities() {
        const params = new URLSearchParams();
        const farm = $("farmFilter").value;

        if (farm) {
            params.set("farm_id", farm);
        }

        const result = await api(
            `/farm-activities${params.toString()
                ? `?${params}`
                : ""}`
        );

        state.activities = getArray(result, [
            "activities",
            "results"
        ]);

        renderAll();
    }

    // =====================================================
    // RENDER EVERYTHING
    // =====================================================

    function renderAll() {
        renderCalendar();
        renderStats();
        renderSideLists();
    }

    // =====================================================
    // DASHBOARD STATISTICS
    // =====================================================

    function renderStats() {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const active = state.activities.filter(activity =>
            !["completed", "cancelled"].includes(activity.status)
        );

        $("statTotal").textContent = active.length;

        $("statToday").textContent = active.filter(activity =>
            sameDay(parseDate(activity.scheduled_date), today)
        ).length;

        $("statCompleted").textContent =
            state.activities.filter(activity =>
                activity.status === "completed"
            ).length;

        $("statOverdue").textContent =
            state.activities.filter(isOverdue).length;
    }

    // =====================================================
    // CALENDAR DATE GENERATION
    // =====================================================

    function getVisibleDates() {
        if (state.view === "day") {
            return [new Date(state.cursor)];
        }

        if (state.view === "week") {
            return Array.from(
                { length: 7 },
                (_, index) => addDays(
                    startOfWeek(state.cursor),
                    index
                )
            );
        }

        const first = new Date(
            state.cursor.getFullYear(),
            state.cursor.getMonth(),
            1
        );

        const start = startOfWeek(first);

        return Array.from(
            { length: 42 },
            (_, index) => addDays(start, index)
        );
    }

    // =====================================================
    // RENDER CALENDAR
    // =====================================================

    function renderCalendar() {
        const dates = getVisibleDates();

        const monthName = state.cursor.toLocaleDateString(
            undefined,
            {
                month: "long",
                year: "numeric"
            }
        );

        if (state.view === "month") {
            $("calendarHeading").textContent = monthName;

        } else if (state.view === "week") {
            $("calendarHeading").textContent =
                `${dates[0].toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric"
                })} - ${dates[6].toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric"
                })}`;

        } else {
            $("calendarHeading").textContent =
                state.cursor.toLocaleDateString(
                    undefined,
                    {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                        year: "numeric"
                    }
                );
        }

        $("weekdayRow").style.display =
            state.view === "day" ? "none" : "grid";

        $("calendarGrid").className =
            `calendar-grid ${state.view}-view`;

        const items = filteredActivities();

        if (state.view === "day") {
            $("calendarGrid").innerHTML =
                renderDay(dates[0], items);
            return;
        }

        $("calendarGrid").innerHTML = dates.map(date => {
            const key = dateKey(date);

            const dayItems = items
                .filter(activity =>
                    String(activity.scheduled_date).slice(0, 10) === key
                )
                .sort((a, b) =>
                    (activityTime(a) || "99:99")
                        .localeCompare(activityTime(b) || "99:99")
                );

            const chips = dayItems
                .slice(0, 3)
                .map(activity => `
                    <button
                        class="event-chip ${escapeHtml(activity.activity_type)}"
                        data-edit="${activity.id}"
                        title="${escapeHtml(activity.title)}"
                    >
                        ${escapeHtml(activity.title)}
                    </button>
                `)
                .join("");

            const more = dayItems.length > 3
                ? `<div class="more-events">+${dayItems.length - 3} more</div>`
                : "";

            return `
                <div
                    class="day-cell
                    ${date.getMonth() !== state.cursor.getMonth() &&
                        state.view === "month" ? "muted" : ""}
                    ${sameDay(date, new Date()) ? "today" : ""}"
                    data-day="${key}"
                >
                    <div class="day-number">${date.getDate()}</div>
                    ${chips}
                    ${more}
                </div>
            `;
        }).join("");
    }

    // =====================================================
    // DAILY VIEW
    // =====================================================

    function renderDay(date, items) {
        const dayItems = items
            .filter(activity =>
                String(activity.scheduled_date).slice(0, 10) === dateKey(date)
            )
            .sort((a, b) =>
                (activityTime(a) || "99:99")
                    .localeCompare(activityTime(b) || "99:99")
            );

        if (!dayItems.length) {
            return `
                <div class="loading-state">
                    No activities scheduled for this day.
                    Select &quot;Add activity&quot; to plan one.
                </div>
            `;
        }

        return `
            <div style="grid-column:1/-1;padding:8px 0">
                ${dayItems.map(activity =>
                    activityRow(activity)
                ).join("")}
            </div>
        `;
    }

    // =====================================================
    // ACTIVITY ROW
    // =====================================================

    function activityRow(activity) {
        const date = parseDate(activity.scheduled_date);

        const crop = activity.crop_id
            ? ` &middot; ${escapeHtml(getCropName(activity.crop_id) || "Crop")}`
            : "";

        return `
            <div class="activity-item">

                <div class="date-tile">
                    <strong>${date?.getDate() ?? "-"}</strong>
                    <small>
                        ${date?.toLocaleDateString(undefined, {
                            month: "short"
                        }) ?? ""}
                    </small>
                </div>

                <div class="activity-info">
                    <strong>${escapeHtml(activity.title)}</strong>

                    <small>
                        ${escapeHtml(getFarmName(activity.farm_id))}
                        ${crop}
                        &middot; ${activityTime(activity) || "Any time"}
                        &middot; ${titleCase(activity.status)}
                    </small>
                </div>

                <div class="activity-actions">

                    <button
                        class="mini-action"
                        data-edit="${activity.id}"
                        title="Edit activity"
                    >&#9998;</button>

                    ${
                        activity.status !== "completed"
                            ? `
                                <button
                                    class="mini-action"
                                    data-complete="${activity.id}"
                                    title="Mark complete"
                                >&#10003;</button>
                            `
                            : ""
                    }

                    <button
                        class="mini-action"
                        data-delete="${activity.id}"
                        title="Delete activity"
                    >&#215;</button>

                </div>
            </div>
        `;
    }

    // =====================================================
    // UPCOMING AND OVERDUE ACTIVITIES
    // =====================================================

    function renderSideLists() {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const upcoming = state.activities
            .filter(activity => {
                const date = parseDate(activity.scheduled_date);

                return date &&
                    date >= today &&
                    !["completed", "cancelled"].includes(activity.status);
            })
            .sort((a, b) =>
                String(a.scheduled_date).localeCompare(
                    String(b.scheduled_date)
                )
            )
            .slice(0, 6);

        const overdue = state.activities
            .filter(isOverdue)
            .sort((a, b) =>
                String(a.scheduled_date).localeCompare(
                    String(b.scheduled_date)
                )
            )
            .slice(0, 5);

        $("upcomingCount").textContent = upcoming.length;
        $("overdueCount").textContent = overdue.length;

        $("upcomingList").innerHTML = upcoming.length
            ? upcoming.map(activity => activityRow(activity)).join("")
            : `
                <div class="empty-state">
                    No upcoming activities. You're all caught up.
                </div>
            `;

        $("overdueList").innerHTML = overdue.length
            ? overdue.map(activity => activityRow(activity)).join("")
            : `
                <div class="empty-state">
                    No overdue activities. Nice work!
                </div>
            `;
    }

    // =====================================================
    // OPEN ACTIVITY MODAL
    // =====================================================

    function openModal(activity = null, presetDate = null) {
        state.editingId = activity?.id || null;

        $("activityForm").reset();
        $("formError").textContent = "";

        $("activityId").value = activity?.id || "";

        $("modalTitle").textContent = activity
            ? "Edit activity"
            : "Add activity";

        $("saveActivityBtn").textContent = activity
            ? "Save changes"
            : "Save activity";

        $("activityTitle").value = activity?.title || "";

        $("activityType").value =
            activity?.activity_type || "planting";

        $("activityFarm").value =
            activity?.farm_id || state.farms[0]?.id || "";

        updateCropOptions(activity?.crop_id || "");

        $("activityPriority").value =
            activity?.priority || "medium";

        $("activityDate").value =
            activity?.scheduled_date
                ? String(activity.scheduled_date).slice(0, 10)
                : dateKey(presetDate || state.cursor);

        $("activityTime").value = activityTime(activity || {});

        $("activityDescription").value =
            activity?.description || "";

        $("activityReminder").value = "";

        $("activityModal").classList.add("open");
        $("activityModal").setAttribute("aria-hidden", "false");
    }

    // =====================================================
    // CLOSE MODAL
    // =====================================================

    function closeModal() {
        $("activityModal").classList.remove("open");
        $("activityModal").setAttribute("aria-hidden", "true");
    }

    // =====================================================
    // UPDATE CROP OPTIONS
    // =====================================================

    function updateCropOptions(selected = "") {
        const farmId = Number($("activityFarm").value);

        const crops = state.crops.filter(
            crop => Number(crop.farm_id) === farmId
        );

        $("activityCrop").innerHTML = `
            <option value="">No specific crop</option>
            ${
                crops.map(crop => `
                    <option value="${crop.id}">
                        ${escapeHtml(
                            crop.crop_name ||
                            crop.name ||
                            `Crop #${crop.id}`
                        )}
                    </option>
                `).join("")
            }
        `;

        $("activityCrop").value = selected || "";
    }

    // =====================================================
    // SAVE ACTIVITY
    // =====================================================

    async function saveActivity(event) {
        event.preventDefault();

        $("formError").textContent = "";

        const date = $("activityDate").value;
        const time = $("activityTime").value;
        const reminderMinutes = $("activityReminder").value;

        const payload = {
            title: $("activityTitle").value.trim(),
            activity_type: $("activityType").value,
            farm_id: Number($("activityFarm").value),

            crop_id: $("activityCrop").value
                ? Number($("activityCrop").value)
                : null,

            priority: $("activityPriority").value,
            scheduled_date: date,
            scheduled_time: time || null,

            description:
                $("activityDescription").value.trim() || null
        };

        if (!payload.title || !payload.farm_id || !date) {
            $("formError").textContent =
                "Please enter a title, choose a farm and select a date.";
            return;
        }

        if (reminderMinutes !== "") {
            const when = new Date(
                `${date}T${time || "09:00"}:00`
            );

            when.setMinutes(
                when.getMinutes() - Number(reminderMinutes)
            );

            payload.reminders = [{
                reminder_at: localDateTime(
                    when,
                    `${pad(when.getHours())}:${pad(when.getMinutes())}`
                )
            }];
        }

        const id = state.editingId;

        $("saveActivityBtn").disabled = true;

        try {
            await api(
                id
                    ? `/farm-activities/${id}`
                    : "/farm-activities",
                {
                    method: id ? "PUT" : "POST",
                    body: JSON.stringify(payload)
                }
            );

            closeModal();
            await loadActivities();

            notify(
                id
                    ? "Activity updated."
                    : "Activity added to your calendar."
            );

        } catch (error) {
            $("formError").textContent = error.message;

        } finally {
            $("saveActivityBtn").disabled = false;
        }
    }

    // =====================================================
    // MARK ACTIVITY AS COMPLETED
    // =====================================================

    async function markComplete(id) {
        try {
            await api(`/farm-activities/${id}/status`, {
                method: "PATCH",
                body: JSON.stringify({
                    status: "completed"
                })
            });

            await loadActivities();
            notify("Activity marked as completed.");

        } catch (error) {
            notify(error.message);
        }
    }

    // =====================================================
    // DELETE ACTIVITY
    // =====================================================

    async function deleteActivity(id) {
        const activity = state.activities.find(
            item => Number(item.id) === Number(id)
        );

        if (!activity) return;

        if (!confirm(
            `Delete "${activity.title}"? This cannot be undone.`
        )) {
            return;
        }

        try {
            await api(`/farm-activities/${id}`, {
                method: "DELETE"
            });

            await loadActivities();
            notify("Activity deleted.");

        } catch (error) {
            notify(error.message);
        }
    }

    // =====================================================
    // CALENDAR NAVIGATION
    // =====================================================

    function movePeriod(direction) {
        if (state.view === "month") {
            state.cursor = new Date(
                state.cursor.getFullYear(),
                state.cursor.getMonth() + direction,
                1
            );

        } else if (state.view === "week") {
            state.cursor = addDays(
                state.cursor,
                direction * 7
            );

        } else {
            state.cursor = addDays(
                state.cursor,
                direction
            );
        }

        renderCalendar();
    }

    // =====================================================
    // EVENT LISTENERS
    // =====================================================

    function bindEvents() {
        $("addActivityBtn").addEventListener(
            "click",
            () => openModal()
        );

        $("closeModal").addEventListener(
            "click",
            closeModal
        );

        $("cancelModal").addEventListener(
            "click",
            closeModal
        );

        $("activityModal").addEventListener("click", event => {
            if (event.target === $("activityModal")) {
                closeModal();
            }
        });

        $("activityForm").addEventListener(
            "submit",
            saveActivity
        );

        $("activityFarm").addEventListener(
            "change",
            () => updateCropOptions()
        );

        $("prevPeriod").addEventListener(
            "click",
            () => movePeriod(-1)
        );

        $("nextPeriod").addEventListener(
            "click",
            () => movePeriod(1)
        );

        $("goToday").addEventListener("click", () => {
            state.cursor = new Date();
            renderCalendar();
        });

        document.querySelectorAll(".view-btn").forEach(button => {
            button.addEventListener("click", () => {
                state.view = button.dataset.view;

                document.querySelectorAll(".view-btn").forEach(item => {
                    item.classList.toggle(
                        "active",
                        item === button
                    );
                });

                renderCalendar();
            });
        });

        // Filters
        ["farmFilter", "statusFilter", "typeFilter"].forEach(id => {
            $(id).addEventListener("change", () => {
                if (id === "farmFilter") {
                    loadActivities().catch(error =>
                        notify(error.message)
                    );
                } else {
                    renderAll();
                }
            });
        });

        // Calendar grid interaction
        $("calendarGrid").addEventListener("click", event => {
            const edit = event.target.closest("[data-edit]");

            if (edit) {
                const activity = state.activities.find(
                    item => Number(item.id) === Number(edit.dataset.edit)
                );

                if (activity) {
                    openModal(activity);
                }

                return;
            }

            const cell = event.target.closest("[data-day]");

            if (cell) {
                const date = parseDate(cell.dataset.day);

                if (date) {
                    state.cursor = date;
                    state.view = "day";

                    document.querySelectorAll(".view-btn").forEach(button => {
                        button.classList.toggle(
                            "active",
                            button.dataset.view === "day"
                        );
                    });

                    renderCalendar();
                }
            }
        });

        // Activity actions in calendar and side lists
        document.addEventListener("click", event => {
            const edit = event.target.closest("[data-edit]");
            const complete = event.target.closest("[data-complete]");
            const del = event.target.closest("[data-delete]");

            if (edit && !edit.closest("#calendarGrid")) {
                const activity = state.activities.find(
                    item => Number(item.id) === Number(edit.dataset.edit)
                );

                if (activity) {
                    openModal(activity);
                }

                return;
            }

            if (complete) {
                markComplete(complete.dataset.complete);
            }

            if (del) {
                deleteActivity(del.dataset.delete);
            }
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                closeModal();
            }
        });
        const notificationButton = $("enableNotificationsBtn");

        if (notificationButton) {
            notificationButton.addEventListener("click", enablePushNotifications);
        }
    }

    // =====================================================
    // INITIALISE USER DETAILS
    // =====================================================

    function initialiseUser() {
        let user = {};

        try {
            user = JSON.parse(
                localStorage.getItem("smartAgriUser") || "{}"
            );
        } catch (_) {
            user = {};
        }

        const name =
            user.full_name ||
            user.name ||
            user.fullName ||
            "Farmer";

        $("sidebarUser").textContent = name;

        $("userAvatar").textContent =
            name.charAt(0).toUpperCase();

        $("topAvatar").textContent =
            name.charAt(0).toUpperCase();

        $("todayLabel").textContent =
            new Date().toLocaleDateString(
                undefined,
                {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric"
                }
            );
    }
// =====================================================
// BROWSER PUSH NOTIFICATIONS
// =====================================================

async function registerPushNotifications() {
    if (!("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)) {
        console.warn("Browser push notifications are not supported.");
        return;
    }

    try {
        await navigator.serviceWorker.register("/service-worker.js");
        console.log("SmartAgri service worker registered.");
    } catch (error) {
        console.error("Service worker registration failed:", error);
    }
}


// Convert the VAPID public key for browser subscription
function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
        .replace(/-/g, "+")
        .replace(/_/g, "/");

    const rawData = window.atob(base64);

    return Uint8Array.from(
        [...rawData].map(char => char.charCodeAt(0))
    );
}

// Enable browser push notifications
async function enablePushNotifications() {
    try {
        if (!token) {
            alert("Please log in again before enabling notifications.");
            return;
        }

        const permission = await Notification.requestPermission();

        if (permission !== "granted") {
            alert("Notification permission was not granted.");
            return;
        }

        const registration = await navigator.serviceWorker.ready;

        const keyResponse = await fetch(
            `${API_BASE}/push-notifications/public-key`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const keyData = await keyResponse.json();

        if (!keyResponse.ok || !keyData.publicKey) {
            throw new Error(keyData.message || "Could not retrieve notification key.");
        }

        let subscription = await registration.pushManager.getSubscription();

        if (!subscription) {
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(keyData.publicKey)
            });
        }

        const response = await fetch(
            `${API_BASE}/push-notifications/subscribe`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify(subscription)
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Could not save notification subscription.");
        }

        alert("SmartAgri browser notifications enabled successfully.");

    } catch (error) {
        console.error("Enable push notifications error:", error);
        alert("Could not enable notifications: " + error.message);
    }
}

    // =====================================================
    // START APPLICATION
    // =====================================================

    document.addEventListener("DOMContentLoaded", () => {
        initialiseUser();
        bindEvents();
        registerPushNotifications();
        loadInitialData();
    });

})();











