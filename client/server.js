
const express = require("express");
const path = require("path");

const app = express();
const PORT = 3001;

// =========================================================
// SMART AGRICULTURE FRONTEND SERVER
// =========================================================

// Serve images explicitly
app.use(
    "/images",
    express.static(path.join(__dirname, "images"))
);

// Serve all other files inside the client folder
app.use(express.static(__dirname));

// =========================================================
// LOGIN PAGE
// =========================================================

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "login.html"));
});

app.get("/login", (req, res) => {
    res.sendFile(path.join(__dirname, "login.html"));
});

// =========================================================
// DASHBOARD
// =========================================================

app.get("/dashboard", (req, res) => {
    res.sendFile(path.join(__dirname, "dashboard.html"));
});

// =========================================================
// HEALTH CHECK
// =========================================================

app.get("/health", (req, res) => {
    res.json({
        success: true,
        message: "Smart Agriculture frontend is running",
        frontend: `http://localhost:${PORT}`,
        backend: "http://localhost:5000"
    });
});

// =========================================================
// 404 PAGE
// =========================================================

app.use((req, res) => {
    res.status(404).send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <title>Page Not Found</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    background: #f5f7f6;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    min-height: 100vh;
                    margin: 0;
                }

                .box {
                    background: white;
                    padding: 40px;
                    border-radius: 8px;
                    text-align: center;
                    box-shadow: 0 4px 20px rgba(0,0,0,0.08);
                }

                h1 {
                    margin-bottom: 10px;
                    color: #2e7d32;
                }

                p {
                    color: #666;
                }

                a {
                    display: inline-block;
                    margin-top: 15px;
                    padding: 10px 18px;
                    background: #2e7d32;
                    color: white;
                    text-decoration: none;
                    border-radius: 5px;
                }
            </style>
        </head>
        <body>
            <div class="box">
                <h1>404</h1>
                <p>The requested page was not found.</p>
                <a href="/">Return to Login</a>
            </div>
        </body>
        </html>
    `);
});

// =========================================================
// START FRONTEND SERVER
// =========================================================

app.listen(PORT, () => {
    console.log("");
    console.log("========================================");
    console.log("      SMART AGRICULTURE FRONTEND");
    console.log("========================================");
    console.log(`Frontend:  http://localhost:${PORT}`);
    console.log(`Login:     http://localhost:${PORT}/login`);
    console.log(`Dashboard: http://localhost:${PORT}/dashboard`);
    console.log(`Images:    http://localhost:${PORT}/images/`);
    console.log(`Health:    http://localhost:${PORT}/health`);
    console.log("----------------------------------------");
    console.log("Backend:   http://localhost:5000");
    console.log("========================================");
    console.log("");
});