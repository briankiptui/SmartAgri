"use strict";

require("dotenv").config();

const db = require("../db");
const { sendPushNotification } = require("./pushNotificationService");

const CHECK_INTERVAL = 15000;
const NAIROBI_OFFSET_HOURS = 3;
const BATCH_LIMIT = 100;

let timer = null;
let processing = false;

function formatDate(value) {
    if (!value) return "Date not specified";

    const date = String(value).slice(0, 10);
    const parts = date.split("-");

    return parts.length === 3
        ? `${parts[2]}/${parts[1]}/${parts[0]}`
        : date;
}

function formatTime(value) {
    return value ? String(value).slice(0, 5) : "Time not specified";
}

async function processDuePushReminders() {
    const [rows] = await db.query(
        `SELECT
            ar.id AS reminder_id,
            a.title,
            a.activity_type,
            a.scheduled_date,
            a.scheduled_time,
            a.priority,
            f.farm_name,
            ps.id AS subscription_id,
            ps.endpoint,
            ps.p256dh,
            ps.auth
         FROM activity_reminders ar
         INNER JOIN farm_activities a
            ON a.id = ar.activity_id
         INNER JOIN farms f
            ON f.id = a.farm_id
         INNER JOIN push_subscriptions ps
            ON ps.user_id = a.user_id
         WHERE ar.status <> 'cancelled'
         AND ar.reminder_at <=
             DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR)
         AND a.status NOT IN ('completed', 'cancelled')
         AND NOT EXISTS (
             SELECT 1
             FROM push_reminder_deliveries prd
             WHERE prd.reminder_id = ar.id
             AND prd.subscription_id = ps.id
         )
         ORDER BY ar.reminder_at ASC
         LIMIT ?`,
        [NAIROBI_OFFSET_HOURS, BATCH_LIMIT]
    );

    for (const reminder of rows) {
        const subscription = {
            endpoint: reminder.endpoint,
            keys: {
                p256dh: reminder.p256dh,
                auth: reminder.auth
            }
        };

        const payload = {
            title: "SmartAgri Farm Reminder",
            body: `${reminder.title} at ${reminder.farm_name}. ${formatDate(reminder.scheduled_date)} at ${formatTime(reminder.scheduled_time)}.`,
            url: "/farm-calendar.html"
        };

        const result = await sendPushNotification(
            subscription,
            payload
        );

        if (result.success) {
            await db.query(
                `INSERT IGNORE INTO push_reminder_deliveries
                    (reminder_id, subscription_id)
                 VALUES (?, ?)`,
                [reminder.reminder_id, reminder.subscription_id]
            );

            console.log(
                `[Browser Push] Reminder ${reminder.reminder_id} delivered to subscription ${reminder.subscription_id}.`
            );

        } else if (
            result.statusCode === 404 ||
            result.statusCode === 410
        ) {
            await db.query(
                `DELETE FROM push_subscriptions WHERE id = ?`,
                [reminder.subscription_id]
            );

            console.log(
                `[Browser Push] Removed expired subscription ${reminder.subscription_id}.`
            );
        }
    }

    return rows.length;
}

async function checkDuePushReminders() {
    if (processing) return;

    processing = true;

    try {
        const processed = await processDuePushReminders();

        if (processed > 0) {
            console.log(
                `[Browser Push] Checked ${processed} pending browser delivery(s).`
            );
        }
    } catch (error) {
        console.error(
            "[Browser Push] Scheduler error:",
            error.message
        );
    } finally {
        processing = false;
    }
}

function startPushReminderService() {
    if (timer) return;

    console.log("[Browser Push] Reminder scheduler started.");
    console.log("[Browser Push] Checking every 15 seconds.");
    console.log("[Browser Push] Timezone: Africa/Nairobi.");

    checkDuePushReminders();

    timer = setInterval(
        checkDuePushReminders,
        CHECK_INTERVAL
    );
}

module.exports = {
    startPushReminderService
};
