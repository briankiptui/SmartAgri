"use strict";

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const db = require("../db");
const { sendEmail } = require("../services/emailService");

const router = express.Router();

/* =========================================================
   CONFIGURATION
========================================================= */

const RESET_TOKEN_MINUTES = 15;
const VERIFICATION_CODE_MINUTES = 10;
const VERIFICATION_RESEND_SECONDS = 60;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 72;

/* =========================================================
   GENERATE RANDOM FARMER ID
========================================================= */

function generateFarmerId() {
    return `FARM-${crypto.randomInt(10000000, 100000000)}`;
}

/* =========================================================
   GENERATE EMAIL VERIFICATION CODE
========================================================= */

function generateVerificationCode() {
    return String(crypto.randomInt(100000, 1000000));
}

/* =========================================================
   CREATE JWT TOKEN
========================================================= */

function createToken(user) {
    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is missing from .env");
    }

    return jwt.sign(
        {
            id: user.id,
            farmerId: user.farmer_id,
            role: user.role
        },
        process.env.JWT_SECRET,
        { expiresIn: "24h" }
    );
}

/* =========================================================
   HASH SECURITY TOKENS AND VERIFICATION CODES
========================================================= */

function hashResetToken(token) {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
}

function hashVerificationCode(code) {
    return crypto
        .createHash("sha256")
        .update(code)
        .digest("hex");
}

/* =========================================================
   ESCAPE HTML
========================================================= */

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/* =========================================================
   EMAIL VERIFICATION MESSAGE
========================================================= */

