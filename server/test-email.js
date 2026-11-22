require("dotenv").config();

const nodemailer = require("nodemailer");

async function testEmail() {
    const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        secure: String(process.env.SMTP_SECURE).toLowerCase() === "true",
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        }
    });

    try {
        console.log("Checking Gmail SMTP connection...");

        await transporter.verify();

        console.log("Gmail SMTP connection successful!");

        const result = await transporter.sendMail({
            from: process.env.EMAIL_FROM || process.env.SMTP_USER,
            to: "samuelkiptui0@gmail.com",
            subject: "SmartAgri Email Delivery Test",
            text: "Congratulations! SmartAgri can now send email reminders."
        });

        console.log("EMAIL SENT SUCCESSFULLY!");
        console.log("Message ID:", result.messageId);

    } catch (error) {
        console.error("EMAIL TEST FAILED:");
        console.error(error.message);
    } finally {
        transporter.close();
    }
}

testEmail();
