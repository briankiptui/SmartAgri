require("dotenv").config();

const fs = require("fs");
const db = require("./db");

async function main() {
    try {
        const sql = fs.readFileSync(
            "./create-push-deliveries-clean.sql",
            "utf8"
        );

        await db.query(sql);

        console.log("SUCCESS: Push delivery tracking table created.");
    } catch (error) {
        console.error("FAILED:", error.message);
        process.exitCode = 1;
    } finally {
        await db.end();
    }
}

main();