function verificationEmailContent(fullName, code) {
    const safeName = escapeHtml(fullName || "Farmer");

    const text = `
Hello ${fullName || "Farmer"},

Welcome to SmartAgri!

Your email verification code is:

${code}

Enter this code in SmartAgri to verify your email address.

This code expires in ${VERIFICATION_CODE_MINUTES} minutes. Do not share it with anyone.

If you did not create a SmartAgri account, you can ignore this message.

SmartAgri Support
    `.trim();

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Verify Your SmartAgri Email</title>
</head>
<body style="margin:0;padding:24px;background:#f4f7f3;font-family:Arial,sans-serif;color:#24352b;">
    <div style="max-width:560px;margin:20px auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e3e9e2;">
        <div style="padding:28px;background:#073d2d;color:#ffffff;">
            <h1 style="margin:0;font-size:23px;">SmartAgri</h1>
            <p style="margin:8px 0 0;color:#d3dfd4;font-size:13px;">Farmer Intelligence Portal</p>
        </div>

        <div style="padding:30px;">
            <h2 style="margin-top:0;color:#073d2d;">Verify your email address</h2>

            <p>Hello ${safeName},</p>

            <p>Welcome to SmartAgri! Use the verification code below to activate your farmer account.</p>

            <div style="margin:28px 0;padding:22px;text-align:center;background:#f2f7ef;border:1px solid #dce9d7;border-radius:12px;">
                <div style="font-size:12px;color:#647064;letter-spacing:2px;">YOUR VERIFICATION CODE</div>
                <div style="margin-top:12px;font-size:34px;font-weight:bold;letter-spacing:8px;color:#0b6447;">${code}</div>
            </div>

            <p>This code expires in <strong>${VERIFICATION_CODE_MINUTES} minutes</strong>.</p>

            <p style="font-size:13px;line-height:1.7;color:#667168;">
                Never share your verification code with anyone. If you did not create a SmartAgri account, you can ignore this email.
            </p>
        </div>
    </div>
</body>
</html>
    `.trim();

    return {
        text,
        html
    };
}

/* =========================================================
   SEND VERIFICATION EMAIL
========================================================= */

async function sendVerificationEmail(user, code) {
    const content = verificationEmailContent(
        user.full_name,
        code
    );

    await sendEmail({
        to: user.email,
        subject: "Verify Your SmartAgri Account",
        text: content.text,
        html: content.html
    });
}

/* =========================================================
   SEND ADMINISTRATOR REGISTRATION NOTIFICATION
========================================================= */

async function notifyAdministrator(user) {
    const adminEmail = (
        process.env.ADMIN_NOTIFICATION_EMAIL || ""
    ).trim();

    if (!adminEmail) {
        console.warn(
            "ADMIN_NOTIFICATION_EMAIL is not configured. " +
            "The registration notification was not sent."
        );

        return;
    }

    const registeredAt = new Date().toLocaleString("en-KE", {
        timeZone: "Africa/Nairobi",
        dateStyle: "medium",
        timeStyle: "long"
    });

    const safeName = escapeHtml(user.full_name);
    const safeFarmerId = escapeHtml(user.farmer_id);
    const safeEmail = escapeHtml(user.email);
    const safePhone = escapeHtml(user.phone);
    const safeLocation = escapeHtml(user.location);
    const safeRegisteredAt = escapeHtml(registeredAt);

    const text = `
New SmartAgri Farmer Registration

A new farmer account has been created.

Farmer name: ${user.full_name}
Farmer ID: ${user.farmer_id}
Email: ${user.email}
Phone: ${user.phone}
Location: ${user.location}
Registration time: ${registeredAt} (East Africa Time)
Email verification status: Pending

No password or verification code is included in this notification.

SmartAgri Registration Notifications
    `.trim();

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>New SmartAgri Registration</title>
</head>
<body style="margin:0;padding:24px;background:#f4f7f3;font-family:Arial,sans-serif;color:#24352b;">
    <div style="max-width:600px;margin:20px auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e3e9e2;">
        <div style="padding:25px;background:#073d2d;color:#ffffff;">
            <h1 style="margin:0;font-size:23px;">SmartAgri Admin</h1>
            <p style="margin:8px 0 0;color:#d3dfd4;">New Farmer Registration</p>
        </div>

        <div style="padding:28px;">
            <p>A new farmer has created a SmartAgri account.</p>

            <table style="width:100%;border-collapse:collapse;">
                <tr>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;font-weight:bold;">Farmer name</td>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;">${safeName}</td>
                </tr>
                <tr>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;font-weight:bold;">Farmer ID</td>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;">${safeFarmerId}</td>
                </tr>
                <tr>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;font-weight:bold;">Email</td>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;">${safeEmail}</td>
                </tr>
                <tr>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;font-weight:bold;">Phone</td>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;">${safePhone}</td>
                </tr>
                <tr>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;font-weight:bold;">Location</td>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;">${safeLocation}</td>
                </tr>
                <tr>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;font-weight:bold;">Registered at</td>
                    <td style="padding:12px;border-bottom:1px solid #e5ebe3;">${safeRegisteredAt} EAT</td>
                </tr>
                <tr>
                    <td style="padding:12px;font-weight:bold;">Email verification</td>
                    <td style="padding:12px;">Pending</td>
                </tr>
            </table>

            <p style="margin-top:24px;font-size:13px;color:#667168;">
                This is an automatic notification. Passwords and verification codes are never included.
            </p>
        </div>
    </div>
</body>
</html>
    `.trim();

    await sendEmail({
        to: adminEmail,
        subject: "New SmartAgri Farmer Registration",
        text,
        html
    });
}

/* =========================================================
   REGISTER FARMER
   POST /api/auth/register

   PERFORMANCE IMPROVEMENT:
   - Save the account before sending emails.
   - Return the HTTP response without waiting for SMTP.
   - Attempt verification and admin emails in the background.
========================================================= */

