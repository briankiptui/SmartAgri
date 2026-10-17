"use strict";

require("dotenv").config();

const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",

    port: Number(process.env.SMTP_PORT) || 465,

    secure:
        String(process.env.SMTP_SECURE).toLowerCase() === "true",

    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    }
});

/**
 * Verify the SMTP connection.
 */
async function verifyEmailConnection() {
    try {
        await transporter.verify();

        console.log(
            "SmartAgri email service connected successfully."
        );

        return true;
    } catch (error) {
        console.error(
            "SmartAgri email connection failed:",
            error.message
        );

        return false;
    }
}

/**
 * Send an email.
 */
async function sendEmail({
    to,
    subject,
    text,
    html
}) {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
        throw new Error(
            "SMTP_USER or SMTP_PASS is missing from the .env file."
        );
    }

    if (!to || !subject || (!text && !html)) {
        throw new Error(
            "Recipient, subject, and email content are required."
        );
    }

    const result = await transporter.sendMail({
        from:
            process.env.EMAIL_FROM ||
            `"SmartAgri" <${process.env.SMTP_USER}>`,

        to,

        subject,

        text,

        html
    });

    console.log(
        "SmartAgri email sent successfully:",
        result.messageId
    );

    return result;
}

module.exports = {
    transporter,
    verifyEmailConnection,
    sendEmail
};