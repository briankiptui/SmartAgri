
"use strict";

const express = require("express");
const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authMiddleware);

// =========================================================
// CONSTANTS AND HELPERS
// =========================================================

const ACTIVITY_TYPES = new Set([
    "planting",
    "irrigation",
    "fertilizing",
    "spraying",
    "pruning",
    "inspection",
    "harvesting",
    "soil_testing",
    "weeding",
    "other"
]);

const PRIORITIES = new Set(["low", "medium", "high"]);

const STATUSES = new Set([
    "pending",
    "in_progress",
    "completed",
    "cancelled"
]);

function validId(value) {
    return /^\d+$/.test(String(value || "")) &&
        Number(value) > 0 &&
        Number.isSafeInteger(Number(value));
}

function validDate(value) {
    if (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

function validTime(value) {
    if (value === null || value === undefined || value === "") {
        return true;
    }

    return typeof value === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);
}

function validDateTime(value) {
    if (typeof value !== "string") {
        return false;
    }

    const normalized = value.replace("T", " ").replace(/Z$/, "");

    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(normalized)) {
        return false;
    }

    const [datePart, timePart] = normalized.split(" ");

    return validDate(datePart) && validTime(timePart);
}

function normalizeDateTime(value) {
    let normalized = value.replace("T", " ").replace(/Z$/, "");

    if (normalized.length === 16) {
        normalized += ":00";
    }

    return normalized;
}

function normalizeOptionalText(value) {
    if (value === undefined || value === null || value === "") {
        return null;
    }

    return typeof value === "string" ? value.trim() || null : null;
}

function sendServerError(res, error, label) {
    console.error(`${label}:`, error);

    return res.status(500).json({
        success: false,
        message: "A server error occurred while processing the activity."
    });
}

// Verify that the farm belongs to the authenticated farmer.
async function verifyFarm(farmId, userId) {
    const [farms] = await db.execute(
        `SELECT id
         FROM farms
         WHERE id = ?
         AND user_id = ?
         LIMIT 1`,
        [farmId, userId]
    );

    return farms.length > 0;
}

// Verify that the crop belongs to the selected farm.
async function verifyCrop(cropId, farmId) {
    if (cropId === null || cropId === undefined || cropId === "") {
        return true;
    }

    if (!validId(cropId)) {
        return false;
    }

    const [crops] = await db.execute(
        `SELECT id
         FROM crops
         WHERE id = ?
         AND farm_id = ?
         LIMIT 1`,
        [cropId, farmId]
    );

    return crops.length > 0;
}

// Verify activity ownership before changing it.
async function getOwnedActivity(activityId, userId) {
    const [activities] = await db.execute(
        `SELECT
            a.*,
            f.farm_name,
            c.crop_name
         FROM farm_activities a
         INNER JOIN farms f ON f.id = a.farm_id
         LEFT JOIN crops c ON c.id = a.crop_id
         WHERE a.id = ?
         AND a.user_id = ?
         LIMIT 1`,
        [activityId, userId]
    );

    return activities.length ? activities[0] : null;
}

// Validate reminder dates supplied when creating or updating an activity.
function validateReminders(reminders) {
    if (reminders === undefined) {
        return { valid: true, values: null };
    }

    if (!Array.isArray(reminders) || reminders.length > 10) {
        return {
            valid: false,
            message: "Reminders must be an array containing no more than 10 dates."
        };
    }

    const values = [];

    for (const reminder of reminders) {
        const reminderAt =
            typeof reminder === "string"
                ? reminder
                : reminder && reminder.reminder_at;

        if (!validDateTime(reminderAt)) {
            return {
                valid: false,
                message: "Each reminder must have a valid date and time."
            };
        }

        values.push(normalizeDateTime(reminderAt));
    }

    return {
        valid: true,
        values
    };
}

async function replaceReminders(activityId, reminders) {
    await db.execute(
        `DELETE FROM activity_reminders
         WHERE activity_id = ?`,
        [activityId]
    );

    for (const reminderAt of reminders) {
        await db.execute(
            `INSERT INTO activity_reminders
                (activity_id, reminder_at, status)
             VALUES (?, ?, 'pending')`,
            [activityId, reminderAt]
        );
    }
}