router.post("/register", async (req, res) => {
    try {
        const {
            fullName,
            email,
            phone,
            location,
            password
        } = req.body || {};

        /* Validate required fields */

        if (
            typeof fullName !== "string" ||
            typeof email !== "string" ||
            typeof phone !== "string" ||
            typeof location !== "string" ||
            typeof password !== "string" ||
            !fullName.trim() ||
            !email.trim() ||
            !phone.trim() ||
            !location.trim() ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Full name, email, phone, location and password are required."
            });
        }

        const cleanName = fullName.trim();
        const cleanEmail = email.trim().toLowerCase();
        const cleanPhone = phone.trim();
        const cleanLocation = location.trim();

        if (cleanName.length < 2 || cleanName.length > 100) {
            return res.status(400).json({
                success: false,
                message:
                    "Full name must contain between 2 and 100 characters."
            });
        }

        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailPattern.test(cleanEmail)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid email address."
            });
        }

        if (cleanPhone.length < 7 || cleanPhone.length > 20) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid phone number."
            });
        }

        if (
            password.length < MIN_PASSWORD_LENGTH ||
            password.length > MAX_PASSWORD_LENGTH
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Password must contain between 6 and 72 characters."
            });
        }

        /* Check whether the email already exists */

        const [emailRows] = await db.query(
            "SELECT id FROM users WHERE email = ? LIMIT 1",
            [cleanEmail]
        );

        if (emailRows.length > 0) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists."
            });
        }

        /* Check whether the phone number already exists */

        const [phoneRows] = await db.query(
            "SELECT id FROM users WHERE phone = ? LIMIT 1",
            [cleanPhone]
        );

        if (phoneRows.length > 0) {
            return res.status(409).json({
                success: false,
                message:
                    "An account with this phone number already exists."
            });
        }

        /* Hash the password before saving */

        const hashedPassword = await bcrypt.hash(password, 10);

        let result;
        let farmerId;
        let inserted = false;

        /*
         * Generate the verification code and store only its hash.
         * The raw code will be sent to the farmer's email.
         */

        const verificationCode = generateVerificationCode();

        const verificationCodeHash =
            hashVerificationCode(verificationCode);

        /* Insert the farmer account */

        for (let attempt = 0; attempt < 5; attempt++) {
            farmerId = generateFarmerId();

            try {
                [result] = await db.query(
                    `
                    INSERT INTO users (
                        farmer_id,
                        full_name,
                        email,
                        phone,
                        location,
                        password,
                        role,
                        email_verified,
                        verification_code_hash,
                        verification_code_expires_at,
                        verification_last_sent_at
                    )
                    VALUES (
                        ?, ?, ?, ?, ?, ?, ?,
                        0,
                        ?,
                        DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE),
                        UTC_TIMESTAMP()
                    )
                    `,
                    [
                        farmerId,
                        cleanName,
                        cleanEmail,
                        cleanPhone,
                        cleanLocation,
                        hashedPassword,
                        "farmer",
                        verificationCodeHash,
                        VERIFICATION_CODE_MINUTES
                    ]
                );

                inserted = true;
                break;

            } catch (error) {
                if (
                    error.code === "ER_DUP_ENTRY" &&
                    /farmer_id/i.test(error.message)
                ) {
                    continue;
                }

                if (error.code === "ER_DUP_ENTRY") {
                    return res.status(409).json({
                        success: false,
                        message:
                            "An account with these details already exists."
                    });
                }

                throw error;
            }
        }

        if (!inserted) {
            return res.status(500).json({
                success: false,
                message:
                    "Unable to generate a unique Farmer ID. Please try again."
            });
        }

        const newUser = {
            id: result.insertId,
            farmer_id: farmerId,
            full_name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            location: cleanLocation,
            role: "farmer"
        };

        /*
         * Start sending the verification email in the background.
         *
         * Do not await this promise: SMTP delays should not
         * keep the registration HTTP request waiting.
         */

        setImmediate(() => {
            sendVerificationEmail(newUser, verificationCode)
                .then(() => {
                    console.log(
                        `Verification email sent for Farmer ID: ${farmerId}`
                    );
                })
                .catch((emailError) => {
                    console.error(
                        "REGISTRATION VERIFICATION EMAIL ERROR:",
                        emailError.message
                    );
                });
        });

        /*
         * Notify the administrator independently in the background.
         *
         * An administrator email failure must not invalidate
         * the farmer's registration.
         */

        setImmediate(() => {
            notifyAdministrator(newUser)
                .then(() => {
                    console.log(
                        `Administrator notified about Farmer ID: ${farmerId}`
                    );
                })
                .catch((adminEmailError) => {
                    console.error(
                        "ADMIN REGISTRATION NOTIFICATION ERROR:",
                        adminEmailError.message
                    );
                });
        });

        /*
         * Return the response immediately after the account
         * has been successfully saved.
         *
         * verificationEmailSent is null because the background
         * email operation has not necessarily finished.
         */

        return res.status(201).json({
            success: true,
            message:
                "Account created. Your verification code is being sent to your email.",
            requiresEmailVerification: true,
            verificationEmailSent: null,
            farmerId,
            user: {
                id: newUser.id,
                farmerId,
                fullName: cleanName,
                email: cleanEmail,
                phone: cleanPhone,
                location: cleanLocation,
                role: "farmer",
                emailVerified: false
            }
        });

    } catch (error) {
        console.error("REGISTER ERROR:", error);

        if (error.code === "ER_BAD_FIELD_ERROR") {
            return res.status(500).json({
                success: false,
                message:
                    "A required database column is missing. Check the users table schema."
            });
        }

        if (error.code === "ER_NO_DEFAULT_FOR_FIELD") {
            return res.status(500).json({
                success: false,
                message:
                    "A required database field has no default value."
            });
        }

        return res.status(500).json({
            success: false,
            message:
                "Registration failed. Check the server terminal for the database error."
        });
    }
});

