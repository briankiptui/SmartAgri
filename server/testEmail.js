"use strict";

require("dotenv").config();

const {
    verifyEmailConnection,
    sendEmail
} = require("./services/emailService");

async function testEmail() {
    console.log("Testing SmartAgri email service...");

    const connected = await verifyEmailConnection();

    if (!connected) {
        console.error("Email connection failed.");
        process.exitCode = 1;
        return;
    }

    try {
        const recipient = process.env.SMTP_USER;

        if (!recipient) {
            throw new Error(
                "SMTP_USER is missing from the .env file."
            );
        }

        const result = await sendEmail({
            to: recipient,

            subject: "SmartAgri Email Test",

            text: [
                "Hello!",
                "",
                "This is a test email from SmartAgri.",
                "",
                "Your SmartAgri email service is working correctly."
            ].join("\n")
        });

        console.log("Email sent successfully!");
        console.log("Message ID:", result.messageId);
    } catch (error) {
        console.error(
            "Email sending failed:",
            error.message
        );

        process.exitCode = 1;
    }
}

testEmail();