const crypto = require("node:crypto");
const secret = "super_secret_dev_key_change_in_production_0123456789";
const token = "87e30cdc99e5f831b9e4d991c8e968fc56bf7c00dbd79e4951b4e221268c68fd";
const cookieHash = "5d20b9b32234403ee802ef462e9d409855d9bf85011af1e377a5dead31f330be";
const computed = crypto.createHash("sha256").update(token + secret).digest("hex");
console.log("computed:", computed);
console.log("cookie  :", cookieHash);
console.log("match   :", computed === cookieHash);