/* =========================================================
   VERIFY EMAIL
   POST /api/auth/verify-email
========================================================= */

router.post("/verify-email", async (req, res) => {
    try {
        const { email, code } = req.body || {};

        if (
            typeof email !== "string" ||
            !email.trim() ||
            typeof code !== "string" ||
            !/^\d{6}$/.test(code.trim())
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Enter your registered email address and the six-digit verification code."
            });
        }

        const cleanEmail = email.trim().toLowerCase();
        const codeHash = hashVerificationCode(code.trim());

        const [users] = await db.query(
            `
            SELECT id, email_verified
            FROM users
            WHERE email = ?
              AND verification_code_hash = ?
              AND verification_code_expires_at > UTC_TIMESTAMP()
            LIMIT 1
            `,
            [cleanEmail, codeHash]
        );

        if (users.length === 0) {
            const [existingUsers] = await db.query(
                `
                SELECT id, email_verified
                FROM users
                WHERE email = ?
                LIMIT 1
                `,
                [cleanEmail]
            );

            if (
                existingUsers.length > 0 &&
                Number(existingUsers[0].email_verified) === 1
            ) {
                return res.json({
                    success: true,
                    alreadyVerified: true,
                    message:
                        "Your email address is already verified. You can sign in."
                });
            }

            return res.status(400).json({
                success: false,
                message:
                    "The verification code is incorrect or has expired. Request a new code and try again."
            });
        }

        const userId = users[0].id;

        const [result] = await db.query(
            `
            UPDATE users
            SET
                email_verified = 1,
                verification_code_hash = NULL,
                verification_code_expires_at = NULL,
                verification_last_sent_at = NULL
            WHERE id = ?
              AND email_verified = 0
              AND verification_code_hash = ?
              AND verification_code_expires_at > UTC_TIMESTAMP()
            `,
            [userId, codeHash]
        );

        if (result.affectedRows !== 1) {
            return res.status(400).json({
                success: false,
                message:
                    "The verification code is no longer valid. Request a new code if necessary."
            });
        }

        return res.json({
            success: true,
            message:
                "Email verified successfully! You can now sign in using your Farmer ID and password."
        });

    } catch (error) {
        console.error("VERIFY EMAIL ERROR:", error);

        return res.status(500).json({
            success: false,
            message:
                "Unable to verify your email right now. Please try again."
        });
    }
});

/* =========================================================
   RESEND VERIFICATION CODE
   POST /api/auth/resend-verification
========================================================= */