// =========================================================
// CREATE FARM ACTIVITY
// POST /api/farm-activities
// =========================================================

router.post("/", async (req, res) => {
    try {
        const {
            farm_id,
            crop_id,
            title,
            activity_type,
            description,
            scheduled_date,
            scheduled_time,
            priority,
            reminders
        } = req.body;

        if (
            !validId(farm_id) ||
            !title ||
            typeof title !== "string" ||
            !title.trim() ||
            title.trim().length > 150 ||
            !activity_type ||
            !ACTIVITY_TYPES.has(activity_type) ||
            !validDate(scheduled_date)
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid farm, title, activity type and scheduled date."
            });
        }

        if (!validTime(scheduled_time)) {
            return res.status(400).json({
                success: false,
                message: "Scheduled time must use HH:MM or HH:MM:SS format."
            });
        }

        const selectedPriority = priority || "medium";

        if (!PRIORITIES.has(selectedPriority)) {
            return res.status(400).json({
                success: false,
                message: "Priority must be low, medium or high."
            });
        }

        const reminderValidation = validateReminders(reminders);

        if (!reminderValidation.valid) {
            return res.status(400).json({
                success: false,
                message: reminderValidation.message
            });
        }

        const farmExists = await verifyFarm(farm_id, req.user.id);

        if (!farmExists) {
            return res.status(404).json({
                success: false,
                message: "Farm not found or you do not have permission to use it."
            });
        }

        const selectedCropId =
            crop_id === undefined || crop_id === null || crop_id === ""
                ? null
                : Number(crop_id);

        if (
            selectedCropId !== null &&
            !(await verifyCrop(selectedCropId, farm_id))
        ) {
            return res.status(400).json({
                success: false,
                message: "The selected crop does not belong to this farm."
            });
        }

        const [result] = await db.execute(
            `INSERT INTO farm_activities (
                user_id,
                farm_id,
                crop_id,
                title,
                activity_type,
                description,
                scheduled_date,
                scheduled_time,
                priority,
                status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
                req.user.id,
                Number(farm_id),
                selectedCropId,
                title.trim(),
                activity_type,
                normalizeOptionalText(description),
                scheduled_date,
                scheduled_time || null,
                selectedPriority
            ]
        );

        if (reminderValidation.values !== null) {
            await replaceReminders(
                result.insertId,
                reminderValidation.values
            );
        }

        const activity = await getOwnedActivity(
            result.insertId,
            req.user.id
        );

        return res.status(201).json({
            success: true,
            message: "Farm activity created successfully.",
            activity
        });

    } catch (error) {
        return sendServerError(res, error, "Create farm activity error");
    }
});

// =========================================================
// GET ALL FARM ACTIVITIES
// GET /api/farm-activities
// =========================================================

router.get("/", async (req, res) => {
    try {
        const {
            farm_id,
            crop_id,
            status,
            activity_type,
            start_date,
            end_date
        } = req.query;

        const conditions = ["a.user_id = ?"];
        const params = [req.user.id];

        if (farm_id !== undefined) {
            if (!validId(farm_id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid farm ID."
                });
            }

            conditions.push("a.farm_id = ?");
            params.push(Number(farm_id));
        }

        if (crop_id !== undefined) {
            if (!validId(crop_id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid crop ID."
                });
            }

            conditions.push("a.crop_id = ?");
            params.push(Number(crop_id));
        }

        if (status !== undefined) {
            if (!STATUSES.has(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid activity status."
                });
            }

            conditions.push("a.status = ?");
            params.push(status);
        }

        if (activity_type !== undefined) {
            if (!ACTIVITY_TYPES.has(activity_type)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid activity type."
                });
            }

            conditions.push("a.activity_type = ?");
            params.push(activity_type);
        }

        if (start_date !== undefined) {
            if (!validDate(start_date)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid start date."
                });
            }

            conditions.push("a.scheduled_date >= ?");
            params.push(start_date);
        }

        if (end_date !== undefined) {
            if (!validDate(end_date)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid end date."
                });
            }

            conditions.push("a.scheduled_date <= ?");
            params.push(end_date);
        }

        if (
            start_date &&
            end_date &&
            start_date > end_date
        ) {
            return res.status(400).json({
                success: false,
                message: "Start date cannot be after end date."
            });
        }

        const [activities] = await db.execute(
            `SELECT
                a.*,
                f.farm_name,
                f.location AS farm_location,
                c.crop_name,
                (
                    SELECT COUNT(*)
                    FROM activity_reminders ar
                    WHERE ar.activity_id = a.id
                ) AS reminder_count
             FROM farm_activities a
             INNER JOIN farms f ON f.id = a.farm_id
             LEFT JOIN crops c ON c.id = a.crop_id
             WHERE ${conditions.join(" AND ")}
             ORDER BY a.scheduled_date ASC,
                      a.scheduled_time ASC,
                      a.created_at DESC`,
            params
        );

        return res.json({
            success: true,
            count: activities.length,
            activities
        });

    } catch (error) {
        return sendServerError(res, error, "Get farm activities error");
    }
});

// =========================================================
// GET ACTIVITY REMINDERS
// GET /api/farm-activities/reminders
// GET /api/farm-activities/reminders/upcoming
// =========================================================

router.get("/reminders/upcoming", async (req, res) => {
    try {
        const [reminders] = await db.execute(
            `SELECT
                ar.id AS reminder_id,
                ar.activity_id,
                ar.reminder_at,
                ar.status AS reminder_status,
                ar.sent_at,
                a.title,
                a.activity_type,
                a.scheduled_date,
                a.scheduled_time,
                a.status AS activity_status,
                f.id AS farm_id,
                f.farm_name,
                c.crop_name
             FROM activity_reminders ar
             INNER JOIN farm_activities a
                ON a.id = ar.activity_id
             INNER JOIN farms f
                ON f.id = a.farm_id
             LEFT JOIN crops c
                ON c.id = a.crop_id
             WHERE a.user_id = ?
             AND ar.status = 'pending'
             ORDER BY ar.reminder_at ASC
             LIMIT 100`,
            [req.user.id]
        );

        return res.json({
            success: true,
            count: reminders.length,
            reminders
        });

    } catch (error) {
        return sendServerError(res, error, "Get upcoming reminders error");
    }
});

router.get("/reminders", async (req, res) => {
    try {
        const reminderStatus = req.query.status;

        const allowedReminderStatuses = [
            "pending",
            "sent",
            "cancelled"
        ];

        if (
            reminderStatus &&
            !allowedReminderStatuses.includes(reminderStatus)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid reminder status."
            });
        }

        let statusCondition = "";
        const params = [req.user.id];

        if (reminderStatus) {
            statusCondition = "AND ar.status = ?";
            params.push(reminderStatus);
        }

        const [reminders] = await db.execute(
            `SELECT
                ar.id AS reminder_id,
                ar.activity_id,
                ar.reminder_at,
                ar.status AS reminder_status,
                ar.sent_at,
                a.title,
                a.activity_type,
                a.scheduled_date,
                a.status AS activity_status,
                f.farm_name,
                c.crop_name
             FROM activity_reminders ar
             INNER JOIN farm_activities a
                ON a.id = ar.activity_id
             INNER JOIN farms f
                ON f.id = a.farm_id
             LEFT JOIN crops c
                ON c.id = a.crop_id
             WHERE a.user_id = ?
             ${statusCondition}
             ORDER BY ar.reminder_at ASC`,
            params
        );

        return res.json({
            success: true,
            count: reminders.length,
            reminders
        });

    } catch (error) {
        return sendServerError(res, error, "Get reminders error");
    }
});

// =========================================================
// GET ONE FARM ACTIVITY
// GET /api/farm-activities/:id
// =========================================================

router.get("/:id", async (req, res) => {
    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid activity ID."
            });
        }

        const activity = await getOwnedActivity(
            req.params.id,
            req.user.id
        );

        if (!activity) {
            return res.status(404).json({
                success: false,
                message: "Activity not found."
            });
        }

        const [reminders] = await db.execute(
            `SELECT id, activity_id, reminder_at, status, sent_at, created_at
             FROM activity_reminders
             WHERE activity_id = ?
             ORDER BY reminder_at ASC`,
            [activity.id]
        );

        return res.json({
            success: true,
            activity: {
                ...activity,
                reminders
            }
        });

    } catch (error) {
        return sendServerError(res, error, "Get one farm activity error");
    }
});

// =========================================================
// UPDATE FARM ACTIVITY
// PUT /api/farm-activities/:id
// =========================================================

router.put("/:id", async (req, res) => {
    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid activity ID."
            });
        }

        const existing = await getOwnedActivity(
            req.params.id,
            req.user.id
        );

        if (!existing) {
            return res.status(404).json({
                success: false,
                message: "Activity not found."
            });
        }

        const {
            farm_id,
            crop_id,
            title,
            activity_type,
            description,
            scheduled_date,
            scheduled_time,
            priority,
            status,
            reminders
        } = req.body;

        const selectedFarmId =
            farm_id === undefined ? existing.farm_id : farm_id;

        const selectedCropId =
            crop_id === undefined
                ? existing.crop_id
                : crop_id === null || crop_id === ""
                    ? null
                    : Number(crop_id);

        const selectedTitle =
            title === undefined ? existing.title : title;

        const selectedType =
            activity_type === undefined
                ? existing.activity_type
                : activity_type;

        const selectedDate =
            scheduled_date === undefined
                ? String(existing.scheduled_date).slice(0, 10)
                : scheduled_date;

        const selectedTime =
            scheduled_time === undefined
                ? existing.scheduled_time
                : scheduled_time;

        const selectedPriority =
            priority === undefined ? existing.priority : priority;

        const selectedStatus =
            status === undefined ? existing.status : status;

        const selectedDescription =
            description === undefined
                ? existing.description
                : normalizeOptionalText(description);

        if (
            !validId(selectedFarmId) ||
            typeof selectedTitle !== "string" ||
            !selectedTitle.trim() ||
            selectedTitle.trim().length > 150 ||
            !ACTIVITY_TYPES.has(selectedType) ||
            !validDate(selectedDate) ||
            !PRIORITIES.has(selectedPriority) ||
            !STATUSES.has(selectedStatus) ||
            !validTime(selectedTime)
        ) {
            return res.status(400).json({
                success: false,
                message: "One or more activity fields are invalid."
            });
        }

        if (
            selectedCropId !== null &&
            !validId(selectedCropId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid crop ID."
            });
        }

        const reminderValidation = validateReminders(reminders);

        if (!reminderValidation.valid) {
            return res.status(400).json({
                success: false,
                message: reminderValidation.message
            });
        }

        if (!(await verifyFarm(selectedFarmId, req.user.id))) {
            return res.status(404).json({
                success: false,
                message: "Farm not found or you do not have permission to use it."
            });
        }

        if (
            selectedCropId !== null &&
            !(await verifyCrop(selectedCropId, selectedFarmId))
        ) {
            return res.status(400).json({
                success: false,
                message: "The selected crop does not belong to this farm."
            });
        }

        const completedAt =
            selectedStatus === "completed"
                ? existing.status === "completed"
                    ? existing.completed_at
                    : new Date()
                : null;

        await db.execute(
            `UPDATE farm_activities
             SET
                farm_id = ?,
                crop_id = ?,
                title = ?,
                activity_type = ?,
                description = ?,
                scheduled_date = ?,
                scheduled_time = ?,
                priority = ?,
                status = ?,
                completed_at = ?
             WHERE id = ?
             AND user_id = ?`,
            [
                Number(selectedFarmId),
                selectedCropId,
                selectedTitle.trim(),
                selectedType,
                selectedDescription,
                selectedDate,
                selectedTime || null,
                selectedPriority,
                selectedStatus,
                completedAt,
                req.params.id,
                req.user.id
            ]
        );

        if (reminderValidation.values !== null) {
            await replaceReminders(
                req.params.id,
                reminderValidation.values
            );
        }

        const activity = await getOwnedActivity(
            req.params.id,
            req.user.id
        );

        return res.json({
            success: true,
            message: "Farm activity updated successfully.",
            activity
        });

    } catch (error) {
        return sendServerError(res, error, "Update farm activity error");
    }
});

// =========================================================
// UPDATE ACTIVITY STATUS
// PATCH /api/farm-activities/:id/status
// =========================================================

router.patch("/:id/status", async (req, res) => {
    try {
        const { status } = req.body;

        if (!validId(req.params.id) || !STATUSES.has(status)) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid activity ID and status."
            });
        }

        const completedAt =
            status === "completed" ? new Date() : null;

        const [result] = await db.execute(
            `UPDATE farm_activities
             SET
                status = ?,
                completed_at = ?
             WHERE id = ?
             AND user_id = ?`,
            [
                status,
                completedAt,
                req.params.id,
                req.user.id
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Activity not found."
            });
        }

        const activity = await getOwnedActivity(
            req.params.id,
            req.user.id
        );

        return res.json({
            success: true,
            message: "Activity status updated successfully.",
            activity
        });

    } catch (error) {
        return sendServerError(res, error, "Update activity status error");
    }
});

// =========================================================
// ADD A REMINDER TO AN ACTIVITY
// POST /api/farm-activities/:id/reminders
// =========================================================

router.post("/:id/reminders", async (req, res) => {
    try {
        const { reminder_at } = req.body;

        if (
            !validId(req.params.id) ||
            !validDateTime(reminder_at)
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid activity ID and reminder date/time."
            });
        }

        const activity = await getOwnedActivity(
            req.params.id,
            req.user.id
        );

        if (!activity) {
            return res.status(404).json({
                success: false,
                message: "Activity not found."
            });
        }

        const [countRows] = await db.execute(
            `SELECT COUNT(*) AS total
             FROM activity_reminders
             WHERE activity_id = ?`,
            [req.params.id]
        );

        if (Number(countRows[0].total) >= 10) {
            return res.status(400).json({
                success: false,
                message: "An activity can have a maximum of 10 reminders."
            });
        }

        const [result] = await db.execute(
            `INSERT INTO activity_reminders
                (activity_id, reminder_at, status)
             VALUES (?, ?, 'pending')`,
            [
                req.params.id,
                normalizeDateTime(reminder_at)
            ]
        );

        const [reminders] = await db.execute(
            `SELECT id, activity_id, reminder_at, status, sent_at
             FROM activity_reminders
             WHERE id = ?`,
            [result.insertId]
        );

        return res.status(201).json({
            success: true,
            message: "Reminder created successfully.",
            reminder: reminders[0]
        });

    } catch (error) {
        return sendServerError(res, error, "Create reminder error");
    }
});

// =========================================================
// DELETE A REMINDER
// DELETE /api/farm-activities/:id/reminders/:reminderId
// =========================================================

router.delete("/:id/reminders/:reminderId", async (req, res) => {
    try {
        if (
            !validId(req.params.id) ||
            !validId(req.params.reminderId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid activity or reminder ID."
            });
        }

        const [result] = await db.execute(
            `DELETE ar
             FROM activity_reminders ar
             INNER JOIN farm_activities a
                ON a.id = ar.activity_id
             WHERE ar.id = ?
             AND ar.activity_id = ?
             AND a.user_id = ?`,
            [
                req.params.reminderId,
                req.params.id,
                req.user.id
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Reminder not found."
            });
        }

        return res.json({
            success: true,
            message: "Reminder deleted successfully."
        });

    } catch (error) {
        return sendServerError(res, error, "Delete reminder error");
    }
});

// =========================================================
// DELETE FARM ACTIVITY
// DELETE /api/farm-activities/:id
// =========================================================

router.delete("/:id", async (req, res) => {
    try {
        if (!validId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid activity ID."
            });
        }

        const [result] = await db.execute(
            `DELETE FROM farm_activities
             WHERE id = ?
             AND user_id = ?`,
            [
                req.params.id,
                req.user.id
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Activity not found."
            });
        }

        return res.json({
            success: true,
            message: "Farm activity deleted successfully."
        });

    } catch (error) {
        return sendServerError(res, error, "Delete farm activity error");
    }
});

module.exports = router;
