"use strict";

const express = require("express");
const router = express.Router();

const db = require("../db");
const authMiddleware = require("../middleware/authMiddleware");
const { publicKey } = require("../services/pushNotificationService");

router.use(authMiddleware);

// Get the public VAPID key
router.get("/public-key", (req, res) => {
    res.json({
        success: true,
        publicKey
    });
});

// Save a browser push subscription
router.post("/subscribe", async (req, res) => {
    try {
        const { endpoint, keys } = req.body;

        if (
            !endpoint ||
            typeof endpoint !== "string" ||
            !keys ||
            !keys.p256dh ||
            !keys.auth
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid push subscription."
            });
        }

        await db.query(
            `INSERT INTO push_subscriptions
                (user_id, endpoint, p256dh, auth)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                user_id = VALUES(user_id),
                p256dh = VALUES(p256dh),
                auth = VALUES(auth)`,
            [
                req.user.id,
                endpoint,
                keys.p256dh,
                keys.auth
            ]
        );

        return res.json({
            success: true,
            message: "Browser notifications enabled successfully."
        });

    } catch (error) {
        console.error("[Push Routes] Subscribe error:", error);

        return res.status(500).json({
            success: false,
            message: "Could not enable browser notifications."
        });
    }
});

// Remove a browser push subscription
router.delete("/unsubscribe", async (req, res) => {
    try {
        const { endpoint } = req.body;

        if (!endpoint || typeof endpoint !== "string") {
            return res.status(400).json({
                success: false,
                message: "Subscription endpoint is required."
            });
        }

        await db.query(
            `DELETE FROM push_subscriptions
             WHERE user_id = ? AND endpoint = ?`,
            [req.user.id, endpoint]
        );

        return res.json({
            success: true,
            message: "Browser notifications disabled."
        });

    } catch (error) {
        console.error("[Push Routes] Unsubscribe error:", error);

        return res.status(500).json({
            success: false,
            message: "Could not disable browser notifications."
        });
    }
});

module.exports = router;