router.post("/resend-verification", async (req, res) => {
    const genericMessage =
        "If the account exists and still needs verification, a new code will be sent when permitted.";

    try {
        const { email } = req.body || {};

        if (
            typeof email !== "string" ||
            !email.trim() ||
            email.trim().length > 150
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid email address."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const [users] = await db.query(
            `
            SELECT
                id,
                full_name,
                email,
                email_verified,
                verification_last_sent_at,
                (
                    verification_last_sent_at >
                    DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? SECOND)
                ) AS resend_wait
            FROM users
            WHERE email = ?
            LIMIT 1
            `,
            [
                VERIFICATION_RESEND_SECONDS,
                cleanEmail
            ]
        );

        if (users.length === 0) {
            return res.json({
                success: true,
                message: genericMessage
            });
        }

        const user = users[0];

        if (Number(user.email_verified) === 1) {
            return res.json({
                success: true,
                message:
                    "This email is already verified. You can sign in."
            });
        }

        if (Number(user.resend_wait) === 1) {
            return res.status(429).json({
                success: false,
                message:
                    "Please wait at least 60 seconds between verification-code requests."
            });
        }

        const code = generateVerificationCode();
        const codeHash = hashVerificationCode(code);

        const [updateResult] = await db.query(
            `
            UPDATE users
            SET
                verification_code_hash = ?,
                verification_code_expires_at =
                    DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE),
                verification_last_sent_at = UTC_TIMESTAMP()
            WHERE id = ?
              AND email_verified = 0
              AND (
                  verification_last_sent_at IS NULL
                  OR verification_last_sent_at <=
                     DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? SECOND)
              )
            `,
            [
                codeHash,
                VERIFICATION_CODE_MINUTES,
                user.id,
                VERIFICATION_RESEND_SECONDS
            ]
        );

        if (updateResult.affectedRows !== 1) {
            return res.status(429).json({
                success: false,
                message:
                    "Please wait at least 60 seconds between verification-code requests."
            });
        }

        try {
            await sendVerificationEmail(user, code);

        } catch (emailError) {
            console.error(
                "RESEND VERIFICATION EMAIL ERROR:",
                emailError.message
            );

            return res.status(502).json({
                success: false,
                message:
                    "The verification email could not be sent. Please wait 60 seconds before trying again."
            });
        }

        return res.json({
            success: true,
            message:
                "A new verification code has been sent to your email address."
        });

    } catch (error) {
        console.error("RESEND VERIFICATION ERROR:", error);

        return res.status(500).json({
            success: false,
            message:
                "Unable to resend the verification code right now. Please try again later."
        });
    }
});

/* =========================================================
   LOGIN FARMER
   POST /api/auth/login
========================================================= */

router.post("/login", async (req, res) => {
    try {
        const { farmerId, password } = req.body || {};

        if (
            typeof farmerId !== "string" ||
            typeof password !== "string" ||
            !farmerId.trim() ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message: "Farmer ID and password are required."
            });
        }

        const cleanFarmerId = farmerId.trim().toUpperCase();

        const [users] = await db.query(
            `
            SELECT
                id,
                farmer_id,
                full_name,
                email,
                phone,
                location,
                password,
                role,
                email_verified
            FROM users
            WHERE farmer_id = ?
            LIMIT 1
            `,
            [cleanFarmerId]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid Farmer ID or password."
            });
        }

        const user = users[0];

        const passwordMatches = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Invalid Farmer ID or password."
            });
        }

        if (Number(user.email_verified) !== 1) {
            return res.status(403).json({
                success: false,
                code: "EMAIL_NOT_VERIFIED",
                requiresEmailVerification: true,
                email: user.email,
                message:
                    "Please verify your email address before signing in."
            });
        }

        const token = createToken(user);

        return res.json({
            success: true,
            message: "Login successful.",
            token,
            user: {
                id: user.id,
                farmerId: user.farmer_id,
                fullName: user.full_name,
                email: user.email,
                phone: user.phone,
                location: user.location,
                role: user.role,
                emailVerified: true
            }
        });

    } catch (error) {
        console.error("LOGIN ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Server error while logging in."
        });
    }
});

/* =========================================================
   FORGOT PASSWORD
   POST /api/auth/forgot-password
========================================================= */

