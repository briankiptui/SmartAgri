"use strict";

require("dotenv").config();

const webpush = require("web-push");

const publicKey = process.env.VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT;

if (!publicKey || !privateKey || !subject) {
    throw new Error("Missing VAPID configuration in .env");
}

webpush.setVapidDetails(subject, publicKey, privateKey);

async function sendPushNotification(subscription, payload) {
    try {
        await webpush.sendNotification(
            subscription,
            JSON.stringify(payload)
        );

        return { success: true };
    } catch (error) {
        console.error("[Browser Push] Delivery failed:", error.statusCode || error.message);

        return {
            success: false,
            statusCode: error.statusCode || null
        };
    }
}

module.exports = {
    publicKey,
    sendPushNotification
};
