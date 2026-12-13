const fs = require("fs");
const path = require("path");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");

const app = express();
app.use(helmet());
if (process.env.CLIENT_ORIGIN) app.use(cors({ origin: process.env.CLIENT_ORIGIN }));
app.use(express.json({ limit: "200kb" }));
app.use((req, res, next) => {
  req.body ??= {};
  next();
});

app.use("/api/auth", require("./routes/auth"));
app.use("/api/assignments", require("./routes/assignments"));
app.use("/api/attempts", require("./routes/attempts"));
app.use("/api/insights", require("./routes/insights"));
app.use("/api/ai", require("./routes/ai"));
app.use("/api/announcements", require("./routes/announcements"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/subjects", require("./routes/subjects"));
app.use("/api/users", require("./routes/users"));
app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

// In production the server also serves the built React app.
const dist = path.join(__dirname, "../../client/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((error, req, res, next) => {
  const status = error.status || 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? "Something went wrong on the server." : error.message });
});

module.exports = app;