router.post("/forgot-password", async (req, res) => {
    const genericMessage =
        "If an account exists for that email address, password recovery instructions will be sent shortly.";

    try {
        const { email } = req.body || {};

        if (
            typeof email !== "string" ||
            !email.trim() ||
            email.trim().length > 150
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid email address."
            });
        }

        const cleanEmail = email.trim().toLowerCase();
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailPattern.test(cleanEmail)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid email address."
            });
        }

        const [users] = await db.query(
            `
            SELECT id, full_name, email
            FROM users
            WHERE email = ?
            LIMIT 1
            `,
            [cleanEmail]
        );

        if (users.length === 0) {
            return res.json({
                success: true,
                message: genericMessage
            });
        }

        const user = users[0];

        const resetToken = crypto.randomBytes(32).toString("hex");
        const resetTokenHash = hashResetToken(resetToken);

        await db.query(
            `
            UPDATE users
            SET
                reset_token_hash = ?,
                reset_token_expires_at =
                    DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
            WHERE id = ?
            `,
            [
                resetTokenHash,
                RESET_TOKEN_MINUTES,
                user.id
            ]
        );

        const frontendUrl = (
            process.env.FRONTEND_URL || "http://localhost:3001"
        ).replace(/\/+$/, "");

        const resetLink =
            `${frontendUrl}/reset-password.html?token=${resetToken}`;

        const safeName = escapeHtml(user.full_name || "Farmer");

        const text = `
Hello ${user.full_name || "Farmer"},

We received a request to reset your SmartAgri account password.

Use the following link to choose a new password:

${resetLink}

This link expires in ${RESET_TOKEN_MINUTES} minutes and can only be used once.

If you did not request this change, you can ignore this email. Your existing password will remain unchanged.

SmartAgri Support
        `.trim();

        const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Reset Your SmartAgri Password</title>
</head>
<body style="margin:0;padding:24px;background:#f4f7f3;font-family:Arial,sans-serif;color:#24352b;">
    <div style="max-width:560px;margin:20px auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e3e9e2;">
        <div style="padding:28px;background:#073d2d;color:#ffffff;">
            <h1 style="margin:0;font-size:23px;">SmartAgri</h1>
            <p style="margin:8px 0 0;color:#d3dfd4;font-size:13px;">Farmer Intelligence Portal</p>
        </div>

        <div style="padding:30px;">
            <h2 style="margin-top:0;color:#073d2d;">Reset your password</h2>

            <p>Hello ${safeName},</p>

            <p>We received a request to reset the password for your SmartAgri account.</p>

            <p>Click the button below to choose a new password.</p>

            <p style="margin:28px 0;">
                <a href="${resetLink}" style="display:inline-block;background:#0d654b;color:#ffffff;text-decoration:none;padding:14px 24px;border-radius:24px;font-weight:bold;">Reset My Password</a>
            </p>

            <p style="font-size:13px;line-height:1.7;color:#667168;">
                This link expires in ${RESET_TOKEN_MINUTES} minutes and can only be used once.
            </p>

            <p style="font-size:13px;line-height:1.7;color:#667168;">
                If you did not request a password reset, ignore this email. Your existing password will remain unchanged.
            </p>

            <hr style="border:0;border-top:1px solid #e6ebe5;margin:24px 0;">

            <p style="font-size:12px;color:#788078;">
                If the button does not work, copy and paste this address into your browser:
            </p>

            <p style="font-size:12px;overflow-wrap:anywhere;">
                <a href="${resetLink}" style="color:#876532;">${resetLink}</a>
            </p>
        </div>
    </div>
