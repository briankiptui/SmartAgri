"use strict";

require("dotenv").config();

const db = require("../db");
const nodemailer = require("nodemailer");

const CHECK_INTERVAL = 15000;
const NAIROBI_OFFSET_HOURS = 3;

let timer = null;
let processing = false;
let transporter = null;

function createTransporter() {
    const {
        SMTP_HOST,
        SMTP_PORT,
        SMTP_USER,
        SMTP_PASS,
        SMTP_SECURE
    } = process.env;

    if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
        console.warn(
            "[Email Reminders] SMTP configuration is incomplete. Email delivery is disabled."
        );
        return null;
    }

    return nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: String(SMTP_SECURE).toLowerCase() === "true",
        auth: {
            user: SMTP_USER,
            pass: SMTP_PASS
        }
    });
}

function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatDate(value) {
    if (!value) return "Not specified";

    const date = String(value).slice(0, 10);
    const parts = date.split("-");

    return parts.length === 3
        ? `${parts[2]}/${parts[1]}/${parts[0]}`
        : date;
}

function formatTime(value) {
    if (!value) return "Not specified";

    return String(value).slice(0, 5);
}

async function processOneReminder() {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        // Reminder DATETIME values are stored as Kenya local time.
        const [rows] = await connection.execute(
            `SELECT
                ar.id AS reminder_id,
                ar.activity_id,
                ar.reminder_at,
                a.title,
                a.activity_type,
                a.description,
                a.scheduled_date,
                a.scheduled_time,
                a.priority,
                f.farm_name,
                u.full_name,
                u.email
             FROM activity_reminders ar
             INNER JOIN farm_activities a
                ON a.id = ar.activity_id
             INNER JOIN farms f
                ON f.id = a.farm_id
             INNER JOIN users u
                ON u.id = a.user_id
             WHERE ar.status = 'pending'
             AND ar.reminder_at <=
                 DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR)
             AND a.status NOT IN ('completed', 'cancelled')
             AND u.email IS NOT NULL
             AND u.email <> ''
             ORDER BY ar.reminder_at ASC
             LIMIT 1
             FOR UPDATE`,
            [NAIROBI_OFFSET_HOURS]
        );

        if (!rows.length) {
            await connection.commit();
            return false;
        }

        const reminder = rows[0];

        const subject = `SmartAgri Farm Reminder: ${reminder.title}`;

        const text = [
            `Hello ${reminder.full_name},`,
            "",
            "This is a reminder about your scheduled farm activity.",
            "",
            `Activity: ${reminder.title}`,
            `Type: ${reminder.activity_type}`,
            `Farm: ${reminder.farm_name}`,
            `Scheduled date: ${formatDate(reminder.scheduled_date)}`,
            `Scheduled time: ${formatTime(reminder.scheduled_time)}`,
            `Priority: ${reminder.priority}`,
            "",
            reminder.description || "",
            "",
            "Please log in to SmartAgri to manage your farm activities.",
            "",
            "Smart Agricultural Intelligence & Disease Prediction Platform"
        ].join("\n");

        const html = `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#26352b;">
                <div style="background:#174c32;padding:22px;color:white;">
                    <h2 style="margin:0;">SmartAgri Farm Reminder</h2>
                </div>
                <div style="padding:24px;background:#f7faf7;">
                    <p>Hello ${escapeHtml(reminder.full_name)},</p>
                    <p>This is a reminder about your scheduled farm activity.</p>
                    <div style="background:white;padding:18px;border-radius:8px;">
                        <h3 style="color:#174c32;">
                            ${escapeHtml(reminder.title)}
                        </h3>
                        <p><strong>Activity:</strong> ${escapeHtml(reminder.activity_type)}</p>
                        <p><strong>Farm:</strong> ${escapeHtml(reminder.farm_name)}</p>
                        <p><strong>Date:</strong> ${escapeHtml(formatDate(reminder.scheduled_date))}</p>
                        <p><strong>Time:</strong> ${escapeHtml(formatTime(reminder.scheduled_time))}</p>
                        <p><strong>Priority:</strong> ${escapeHtml(reminder.priority)}</p>
                        <p>${escapeHtml(reminder.description)}</p>
                    </div>
                    <p>Please log in to SmartAgri to manage your farm activities.</p>
                    <p style="color:#66756b;font-size:12px;">
                        Smart Agricultural Intelligence & Disease Prediction Platform
                    </p>
                </div>
            </div>
        `;

        await transporter.sendMail({
            from: process.env.EMAIL_FROM || process.env.SMTP_USER,
            to: reminder.email,
            subject,
            text,
            html
        });

        await connection.execute(
            `UPDATE activity_reminders
             SET status = 'sent',
                 sent_at = UTC_TIMESTAMP()
             WHERE id = ?
             AND status = 'pending'`,
            [reminder.reminder_id]
        );

        await connection.commit();

        console.log(
            `[Email Reminders] Reminder ${reminder.reminder_id} sent to ${reminder.email}`
        );

        return true;

    } catch (error) {
        await connection.rollback();

        console.error(
            "[Email Reminders] Delivery failed:",
            error.message
        );

        return false;

    } finally {
        connection.release();
    }
}

async function checkDueReminders() {
    if (!transporter || processing) return;

    processing = true;

    try {
        // Process a small batch per check without overwhelming SMTP.
        for (let i = 0; i < 10; i++) {
            const processed = await processOneReminder();

            if (!processed) break;
        }
    } catch (error) {
        console.error(
            "[Email Reminders] Scheduler error:",
            error.message
        );
    } finally {
        processing = false;
    }
}

function startEmailReminderService() {
    if (timer) return;

    transporter = createTransporter();

    if (!transporter) return;

    console.log("[Email Reminders] Scheduler started.");
    console.log("[Email Reminders] Checking every 15 seconds.");
    console.log("[Email Reminders] Timezone: Africa/Nairobi.");

    checkDueReminders();

    timer = setInterval(
        checkDueReminders,
        CHECK_INTERVAL
    );
}

module.exports = {
    startEmailReminderService
};
