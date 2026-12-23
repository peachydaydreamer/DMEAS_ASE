const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

// Define upload directory
const uploadDir = path.join(
    __dirname,
    "../uploads/disasters"
);

// Create directory if it does not exist
fs.mkdirSync(uploadDir, { recursive: true });

// Allowed file types
const allowedTypes = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/webm": ".webm"
};

// Configure file storage
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },

    filename: (req, file, cb) => {
        const uniqueName =
            crypto.randomUUID() +
            allowedTypes[file.mimetype];

        cb(null, uniqueName);
    }
});

// Filter allowed file types
const fileFilter = (req, file, cb) => {
    if (Object.hasOwn(allowedTypes, file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error(
            "Only supported image and video files are allowed."
        ));
    }
};

// Configure Multer
const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 20 * 1024 * 1024,
        files: 1
    }
});

module.exports = upload;