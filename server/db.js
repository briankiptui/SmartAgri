const mysql = require("mysql2/promise");
require("dotenv").config();

const pool = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "smart_agri",
    port: process.env.DB_PORT || 3306,

    waitForConnections: true,
    connectionLimit: 10,
        queueLimit: 0,

    // Preserve MySQL DATE values as YYYY-MM-DD strings.
    // Prevents timezone-related date shifting.
    dateStrings: ["DATE"]
});

// Test database connection
async function testDatabaseConnection() {
    try {
        const connection = await pool.getConnection();

        console.log("MySQL database connected successfully");

        connection.release();
    } catch (error) {
        console.error("MySQL connection failed:", error.message);
    }
}

testDatabaseConnection();

module.exports = pool;