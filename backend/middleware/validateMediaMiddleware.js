const fs = require("fs").promises;

const validateMedia = async (req, res, next) => {

    // Continue if no attachment was uploaded
    if (!req.file) {
        return next();
    }

    const removeFile = async () => {
        try {
            await fs.unlink(req.file.path);
        } catch (error) {
            if (error.code !== "ENOENT") {
                console.error(error);
            }
        }
    };

    try {
        const { fileTypeFromFile } =
            await import("file-type");

        const detectedType =
            await fileTypeFromFile(req.file.path);

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "video/mp4",
            "video/quicktime",
            "video/webm"
        ];

        if (
            !detectedType ||
            !allowedTypes.includes(detectedType.mime) ||
            detectedType.mime !== req.file.mimetype
        ) {
            await removeFile();

            return res.status(400).json({
                success: false,
                message: "Invalid or unsupported media file."
            });
        }

        next();

    } catch (error) {
        await removeFile();

        console.error("Media validation error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to validate uploaded file."
        });
    }
};

module.exports = validateMedia;