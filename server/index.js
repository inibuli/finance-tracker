import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const port = Number(process.env.PORT || 3001);

const { app } = createApp({
  distDir: path.resolve(rootDir, "dist"),
});

app.listen(port, () => {
  console.log(`Finance Tracker API running on http://localhost:${port}`);
});
