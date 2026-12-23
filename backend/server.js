const express = require("express");
const cors = require("cors");
require("dotenv").config();

const db = require("./config/db");

const disasterRoutes = require("./routes/disasterRoutes");

const app = express();

app.use(cors({
    origin: "http://localhost:5173"
}));

app.use(express.json());

app.get("/", (req, res) => {
    res.send("DMEAS Backend is Running");
});

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "DMEAS API is working"
    });
});

app.get("/api/db-test", async (req, res) => {
    try {
        await db.query("SELECT 1");

        res.json({
            success: true,
            message: "Database connected successfully"
        });
    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            success: false,
            message: "Database connection failed"
        });
    }
});

const PORT = process.env.PORT || 5000;

const authRoutes = require("./routes/authRoutes");

app.use("/api/auth", authRoutes);
app.use("/api/disasters", disasterRoutes);

app.listen(PORT, () => {
    console.log(`DMEAS server running on port ${PORT}`);
});



