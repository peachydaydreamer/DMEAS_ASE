const authorizeRoles = (...allowedRoles) => {
    return (req, res, next) => {

        console.log("User role:", req.user?.role);
        console.log("Allowed roles:", allowedRoles);

        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Access denied. Insufficient permissions."
            });
        }

        next();
    };
};

module.exports = authorizeRoles;