</body>
</html>
        `.trim();

        try {
            await sendEmail({
                to: user.email,
                subject: "Reset Your SmartAgri Password",
                text,
                html
            });

        } catch (emailError) {
            try {
                await db.query(
                    `
                    UPDATE users
                    SET
                        reset_token_hash = NULL,
                        reset_token_expires_at = NULL
                    WHERE id = ?
                      AND reset_token_hash = ?
                    `,
                    [user.id, resetTokenHash]
                );
            } catch (cleanupError) {
                console.error(
                    "RESET TOKEN CLEANUP ERROR:",
                    cleanupError.message
                );
            }

            console.error(
                "PASSWORD RESET EMAIL ERROR:",
                emailError.message
            );
        }

        return res.json({
            success: true,
            message: genericMessage
        });

    } catch (error) {
        console.error("FORGOT PASSWORD ERROR:", error);

        return res.status(500).json({
            success: false,
            message:
                "Unable to process your recovery request right now. Please try again later."
        });
    }
});

/* =========================================================
   RESET PASSWORD
   POST /api/auth/reset-password
========================================================= */

router.post("/reset-password", async (req, res) => {
    try {
        const { token, password } = req.body || {};

        if (
            typeof token !== "string" ||
            !/^[a-f0-9]{64}$/i.test(token)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "The password reset link is invalid or has expired. Request a new link."
            });
        }

        if (
            typeof password !== "string" ||
            password.length < MIN_PASSWORD_LENGTH ||
            password.length > MAX_PASSWORD_LENGTH
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Your new password must contain between 6 and 72 characters."
            });
        }

        const resetTokenHash = hashResetToken(token);

        const [users] = await db.query(
            `
            SELECT id
            FROM users
            WHERE reset_token_hash = ?
              AND reset_token_expires_at > UTC_TIMESTAMP()
            LIMIT 1
            `,
            [resetTokenHash]
        );

        if (users.length === 0) {
            return res.status(400).json({
                success: false,
                message:
                    "The password reset link is invalid or has expired. Request a new link."
            });
        }

        const userId = users[0].id;
        const hashedPassword = await bcrypt.hash(password, 10);

        const [result] = await db.query(
            `
            UPDATE users
            SET
                password = ?,
                reset_token_hash = NULL,
                reset_token_expires_at = NULL
            WHERE id = ?
              AND reset_token_hash = ?
              AND reset_token_expires_at > UTC_TIMESTAMP()
            `,
            [
                hashedPassword,
                userId,
                resetTokenHash
            ]
        );

        if (result.affectedRows !== 1) {
            return res.status(400).json({
                success: false,
                message:
                    "The password reset link is invalid or has expired. Request a new link."
            });
        }

        return res.json({
            success: true,
            message:
                "Your password has been reset successfully. You can now sign in using your Farmer ID and new password."
        });

    } catch (error) {
        console.error("RESET PASSWORD ERROR:", error);

        return res.status(500).json({
            success: false,
            message:
                "Unable to reset your password right now. Please try again."
        });
    }
});

/* =========================================================
   GET CURRENT FARMER
   GET /api/auth/me
========================================================= */

router.get("/me", async (req, res) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "A valid authorization token is required."
            });
        }

        const token = authHeader.slice(7).trim();

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is missing."
            });
        }

        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is missing from .env");
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const [users] = await db.query(
            `
            SELECT
                id,
                farmer_id,
                full_name,
                email,
                phone,
                location,
                role,
                email_verified
            FROM users
            WHERE id = ?
            LIMIT 1
            `,
            [decoded.id]
        );

        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Farmer account not found."
            });
        }

        const user = users[0];

        if (Number(user.email_verified) !== 1) {
            return res.status(403).json({
                success: false,
                code: "EMAIL_NOT_VERIFIED",
                message: "Please verify your email address."
            });
        }

        return res.json({
            success: true,
            user: {
                id: user.id,
                farmerId: user.farmer_id,
                fullName: user.full_name,
                email: user.email,
                phone: user.phone,
                location: user.location,
                role: user.role,
                emailVerified: true
            }
        });

    } catch (error) {
        if (
            error.name !== "JsonWebTokenError" &&
            error.name !== "TokenExpiredError"
        ) {
            console.error("ME ERROR:", error);
        }

        return res.status(401).json({
            success: false,
            message:
                "Invalid or expired authentication token."
        });
    }
});

/* =========================================================
   TEST AUTHENTICATION ROUTES
   GET /api/auth/test
========================================================= */

router.get("/test", (req, res) => {
    res.json({
        success: true,
        message: "Authentication routes are working."
    });
});

module.exports = router;